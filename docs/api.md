# REST API Specification — Blanket Run (`/v1`)

> Reference context: [context.md](context.md) | [architecture.md](architecture.md)

---

## 1. Global Conventions

- **Base Path:** `/v1`
- **Content-Type:** `application/json`
- **Authentication:** `Authorization: Bearer <Cognito_ID_or_Access_JWT>` for all protected endpoints. Anonymous donor endpoints require no auth header.
- **Idempotency:** Required via `Idempotency-Key: <UUIDv4>` header on:
  - `POST /v1/donations/{id}/submit`
  - `PATCH /v1/volunteer/batches/{id}/verify`
  - `PATCH /v1/admin/ngo-requests/{id}/approve`
  - `PATCH /v1/deliveries/{id}/confirm`
- **Validation:** All inputs validated with **Zod**; unknown fields stripped or rejected.

### Controlled Clothing Categories
```text
shirts | jeans | trousers | sweaters | jackets | blankets | shawls | kids_wear | other
```
Quantities must be positive integers (`1 <= quantity <= 500` per category per donation).

### Standard Response Envelopes

**Success:**
```json
{
  "data": { ... },
  "meta": {
    "requestId": "req_01J..."
  }
}
```

**Error:**
```json
{
  "error": {
    "code": "INSUFFICIENT_INVENTORY",
    "message": "Requested quantity exceeds available verified stock for category: jeans",
    "details": { "category": "jeans", "available": 4, "requested": 7 }
  },
  "meta": {
    "requestId": "req_01J..."
  }
}
```

### Standard HTTP Status Codes
- `200 OK` / `201 Created` — Success
- `400 Bad Request` — Zod validation error or invalid state transition
- `401 Unauthorized` — Missing/expired Cognito JWT
- `403 Forbidden` — Role lacks permission or resource ownership check failed
- `404 Not Found` — Resource not found (also used uniformly for invalid tracking tokens)
- `409 Conflict` — Optimistic lock / conditional write failure (e.g., insufficient stock or duplicate submission)
- `429 Too Many Requests` — Rate limit exceeded

---

## 2. General Endpoints

### `GET /v1/health`
- **Auth:** Public
- **Response `200`:** `{ "data": { "status": "ok", "version": "1.0.0" } }`

---

## 3. Anonymous Donor Endpoints (Public, Rate-Limited)

### `GET /v1/locations`
Returns active drop locations.
- **Response `200`:**
```json
{
  "data": [
    { "locationId": "LOC-01", "locationName": "Girls' Hostel", "active": true },
    { "locationId": "LOC-02", "locationName": "Boys' Hostel", "active": true },
    { "locationId": "LOC-03", "locationName": "Residential Area", "active": true }
  ]
}
```

### `GET /v1/locations/resolve/{qrReference}`
Resolves an opaque QR token to a locked campus location.
- **Response `200`:** `{ "data": { "locationId": "LOC-01", "locationName": "Girls' Hostel" } }`
- **Errors:** `404` if `qrReference` is invalid or inactive.

### `POST /v1/donations`
Creates a `DRAFT` donation (TTL: 2 hours).
- **Request:**
```json
{
  "qrReference": "qr_loc01_a8f92c",
  "declaredItems": [
    { "category": "jeans", "quantity": 3 },
    { "category": "shirts", "quantity": 2 }
  ]
}
```
- **Response `201`:**
```json
{
  "data": {
    "donationId": "D-8F31A2C4",
    "locationId": "LOC-01",
    "status": "DRAFT"
  }
}
```

### `POST /v1/donations/{id}/photo-upload`
Generates a short-lived presigned S3 upload URL for a `DRAFT` donation.
- **Request:**
```json
{
  "contentType": "image/jpeg",
  "contentLength": 1482901
}
```
- **Response `200`:**
```json
{
  "data": {
    "uploadUrl": "https://s3...",
    "photoKey": "donations/D-8F31A2C4/photo.jpg",
    "expiresInSeconds": 300
  }
}
```

### `POST /v1/donations/{id}/submit`
Finalizes a `DRAFT` donation after verifying the S3 photo exists.
- **Headers:** `Idempotency-Key` (required)
- **Response `200`:** *(Note: `trackingToken` is returned **once** and never stored in plaintext)*
```json
{
  "data": {
    "donationId": "D-8F31A2C4",
    "status": "PENDING_COLLECTION",
    "trackingToken": "br_live_9xK2...",
    "submittedAt": "2026-12-17T06:30:00Z"
  }
}
```
- **Errors:** `400` if photo was not uploaded to S3; `409` if already submitted.

### `POST /v1/donations/track`
Tracks an anonymous donation using its private token (body-only; never logged).
- **Request:**
```json
{
  "donationId": "D-8F31A2C4",
  "trackingToken": "br_live_9xK2..."
}
```
- **Response `200`:**
```json
{
  "data": {
    "donationId": "D-8F31A2C4",
    "locationName": "Girls' Hostel",
    "status": "VERIFIED",
    "declaredItems": [{ "category": "jeans", "quantity": 3 }],
    "submittedAt": "2026-12-17T06:30:00Z",
    "verifiedAt": "2026-12-17T11:15:00Z",
    "verificationNote": "Verified as part of a grouped location batch"
  }
}
```
- **Errors:** `404` on invalid ID or mismatched token.

---

