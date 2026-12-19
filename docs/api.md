# REST API contract — Blanket Run (`/v1`)

The 62 deployed REST endpoints below match [the authoritative API route manifest](../infrastructure/api-routes.json). The backend handler files and their Zod schemas define request validation. SQLite local development uses the same workflow paths and role boundaries. See [context.md](context.md), [architecture.md](architecture.md) and [database.md](database.md).

## 1. Conventions

- Staging base URL: `https://klmv9sn08h.execute-api.ap-south-1.amazonaws.com/staging/v1`.
- Local base URL: `/v1` on the local Vite/API origin.
- JSON request and response content type is `application/json`. Photo uploads go directly to a temporary S3 presigned URL with the specified image content type and size.
- Protected AWS endpoints require `Authorization: Bearer <Cognito ID token>`. The REST authorizer validates the token against the DAANLOOP web client audience and handlers enforce role and ownership. Public routes have no auth header requirement.
- The browser login page calls Cognito directly. Cognito login, challenge, password reset and token-revocation operations are not `/v1` REST endpoints. Local development adds demo-only `/v1/auth/login` and `/v1/auth/logout` endpoints, gated to loopback and enabled demo mode.
- Required idempotency header `Idempotency-Key: <UUID>` applies to donation submit, batch verify, NGO request approval, delivery confirm and delivery discrepancy. Some other mutations accept an optional key, including NGO request creation, inventory adjustments and delivery creation. Repeat the same key only for the same logical operation and payload.
- Draft photo upload and submit use `X-Donation-Draft` with the private `draftSecret` returned at creation. Keep this credential and the private tracking token out of URLs and logs.
- Success response is `{ "data": ... }` with optional `meta` such as `nextToken` for paginated lists. Error response is `{ "error": { "code": "...", "message": "...", "details": ... } }` with optional details. API Gateway authorization failures may use its own JSON error format.
- Status codes include `200`, `201`, `202`, `400`, `401`, `403`, `404`, `409`, `429`, and `500`. A missing or invalid token returns `401`; a valid token without required permissions returns `403` or a resource-hiding `404`. A conflicting or already-completed transition returns `409` where appropriate.

The donor category enum accepts `shirts`, `jeans`, `trousers`, `sweaters`, `jackets`, `blankets`, `shawls`, `kids_wear`, `thermals`, `socks` and `other`, with unique categories and quantities from 1 to 500 per donation category. NGO requests use canonical stock categories; supported uppercase inputs such as `WINTER_JACKETS` are normalized to `jackets`. The request schema limits quantities to 10,000 per category and validates availability.

## 2. Route reference

Role columns reflect the exact route manifest. An authenticated route may apply stricter object-level ownership rules.

### Registration and account approval

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `POST` | `/v1/registration-requests` | Public | Submit volunteer or NGO application (202 accepted) |
| `GET` | `/v1/admin/registration-requests` | ADMIN | List registration requests newest first |
| `POST` | `/v1/admin/registration-requests/{id}/approve` | ADMIN | Approve request and create account with its requested role |
| `POST` | `/v1/admin/registration-requests/{id}/reject` | ADMIN | Reject pending application |

### Public donation and general endpoints

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/v1/health` | Public | API health and version |
| `GET` | `/v1/locations` | Public | List active public locations |
| `GET` | `/v1/locations/resolve/{qrReference}` | Public | Resolve active location from scanned QR reference |
| `POST` | `/v1/donations` | Public | Create anonymous donation draft |
| `POST` | `/v1/donations/{id}/photo-upload` | Public | Authorize presigned upload for draft |
| `POST` | `/v1/donations/{id}/submit` | Public | Validate/sanitize image, finalize draft and return private tracking token |
| `POST` | `/v1/donations/track` | Public | Track donation using private token in body |

### Volunteer collection

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/v1/volunteers/me` | ADMIN, VOLUNTEER | Current volunteer profile |
| `GET` | `/v1/volunteers/tasks` | ADMIN, VOLUNTEER | Open/assigned batches and delivery tasks (admin can list all) |
| `GET` | `/v1/volunteers/pending-donations` | ADMIN, VOLUNTEER | Pending donations, optionally filtered by locationId |
| `GET` | `/v1/volunteers/donations/{id}` | ADMIN, VOLUNTEER | Assigned donation details and short-lived photo URL |
| `GET` | `/v1/volunteers/donations/{id}/photo` | ADMIN, VOLUNTEER | Short-lived presigned photo read URL for assigned volunteer or admin |
| `POST` | `/v1/collection-batches` | ADMIN, VOLUNTEER | Create batch for one location with donation IDs |
| `POST` | `/v1/collection-batches/{id}/assign` | ADMIN, VOLUNTEER | Assign or claim a batch, subject to role and ownership |
| `POST` | `/v1/collection-batches/{id}/cancel` | ADMIN | Cancel an uncollected batch and release donation claims |
| `POST` | `/v1/collection-batches/{id}/collect` | ADMIN, VOLUNTEER | Confirm assigned collection |
| `POST` | `/v1/collection-batches/{id}/verify` | ADMIN, VOLUNTEER | Verify per-donation usable and rejected quantities |

