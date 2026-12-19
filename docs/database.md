# Database schema — Blanket Run (Amazon DynamoDB)

Reference [context](context.md), [architecture](architecture.md) and [API contract](api.md). The key, index and TTL definitions below match [table-schemas.json](../infrastructure/table-schemas.json), which is used by CDK and the DynamoDB Local tests.

## 1. Deployment and design

All eleven `daanloop-staging-*` tables were verified active in AWS Mumbai (`ap-south-1`) on 19 December 2026. `DaanloopStagingDatabase` creates on-demand tables with retention on removal. `RegistrationRequests` was added to the original ten tables by a reviewed, additive CDK update.

Donor records contain no account identity or personal contact fields. Registration requests contain the applicant's contact details and affiliation in a separate table. Cognito stores staff and NGO identities and passwords. Local development stores demo accounts with salted password hashes in SQLite and uses a private local pepper. DynamoDB remains authoritative for cloud operations. Never store plaintext credentials, raw tracking tokens, Cognito JWTs or AWS keys in tables or audit metadata.

## 2. Table and key summary

All partition, sort and GSI key attributes below are strings (`S`). TTL fields, when present, are numeric Unix epoch seconds. Other fields are documented in the entity sections. DynamoDB does not require fixed column declarations beyond keys/index attributes. Physical table names in staging are the names below prefixed by `daanloop-staging-`.

| Table | Partition key | Sort key | Global secondary indexes (PK / SK) | TTL attribute | Lambda environment variable |
| --- | --- | --- | --- | --- | --- |
| `Locations` | `locationId` | — | `QrReferenceIndex`: `qrReference` | — | `LOCATIONS_TABLE` |
| `Donations` | `donationId` | — | `LocationStatusIndex`: `locationId` / `statusSubmittedAt`; `BatchIndex`: `collectionBatchId` / `donationId` | `ttl` | `DONATIONS_TABLE` |
| `TrackingTokens` | `tokenHash` | — | — | `expiresAt` | `TRACKING_TOKENS_TABLE` |
| `IdempotencyKeys` | `idempotencyKey` | — | — | `ttl` | `IDEMPOTENCY_KEYS_TABLE` |
| `CollectionBatches` | `batchId` | — | `VolunteerBatchIndex`: `assignedVolunteerId` / `createdAt`; `LocationBatchIndex`: `locationId` / `createdAt` | — | `COLLECTION_BATCHES_TABLE` |
| `Inventory` | `PK` | `SK` | `GSI1`: `GSI1PK` / `GSI1SK` | — | `INVENTORY_TABLE_NAME` |
| `NgoRequests` | `requestId` | — | `NgoIndex`: `ngoId` / `requestedAt`; `StatusIndex`: `status` / `requestedAt` | — | `NGO_REQUESTS_TABLE` |
| `Deliveries` | `deliveryId` | — | `VolunteerDeliveryIndex`: `assignedVolunteerId` / `createdAt`; `NgoDeliveryIndex`: `ngoId` / `createdAt` | — | `DELIVERIES_TABLE` |
| `Notifications` | `recipientUserId` | `sk` | — | `ttl` | `NOTIFICATIONS_TABLE` |
| `RegistrationRequests` | `requestId` | — | — | — | `REGISTRATION_REQUESTS_TABLE` |
| `AuditLogs` | `entityKey` | `timestampEventId` | `ActorIndex`: `performedBy` / `timestampEventId` | — | `AUDIT_LOGS_TABLE` |

## 3. Entity definitions

### 3.1 Locations

The three seeded locations are `LOC-01` Girls' Hostel, `LOC-02` Boys' Hostel and `LOC-03` Residential Area.

- `locationId` (PK), `locationName`, `qrReference`, `active` (boolean), optional `storageNote`, creation/update timestamps when present.
- `QrReferenceIndex` resolves a scanned opaque token. The location is read again to validate the current reference and active state. Admin QR rotation and active state updates are audited. Historical donation location binding persists.

### 3.2 Donations

- `donationId` (PK), `locationId`, `locationName`, `declaredItems` (array of `{category, quantity}`), `status`, `createdAt`.
- `ttl` (two hours on DRAFT), `draftSecretHash` (SHA-256), `uploadKey`, `uploadContentType`, `uploadContentLength` while uploading, `submissionSecretHash` for retry authorization after submit.
- `photoKey` (sanitized private JPEG key), `submittedAt`, `statusSubmittedAt` (`STATUS#timestamp`), `collectionBatchId`, optional `verifiedItems` (category, usableQuantity, rejectedQuantity, reason), `verifiedAt`, `verificationNote`.
- States: `DRAFT`, `PENDING_COLLECTION`, `COLLECTED`, `VERIFIED`, `PARTIALLY_VERIFIED`, `REJECTED`, `COMPLETED`. The submission transaction removes draft TTL and upload metadata, records the keyed tracking hash in its separate table and changes status. The batch index locates donations in a collection. Pending location queries exclude already claimed donations.