## 4. Volunteer Endpoints (`VOLUNTEER` | `ADMIN`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/v1/volunteer/me` | Current volunteer profile |
| `GET` | `/v1/volunteer/tasks` | Assigned collection batches & delivery tasks |
| `GET` | `/v1/volunteer/donations/pending?locationId=LOC-01` | Pending donations + category totals aggregated by location |
| `GET` | `/v1/volunteer/donations/{id}` | Donation details + short-lived presigned photo view URL |
| `POST` | `/v1/volunteer/batches` | Create a collection batch for a `locationId` with `donationIds[]` |
| `PATCH` | `/v1/volunteer/batches/{id}/assign` | Assign or claim a collection batch |
| `PATCH` | `/v1/volunteer/batches/{id}/collect` | Confirm physical collection (`COLLECTED`) |
| `PATCH` | `/v1/volunteer/batches/{id}/verify` | Submit verified usable & rejected quantities (`Idempotency-Key` required) |

### Example: `PATCH /v1/volunteer/batches/{id}/verify`
- **Headers:** `Idempotency-Key` (required)
- **Request:**
```json
{
  "verifiedItems": [
    { "category": "jeans", "quantity": 4 },
    { "category": "shirts", "quantity": 4 },
    { "category": "sweaters", "quantity": 2 }
  ],
  "rejectedItems": [
    { "category": "jeans", "quantity": 1, "reason": "torn" },
    { "category": "sweaters", "quantity": 1, "reason": "damaged" }
  ],
  "notes": "Bulk verified at Girls' Hostel drop point"
}
```
- **Behavior:** Atomically updates batch status, marks linked donations `VERIFIED`/`PARTIALLY_VERIFIED`/`COMPLETED`, increments `Inventory.verifiedQuantity` and `Inventory.availableQuantity` by `verifiedItems` only, writes an `AuditLog`, and emits `INVENTORY_VERIFIED`.

---

## 5. Inventory Endpoints

| Method | Endpoint | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/inventory` | `ADMIN`, `VOLUNTEER` | Full inventory breakdown (verified, available, reserved, pickedUp, inTransit, delivered) |
| `GET` | `/v1/inventory/summary` | `ADMIN`, `VOLUNTEER` | Category-wise totals |
| `GET` | `/v1/inventory/locations` | `ADMIN`, `VOLUNTEER` | Location-wise verified contribution stats |
| `PATCH` | `/v1/inventory/{category}` | `ADMIN` | Controlled manual stock adjustment (requires `reason`, recorded in `AuditLogs`) |

---

## 6. NGO Endpoints (`NGO` | `ADMIN`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/v1/ngo/profile` | Current NGO profile |
| `GET` | `/v1/ngo/inventory` | Verified `AVAILABLE` inventory only (hides unverified/internal metrics) |
| `POST` | `/v1/ngo-requests` | Submit clothing request (`requestedItems[]`, optional `urgent: boolean`, `notes`) |
| `GET` | `/v1/ngo-requests` | List own NGO requests (admins see all) |
| `GET` | `/v1/ngo-requests/{id}` | Request detail (ownership-checked) |
| `PATCH` | `/v1/ngo-requests/{id}/cancel` | Cancel pending or pre-dispatch approved request (atomically releases reserved stock if approved) |

---

## 7. Admin Endpoints (`ADMIN`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/v1/admin/dashboard` | Operational KPIs (submissions, pending, verified, available, reserved, deliveries) |
| `GET` | `/v1/admin/donations` | Filterable list of all donations (never returns tracking tokens/hashes) |
| `GET` | `/v1/admin/volunteers` | List volunteers |
| `POST` | `/v1/admin/volunteers` | Create/invite volunteer in Cognito (`VOLUNTEER` group) |
| `GET` | `/v1/admin/ngos` | List NGOs |
| `POST` | `/v1/admin/ngos` | Register/approve NGO in Cognito (`NGO` group) |
| `PATCH` | `/v1/admin/locations/{id}/rotate-qr` | Rotate `qrReference` for a drop location |
| `PATCH` | `/v1/admin/ngo-requests/{id}/approve` | Approve or partially approve (`Idempotency-Key` required); atomically reserves stock |
| `PATCH` | `/v1/admin/ngo-requests/{id}/reject` | Reject request with reason |
| `POST` | `/v1/admin/deliveries` | Create delivery task from an approved request and assign a volunteer |
| `GET` | `/v1/admin/audit` | Query audit timeline (filterable by `entityType`, `entityId`, `performedBy`) |
| `GET` | `/v1/admin/analytics` | Impact & efficiency analytics |

---

## 8. Delivery Endpoints (`VOLUNTEER` | `NGO` | `ADMIN`)

| Method | Endpoint | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/deliveries` | Scoped by role | Volunteer sees assigned; NGO sees own; Admin sees all |
| `GET` | `/v1/deliveries/{id}` | Scoped by role | Delivery details |
| `PATCH` | `/v1/deliveries/{id}/pickup` | Assigned `VOLUNTEER`, `ADMIN` | Confirm pickup of reserved stock (`RESERVED` → `PICKED_UP`) |
| `PATCH` | `/v1/deliveries/{id}/dispatch` | Assigned `VOLUNTEER`, `ADMIN` | Mark in transit (`PICKED_UP` → `IN_TRANSIT`) |
| `PATCH` | `/v1/deliveries/{id}/confirm` | Owning `NGO`, `ADMIN` | Confirm receipt (`Idempotency-Key` required; `IN_TRANSIT` → `DELIVERED`, completes NGO request) |
| `PATCH` | `/v1/deliveries/{id}/discrepancy` | Owning `NGO`, `ADMIN` | Flag quantity/condition mismatch; alerts admins for reconciliation |

---

## 9. Notification Endpoints (Authenticated Staff & NGOs)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/v1/notifications` | List notifications for current user/role (paginated) |
| `PATCH` | `/v1/notifications/{id}/read` | Mark notification as read |
