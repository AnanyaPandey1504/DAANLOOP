# Database Design — Blanket Run (Amazon DynamoDB)

> Reference context: [context.md](context.md) | [architecture.md](architecture.md)

---

The authoritative key and index definitions for the implementation are in [table-schemas.json](../infrastructure/table-schemas.json). The DynamoDB Local integration test creates tables from this manifest.

## 1. Design Strategy

Blanket Run uses **dedicated domain tables in Amazon DynamoDB** (On-Demand billing for campus traffic elasticity) with **strict IAM isolation**—most importantly separating `TrackingTokens` from all staff/NGO-accessible tables so a code bug in a volunteer, admin, or NGO Lambda can never read token hashes.

- **Zero PII:** No `donorName`, `donorEmail`, `donorPhone`, or `donorUserId` attributes exist in any table.
- **Transactional Integrity:** Multi-entity mutations (e.g., reservation, verification, delivery confirmation) use `TransactWriteItems` with conditional expressions.
- **Automatic Cleanup:** DynamoDB TTL is enabled on `Donations` (2-hour `DRAFT` cleanup), `IdempotencyKeys` (24 hours), `Notifications` (90 days), and `TrackingTokens` (optional expiration).

---

## 2. Table Definitions

### 2.1 `Locations`
Stores the three fixed campus drop points.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `locationId` (`S`) | `LOC-01`, `LOC-02`, `LOC-03` |
| **GSI: `QrReferenceIndex`** | PK: `qrReference` (`S`) | Resolve scanned QR code to `locationId` |

**Attributes:** `locationId`, `locationName`, `qrReference`, `active` (`BOOL`), `createdAt`, `updatedAt`.

---

### 2.2 `Donations`
Stores anonymous donation submissions.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `donationId` (`S`) | e.g., `D-8F31A2C4` |
| **GSI: `LocationStatusIndex`** | PK: `locationId` (`S`), SK: `statusSubmittedAt` (`S`, e.g. `PENDING_COLLECTION#2026-12-17T06:30:00Z`) | Volunteer pending queue grouped/filtered by location |
| **GSI: `BatchIndex`** | PK: `collectionBatchId` (`S`), SK: `donationId` (`S`) | Fetch all donations inside a collection batch |

**Attributes:** `donationId`, `locationId`, `declaredItems` (`L` of `{ category, quantity }`), `photoKey`, `status` (`DRAFT` | `PENDING_COLLECTION` | `COLLECTED` | `VERIFIED` | `PARTIALLY_VERIFIED` | `REJECTED` | `COMPLETED`), `submittedAt`, `collectionBatchId`, `verifiedItems`, `verifiedAt`, `ttl` (`N`, set on `DRAFT`, removed on submit).

---

### 2.3 `TrackingTokens` *(Isolated IAM Table)*
Maps keyed token hashes to `donationId`. **Accessible ONLY by anonymous donation submit & track Lambdas.**

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `tokenHash` (`S`) | `HMAC-SHA256(trackingToken, TOKEN_PEPPER)` |

**Attributes:** `tokenHash`, `donationId`, `createdAt`, `expiresAt` (`N`, optional TTL).

---

### 2.4 `CollectionBatches`
Groups multiple donations from a single drop location for one volunteer collection trip and bulk verification.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `batchId` (`S`) | e.g., `BATCH-01J...` |
| **GSI: `VolunteerBatchIndex`** | PK: `assignedVolunteerId` (`S`), SK: `createdAt` (`S`) | Volunteer's assigned collection tasks |
| **GSI: `LocationBatchIndex`** | PK: `locationId` (`S`), SK: `createdAt` (`S`) | Admin location-wise collection history |

**Attributes:** `batchId`, `locationId`, `donationIds` (`L`), `assignedVolunteerId`, `status` (`CREATED` | `ASSIGNED` | `COLLECTED` | `VERIFIED` | `PARTIALLY_VERIFIED` | `CANCELLED`), `collectedAt`, `verification`, `createdAt`, `updatedAt`.

