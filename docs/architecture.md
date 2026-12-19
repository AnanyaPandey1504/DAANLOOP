# System Architecture — Blanket Run

> Reference context: [context.md](context.md)

---

## 1. High-Level AWS Serverless Topology

```mermaid
flowchart TD
    subgraph Clients
        D["Anonymous Donor (Mobile Web)"]
        V["Volunteer Portal"]
        A["Admin Portal"]
        N["NGO Portal"]
    end

    subgraph Edge["Frontend & Edge"]
        AMP["AWS Amplify Hosting (React + TS)"]
        WAF["AWS WAF + Throttling"]
        APIGW["Amazon API Gateway (REST /v1)"]
        COG["Amazon Cognito (ADMIN / VOLUNTEER / NGO)"]
    end

    subgraph Compute["AWS Lambda (Node.js + TS + Zod)"]
        L_PUB["Anonymous Donor Lambdas"]
        L_VOL["Volunteer & Batch Lambdas"]
        L_INV["Inventory & NGO Request Lambdas"]
        L_DEL["Delivery & Notification Lambdas"]
        L_EXIF["S3 Photo Sanitizer (EXIF Strip)"]
    end

    subgraph Data["Storage & Events"]
        DDB["Amazon DynamoDB (Core Tables + Streams)"]
        DDB_TOK["DynamoDB: TrackingTokens (Isolated IAM)"]
        S3["Amazon S3 (Private Photos Bucket)"]
        EB["Amazon EventBridge"]
    end

    D & V & A & N --> AMP
    D --> WAF --> APIGW
    V & A & N --> COG
    V & A & N --> APIGW
    APIGW --> COG

    APIGW --> L_PUB & L_VOL & L_INV & L_DEL
    L_PUB --> DDB & DDB_TOK & S3 & EB
    S3 --> L_EXIF --> S3
    L_VOL & L_INV & L_DEL --> DDB & EB
    L_VOL --> S3
    EB --> L_DEL
```

---

## 2. Core Architectural Principles

1. **Strict Anonymity Boundary:**
   - Donors never authenticate via Cognito and never send PII.
   - `TrackingTokens` lives in a dedicated DynamoDB table with a tightly scoped IAM policy: only the anonymous donation submission and tracking Lambdas have `PutItem`/`GetItem` access. Volunteer, Admin, and NGO Lambdas have **zero IAM permissions** on `TrackingTokens`.
   - Photos are uploaded directly to a private S3 bucket and scrubbed of EXIF metadata (GPS coordinates, camera/device identifiers) upon ingest.
2. **Physical Verification as the Trust Boundary:**
   - QR codes identify the intended drop location (`LOC-01`, `LOC-02`, `LOC-03`), not cryptographic presence.
   - Donor submissions remain outside usable inventory until a volunteer physically collects and verifies them.
3. **Atomic Concurrency & Idempotency:**
   - All stock mutations use DynamoDB `TransactWriteItems` with conditional expressions (`availableQuantity >= :qty`, optimistic `version` checks).
   - Retriable state-changing endpoints require an `Idempotency-Key` header backed by a TTL-enabled `IdempotencyKeys` table.
4. **Decoupled Event-Driven Side Effects:**
   - Core Lambdas publish domain events to **Amazon EventBridge** rather than coupling notification delivery or analytics updates into synchronous API latency.

---

## 3. Critical Sequence Flows

### 3.1 Anonymous Donation & Photo Upload Flow

```mermaid
sequenceDiagram
    participant Donor
    participant API as API Gateway + Lambda
    participant S3 as Private S3 Bucket
    participant DDB as DynamoDB
    participant EB as EventBridge

    Donor->>API: GET /v1/locations/resolve/{qrReference}
    API-->>Donor: { locationId, locationName } (locked)
    Donor->>API: POST /v1/donations (declaredItems, locationId)
    API->>DDB: PutItem Donations (status=DRAFT, ttl=+2h)
    API-->>Donor: { donationId }
    Donor->>API: POST /v1/donations/{id}/photo-upload (contentType, contentLength)
    API-->>Donor: Short-lived Presigned S3 PUT URL (5 min, size/MIME restricted)
    Donor->>S3: PUT photo directly to S3
    S3-->>S3: Async Lambda strips EXIF/GPS metadata
    Donor->>API: POST /v1/donations/{id}/submit (Idempotency-Key)
    API->>S3: HeadObject (verify photo exists & valid size/type)
    API->>DDB: TransactWrite (Donations=PENDING_COLLECTION, TrackingTokens=HMAC(token), AuditLog)
    API->>EB: Emit DONATION_SUBMITTED
    API-->>Donor: { donationId, trackingToken } (returned once)
```

### 3.2 Atomic NGO Approval & Delivery Confirmation