### Inventory

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/v1/inventory` | ADMIN, VOLUNTEER | Full verified stock breakdown |
| `GET` | `/v1/inventory/summary` | ADMIN, VOLUNTEER | Category totals |
| `GET` | `/v1/inventory/locations` | ADMIN, VOLUNTEER | Stock by collection location |

### NGO stock workflow

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/v1/ngos/me` | NGO | Owning NGO profile |
| `GET` | `/v1/ngos/inventory` | NGO | Verified available stock for NGOs |
| `POST` | `/v1/ngos/requests` | NGO | Submit stock request (201) |
| `GET` | `/v1/ngos/requests` | NGO | List own stock requests (paginated) |
| `GET` | `/v1/ngos/requests/{id}` | NGO | Retrieve owned request |
| `POST` | `/v1/ngos/requests/{id}/cancel` | NGO | Cancel eligible request and release reserved stock |

### Administrator operations

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/v1/admin/dashboard` | ADMIN | Operational dashboard, inventory, directory and audit data |
| `GET` | `/v1/admin/requests` | ADMIN | List all NGO stock requests |
| `GET` | `/v1/admin/requests/{id}` | ADMIN | Get stock request details |
| `GET` | `/v1/admin/audit` | ADMIN | Audit timeline; optional entityType, entityId, performedBy filters |
| `GET` | `/v1/admin/analytics` | ADMIN | Operational impact and stock analytics |
| `PATCH` | `/v1/admin/inventory/{category}` | ADMIN | Audited adjustment of location-specific available stock |
| `PATCH` | `/v1/admin/locations/{id}` | ADMIN | Update active state and storage note |
| `GET` | `/v1/admin/donations` | ADMIN | List submitted donations |
| `GET` | `/v1/admin/donations/{id}` | ADMIN | Get submitted donation record |
| `GET` | `/v1/admin/ngos` | ADMIN | List NGO directory |
| `GET` | `/v1/admin/ngos/{id}` | ADMIN | Get NGO and related activity |
| `POST` | `/v1/admin/ngos` | ADMIN | Create NGO directly in Cognito |
| `PATCH` | `/v1/admin/ngos/{id}` | ADMIN | Pause or resume NGO account (active boolean) |
| `GET` | `/v1/admin/volunteers` | ADMIN | List volunteer directory |
| `GET` | `/v1/admin/volunteers/{id}` | ADMIN | Get volunteer and related activity |
| `POST` | `/v1/admin/volunteers` | ADMIN | Create volunteer directly in Cognito |
| `PATCH` | `/v1/admin/volunteers/{id}` | ADMIN | Pause or resume volunteer account (active boolean) |
| `POST` | `/v1/admin/requests/{id}/approve` | ADMIN | Atomically reserve approved stock by location |
| `POST` | `/v1/admin/requests/{id}/reject` | ADMIN | Reject NGO request with reason |
| `PATCH` | `/v1/admin/locations/{id}/rotate-qr` | ADMIN | Rotate opaque QR reference |

### Delivery workflow

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `POST` | `/v1/admin/deliveries` | ADMIN | Create delivery from approved request, optionally assign a volunteer |
| `GET` | `/v1/admin/deliveries` | ADMIN | List all deliveries |
| `POST` | `/v1/admin/deliveries/{id}/assign` | ADMIN | Assign active volunteer |
| `GET` | `/v1/volunteers/deliveries` | VOLUNTEER | List assigned deliveries |
| `POST` | `/v1/volunteers/deliveries/{id}/pickup` | VOLUNTEER | Confirm pickup of reserved items |
| `POST` | `/v1/volunteers/deliveries/{id}/dispatch` | VOLUNTEER | Move picked-up items to in-transit stock |
| `GET` | `/v1/ngos/deliveries` | NGO | List own deliveries |
| `GET` | `/v1/ngos/deliveries/{id}` | NGO | Get own delivery details |
| `POST` | `/v1/ngos/deliveries/{id}/confirm` | NGO | Confirm receipt and account for received quantities |
| `POST` | `/v1/ngos/deliveries/{id}/discrepancy` | NGO | Record discrepancy and reconcile missing/received stock |

### Notifications

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/v1/notifications` | ADMIN, VOLUNTEER, NGO | List authenticated user notifications (paginated) |
| `POST` | `/v1/notifications/{id}/read` | ADMIN, VOLUNTEER, NGO | Mark own notification as read |