---

### 2.5 Inventory

Verified stock is recorded per collection location and clothing category, with distinct records for each allocation status.

| Key / Index | Attributes |
| --- | --- |
| **PK** | PK = locationId |
| **SK** | SK = category#status |
| **GSI1** | GSI1PK = status, GSI1SK = category#locationId |

Each record stores locationId, category, status, quantity, version and updatedAt.
Statuses are AVAILABLE, RESERVED, PICKED_UP, IN_TRANSIT, DELIVERED and MISSING. Only verified usable quantities and audited adjustments enter AVAILABLE. All quantities remain nonnegative and movements conserve total stock across statuses.

---

### 2.6 `NgoRequests`
Tracks clothing requests submitted by approved NGOs.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `requestId` (`S`) | e.g., `REQ-01J...` |
| **GSI: `NgoIndex`** | PK: `ngoId` (`S`), SK: `requestedAt` (`S`) | NGO request history |
| **GSI: `StatusIndex`** | PK: `status` (`S`), SK: `requestedAt` (`S`) | Admin pending request queue |

**Attributes:** `requestId`, `ngoId`, `requestedItems`, `approvedItems`, `reservedItems`, `urgent` (`BOOL`), `status` (`PENDING` | `APPROVED` | `PARTIALLY_APPROVED` | `REJECTED` | `CANCELLED` | `COMPLETED`), `requestedAt`, `approvedAt`, `rejectionReason`.

---

### 2.7 `Deliveries`
Tracks physical dispatch and receipt of reserved stock to NGOs.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `deliveryId` (`S`) | e.g., `DEL-01J...` |
| **GSI: `VolunteerDeliveryIndex`** | PK: `assignedVolunteerId` (`S`), SK: `createdAt` (`S`) | Volunteer's assigned deliveries |
| **GSI: `NgoDeliveryIndex`** | PK: `ngoId` (`S`), SK: `createdAt` (`S`) | NGO's incoming & past deliveries |

**Attributes:** `deliveryId`, `requestId`, `ngoId`, `assignedVolunteerId`, `approvedItems`, `reservedAllocations`, `status` (`PENDING_ASSIGNMENT` | `ASSIGNED` | `PICKED_UP` | `IN_TRANSIT` | `DELIVERED` | `DISCREPANCY`), `assignedAt`, `pickedUpAt`, `dispatchedAt`, `confirmedAt`, `discrepancy`, `createdAt`, `updatedAt`.

---

### 2.8 `AuditLogs`
Immutable timeline of every important operational event.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `entityKey` (`S`, e.g. `DONATION#D-8F31A2C4`) | Entity-scoped audit history |
| **SK** | `timestampEventId` (`S`, e.g. `2026-12-17T06:30:00Z#EVT-01J...`) | Chronological ordering |
| **GSI: `ActorIndex`** | PK: `performedBy` (`S`), SK: `timestampEventId` (`S`) | Audit trail per staff member |

**Attributes:** `entityKey`, `timestampEventId`, `eventId`, `entityType`, `entityId`, `action`, `performedBy` (Cognito `sub` or `ANONYMOUS_DONOR`), `timestamp`, `previousStatus`, `newStatus`, `details`.

---

### 2.9 `Notifications`
In-app notifications for volunteers, admins, and NGOs.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `recipientUserId` (`S`) | Fetch notifications for a user (dedup locks live in a separate `DEDUP#<userId>` partition so they never crowd paginated user listings) |
| **SK** | `sk` (`S`, `createdAt#notificationId`) | Reverse-chronological listing |

**Attributes:** `recipientUserId`, `sk`, `notificationId`, `recipientRole`, `eventType`, `title`, `message`, `relatedEntityType`, `relatedEntityId`, `deduplicationKey`, `isRead` (`BOOL`), `readAt`, `createdAt`, `ttl` (`N`, 90 days).