```mermaid
sequenceDiagram
    participant NGO
    participant Admin
    participant Vol as Volunteer
    participant API as Lambda + DynamoDB
    participant EB as EventBridge

    NGO->>API: POST /v1/ngo-requests (requestedItems)
    API->>EB: Emit NGO_REQUEST_SUBMITTED
    Admin->>API: PATCH /v1/admin/ngo-requests/{id}/approve (Idempotency-Key)
    API->>API: TransactWrite: Inventory (available -= qty, reserved += qty) + NgoRequests=APPROVED + AuditLog
    API->>EB: Emit NGO_REQUEST_APPROVED
    Admin->>API: POST /v1/admin/deliveries (assign volunteer)
    Vol->>API: PATCH /v1/deliveries/{id}/dispatch
    API->>API: TransactWrite: Inventory (reserved -= qty, inTransit += qty) + Deliveries=IN_TRANSIT
    API->>EB: Emit DELIVERY_DISPATCHED
    NGO->>API: PATCH /v1/deliveries/{id}/confirm (Idempotency-Key)
    API->>API: TransactWrite: Inventory (inTransit -= qty, delivered += qty) + Deliveries=DELIVERED + NgoRequests=COMPLETED + AuditLog
    API->>EB: Emit DELIVERY_CONFIRMED
```

---

## 4. Security & Privacy Architecture

### 4.1 Authentication & RBAC
- **Amazon Cognito User Pool** manages `ADMIN`, `VOLUNTEER`, and `NGO` groups.
- API Gateway validates Cognito JWTs on all `/v1/volunteer/*`, `/v1/admin/*`, `/v1/ngo/*`, `/v1/inventory/*`, `/v1/deliveries/*`, and `/v1/notifications/*` routes.
- Lambda handlers enforce **group-level RBAC** and **resource ownership** (e.g., an NGO can only read, cancel, or confirm its own `ngoId` records; a volunteer can only dispatch deliveries assigned to their `volunteerId`).

### 4.2 Anonymous Tracking Token Security
- Generated via `crypto.randomBytes(32)` (256-bit entropy, base64url encoded).
- Hashed with `HMAC-SHA256(token, TOKEN_PEPPER)` where `TOKEN_PEPPER` is stored in AWS Secrets Manager / SSM Parameter Store (SecureString).
- Transmitted only in JSON request/response bodies (`POST /v1/donations/track`), never in URL paths, query strings, or CloudWatch logs.
- Invalid `{ donationId, trackingToken }` pairs return a uniform `404` / generic error to prevent oracle attacks.

### 4.3 S3 Photo Security
- S3 Block Public Access enabled at bucket and account level; SSE-S3 or SSE-KMS encryption at rest.
- Presigned upload URLs enforce:
  - Allowed MIME types: `image/jpeg`, `image/png`, `image/webp`
  - Max file size: `5 MB`
  - Expiry: `300 seconds`
- Presigned read URLs (for Volunteer/Admin review) expire in `300 seconds` and are never issued to NGO or public endpoints.
- An S3-triggered Lambda strips EXIF/IPTC/XMP metadata in-place (preserving orientation) so donor GPS coordinates and phone models are never retained.

### 4.4 Public Endpoint Abuse Prevention
- API Gateway usage plans & per-IP rate limiting + AWS WAF managed rules on `/v1/donations*` and `/v1/locations/resolve/*`.
- Abandoned `DRAFT` records expire automatically via DynamoDB TTL (`+2 hours`) with an S3 lifecycle rule cleaning up unreferenced draft photos after `24 hours`.

---

## 5. EventBridge Event Catalog

Implemented events use source `blanket-run` and carry `{ eventId, entityId, occurredAt, metadata }` (never containing donor PII or tracking tokens).

| Event Type (`detail-type`) | Producer | Consumers |
| :--- | :--- | :--- |
| `DONATION_SUBMITTED` | Donation Submit Lambda | Notification Lambda (notify volunteers) |
| `BATCH_CREATED` | Volunteer Batch Lambda | Audit/Analytics consumer |
| `BATCH_ASSIGNED` | Collection Assign Lambda | Notification Lambda (notify assigned volunteer) |
| `BATCH_CANCELLED` | Collection Cancel Lambda | Notification Lambda (notify previously assigned volunteer, if any) |
| `BATCH_COLLECTED` | Volunteer Batch Lambda | Audit/Analytics consumer |
| `BATCH_VERIFIED` | Batch Verify Lambda | Notification Lambda (notify admins) |
| `NGO_REQUEST_SUBMITTED` | NGO Request Lambda | Notification Lambda (notify admins) |
| `NGO_REQUEST_APPROVED` | Admin Approve Lambda | Notification Lambda (notify NGO) |
| `NGO_REQUEST_REJECTED` | Admin Reject Lambda | Notification Lambda (notify NGO) |
| `DELIVERY_ASSIGNED` | Admin Delivery Lambda | Notification Lambda (notify assigned volunteer) |
| `DELIVERY_DISPATCHED` | Delivery Dispatch Lambda | Notification Lambda (notify NGO) |
| `DELIVERY_CONFIRMED` | Delivery Confirm Lambda | Notification Lambda (notify admin & volunteer) |
| `DELIVERY_DISCREPANCY_REPORTED` | Delivery Discrepancy Lambda | Notification Lambda (high-priority alert to admins) |

---

## 6. Deployment & Environments

- **Infrastructure as Code (`infrastructure/`):** Provisions Cognito, API Gateway, Lambda functions, DynamoDB tables, S3 bucket + lifecycle rules, EventBridge bus/rules, and least-privilege IAM roles per Lambda group.
- **Environments:** `dev`, `staging`, `prod` isolated by stack prefix and AWS stage variables.
- **Observability:** Structured JSON logging (CloudWatch) with automatic redaction of `authorization`, `trackingToken`, and `tokenHash` fields; alarms on Lambda 5xx, DynamoDB throttling, and failed EventBridge deliveries (DLQ via SQS).