### 3.3 TrackingTokens (isolated)

- `tokenHash` (PK, HMAC-SHA256 of the private token using the Secrets Manager pepper), `donationId`, `createdAt`, optional `expiresAt`.
- Only donor submission can put the mapping and donor tracking can get it. Other Lambda roles, including administrator handlers, have no access to this table or the pepper secret. No raw token is stored. TTL is configured for optional expiration; the current submission flow does not populate an expiration by default.

### 3.4 IdempotencyKeys

- `idempotencyKey` (PK, scoped by operation/actor or donation), `operation`, `statusCode`, `responseBody`, `createdAt`, `ttl` (24 hours), and operation-specific input signature where applicable.
- Repeated state-changing requests with the same logical key cannot duplicate stock mutations. Payload conflicts or invalid state transitions are rejected. Donation submission idempotency records omit the private tracking token and cannot reissue it.

### 3.5 CollectionBatches

- `batchId` (PK), `locationId`, `donationIds` (unique list), optional `assignedVolunteerId`, `status`, `createdAt`, `updatedAt`, and `verification` with per-category totals, per-donation inspections, volunteer ID and verification timestamp.
- States: `CREATED`, `ASSIGNED`, `COLLECTED`, `VERIFIED`, `PARTIALLY_VERIFIED`, `CANCELLED`. Volunteer/location indexes query assigned work and history. An uncollected cancellation releases donation claims atomically. Verification creates usable inventory at the collection location.

### 3.6 Inventory

The physical stock model uses individual records for each location/category/state. Stored quantities are not a collection of counter columns in one item.

```json
{
  "PK": "LOC-01",
  "SK": "blankets#AVAILABLE",
  "GSI1PK": "AVAILABLE",
  "GSI1SK": "blankets#LOC-01",
  "locationId": "LOC-01",
  "category": "blankets",
  "status": "AVAILABLE",
  "quantity": 4,
  "version": 1,
  "updatedAt": "2026-12-19T13:00:00Z"
}
```

States are `AVAILABLE`, `RESERVED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, and `MISSING`. Category and location summaries aggregate these rows for the UI. Every negative stock delta requires sufficient current quantity. Positive deltas add to the matching record and increment its version. `GSI1` provides status/category/location access. Verified quantities and authorized adjustments are credited to `AVAILABLE`. Movements preserve the total across states and never allow a negative row.

### 3.7 NgoRequests

- `requestId` (PK), `ngoId` (Cognito sub), `requestedItems`, optional `approvedItems`, `reservedAllocations` (locationId, category, quantity), `urgent`, `notes`, `status`, `requestedAt`, optional `approvedAt`, `approvedBy`, `rejectionReason`, `rejectedAt`, `rejectedBy`, `cancelledAt`, `deliveryId`.
- States: `PENDING`, `APPROVED`, `PARTIALLY_APPROVED`, `REJECTED`, `CANCELLED`, `COMPLETED`. `NgoIndex` supports own request history and `StatusIndex` supports status queries. Approval atomically reserves explicit location allocations. Delivery creation records the associated `deliveryId` to prevent duplicate deliveries. Eligible cancellation before delivery creation releases reservations.

### 3.8 Deliveries

- `deliveryId` (PK), `requestId`, `ngoId`, optional `assignedVolunteerId`, `status`, `approvedItems`, `reservedAllocations`, `createdAt`, `updatedAt`, optional `assignedAt`, `pickedUpAt`, `dispatchedAt`, `confirmedAt`, `discrepancy` (reason, expected/received/missing quantities by allocation, reporter and timestamp).
- States: `PENDING_ASSIGNMENT`, `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `DISCREPANCY`. Indexes use assigned volunteer and NGO identity. Pickup, dispatch, receipt and discrepancy changes move stock in the same transaction as delivery state and audit. Missing items are explicitly recorded as `MISSING` inventory.

### 3.9 Notifications

- `recipientUserId` (PK, Cognito sub), `sk` (`createdAt#notificationId`), `notificationId`, `recipientRole`, `eventType`, `title`, `message`, `relatedEntityType`, `relatedEntityId`, `deduplicationKey`, `isRead`, `createdAt`, optional `readAt`, `ttl`.
- Event processing creates user-specific notifications using a deterministic deduplication key and conditional writes. The authenticated recipient may list/mark their own notifications only. The notification repository sets a 90-day TTL.

### 3.10 RegistrationRequests

Public volunteer or NGO applications. This table was added during the registration rollout. It is separate from stock requests in `NgoRequests` and separate from Cognito identities.

```json
{
  "requestId": "<sha256-of-normalized-email>",
  "role": "VOLUNTEER",
  "name": "Example Applicant",
  "email": "applicant@example.test",
  "affiliation": "Campus department",
  "message": "I would like to help.",
  "status": "PENDING",
  "requestedAt": "2026-12-19T14:00:00Z"
}
```