---

### 2.10 `IdempotencyKeys`
Prevents duplicate mutations on retried API requests.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `idempotencyKey` (`S`) | Client-provided UUIDv4 scoped by route |

**Attributes:** `idempotencyKey`, `operation`, `statusCode`, `responseBody`, `createdAt`, `ttl` (`N`, 24 hours).

---

## 3. Atomic Transaction Blueprints

All multi-entity mutations run via `commitMutation` (`TransactWriteItems`) using the row-per-status `Inventory` schema (`PK = locationId`, `SK = category#status`).

### 3.1 NGO Request Approval (Atomic Stock Reservation)
Executed in a single `TransactWriteItems` call:
1. **Put** `IdempotencyKeys` with `ConditionExpression: attribute_not_exists(idempotencyKey) OR #ttl <= :now` (scoped by actor, operation, and request fingerprint).
2. **For each approved `(locationId, category, quantity)` allocation:**
   - **Update** `Inventory` (`PK = locationId`, `SK = category#AVAILABLE`): `ADD quantity -:qty, version :one` with `ConditionExpression: attribute_exists(PK) AND quantity >= :qty`.
   - **Update** `Inventory` (`PK = locationId`, `SK = category#RESERVED`): `ADD quantity :qty, version :one` (creating the row if needed).
3. **Put** `NgoRequests` (`status = APPROVED | PARTIALLY_APPROVED`, `approvedItems`, `reservedAllocations`, `approvedBy`, `approvedAt`) with `ConditionExpression: #status = :pending`.
4. **Put** `AuditLogs` record (durable EventBridge outbox).

> If two admins/requests race for the last 10 jeans (requesting 7 and 6), the second transaction fails cleanly with `TransactionCanceledException` (`ConditionalCheckFailed`) and returns `409 Conflict`—stock can never go negative.

### 3.2 Delivery Receipt Confirmation & Discrepancy (Single-Deduction Guarantee)
Executed in a single `TransactWriteItems` call:
1. **Put** `IdempotencyKeys` with `ConditionExpression: attribute_not_exists(idempotencyKey) OR #ttl <= :now`.
2. **For each reserved allocation:**
   - **Update** `Inventory` (`SK = category#IN_TRANSIT`): `ADD quantity -:total` with `ConditionExpression: attribute_exists(PK) AND quantity >= :total`.
   - **Update** `Inventory` (`SK = category#DELIVERED`): `ADD quantity :received` (and `SK = category#MISSING`: `ADD quantity :missing` if short).
3. **Put** `Deliveries` (`status = DELIVERED | DISCREPANCY`, `confirmedAt`, optional `discrepancy`) with `ConditionExpression: #status = :inTransit AND ngoId = :ngoId`.
4. **Update** `NgoRequests` (`SET #status = :completed`) with `ConditionExpression: deliveryId = :deliveryId`.
5. **Put** `AuditLogs` record.

### 3.3 Batch Verification (Verified-Only Inventory Commit)
Executed in a single `TransactWriteItems` call:
1. **Put** `IdempotencyKeys` with `ConditionExpression: attribute_not_exists(idempotencyKey) OR #ttl <= :now`.
2. **For each verified usable category at `batch.locationId`**, **Update** `Inventory` (`PK = batch.locationId`, `SK = category#AVAILABLE`): `ADD quantity :usableQty, version :one`.
3. **Put** `CollectionBatches` (`status = VERIFIED | PARTIALLY_VERIFIED`, `verification`) with `ConditionExpression: #status = :collected`.
4. **Update** each linked `Donations` item (`status = VERIFIED | PARTIALLY_VERIFIED | REJECTED`, `verifiedItems`, `verifiedAt`, `verificationNote`) with `ConditionExpression: collectionBatchId = :batch AND #status = :collected`.
5. **Put** `AuditLogs` record capturing declared vs. verified vs. rejected discrepancies.
