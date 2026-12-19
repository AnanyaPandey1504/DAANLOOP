# Database Design — Blanket Run (Amazon DynamoDB)

> Reference context: [context.md](context.md) | [architecture.md](architecture.md)

---

The authoritative key and index definitions for the implementation are in [table-schemas.json](../infrastructure/table-schemas.json). The DynamoDB Local integration test creates tables from this manifest.

## 1. Design Strategy

Blanket Run uses **dedicated domain tables in Amazon DynamoDB** (On-Demand billing for campus traffic elasticity) with **strict IAM isolation**—most importantly separating `TrackingTokens` from all staff/NGO-accessible tables so a code bug in a volunteer, admin, or NGO Lambda can never read token hashes.

- **Zero PII:** No `donorName`, `donorEmail`, `donorPhone`, or `donorUserId` attributes exist in any table.
- **Transactional Integrity:** Multi-entity mutations (e.g., reservation, verification, delivery confirmation) use `TransactWriteItems` with conditional expressions.
- **Automatic Cleanup:** DynamoDB TTL is enabled on `Donations` (for abandoned `DRAFT`s), `IdempotencyKeys`, and optional token expiration.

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

**Attributes:** `batchId`, `locationId`, `donationIds` (`L`), `assignedVolunteerId`, `status` (`CREATED` | `ASSIGNED` | `COLLECTED` | `VERIFIED` | `PARTIALLY_VERIFIED` | `CANCELLED`), `verification`, `createdAt`, `updatedAt`. Cancellation is permitted only before collection and atomically releases all linked pending donations while preserving the batch history and audit record.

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

**Attributes:** `deliveryId`, `requestId`, `ngoId`, `volunteerId`, `items`, `status` (`ASSIGNED` | `PICKED_UP` | `IN_TRANSIT` | `DELIVERED` | `DISCREPANCY`), `dispatchTime`, `deliveryTime`, `confirmation`, `discrepancyNotes`, `createdAt`.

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
| **PK** | `recipientUserId` (`S`) | Fetch notifications for user or role |
| **SK** | `sk` (`S`, createdAt#notificationId) | Reverse-chronological listing |

**Attributes:** `recipientKey`, `createdAtId`, `notificationId`, `type`, `payload`, `read` (`BOOL`), `createdAt`, `ttl` (`N`, e.g. 90 days).

---

### 2.10 `IdempotencyKeys`
Prevents duplicate mutations on retried API requests.

| Key / Index | Attribute(s) | Purpose |
| :--- | :--- | :--- |
| **PK** | `idempotencyKey` (`S`) | Client-provided UUIDv4 scoped by route |

**Attributes:** `idempotencyKey`, `operation`, `statusCode`, `responseBody`, `createdAt`, `ttl` (`N`, 24 hours).

---

## 3. Atomic Transaction Blueprints

### 3.1 NGO Request Approval (Atomic Stock Reservation)
Executed in a single `TransactWriteItems` call:
1. **Put** `IdempotencyKeys` with `ConditionExpression: attribute_not_exists(idempotencyKey)`.
2. **For each approved category**, **Update** `Inventory`:
   - `SET availableQuantity = availableQuantity - :qty, reservedQuantity = reservedQuantity + :qty, version = version + :one, updatedAt = :now`
   - `ConditionExpression: availableQuantity >= :qty`
3. **Update** `NgoRequests`:
   - `SET #status = :approvedStatus, approvedItems = :approved, reservedItems = :approved, approvedAt = :now`
   - `ConditionExpression: #status = :pending`
4. **Put** `AuditLogs` record.

> If two admins/requests race for the last 10 jeans (requesting 7 and 6), the second transaction fails cleanly with `TransactionCanceledException` (`ConditionalCheckFailed`) and returns `409 Conflict`—`availableQuantity` can never go negative.

### 3.2 Delivery Receipt Confirmation (Single-Deduction Guarantee)
Executed in a single `TransactWriteItems` call:
1. **Put** `IdempotencyKeys` with `ConditionExpression: attribute_not_exists(idempotencyKey)`.
2. **For each delivered category**, **Update** `Inventory`:
   - `SET inTransitQuantity = inTransitQuantity - :qty, deliveredQuantity = deliveredQuantity + :qty, version = version + :one, updatedAt = :now`
   - `ConditionExpression: inTransitQuantity >= :qty`
3. **Update** `Deliveries`:
   - `SET #status = :delivered, deliveryTime = :now, confirmation = :conf`
   - `ConditionExpression: #status = :inTransit`
4. **Update** `NgoRequests`:
   - `SET #status = :completed`
5. **Put** `AuditLogs` record.

### 3.3 Batch Verification (Verified-Only Inventory Commit)
Executed in a single `TransactWriteItems` call (or chunked with idempotency guard if batch > 20 donations):
1. **Put** `IdempotencyKeys` with `ConditionExpression: attribute_not_exists(idempotencyKey)`.
2. **For each verified usable category**, **Update** `Inventory`:
   - `SET verifiedQuantity = if_not_exists(verifiedQuantity, :zero) + :qty, availableQuantity = if_not_exists(availableQuantity, :zero) + :qty, version = if_not_exists(version, :zero) + :one, updatedAt = :now`
3. **Update** `CollectionBatches` (`ConditionExpression: #status = :collected` → `VERIFIED`).
4. **Put** `AuditLogs` record capturing declared vs. verified vs. rejected discrepancies.