## 3. Registration and sign-in examples

### Public request

`POST /v1/registration-requests` accepts the following JSON payload.

```json
{
  "role": "VOLUNTEER",
  "name": "Example Volunteer",
  "email": "volunteer@example.test",
  "phone": "+91 98765 43210",
  "affiliation": "B.Tech CSE · 3rd Year",
  "campusId": "2428CSE1292",
  "preferredLocation": "LOC-01",
  "availability": "Weekday evenings & weekends",
  "password": "<cognito-compliant-password>",
  "message": "I would like to help collect clothing."
}
```

Allowed roles are `VOLUNTEER` and `NGO`. `name` is 2–100 characters, `email` is a valid email up to 254 characters and normalized to lowercase, `phone` is 7–20 phone characters, `affiliation` is 2–150 characters, `password` meets Cognito complexity rules (10–128 characters with uppercase, lowercase, number and symbol), and `message` is optional with a maximum of 500 characters. Volunteer signups may also include `campusId`, `preferredLocation`, and `availability`; NGO signups include `registrationNumber` and `address`. The password is staged exclusively inside Cognito on a disabled, ungrouped user account and is never persisted in `RegistrationRequests` or audit records.

A new or duplicate normalized email receives the same HTTP `202` response.

```json
{"data": {"submitted": true}}
```

The request is keyed using the SHA-256 digest of the normalized email. Existing records are not overwritten by repeated public requests. The endpoint does not expose requests or account-existence details.

### Admin review

- `GET /v1/admin/registration-requests` (also surfaced in `GET /v1/admin/dashboard` as `registrations`) returns the registration records including request ID, requested role, name, email, phone, affiliation, role-specific metadata, message, `passwordConfigured`, status, requestedAt and optional review/account fields.
- `POST /v1/admin/registration-requests/{id}/approve` accepts an empty body `{}` when the applicant already configured their password at signup (`passwordConfigured: true`): the backend claims `PENDING` as `APPROVING`, adds the staged Cognito user to its approved group, enables sign-in, and records `APPROVED` with an audit event. Legacy requests submitted without an applicant password still accept `{ "password": "<initial-password>" }` as a fallback. A completed approval is idempotent, and an interrupted approval can be retried after two minutes.
- `POST /v1/admin/registration-requests/{id}/reject` requires no body, removes any staged ungrouped Cognito user (after verifying zero group memberships), and transitions `PENDING` to `REJECTED` with a review audit. Retrying an already rejected request returns the record.
- The account owner or authorized admin communicates initial credentials securely. The sign-in frontend handles Cognito temporary-password challenges and password recovery. The account directory can pause or resume approved users.

The first administrator is provisioned separately through the Cognito admin API/console. The public registration workflow cannot create an administrator.

## 4. Anonymous donation example

### Create draft

Create a draft with `POST /v1/donations` using this JSON body.

```json
{
  "qrReference": "example-opaque-reference",
  "declaredItems": [{"category": "blankets", "quantity": 3}]
}
```

HTTP `201` returns the draft ID, bound `locationId`, `DRAFT` status and one-time `draftSecret`. A draft expires after two hours.

### Upload and submit

Request upload authorization through `POST /v1/donations/{id}/photo-upload` with the `X-Donation-Draft` header and this JSON body.

```json
{"contentType": "image/jpeg", "contentLength": 1482901}
```

Allowed content types are JPEG, PNG and WebP up to 5 MiB. The response includes `uploadUrl`, a staging `photoKey` and `expiresInSeconds: 300`. PUT the actual file bytes to that presigned URL. The submission handler reads the staged object, checks actual type and size, sanitizes the content with Sharp and stores a private JPEG. S3 lifecycle expires abandoned staging uploads after one day.

