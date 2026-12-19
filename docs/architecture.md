# System architecture — Blanket Run

Reference [product and engineering context](context.md), [API contract](api.md), [database schema](database.md) and [AWS deployment runbook](../setup.md). This describes the working Mumbai staging system as verified on 19 December 2026.

## 1. Staging topology

```mermaid
flowchart TD
    Donor[Anonymous donor] --> Web[Amplify static React application]
    Applicant[Volunteer / NGO applicant] --> Web
    Staff[Volunteer / NGO / administrator] --> Web
    Web -->|Public donor and registration routes| Gateway[API Gateway REST /staging/v1]
    Web -->|Direct password sign-in and challenges| Cognito[Cognito user pool]
    Cognito -->|ID and refresh tokens| Web
    Web -->|Authorized request with ID token| Gateway
    Gateway -->|Validate issuer and client audience| Cognito
    Gateway --> DonorFn[Donor and tracking handlers]
    Gateway --> Registration[Registration and admin review handlers]
    Gateway --> Ops[Collection, inventory, requests and delivery handlers]
    Registration -->|Approved account provisioning| Cognito
    Registration --> Applications[(RegistrationRequests)]
    DonorFn --> Tokens[(TrackingTokens)]
    DonorFn --> Pepper[Secrets Manager tracking pepper]
    DonorFn --> Photos[(Private S3 photos)]
    Web -->|Presigned PUT / GET| Photos
    DonorFn --> Data[(Operational DynamoDB tables)]
    Ops --> Data
    Ops --> Photos
    DonorFn & Registration & Ops --> Audit[(AuditLogs / event outbox)]
    Audit --> Events[EventBridge domain bus]
    Events --> Notify[Notification consumer]
    Notify --> Data
    Retry[Five-minute retry rule] --> Audit
    Notify --> DLQ[SQS dead-letter queue]
    Gateway & DonorFn & Registration & Ops & Notify --> Logs[CloudWatch logs and alarms]
```

The REST API is regional and throttles at the staging stage (50 requests per second, 100 burst). Regional WAF is optional infrastructure controlled by the `--waf` flag. It is not attached to the current staging API.

All infrastructure targets `ap-south-1`. The six existing CloudFormation stacks are `CDKToolkit`, `DaanloopStagingDatabase`, `DaanloopStagingStorage`, `DaanloopStagingHosting`, `DaanloopStagingAuth` and `DaanloopStagingBackend`. The backend contains 493 CloudFormation resources, including 63 Node.js 24 Linux x64 Lambda functions (62 REST routes plus two event consumers, with a shared handler for the admin request list/detail routes), 64 log groups and two alarms. There is one REST API, one domain event bus and one SQS dead-letter queue. The database has eleven on-demand tables.

## 2. Browser identity, registration and authorization

The role-aware `/login` and `/signup` pages follow the winter landing-page design. The selected role personalizes the screen, while verified Cognito group claims determine access. The public signup route accepts only volunteer and NGO roles. Staff identity provisioning occurs through an administrator-controlled Cognito directory; donors remain anonymous.

```mermaid
sequenceDiagram
    participant Applicant
    participant API as API Gateway + registration Lambda
    participant DDB as RegistrationRequests
    participant Admin
    participant COG as Cognito
    Applicant->>API: POST /v1/registration-requests
    API->>DDB: Conditional Put PENDING (hash of normalized email)
    API-->>Applicant: 202 submitted
    Admin->>API: GET /v1/admin/registration-requests (ID token)
    API-->>Admin: Authorized application list
    Admin->>API: POST /v1/admin/registration-requests/{id}/approve
    API->>DDB: Conditional PENDING → APPROVING
    API->>COG: Create account with approved group
    API->>DDB: Transaction APPROVED + AuditLogs
    API-->>Admin: Approved account reference
```

The public registration Lambda has only `dynamodb:PutItem` for the dedicated registration table. Duplicate email submissions return HTTP 202 without disclosing prior applications. Applicant passwords are not collected. The approved account's initial password is set by the administrator and is not persisted in registration rows or audit data. The admin communicates account access securely. A failed or interrupted approval can be recovered using the `APPROVING` claim and the retry path after two minutes. Rejection writes an audited `REJECTED` state.

```mermaid
sequenceDiagram
    participant Browser as DAANLOOP login page
    participant COG as Cognito user pools API
    participant API as API Gateway + handler
    Browser->>COG: InitiateAuth (USER_PASSWORD_AUTH, HTTPS)
    opt Temporary password or supported verification challenge
        COG-->>Browser: Challenge and session
        Browser->>COG: RespondToAuthChallenge
    end
    COG-->>Browser: ID token and refresh token
    Browser->>Browser: Select portal from Cognito group
    Browser->>API: Authorization: Bearer ID token
    API->>COG: Cognito authorizer validation
    API-->>Browser: Authorized role-scoped response
    Browser->>Browser: Clear tab session at sign-out
    Browser->>COG: RevokeToken (refresh token)
```

