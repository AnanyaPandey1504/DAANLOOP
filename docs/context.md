# Blanket Run — Product & Engineering Context

> **Subtitle:** Anonymous Campus Clothing Donation & Distribution Platform  
> **Repository:** `DAANLOOP` (`frontend/`, `backend/`, `infrastructure/`, `docs/`)

---

## 1. Executive Summary

**Blanket Run** is a campus-based clothing donation and distribution platform connecting **anonymous donors**, **volunteers**, **administrators**, and **NGOs** across three fixed campus drop points.

Donors scan a location-specific QR code, declare clothing categories and quantities, capture a mandatory photograph, and submit without creating an account or sharing personal information. In return, they receive a public **Donation ID** and a private, non-identifying **Tracking Token**.

Volunteers batch-collect donations by drop location, physically inspect and verify usable items, and commit only verified usable stock to live inventory. NGOs request from verified available inventory, admins approve/allocate stock with atomic concurrency controls, and volunteers execute tracked deliveries confirmed by NGOs.

**Core Principle:** Unverified donor declarations never enter available inventory, and donor anonymity is strictly preserved end-to-end.

---

## 2. Core Objectives & Non-Negotiables

- **Zero-PII Donor Experience:** No accounts, names, emails, phone numbers, or persistent device fingerprinting for donors.
- **Physical Drop-Point Binding:** Donations are tied to one of three fixed campus locations via QR code (never free-text or manual dropdown).
- **Mandatory Photographic Evidence:** Submissions cannot be finalized until a valid image is uploaded to private S3 storage.
- **Strict Inventory Integrity:** Only physically verified, usable clothing enters `AVAILABLE` inventory; discrepancies between declared and verified counts are audited.
- **Grouped Volunteer Operations:** Pending donations are aggregated by location and category for batch collection and bulk verification.
- **Concurrency-Safe Allocation:** Atomic DynamoDB transactions prevent double-reservation or double-deduction under concurrent NGO requests or retried API calls.
- **End-to-End Auditability:** Every state change and staff action is logged in an immutable audit timeline without ever recording donor identity.

---

## 3. User Roles & Access Boundaries

| Role | Auth Method | Core Capabilities | Strict Restrictions |
| :--- | :--- | :--- | :--- |
| **Anonymous Donor** | None (public QR + private tracking token) | Submit donation with mandatory photo, receive Donation ID + secret token, check own donation status via token | Cannot view other donations, inventory, or internal notes |
| **Volunteer** | Amazon Cognito (`VOLUNTEER` group) | View pending queue by location & photos, create/accept collection batches, confirm collection & physical verification, execute assigned NGO deliveries | Cannot view donor tracking tokens/hashes; cannot approve NGO requests or manage users |
| **Administrator** | Amazon Cognito (`ADMIN` group) | Full operational oversight, manage volunteers/NGOs/locations/QR codes, approve/partially approve/reject NGO requests, release reservations, assign tasks, view audit logs & analytics | Cannot access raw donor tracking tokens or token hashes |
| **NGO** | Amazon Cognito (`NGO` group, admin-approved) | Browse verified `AVAILABLE` inventory, submit/cancel requests, track deliveries, confirm receipt & report discrepancies | Cannot see unverified stock, donor tracking tokens, or private donation photos |

---

## 4. Fixed Campus Drop Locations

| Location ID | Location Name | QR Behavior |
| :--- | :--- | :--- |
| `LOC-01` | Girls' Hostel | Encodes opaque `qrReference` mapped server-side to `LOC-01` |
| `LOC-02` | Boys' Hostel | Encodes opaque `qrReference` mapped server-side to `LOC-02` |
| `LOC-03` | Residential Area | Encodes opaque `qrReference` mapped server-side to `LOC-03` |

- Scanning opens the donor flow with the location pre-bound and locked.
- Using an opaque `qrReference` (separate from `locationId`) allows admins to rotate a QR code if abused without breaking historical location analytics.
- **Security Note:** QR codes identify the intended drop point, not cryptographic proof of physical presence. Physical verification by volunteers is the trust boundary.

---

## 5. End-to-End Workflows