`POST /v1/donations/{id}/submit` with `X-Donation-Draft` and `Idempotency-Key` returns the donation ID, `PENDING_COLLECTION`, submission time and private tracking token only on the successful submission. A repeat after a successful submission returns a conflict and never reissues the raw token. Store the receipt privately.

Track the donation via `POST /v1/donations/track` using the private receipt.

```json
{"donationId": "D-EXAMPLE123", "trackingToken": "<private-tracking-token>"}
```

Returns a sanitized view of the matched donation, including location, declared items, current status, verified quantities and timestamps when available. Invalid ID/token pairs return a uniform `404`. The raw token is never stored in DynamoDB and staff routes never expose its keyed hash.

## 5. Volunteer collection and verification examples

Create a batch using `POST /v1/collection-batches` with `{ "locationId": "LOC-01", "donationIds": ["D-EXAMPLE123"] }`. The schema allows 1–80 unique donation IDs from a single location and repository transaction limits still apply. An assign action accepts `{ "volunteerId": "<cognito-sub>" }`. The volunteer can claim an eligible batch for their account, while admin can assign an eligible active volunteer. Collection and cancellation are action POSTs. Only ADMIN can cancel an uncollected batch.

`POST /v1/collection-batches/{id}/verify` requires `Idempotency-Key` and complete inspections.

```json
{
  "donations": [
    {
      "donationId": "D-EXAMPLE123",
      "items": [{"category": "blankets", "quantity": 2, "rejected": 1, "reason": "damaged"}]
    }
  ]
}
```

Each inspection corresponds to items declared in the donation. The backend verifies the assignee, batch state and inspected quantities, then credits usable items to location-specific inventory and persists the audit event and state transitions atomically. Pending lists provide sanitized summaries. Details and photo access require an assigned batch for volunteers, or the admin role.

## 6. NGO requests, delivery and admin mutations

`POST /v1/ngos/requests` is for an existing NGO account and accepts the following payload.

```json
{"requestedItems": [{"category": "BLANKETS", "quantity": 2}], "urgent": false, "notes": "Winter distribution"}
```

`POST /v1/admin/requests/{id}/approve` requires `Idempotency-Key` and explicit location-level allocations.

```json
{
  "approvedItems": [{"category": "BLANKETS", "quantity": 2}],
  "allocations": [{"locationId": "LOC-01", "category": "BLANKETS", "quantity": 2}]
}
```

The approval handler also accepts `{ "quantities": [2] }` in requested-item order and computes location allocations from available stock. Approval checks available quantities and reserves only approved stock. `POST /v1/admin/requests/{id}/reject` accepts `{ "reason": "..." }`.

`POST /v1/admin/deliveries` accepts `{ "requestId": "<request-id>", "volunteerId": "<optional-cognito-sub>" }`. Assignment can also be performed separately with `{ "volunteerId": "<cognito-sub>" }`. A delivery can only be created for an approved or partially approved request with reserved allocations. Pickup and dispatch are separate volunteer actions. Both operate on the actual assigned volunteer's delivery.

`POST /v1/ngos/deliveries/{id}/confirm` requires `Idempotency-Key`. With no body, it confirms the full expected receipt; `quantities` (nonnegative received quantities corresponding to approved items) and optional `discrepancy` allow partial receipt. The separate `/discrepancy` action accepts a reason and items containing locationId, category, receivedQuantity and missingQuantity. Receipt reconciles `IN_TRANSIT` stock into `DELIVERED` and `MISSING` records and updates request status once.

Admin account creation through `/v1/admin/volunteers` or `/v1/admin/ngos` accepts name, email and a compliant password. Updates use `{ "active": true }` or false. Location update accepts `active` and/or `storageNote`; QR rotation replaces the opaque QR reference. Admin inventory adjustments include location, delta and reason and are audited. See the exact administrative handler schemas before integrating new clients.

List routes with pagination accept documented `limit` and `nextToken` from their handler-specific schemas. Use `meta.nextToken` if returned. Notifications are per authenticated recipient. Marking a notification read is a POST action and checks ownership.

## 7. Deployment and testing

Use [setup.md](../setup.md) for manual staging deployments. The API stage is `staging`, the Cognito auth audience is configured by the backend CDK stack, and CORS is pinned to the configured frontend origin. Verify manifest entries with `npm run verify:routes` and the backend template verifier. Run the isolated local and DynamoDB Local tests before applying backend changes. Never place credentials, JWTs, donor tracking tokens or presigned URLs in documentation or logs.