- Cognito client supports direct password, SRP, refresh and custom auth flows, with token revocation enabled. The application uses direct password authentication and supports first-time password setup, email reset and supported verification-code challenges. A password reset requires verified recovery information.
- Existing hosted OAuth callback/logout paths are retained for compatibility. New regular login uses the DAANLOOP page.
- The client stores the Cognito ID token and refresh token in tab-scoped session storage. The ID token supplies the Cognito group and `sub`. API Gateway validates the ID token and pins the app-client audience. The authorizer cache TTL is zero. Domain handlers enforce group and resource ownership, including assignment and NGO identity constraints.
- Local demo authentication uses the SQLite account directory and local session tokens. It is explicitly gated to loopback Vite development and the local API. The Amplify build disables demo authentication.

## 3. Critical operational sequence flows

### 3.1 Anonymous submission and tracking

```mermaid
sequenceDiagram
    participant Donor
    participant API as API Gateway + Lambda
    participant S3 as Private S3
    participant DB as DynamoDB
    participant EB as EventBridge
    Donor->>API: GET /v1/locations/resolve/{qrReference}
    API-->>Donor: Active bound location
    Donor->>API: POST /v1/donations (qrReference, declaredItems)
    API->>DB: Put DRAFT with TTL and hashed draft secret + audit
    API-->>Donor: Donation ID and draft secret
    Donor->>API: POST /v1/donations/{id}/photo-upload (draft secret)
    API-->>Donor: Presigned staging PUT URL
    Donor->>S3: Upload actual photo
    Donor->>API: POST /v1/donations/{id}/submit (Idempotency-Key, draft secret)
    API->>S3: Read staging object and validate expected type/size
    API->>API: Sharp re-encodes to sanitized JPEG
    API->>S3: Write private sanitized photo
    API->>DB: Atomic donation transition, token hash, idempotency and audit
    API->>S3: Remove staging upload
    API->>EB: Publish DONATION_SUBMITTED from audit outbox
    API-->>Donor: Donation ID and one-time private tracking token
```

A valid receipt is used with `POST /v1/donations/track`. Only the tracking handler reads token hashes. There is no separate S3-triggered sanitizer in the current infrastructure. Sanitization occurs synchronously on submission, before the final transaction. Failed conditional writes clean up their new sanitized object. An unknown transaction outcome avoids deleting an object that could have been committed. The bucket lifecycle cleans abandoned staging uploads.

### 3.2 Physical inspection and inventory

Volunteer pending queues are filtered by location. A conditional batch creation claims selected donations. Assignment and collection are checked against the authenticated volunteer; admins can manage collections and cancel an uncollected batch. Photo reads require the assigned batch or ADMIN. Verification validates each donation's categories and usable/rejected quantities. An atomic transaction writes batch and donation state, usable quantity inventory rows, idempotency and audit history. Unusable garments do not appear in available stock.

### 3.3 NGO reservation, dispatch and receipt

```mermaid
sequenceDiagram
    participant NGO
    participant Admin
    participant Vol as Assigned volunteer
    participant API as Lambda + DynamoDB
    participant EB as EventBridge
    NGO->>API: POST /v1/ngos/requests
    API->>EB: Publish NGO_REQUEST_SUBMITTED
    Admin->>API: POST /v1/admin/requests/{id}/approve
    API->>API: Transaction AVAILABLE → RESERVED, request state + audit
    API->>EB: Publish NGO_REQUEST_APPROVED / PARTIALLY_APPROVED
    Admin->>API: POST /v1/admin/deliveries
    Admin->>API: POST /v1/admin/deliveries/{id}/assign
    Vol->>API: POST /v1/volunteers/deliveries/{id}/pickup
    API->>API: RESERVED → PICKED_UP
    Vol->>API: POST /v1/volunteers/deliveries/{id}/dispatch
    API->>API: PICKED_UP → IN_TRANSIT
    API->>EB: Publish DELIVERY_DISPATCHED
    NGO->>API: POST /v1/ngos/deliveries/{id}/confirm
    API->>API: IN_TRANSIT → DELIVERED / MISSING + request complete + audit
    API->>EB: Publish delivery confirmation / discrepancy event
```

The inventory repository stores one record per location, category and stock state. Negative deltas use `quantity >= required` conditions; positive deltas increment existing or new rows. Paired stock moves, state conditions, idempotency and audit entries share a transaction. The request stores explicit location allocations. Eligible NGO cancellations before delivery creation release reservations. Receipt confirmation and discrepancy processing reconcile received and missing quantities without double deduction.

## 4. Security and privacy

