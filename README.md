<div align="center">

# BLANKET RUN

**Anonymous Campus Clothing Donation & Distribution Platform**

Zero-PII QR donations · Physically verified inventory · Concurrency-safe NGO allocation · AWS Serverless

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![AWS Serverless](https://img.shields.io/badge/AWS-Serverless-FF9900?style=flat-square&logo=amazonaws&logoColor=white)](docs/architecture.md)
[![DynamoDB](https://img.shields.io/badge/DynamoDB-Transactional-4053D6?style=flat-square&logo=amazondynamodb&logoColor=white)](docs/database.md)
[![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1?style=flat-square)](docs/api.md)

[Architecture](docs/architecture.md) · [API Contract](docs/api.md) · [Database Schema](docs/database.md) · [Full Spec](docs/context.md)

</div>

---

## Overview

**Blanket Run** (`DAANLOOP`) bridges anonymous campus clothing donors, student volunteers, administrators, and partner NGOs across three fixed physical drop locations (**Girls' Hostel**, **Boys' Hostel**, and **Residential Area**).

Donors scan a location-bound QR code, declare items, attach a mandatory photograph, and submit with **zero registration or personal data**—receiving a Donation ID and a private tracking token. Volunteers batch-collect and physically inspect every drop before usable items enter live inventory, while NGOs request verified stock allocated through atomic database transactions.

> **Core invariant:** Unverified donor declarations never appear as available inventory, and donor identity never enters the database, logs, or audit trail.

---

## Run the local workflow

Use Node.js 22.13 or newer (Node.js 24 recommended). Photo processing uses the installed Sharp dependency.

```sh
npm ci
VITE_ENABLE_DEMO_AUTH=true npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). Leave `VITE_API_BASE_URL` unset or set it to `/v1` for the local API. Staff sign-in at `/login` offers Volunteer, Admin and NGO demo roles on loopback. Admins can also create individual local accounts, pause/resume them, and assign batches and deliveries to particular volunteers.

The local API uses SQLite at `backend/.local-data/blanket-run.sqlite`. Donations, sanitized photos, hashed tracking credentials, staff accounts, inventory, requests, deliveries, notifications and audits survive a restart. The database and its local tracking secret are Git-ignored. Set `DAANLOOP_LOCAL_DB` to another file for an independent workspace.

1. Open a drop point on the landing page or scan a QR at `/donate`. Declare four blankets, attach a JPEG/PNG/WebP photo, and submit. Copy the Donation ID and private tracking token and check them at `/track`.
2. Sign in as the demo volunteer. Select the matching drop point, view the sanitized photo, create a batch, assign it, collect it, and verify the usable items.
3. Sign in as the demo NGO. Browse the now-available stock, then request two blankets.
4. Sign in as admin. Approve the request and assign the delivery to a volunteer. Inspect stock by collection location, set its actual storage room or shelf, and review audits and analytics.
5. As the demo volunteer, confirm pickup and dispatch. As the demo NGO, open **Deliveries** and confirm receipt. If an item is missing, reduce the received quantity and enter a discrepancy note.
6. Track the donation again with the original receipt to see its verification status.

For a QR code, open **Admin → Directory → Drop points → Show QR**. By default it points to the current browser origin. For a phone on the same network, start Vite with `-- --host 0.0.0.0` and set `VITE_DONATION_QR_ORIGIN` to the laptop's reachable LAN origin, including the Vite port. Open the admin portal through localhost to access demo sign-in.

The camera scanner requires a secure browser context. The phone's native QR camera and the QR reference field also work. Replacing a QR in the admin portal invalidates the previous printed code.

### Independent local backend

The normal development command runs the frontend and API together. To run them separately, use two terminals.

```sh
DAANLOOP_LOCAL_DEMO=true npm run dev:backend
DAANLOOP_BACKEND_ORIGIN=http://127.0.0.1:3001 VITE_ENABLE_DEMO_AUTH=true npm run dev
```

### Verification

```sh
npm run build:frontend
npm --workspace backend run typecheck
npm --workspace backend test
npm run test:local
npm run verify:routes
```

To test against [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html), start the emulator on localhost and run:

```sh
DYNAMODB_ENDPOINT=http://127.0.0.1:8000 npm run test:dynamodb
```

The test creates isolated temporary tables only on localhost and deletes them when finished.

### AWS handoff

The Lambda code, [API route manifest](infrastructure/api-routes.json) and [table schemas](infrastructure/table-schemas.json) are available for deployment integration. The next phase must provision private S3, Secrets Manager, Cognito, API Gateway, DynamoDB, EventBridge, SQS, CloudWatch and least-privilege IAM, configure environment variables and retention policies, and verify the live services. The Cognito redirect URI is `/auth/callback` and the logout URI is `/login`.

The local workflow creates no AWS resources.

---

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        D["Anonymous Donor<br/>(QR Mobile Web)"]
        S["Volunteer · Admin · NGO<br/>(Cognito RBAC)"]
    end

    subgraph Edge["AWS Edge & API"]
        AMP["AWS Amplify<br/>(React + TS)"]
        APIGW["API Gateway REST /v1<br/>+ WAF & Throttling"]
        COG["Amazon Cognito"]
    end

    subgraph Compute["AWS Lambda (Node.js + TS + Zod)"]
        PUB["Donor & Tracking<br/>(Sharp EXIF Strip)"]
        OPS["Batch · Inventory · Delivery"]
    end

    subgraph Data["Storage & Events"]
        DDB[("DynamoDB<br/>Core Tables")]
        TOK[("DynamoDB<br/>TrackingTokens")]
        S3[("Private S3<br/>Photos")]
        EB["EventBridge"]
    end

    D & S --> AMP
    D --> APIGW
    S --> COG --> APIGW
    APIGW --> PUB & OPS
    PUB --> DDB & TOK & S3 & EB
    OPS --> DDB & S3 & EB
```

### Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript · **AWS Amplify** | Donor QR flow + Volunteer, Admin, and NGO dashboards |
| **Auth & RBAC** | **Amazon Cognito** | JWT auth with `ADMIN`, `VOLUNTEER`, and `NGO` groups (donors unauthenticated) |
| **API Layer** | **Amazon API Gateway (REST `/v1`)** | Routing, Cognito authorizer, rate limiting, and WAF protection |
| **Compute** | **AWS Lambda (Node.js + TS)** + **Zod** | Stateless handlers, strict schema & state-transition validation |
| **Database** | **Amazon DynamoDB** | On-demand tables, GSIs, TTL cleanup, and `TransactWriteItems` |
| **Storage** | **Amazon S3 (Private)** | Short-lived presigned upload/read URLs + synchronous Sharp EXIF/GPS stripping on submit |
| **Events** | **Amazon EventBridge** | Asynchronous notifications, audit fan-out, and workflow triggers |

---

## Key Engineering Guarantees

- **Zero-PII Privacy & IAM Isolation:** Tracking tokens use 256-bit CSPRNG entropy stored exclusively as `HMAC-SHA256(token, pepper)` in a dedicated `TrackingTokens` table. Volunteer, Admin, and NGO Lambdas hold **zero IAM permissions** on that table.
- **EXIF / GPS Scrubbing:** Donor photos are uploaded directly to a private S3 staging prefix via 5-minute MIME/size-restricted presigned URLs, verified by magic bytes and re-encoded via Sharp on submit (stripping all EXIF/GPS metadata) before being written to the sanitized `donations/` prefix and exposed to staff.
- **Atomic Inventory Concurrency:** Every reservation, release, verification, and delivery confirmation runs inside a DynamoDB `TransactWriteItems` call with conditional guards (`availableQuantity >= :qty`, optimistic `version` checks)—eliminating double-reservation under concurrent NGO requests.
- **Idempotent State Mutations:** Submission, batch verification, request approval, and delivery confirmation enforce an `Idempotency-Key` header backed by a TTL-enabled `IdempotencyKeys` table so network retries never double-deduct or double-credit stock.
- **Strict Inventory Accounting:**
  ```text
  verifiedQuantity = availableQuantity + reservedQuantity + pickedUpQuantity + inTransitQuantity + deliveredQuantity + missingQuantity
  ```

---

## Workflow Lifecycle

| Phase | Actor | State Transition & System Action |
| :--- | :--- | :--- |
| **1. Drop & Submit** | Anonymous Donor | Scans location QR (`LOC-01`–`LOC-03`) → uploads photo → `DRAFT` → `PENDING_COLLECTION` + one-time `trackingToken` |
| **2. Batch Collect** | Volunteer | Views location-aggregated queue → creates collection batch → confirms physical pickup (`COLLECTED`) |
| **3. Physical Verify** | Volunteer | Records usable vs. damaged counts → commits **only usable items** to `Inventory` (`VERIFIED` / `COMPLETED`) |
| **4. Request & Reserve** | NGO → Admin | NGO requests `AVAILABLE` stock → Admin approves/partially approves → atomic `AVAILABLE` → `RESERVED` |
| **5. Deliver & Confirm** | Volunteer → NGO | `RESERVED` → `PICKED_UP` → `IN_TRANSIT` → NGO confirms receipt → `DELIVERED` & request `COMPLETED` |

---

## Repository Structure

```text
DAANLOOP/
├── frontend/               # React + TypeScript portals (Donor, Volunteer, Admin, NGO)
├── backend/                # Node.js + TypeScript Lambda handlers, domain services, Zod schemas
├── infrastructure/         # AWS IaC (API Gateway, Lambda, DynamoDB, S3, Cognito, EventBridge)
├── docs/
│   ├── context.md          # Master product specification & acceptance criteria
│   ├── architecture.md     # Serverless topology, sequence diagrams, security & event catalog
│   ├── api.md              # Complete /v1 REST API contract, RBAC matrix & payloads
│   └── database.md         # DynamoDB tables, GSIs, TTL policies & transaction blueprints
├── .env.example            # Required environment variables template
└── package.json            # Monorepo workspace root
```

---

## Roadmap

- [x] Architecture, security model, REST `/v1` API contract, and DynamoDB transactional schema
- [x] **Phase 1 (Local) — Monorepo, Persistent SQLite Runtime & Shared Contracts:** Workspace setup, 10-table schema manifest, 57-route manifest, 3 drop locations, local staff RBAC
- [x] **Phase 2 — Anonymous Donor Module:** QR scanner & resolution, item/quantity steppers, photo preview & presigned upload, Sharp EXIF/GPS scrubbing, HMAC tracking tokens & receipt download
- [x] **Phase 3 — Volunteer & Inventory:** Pending queue by location with category totals & age, batch collection, physical verification, verified-only location-wise inventory
- [x] **Phase 4 — NGO & Delivery:** NGO requests, atomic admin approval/reservation, delivery pickup/dispatch, NGO receipt & discrepancy confirmation, notifications, filters & audit timeline
- [ ] **Phase 5 — AWS Provisioning & Live Deployment:** CDK IaC stack (DynamoDB, Cognito, private S3, Secrets Manager, bundled Lambdas, API Gateway + WAF, EventBridge/DLQ), Amplify hosting, live E2E & physical-phone QR verification
- [ ] **Phase 6 — Post-MVP:** Smart collection prioritization, route optimization, duplicate photo detection, advanced impact analytics

---

## Documentation

| Document | Contents |
| :--- | :--- |
| [docs/context.md](docs/context.md) | Full product vision, user roles, drop locations, scope, and testing checklist |
| [docs/architecture.md](docs/architecture.md) | AWS topology, sequence flows, EXIF scrubbing, token security, and EventBridge catalog |
| [docs/api.md](docs/api.md) | All `/v1` endpoints, request/response schemas, idempotency contract, and error codes |
| [docs/database.md](docs/database.md) | All 10 DynamoDB tables, keys/GSIs, invariants, and `TransactWriteItems` blueprints |