| Attribute | Type | Meaning |
| --- | --- | --- |
| `requestId` | S, PK | SHA-256 digest of normalized lowercase email; makes repeated submissions idempotent |
| `role` | S | `VOLUNTEER` or `NGO` only |
| `name` | S | Applicant/contact name |
| `email` | S | Normalized applicant email |
| `affiliation` | S | Campus or NGO organization name |
| `message` | S | Optional applicant message, stored as empty string when omitted |
| `status` | S | `PENDING`, `APPROVING`, `APPROVED`, `REJECTED` |
| `requestedAt` | S | Creation time |
| `reviewedAt` | optional S | Latest claim/review time |
| `reviewedBy` | optional S | Reviewing admin Cognito sub |
| `accountId` | optional S | Provisioned Cognito sub on approval |

There is no TTL or secondary index configured for this table. Admin review scans the table and sorts by newest request. Public submit can only put a new record if the key does not exist, and returns the same accepted response for duplicates. ADMIN is enforced on application list, approval and rejection. The approved password is sent to Cognito by the backend; a password is never a `RegistrationRequests` attribute. Audit data stores the hashed request ID and admin actor, without the initial password.

Approval uses `PENDING → APPROVING` as a conditional claim, calls Cognito directory provisioning, then writes the final status and audit row in a transaction. If a claim is stuck after an interruption, approval may be retried after two minutes. The retry checks for an existing active account with the correct role/email and finalizes the review, or provisions the account if needed. Rejection is a conditional `PENDING → REJECTED` transaction. Completed approvals and rejections are idempotent. A rejected application cannot overwrite its existing record through public resubmission.

### 3.11 AuditLogs

- `entityKey` (PK, e.g. `DONATION#<id>`), `timestampEventId` (SK, timestamp#auditId), `auditId`, `entityType`, `entityId`, `actorId`, `actorRole`, `performedBy` (actor index), `action`, `timestamp`, optional `metadata`.
- Optional outbox fields `eventPending`, `eventRetryCount`, `eventPublishedAt`, `eventFailedAt` track supported domain event publishing. The five-minute retry consumer scans pending event rows, retries with bounded attempts and updates delivery state. Entity/actor indexes support audits. Registration reviews use `REGISTRATION_REQUEST` with `REGISTRATION_APPROVED` or `REGISTRATION_REJECTED` actions.

## 4. Transaction and privacy invariants

| Mutation | Atomic operation |
| --- | --- |
| Donation submission | Conditional draft update, sanitized S3 key, tracking-token hash insert, idempotency record and audit row. S3 sanitization precedes the transaction |
| Batch creation / cancellation | Conditional claim/release of pending donation records, batch state and audit record |
| Batch verification | Conditional batch/donation transitions, positive `AVAILABLE` deltas for usable items, idempotency record and audit |
| NGO approval | Negative `AVAILABLE` deltas guarded by current quantity, positive `RESERVED` deltas by allocation, conditional request status, idempotency and audit |
| Eligible cancellation | Return reserved quantity to available stock, conditionally update request and audit |
| Delivery creation | Create delivery record and conditionally attach a deliveryId to the approved request |
| Pickup / dispatch | Conditional delivery state and paired stock rows (`RESERVED → PICKED_UP → IN_TRANSIT`) with audit |
| Receipt / discrepancy | Deduct allocated in-transit stock, credit `DELIVERED` and `MISSING`, update delivery/request states, idempotency and audit |
| Registration review | Conditional approval claim, external Cognito provisioning, transactional final application state and audit with retry recovery; rejection is one conditional DDB transaction |

All inventory rows stay nonnegative, moves conserve verified stock across statuses subject to audited adjustments, and donor tokens never appear in staff-facing responses. Transactions and operation-specific idempotency are implemented in the backend repositories, `backend/src/shared/transactions.ts` and the domain services. Conditional failures return conflicts, protecting against concurrent approval, stale state and retries.

## 5. Team database operations

- Update the authoritative [table manifest](../infrastructure/table-schemas.json), related TypeScript types, handler permission definitions and tests before deploying schema changes. Use `node infrastructure/staging.mjs database <profile> --plan` to inspect the change, apply it, then deploy updated backend code. Check the CloudFormation status and DynamoDB active state. All existing tables are retained under regular updates.
- DynamoDB Local tests create and clean isolated localhost tables based on the manifest. Local application workflow uses SQLite at `backend/.local-data/blanket-run.sqlite`, including its own registration requests and staff account records. Set a separate `DAANLOOP_LOCAL_DB` for independent testing. Neither local database nor its secrets belong in Git.
- Verify the effective environment from CloudFormation outputs. Do not copy AWS credentials, pool passwords or the tracking pepper into `.env` or shared docs. Read the [runbook](../setup.md) for region selection, credentials and deployment commands.