| Boundary | Current control |
| --- | --- |
| Donor identity | No donor account or personal identity fields. Public donation receipts use opaque random credentials. Staff and application-registration identity data stay separate |
| Tracking | 32 random bytes encoded as a private token, HMAC-SHA256 using the server-side Secrets Manager pepper, response only on initial successful submit. TrackingTokens table and pepper IAM restricted to the necessary donor submit/track handlers |
| Draft and upload | Hashed random draft credential with two-hour TTL, private presigned PUT requiring matching content type and length, submit-time validation and JPEG re-encoding |
| Photo read | S3 bucket blocks public access, has SSE-S3 encryption, HTTPS policy and five-minute scoped read URLs. Only admin or assigned volunteer receives a private photo URL |
| Application auth | Cognito public client, role groups, ID token audience pinning and handler-level group/ownership checks. Direct password auth travels from the browser to Cognito over HTTPS |
| Authorization | Runtime Lambda roles are defined individually from `infrastructure/permissions.ts`. NGO and staff handlers have no access to donor tracking hashes or the pepper. The registration writer is put-only |
| Abuse protection | Stage request/burst throttling is deployed. WAF managed rules and IP rate limiting are optional CDK configuration. Abandoned uploads under `staging/` expire after one day |
| Origins | API Gateway preflight and error CORS responses and Lambda `ALLOWED_ORIGIN` use the actual configured Amplify origin. S3 allows that origin and local dev origins. Custom domain changes require coordinated origin, QR and Cognito callback updates |
| Logs | API access logging excludes user and IP fields, disables request data trace, and logs method/path/status metrics. Lambda error handling avoids printing credentials and tracking tokens |

AWS deployment permissions are a separate boundary from application users. Individual teammate IAM/Identity Center access uses the existing CDK bootstrap roles. The account owner controls the broad infrastructure deployment role. Do not share root credentials or the owner CLI cache.

## 5. Notifications and event processing

Domain events use source `blanket-run` and carry `{ eventId, entityId, occurredAt, metadata }`. State-changing transactions persist audit records, and supported events are marked as `eventPending` for durable publication. EventBridge publication is attempted after commit. The scheduled Lambda retries pending audit events every five minutes with bounded retries. Notification processing resolves eligible recipients, stores notifications by recipient and deduplicates with event-derived keys. Role/ownership checks apply to notification reads.

| Event | Effect |
| --- | --- |
| `DONATION_SUBMITTED` | Notify volunteers |
| `BATCH_ASSIGNED`, `BATCH_CANCELLED` | Notify assigned volunteer when applicable |
| `BATCH_VERIFIED` | Notify admins |
| `NGO_REQUEST_SUBMITTED` | Notify admins |
| `NGO_REQUEST_APPROVED`, `NGO_REQUEST_PARTIALLY_APPROVED`, `NGO_REQUEST_REJECTED` | Notify NGO |
| `DELIVERY_ASSIGNED`, `DELIVERY_PICKED_UP`, `DELIVERY_DISPATCHED`, `DELIVERY_CONFIRMED`, `DELIVERY_DISCREPANCY_REPORTED` | Role-specific delivery notifications |
| `BATCH_CREATED`, `BATCH_COLLECTED`, `NGO_REQUEST_CANCELLED` | Operational audit/outbox events |
| `REGISTRATION_APPROVED`, `REGISTRATION_REJECTED` | Registration review audit records. Applicant notification is currently handled by the approving administrator |

The actual notification event enum is in `backend/src/modules/notifications/notifications.types.ts`. EventBridge rule targets and asynchronous Lambda destinations use the SQS dead-letter queue for failed processing. CloudWatch alarms watch API server errors and visible DLQ messages.

## 6. Deployment and maintenance

The live frontend is [Amplify staging](https://staging.d31dx9753ymi55.amplifyapp.com/) and the API base is `https://klmv9sn08h.execute-api.ap-south-1.amazonaws.com/staging/v1`. CloudFormation outputs supply the application/client/region identifiers, photo bucket, API URL and secret ARN. Production Vite configuration contains only browser-accessible values. Backend secrets stay in Secrets Manager.

CDK source is split into database, storage, hosting, Cognito and backend stacks. The backend references existing data resources, and the deployment runner reads stack outputs before synthesizing. On data-model changes, update the database stack before Lambda code. On auth or origin changes, review the auth stack and the backend origin configuration, then publish the frontend. The user pool and S3/DynamoDB data resources have retention policies. The build script builds TypeScript handlers and installs locked Linux x64 production dependencies, including Sharp. The backend template verifier checks route coverage, authorization, token isolation, runtime, event consumers and the CloudFormation resource count.

Amplify hosting receives the built frontend ZIP from `frontend/dist` with root `index.html` and clean relative paths. The runner polls the job and the current final job is 7. Deployment verification must cover HTML routes and referenced assets as well as API health, role denial and CORS. Use [setup.md](../setup.md) for the executable commands and troubleshooting notes.

The default Amplify domain is live. No custom domain has been added. Separate production isolation, backup/retention decisions, stricter deployment roles, alert delivery, release automation and full signed-in workflow acceptance are planned work. The local environment uses SQLite for repeatable development and DynamoDB Local for isolated backend integration testing.