### Phase A: Anonymous Donation Submission
1. Donor scans location QR code → frontend resolves `qrReference` via API and locks the location.
2. Donor selects clothing categories and adjusts quantities (`+`/`-`).
3. Frontend creates a `DRAFT` donation (`POST /v1/donations`) and requests a short-lived presigned S3 upload URL (`POST /v1/donations/{id}/photo-upload`).
4. Donor captures a fresh photo → frontend uploads directly to private S3 (enforcing MIME type and max file size).
5. Donor submits (`POST /v1/donations/{id}/submit` with an `Idempotency-Key`).
6. Backend reads the staged S3 object, validates file magic bytes and dimensions, strips EXIF/GPS metadata synchronously via Sharp, writes the sanitized JPEG to `donations/`, transitions status to `PENDING_COLLECTION`, generates a cryptographically random tracking token, stores only its keyed HMAC-SHA256 hash, and returns `{ donationId, trackingToken }` **once**.
7. EventBridge emits `DONATION_SUBMITTED` → notifies volunteers.

### Phase B: Grouped Volunteer Collection
1. Volunteer logs in and views pending donations grouped by location and aggregated by category (with counts, pending age, and photos).
2. Volunteer creates or accepts a **Collection Batch** for a location (`POST /v1/collection-batches`, `POST /v1/collection-batches/{id}/assign`).
3. Volunteer visits the drop point, collects items, and confirms physical pickup (`POST /v1/collection-batches/{id}/collect`).
4. Donations in the batch transition to `COLLECTED`.

### Phase C: Physical Verification & Inventory Commit
1. Volunteer inspects collected items, records actual usable quantities and rejected/damaged quantities (`POST /v1/collection-batches/{id}/verify` with `Idempotency-Key`).
2. System compares declared vs. verified counts and logs discrepancies for auditing.
3. Only **usable verified quantities** are atomically added to `AVAILABLE` stock in `Inventory` for that collection location.
4. **Bulk Attribution Rule:** When multiple anonymous donations are combined in a batch and per-donation attribution is impossible, verified counts are recorded at the **batch level** rather than fabricated per donor; linked donations transition to `VERIFIED` / `COMPLETED` (or `PARTIALLY_VERIFIED` / `REJECTED` if discrepancies exist).

### Phase D: NGO Request & Atomic Reservation
1. NGO browses verified `AVAILABLE` inventory and submits a request (`POST /v1/ngos/requests`, optionally marked `urgent`).
2. Admin reviews stock and approves, partially approves, or rejects (`POST /v1/admin/requests/{id}/approve` or `/reject`).
3. On approval, a DynamoDB `TransactWriteItems` operation conditionally checks `AVAILABLE` quantity >= approved quantity per location, decrements `AVAILABLE`, increments `RESERVED`, updates request status, and writes an audit record.
4. Admin creates a delivery task (`POST /v1/admin/deliveries`) and assigns a volunteer (`POST /v1/admin/deliveries/{id}/assign`).
5. **Dynamic Reallocation:** If an NGO cancels before delivery creation (`POST /v1/ngos/requests/{id}/cancel`), reserved stock is atomically returned to `AVAILABLE`.

### Phase E: Delivery & Receipt Confirmation
1. Assigned volunteer picks up reserved stock (`POST /v1/volunteers/deliveries/{id}/pickup` → `PICKED_UP`) and marks dispatch (`POST /v1/volunteers/deliveries/{id}/dispatch` → `IN_TRANSIT`).
2. NGO confirms receipt (`POST /v1/ngos/deliveries/{id}/confirm` with `Idempotency-Key`) or flags a discrepancy (`POST /v1/ngos/deliveries/{id}/discrepancy` with `Idempotency-Key`).
3. On confirmation, a single atomic transaction moves quantities from `IN_TRANSIT` → `DELIVERED` (and `MISSING` if short), marks delivery `DELIVERED` or `DISCREPANCY`, marks the parent NGO request `COMPLETED`, and logs the audit event.

---

## 6. State Lifecycles & Invariants

