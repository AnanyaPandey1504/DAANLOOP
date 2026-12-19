<div align="center">

# BLANKET RUN

**Anonymous Campus Clothing Donation & Distribution Platform**

Zero-PII QR donations · Physically verified inventory · Concurrency-safe NGO allocation · AWS Serverless

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![AWS Serverless](https://img.shields.io/badge/AWS-Serverless-FF9900?style=flat-square&logo=amazonaws&logoColor=white)](docs/architecture.md)
[![DynamoDB](https://img.shields.io/badge/DynamoDB-Transactional-4053D6?style=flat-square&logo=amazondynamodb&logoColor=white)](docs/database.md)
[![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1?style=flat-square)](docs/api.md)

[Architecture](docs/architecture.md) · [API Contract](docs/api.md) · [Database Schema](docs/database.md) · [Project Context](docs/context.md) · [AWS Runbook](setup.md)

</div>

---

## Overview

**Blanket Run** (`DAANLOOP`) bridges anonymous campus clothing donors, student volunteers, administrators, and partner NGOs across three fixed physical drop locations (**Girls' Hostel**, **Boys' Hostel**, and **Residential Area**).

Donors scan a location-bound QR code, declare items, attach a mandatory photograph, and submit with **zero registration or personal data**—receiving a Donation ID and a private tracking token. Volunteers batch-collect and physically inspect every drop before usable items enter live inventory, while NGOs request verified stock allocated through atomic database transactions.

> **Core invariant:** Unverified donor declarations never appear as available inventory, and donor identity never enters the database, logs, or audit trail.

---

## Current staging deployment

The application is live in AWS Mumbai (`ap-south-1`), using the `staging` environment.

- [Website](https://staging.d31dx9753ymi55.amplifyapp.com/) · [Team login](https://staging.d31dx9753ymi55.amplifyapp.com/login) · [Volunteer signup](https://staging.d31dx9753ymi55.amplifyapp.com/signup?role=volunteer) · [NGO signup](https://staging.d31dx9753ymi55.amplifyapp.com/signup?role=ngo)
- [API health](https://klmv9sn08h.execute-api.ap-south-1.amazonaws.com/staging/v1/health)
- All six CloudFormation stacks are deployed, including `CDKToolkit`, and all eleven DynamoDB tables are active.
- The backend has 62 REST routes, 63 Lambda functions, a Cognito user pool, a private S3 bucket, Secrets Manager, EventBridge, an SQS dead-letter queue and CloudWatch monitoring. Amplify deployment job 7 published the latest direct-login frontend on 19 December 2026.
- The first application administrator has been activated. Volunteer and NGO applicants submit registration requests, and an administrator reviews them in **Admin → Registrations**. Approved accounts receive their assigned Cognito group. The themed login page sends credentials directly to Cognito and opens the authenticated role's portal.

Live verification passed for anonymous registration, duplicate submission handling, restricted admin routes, Cognito temporary-password activation, direct login, authenticated volunteer API access, logout, locations, CORS and all published frontend paths. The complete signed-in donation-to-delivery workflow still needs a staging walkthrough. A custom domain has not been connected yet.

See [setup.md](setup.md) for AWS access, deployment order, smoke tests and troubleshooting.

---

## Run the local workflow

Use Node.js 24 and npm 11+ to match the AWS Lambda runtime and deployment tooling. Photo processing uses the installed Sharp dependency.

```sh
npm ci
env VITE_ENABLE_DEMO_AUTH=true npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). Leave `VITE_API_BASE_URL` unset or set it to `/v1` for the local API. Staff sign-in at `/login` offers Volunteer, Admin and NGO demo roles on loopback. Volunteer and NGO registration requests can be submitted through `/signup`. The demo admin can approve and create accounts in **Registrations**, reject applications, and manage existing accounts in **Directory**. Admins can also assign batches and deliveries to particular volunteers.

The local API uses SQLite at `backend/.local-data/blanket-run.sqlite`. Donations, sanitized photos, hashed tracking credentials, staff accounts, registration requests, inventory, NGO stock requests, deliveries, notifications and audits survive a restart. The database and its local tracking secret are Git-ignored. Set `DAANLOOP_LOCAL_DB` to another file for an independent workspace.

1. Open a drop point on the landing page or scan a QR at `/donate`. Declare four blankets, attach a JPEG/PNG/WebP photo, and submit. Copy the Donation ID and private tracking token and check them at `/track`.
2. Sign in as the demo volunteer. Select the matching drop point, create a batch, assign it, view the sanitized photo, collect it, and verify the usable items.
3. Sign in as the demo NGO. Browse the now-available stock, then request two blankets.
4. Sign in as admin. Approve the request and assign the delivery to a volunteer. Inspect stock by collection location, set its actual storage room or shelf, and review audits and analytics.
5. As the demo volunteer, confirm pickup and dispatch. As the demo NGO, open **Deliveries** and confirm receipt. If an item is missing, reduce the received quantity and enter a discrepancy note.
6. Track the donation again with the original receipt to see its verification status.

For a QR code, open **Admin → Directory → Drop points → Show QR**. By default it points to the current browser origin. For a phone on the same network, start Vite with `npm --workspace frontend run dev -- --host 0.0.0.0` and set `VITE_DONATION_QR_ORIGIN` to the laptop's reachable LAN origin, including the Vite port. Open the admin portal through localhost to access demo sign-in.

The camera scanner requires a secure browser context. The phone's native QR camera and the QR reference field also work. Replacing a QR in the admin portal invalidates the previous printed code.

### Independent local backend

The normal development command runs the frontend and API together. To run them separately, use two terminals.

```sh
env DAANLOOP_LOCAL_DEMO=true npm run dev:backend
env DAANLOOP_BACKEND_ORIGIN=http://127.0.0.1:3001 VITE_ENABLE_DEMO_AUTH=true npm run dev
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
env DYNAMODB_ENDPOINT=http://127.0.0.1:8000 npm run test:dynamodb
env DYNAMODB_ENDPOINT=http://127.0.0.1:8000 npm --workspace backend test
```

The test creates isolated temporary tables only on localhost and deletes them when finished.

### Deploy changes to AWS

The deployed architecture is managed by CDK. Use your own authenticated AWS profile and confirm that your branch contains the intended code before deploying. The example profile is `daanloop-deploy`.

```sh
node infrastructure/staging.mjs status daanloop-deploy
# Frontend-only changes
node infrastructure/staging.mjs publish daanloop-deploy
# Backend code or API changes
node infrastructure/staging.mjs backend daanloop-deploy --plan
node infrastructure/staging.mjs backend daanloop-deploy
# Verify the running application
node infrastructure/staging.mjs verify daanloop-deploy
```

For a table change, deploy the `database` action before the backend. For Cognito or storage CORS changes, use `auth` before the backend/frontend. Review the corresponding CDK diffs in [the deployment runbook](setup.md). Keep AWS credentials, app passwords and tracking secrets out of Git, chat and frontend configuration. The local workflow creates no AWS resources. Production and a custom domain remain separate deployment steps.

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
        APIGW["API Gateway REST /v1<br/>Throttling; optional WAF"]
        COG["Amazon Cognito"]
    end

    subgraph Compute["AWS Lambda (Node.js + TS + Zod)"]
        PUB["Donor & Tracking"]
        OPS["Registration · Batch · Inventory · Delivery"]
        EXIF["Submit-time image sanitizer"]
    end

    subgraph Data["Storage & Events"]
        DDB[("DynamoDB<br/>Core Tables")]
        TOK[("DynamoDB<br/>TrackingTokens")]
        S3[("Private S3<br/>Photos")]
        EB["EventBridge"]
    end

    D & S --> AMP
    D --> APIGW
    S --> COG
    S --> APIGW
    APIGW --> COG
    APIGW --> PUB & OPS
    PUB --> DDB & TOK & S3 & EB
    PUB --> EXIF --> S3
    OPS --> DDB & S3 & EB
```

### Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript · **AWS Amplify** | Donor QR flow + Volunteer, Admin, and NGO dashboards |
| **Auth & RBAC** | **Amazon Cognito** | JWT auth with `ADMIN`, `VOLUNTEER`, and `NGO` groups (donors unauthenticated) |
| **API Layer** | **Amazon API Gateway (REST `/v1`)** | Routing, Cognito authorizer, staging throttling, optional WAF |
| **Compute** | **AWS Lambda (Node.js + TS)** + **Zod** | Stateless handlers, strict schema & state-transition validation |
| **Database** | **Amazon DynamoDB** | On-demand tables, GSIs, TTL cleanup, and `TransactWriteItems` |
| **Storage** | **Amazon S3 (Private)** | Short-lived presigned upload/read URLs and submit-time EXIF/GPS stripping |
| **Events** | **Amazon EventBridge** | Asynchronous notifications, audit fan-out, and workflow triggers |

---

## Key Engineering Guarantees

- **Zero-PII Privacy & IAM Isolation:** Tracking tokens use 256-bit CSPRNG entropy stored exclusively as `HMAC-SHA256(token, pepper)` in a dedicated `TrackingTokens` table. Volunteer, Admin, and NGO Lambdas hold **zero IAM permissions** on that table.
- **EXIF / GPS Scrubbing:** Donor photos are uploaded directly to private S3 via 5-minute MIME/size-restricted presigned URLs, read and validated server-side on submit, then re-encoded as JPEG with Sharp to strip EXIF/GPS metadata to prevent accidental deanonymization.
- **Atomic Inventory Concurrency:** Every reservation, release, verification, and delivery confirmation runs inside a DynamoDB `TransactWriteItems` call with conditional guards (`availableQuantity >= :qty`, optimistic `version` checks)—eliminating double-reservation under concurrent NGO requests.
- **Idempotent State Mutations:** Submission, batch verification, request approval, and delivery confirmation enforce an `Idempotency-Key` header backed by a TTL-enabled `IdempotencyKeys` table so network retries never double-deduct or double-credit stock.
- **Strict Inventory Accounting:**
  ```text
  verifiedQuantity = availableQuantity + reservedQuantity + pickedUpQuantity + inTransitQuantity + deliveredQuantity + missingQuantity
  # verified quantity adjusted by audited stock changes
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

Completed items indicate implemented and deployed features. Live workflow acceptance is tracked separately.

- [x] Architecture, security model, REST `/v1` API contract, and DynamoDB transactional schema
- [x] **Phase 1 — Foundation:** Monorepo workspace, IaC stack, Cognito groups, DynamoDB tables, private S3 bucket, 3 drop locations
- [x] **Phase 2 — Anonymous Donor Module:** QR resolution, item/quantity UI, presigned S3 upload + EXIF sanitizer, token tracking
- [x] **Phase 3 — Volunteer & Inventory:** Pending queue by location, batch collection, physical verification, live verified inventory
- [x] **Phase 4 — NGO & Delivery:** NGO requests, atomic admin approval/reservation, dispatch, receipt confirmation & audit timeline
- [x] **Staging deployment:** Amplify, direct Cognito login, administrator activation, and registration approval workflow
- [ ] **Release verification:** Complete end-to-end staging walkthrough, connect custom domain, and configure a separate production environment
- [ ] **Phase 5 — Post-MVP:** Smart collection prioritization, route optimization, duplicate photo detection, impact analytics

---

## Documentation

| Document | Contents |
| :--- | :--- |
| [docs/context.md](docs/context.md) | Full product vision, user roles, drop locations, scope, and testing checklist |
| [docs/architecture.md](docs/architecture.md) | AWS topology, sequence flows, EXIF scrubbing, token security, and EventBridge catalog |
| [docs/api.md](docs/api.md) | All `/v1` endpoints, request/response schemas, idempotency contract, and error codes |
| [docs/database.md](docs/database.md) | All 11 DynamoDB tables, keys/GSIs, invariants, and `TransactWriteItems` blueprints |