### Donation Lifecycle
`DRAFT` *(TTL auto-cleaned if abandoned)* → `SUBMITTED` / `PENDING_COLLECTION` → `COLLECTED` → `VERIFIED` | `PARTIALLY_VERIFIED` | `REJECTED` → `COMPLETED`

### Inventory Quantity States (Per Category)
Every category maintains the invariant:
```text
verifiedQuantity = availableQuantity + reservedQuantity + pickedUpQuantity + inTransitQuantity + deliveredQuantity + missingQuantity (+ audited adjustments)
```
All quantity fields must remain `>= 0` at all times via DynamoDB condition expressions.

### Controlled Clothing Categories (Initial Taxonomy)
Validated centrally via Zod (shared across frontend and backend):
`shirts`, `jeans`, `trousers`, `sweaters`, `jackets`, `blankets`, `shawls`, `kids_wear`, `thermals`, `socks`, `other` *(extensible via config)*.

---

## 7. Target Architecture (AWS Serverless)

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript on **AWS Amplify** | Donor QR flow, Volunteer, Admin, and NGO dashboards |
| **Auth** | **Amazon Cognito** | Staff/NGO authentication, JWT issuance, RBAC groups (`ADMIN`, `VOLUNTEER`, `NGO`) |
| **API** | **Amazon API Gateway (REST)** | `/v1` routing, Cognito authorizer for staff routes, throttling/WAF for anonymous routes |
| **Compute** | **AWS Lambda (Node.js + TypeScript)** | Domain logic, presigned URLs, transactions, token hashing, event publishing |
| **Validation** | **Zod** | Request/response schemas, category & quantity bounds, state transition guards |
| **Database** | **Amazon DynamoDB** | Core entities, conditional writes, `TransactWriteItems`, TTL for drafts & idempotency keys |
| **Storage** | **Amazon S3 (Private)** | Donor photos & optional delivery evidence; short-lived presigned upload/read URLs; EXIF stripping |
| **Events** | **Amazon EventBridge** | Decoupled domain events (`DONATION_SUBMITTED`, `INVENTORY_VERIFIED`, `NGO_REQUEST_APPROVED`, `DELIVERY_CONFIRMED`, etc.) feeding notifications & analytics |

---

## 8. Data Model (DynamoDB Entities)

1. **`Locations`**: `locationId` (PK), `locationName`, `qrReference` (`QrReferenceIndex` GSI), `active`, `storageNote`, `createdAt`, `updatedAt`
2. **`Donations`**: `donationId` (PK), `locationId` (`LocationStatusIndex` GSI with `statusSubmittedAt`), `collectionBatchId` (`BatchIndex` GSI with `donationId`), `declaredItems`, `photoKey`, `status`, `submittedAt`, `verifiedItems`, `verifiedAt`, `ttl` *(for `DRAFT` cleanup)*
3. **`TrackingTokens`**: `tokenHash` (PK — HMAC-SHA256 with server pepper), `donationId`, `createdAt`, `expiresAt` *(TTL; isolated IAM policy — never readable by staff/NGO endpoints)*
4. **`CollectionBatches`**: `batchId` (PK), `locationId` (`LocationBatchIndex` GSI), `donationIds`, `assignedVolunteerId` (`VolunteerBatchIndex` GSI), `status`, `collectedAt`, `verification`, `createdAt`
5. **`Inventory`**: `PK = locationId`, `SK = category#status`, `GSI1` (`GSI1PK = status`, `GSI1SK = category#locationId`), `quantity`, `version`, `updatedAt` *(statuses: `AVAILABLE`, `RESERVED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `MISSING`)*
6. **`NgoRequests`**: `requestId` (PK), `ngoId` (`NgoIndex` GSI), `status` (`StatusIndex` GSI), `requestedItems`, `approvedItems`, `reservedAllocations`, `urgent`, `requestedAt`, `approvedAt`, `rejectionReason`
7. **`Deliveries`**: `deliveryId` (PK), `requestId`, `ngoId` (`NgoDeliveryIndex` GSI), `assignedVolunteerId` (`VolunteerDeliveryIndex` GSI), `approvedItems`, `reservedAllocations`, `status`, `assignedAt`, `pickedUpAt`, `dispatchedAt`, `confirmedAt`, `discrepancy`
8. **`AuditLogs`**: `entityKey` (PK), `timestampEventId` (SK), `performedBy` (`ActorIndex` GSI — Cognito `sub` or `ANONYMOUS_DONOR`), `eventId`, `entityType`, `entityId`, `action`, `timestamp`, `previousStatus`, `newStatus`, `details`
9. **`Notifications`**: `recipientUserId` (PK; dedup locks stored in `DEDUP#<userId>` partition), `sk` (`createdAt#notificationId`), `notificationId`, `recipientRole`, `eventType`, `title`, `message`, `isRead`, `readAt`, `createdAt`, `ttl` *(90-day TTL)*
10. **`IdempotencyKeys`**: `idempotencyKey` (PK), `operation`, `statusCode`, `responseBody`, `createdAt`, `ttl` *(24-hour TTL)*

---

## 9. API Surface (`/v1`)

### General
- `GET /v1/health` — API health & version

### Anonymous Donor (Public, Rate-Limited)
- `GET /v1/locations` — Active drop locations
- `GET /v1/locations/resolve/{qrReference}` — Resolve QR reference to locked location
- `POST /v1/donations` — Create `DRAFT` donation
- `POST /v1/donations/{id}/photo-upload` — Get restricted presigned S3 upload URL
- `POST /v1/donations/{id}/submit` — Finalize submission (`Idempotency-Key`), returns `donationId` + one-time `trackingToken`
- `POST /v1/donations/track` — Check status & sanitized summary using `{ donationId, trackingToken }` in request body (never in URL/query params)

### Volunteer (`VOLUNTEER` or `ADMIN`)
- `GET /v1/volunteers/me` — Profile
- `GET /v1/volunteers/tasks` — Assigned collection & delivery tasks
- `GET /v1/volunteers/pending-donations` — Pending queue (filterable by `locationId`)
- `GET /v1/volunteers/donations/{id}` & `GET /v1/volunteers/donations/{id}/photo` — Donation details + short-lived presigned photo view URL
- `POST /v1/collection-batches` — Create collection batch
- `POST /v1/collection-batches/{id}/assign` — Assign volunteer
- `POST /v1/collection-batches/{id}/collect` — Confirm physical collection
- `POST /v1/collection-batches/{id}/verify` — Submit verified & rejected quantities (`Idempotency-Key`)

### Inventory (Authenticated Staff; Write Restricted to `ADMIN` / Verification Flow)
- `GET /v1/inventory` — Live verified inventory
- `GET /v1/inventory/summary` — Category-wise summary
- `GET /v1/inventory/locations` — Location-wise breakdown
- `PATCH /v1/admin/inventory/{category}` — Audited admin adjustment

### NGO (`NGO`)
- `GET /v1/ngos/me` — NGO profile
- `GET /v1/ngos/inventory` — Available verified stock only
- `POST /v1/ngos/requests` — Submit clothing request
- `GET /v1/ngos/requests` / `GET /v1/ngos/requests/{id}` — List/detail own requests
- `POST /v1/ngos/requests/{id}/cancel` — Cancel eligible request

### Admin (`ADMIN`)
- `GET /v1/admin/dashboard` — Operational overview metrics
- `GET /v1/admin/donations` / `GET /v1/admin/donations/{id}` — All donations
- `GET /v1/admin/volunteers` / `POST /v1/admin/volunteers` / `PATCH /v1/admin/volunteers/{id}` — Manage/invite volunteers
- `GET /v1/admin/ngos` / `POST /v1/admin/ngos` / `PATCH /v1/admin/ngos/{id}` — Manage/approve NGOs
- `PATCH /v1/admin/locations/{id}` / `PATCH /v1/admin/locations/{id}/rotate-qr` — Pause/resume drop points, storage notes, and QR rotation
- `POST /v1/admin/requests/{id}/approve` — Approve or partially approve (`Idempotency-Key`)
- `POST /v1/admin/requests/{id}/reject` — Reject request
- `POST /v1/admin/deliveries` / `POST /v1/admin/deliveries/{id}/assign` — Create & assign delivery task
- `GET /v1/admin/audit` — Audit timeline (filterable by `entityType`, `entityId`, `performedBy`)
- `GET /v1/admin/analytics` — Impact & efficiency analytics

### Delivery (`VOLUNTEER`, `NGO`, `ADMIN` — scoped by role/assignment)
- `GET /v1/volunteers/deliveries` / `GET /v1/ngos/deliveries` / `GET /v1/admin/deliveries` — Authorized delivery records
- `POST /v1/volunteers/deliveries/{id}/pickup` — Volunteer confirms pickup (`RESERVED` → `PICKED_UP`)
- `POST /v1/volunteers/deliveries/{id}/dispatch` — Volunteer marks dispatched (`PICKED_UP` → `IN_TRANSIT`)
- `POST /v1/ngos/deliveries/{id}/confirm` — NGO confirms receipt (`Idempotency-Key`)
- `POST /v1/ngos/deliveries/{id}/discrepancy` — NGO reports delivery discrepancy (`Idempotency-Key`)

### Notifications (Authenticated)
- `GET /v1/notifications` — List user/role notifications
- `POST /v1/notifications/{id}/read` — Mark read

---

## 10. Security & Privacy Controls

1. **Tracking Tokens:** 256-bit CSPRNG token; stored only as HMAC-SHA256 hash; never logged, never placed in URLs, never exposed to volunteers/admins/NGOs.
2. **Photo Privacy:** Private S3 bucket (Block Public Access enabled); presigned upload URLs restrict MIME type (`image/jpeg`, `image/png`, `image/webp`) and size (e.g., max 5 MB); strip EXIF/GPS metadata to prevent accidental donor deanonymization; presigned read URLs scoped strictly to authenticated staff.
3. **Abuse Protection:** API Gateway throttling + WAF rules on anonymous endpoints (`POST /v1/donations*`, `POST /v1/donations/track`) without requiring donor PII.
4. **Concurrency & Idempotency:** DynamoDB `TransactWriteItems` + optimistic locking (`version`) + `Idempotency-Key` header enforcement on submission, verification, approval/reservation, and delivery confirmation.
5. **RBAC Enforcement:** Cognito JWT validation at API Gateway + handler-level role and ownership checks (e.g., an NGO can only view/cancel/confirm its own requests and deliveries).

---

## 11. Scope & Phased Delivery

### MVP (v1 — Must Ship First)
- Three fixed QR-coded campus drop locations (`LOC-01`..`LOC-03`)
- Anonymous donor submission with mandatory photo, Donation ID, and private tracking token
- Volunteer login, pending queue with location filtering, photo review, grouped collection batches, and physical verification
- Live verified inventory with atomic concurrency control
- NGO login, available inventory view, request submission, and admin approval/partial approval
- Delivery task assignment, dispatch, NGO receipt confirmation, and core audit logging

### Phase 2+ (Post-MVP Enhancements)
- Smart collection prioritization & volunteer route optimization
- Automated duplicate photo detection
- Smart NGO-to-inventory matching recommendations
- Emergency request prioritization workflows & automated reservation expiry/reallocation
- Push/email notification channels
- Advanced impact & collection efficiency analytics dashboards

---

## 12. Key Acceptance Criteria (Testing Checklist)

- Scanning each location QR binds the exact location (`LOC-01`/`02`/`03`) and disallows manual override.
- Donation submission fails without a verified S3 photo upload; succeeds with zero PII/registration.
- Valid tracking token returns sanitized status; invalid token returns generic error without leaking existence.
- Bulk verification commits only physically usable quantities to inventory; rejected items are excluded and audited.
- Two concurrent NGO approvals exceeding available stock never over-reserve; one succeeds and the other fails cleanly.
- Retrying submit, verify, approve, or delivery confirm with the same `Idempotency-Key` never duplicates inventory mutations.
- Cancelled reservations return stock to `AVAILABLE`; delivery confirmation deducts `inTransitQuantity` exactly once.
- Tracking tokens/hashes are unreachable by Volunteer, Admin, and NGO roles; unauthorized access to protected routes returns `401`/`403`.
