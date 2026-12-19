# Blanket Run — Product and engineering context

> Repository `DAANLOOP` · Anonymous campus clothing donation and distribution platform
>
> Updated 20 December 2026 (IST), after the staging deployment, registration update and direct Cognito login verification.

## 1. Project purpose

Blanket Run connects anonymous campus clothing donors, student volunteers, administrators and partner NGOs. Donors scan a location QR code, declare garment quantities, upload a photo and receive a donation ID and private tracking token. Volunteers physically collect and inspect donations. Only usable verified clothing enters inventory, which NGOs can request and administrators allocate to deliveries.

The project is a React and TypeScript frontend, Node.js and TypeScript backend and AWS CDK infrastructure. The local workflow runs with SQLite, including photographs, staff accounts and the complete operational workflow. The AWS staging deployment uses DynamoDB, S3, Cognito, API Gateway, Lambda and Amplify.

## 2. Current state and decisions

| Component | Current state |
| --- | --- |
| Environment | Staging in Asia Pacific (Mumbai), `ap-south-1` |
| Website | [Amplify staging](https://staging.d31dx9753ymi55.amplifyapp.com/) |
| API base | `https://klmv9sn08h.execute-api.ap-south-1.amazonaws.com/staging/v1` |
| Infrastructure | Six successful CloudFormation stacks, including `CDKToolkit` |
| Database | Eleven active DynamoDB tables, including `RegistrationRequests` |
| Backend | 62 REST routes, 63 Lambda functions, EventBridge bus and scheduled retry, SQS DLQ, 64 log groups and two alarms |
| Auth | Existing Cognito user pool and public app client, three role groups, direct password sign-in with token revocation |
| Frontend | Amplify `daanloop-staging` application, `staging` branch, deployment job 7 succeeded |
| Admin access | Initial application administrator exists and was confirmed enabled in Cognito |
| Domain | Amplify default HTTPS URL in use. No custom domain association configured |
| Release | Staging deployed. A full signed-in donation-to-delivery walkthrough and separate production environment remain |

Public deployment identifiers are available in CloudFormation outputs. AWS IAM deployment identities and Cognito application accounts serve different purposes. The administrator controls the application through Cognito and holds no AWS permissions merely by belonging to `ADMIN`. Credentials, private tokens, tracking pepper values and AWS session details belong outside this repository.

[Deployment runbook](../setup.md) explains the actual repeated-deployment procedure.

### Completed milestones

- Reviewed the PR and integrated application, infrastructure and security fixes into the main codebase.
- Established the CDK bootstrap in Mumbai and deployed the original ten tables, three seeded campus locations, private photo bucket and tracking secret.
- Enabled individual teammate deployment access and used the existing CDK deployment roles to provision Amplify hosting, Cognito and the backend.
- Completed initial Amplify publishing. Early Windows-created archives returned HTTP 404 because their paths included `./` prefixes or backslashes. Normalized archives with root `index.html` and forward-slash relative asset paths resolved the problem.
- Designed themed role-specific signup and login screens matching the existing winter hero and added public registration requests for Volunteer and NGO applicants.
- Added the eleventh DynamoDB table, four registration API endpoints, admin approval/rejection UI and local SQLite parity. Deployed and verified public registration, duplicate handling, authorization and database persistence with temporary test records, then removed those records.
- Replaced regular Cognito hosted-page sign-in with an in-app credential form using Cognito `InitiateAuth` and `USER_PASSWORD_AUTH`. Updated the existing Cognito client to permit the flow, published the frontend and verified first-time password activation, direct login, a live authenticated volunteer dashboard and token revocation using an isolated temporary account. The temporary account was removed.
- Provisioned the first application administrator with a temporary password. Cognito subsequently reported the account as enabled and `CONFIRMED`.

### Verification evidence

- Frontend TypeScript and production Vite build passed.
- Local SQLite workflow, persistence, registration approval/rejection, duplicate application handling and role isolation tests passed.
- Backend suite with DynamoDB Local passed all 170 tests, using isolated temporary tables (Cognito and S3 integrations mocked where appropriate).
- CDK synthesis and backend template verification passed for 62 REST integrations and two event consumers. The staging backend stack has 493 CloudFormation resources.
- Live AWS registration tests verified both roles, duplicate requests, rejection of public ADMIN applications and authorization on admin review endpoints.
- Live direct authentication completed a temporary-password challenge, fetched protected volunteer tasks and revoked the refresh token on sign-out. Browser navigation remained on the DAANLOOP origin.
- The final Amplify archive's 36 checked files and routes matched the served build. Health, locations, CORS, protected-route denial and frontend routing passed the deployment smoke check.

Full production readiness requires the remaining acceptance walkthrough and operational decisions in section 10. No automatic GitHub Actions deployment is configured. Code was deployed from the working repository, so the source changes and docs need to be committed and integrated into the shared branch before teammates deploy from GitHub.

## 3. Core objectives and access boundaries

- Donors submit anonymously. Their name, email, account, phone or identity is never requested. The donor tracking token stays private and its HMAC is isolated in `TrackingTokens`.
- Location binding uses a server-resolved opaque QR reference. QR rotation invalidates the previously printed code. Volunteers establish physical collection and garment condition.
- Mandatory images are uploaded to a private S3 staging key. Submission validates actual file size and type, re-encodes the image with Sharp, and stores a sanitized JPEG before inventory work begins.
- Every stock movement uses conditional writes and DynamoDB transactions. Only usable verified items and audited adjustments enter available stock.
- Staff and NGO actions are authorized by the real Cognito group and handler-level resource ownership. The frontend role selector is a navigation preference. API Gateway validates the ID token against the application client. Selecting a role or changing a URL grants no privileges.

| Role | Capabilities | Boundaries |
| --- | --- | --- |
| Anonymous donor | Scan QR, submit photos and item counts, track their donation with the private receipt | Cannot access staff portals, other donations, internal inventory or private photos |
| Applicant | Submit a volunteer or NGO registration request | Request grants no account access until approved. ADMIN registration is unavailable publicly |
| Volunteer | View pending donations by location, form collection batches, inspect assigned donations, verify usable counts, collect and dispatch assigned deliveries | Cannot approve applications or stock requests, manage staff, or access tracking secrets |
| Administrator | Review registrations, provision/disable volunteers and NGOs, manage locations and stock, approve NGO requests, manage collections and deliveries, view audit/analytics | Application privileges are limited by backend role policies. Tracking token hashes and pepper remain isolated |
| NGO | Browse verified available inventory, request stock, cancel eligible requests, view own deliveries, confirm receipt or report discrepancies | Cannot see unverified stock, other NGOs' private data, donor photos or tracking secrets |

## 4. Authentication and registration

The frontend uses the existing winter visual identity: snow-blue backgrounds, pine-green controls, Fraunces display typography, Source Sans 3 form text, the local Merry Cold font, winter illustrations and reduced-motion support. Routes `/login?role=volunteer`, `/login?role=ngo` and `/login?role=admin` display a shared role-aware login screen. `/signup?role=volunteer` and `/signup?role=ngo` display distinct affiliation fields.

### Applicant approval

1. Volunteer or NGO enters their name, email, campus/organization affiliation and optional message.
2. `POST /v1/registration-requests` validates the input, normalizes email and conditionally stores a `PENDING` request in `RegistrationRequests`. Duplicate email submissions receive the same accepted response without exposing whether a record exists. No password is collected at signup.
3. An authenticated admin opens **Admin → Registrations**, verifies the request and chooses approve/create account or reject.
4. Approval claims the pending request with status `APPROVING`, provisions an account in Cognito using the approved role, then records `APPROVED` and an audit event in a DynamoDB transaction. The existing directory provisioning flow uses an administrator-selected compliant initial password. The admin securely communicates account access to the applicant. Rejection writes `REJECTED` and an audit record. No automatic registration-approval email is configured.
5. If an approval is interrupted, the admin can reopen the Registrations section after two minutes and retry. The recovery path checks for an already-provisioned active account of the correct role and finishes the review. The directory remains available to inspect and manage accounts.

### Direct login

- The browser sends email and password directly to Cognito over HTTPS via the AWS SDK. It uses `USER_PASSWORD_AUTH` on a public app client with no embedded client secret or AWS credentials.
- The application handles temporary-password activation, supported code challenges, password reset and sign-out within its own themed UI. Password reset relies on Cognito account recovery and a verified email address.
- Successful login uses the ID token's Cognito group to choose `/admin`, `/volunteer` or `/ngo`. Sessions are tab-scoped in `sessionStorage`. Expired sessions require signing in again. Sign-out clears the local session and revokes the refresh token.
- The legacy OAuth callback/logout configuration remains available for earlier hosted-page sessions. New sign-ins use direct authentication.
- Cognito requires at least ten password characters, an uppercase letter, a lowercase letter, a number and a symbol. Temporary passwords expire after seven days. The first administrator was created with a temporary password and must choose their own permanent password at sign-in.
- Local demo authentication is enabled only on loopback in Vite development mode with `VITE_ENABLE_DEMO_AUTH=true` and the local API. The Amplify build explicitly disables it.

## 5. Campus drop locations

| ID | Location | Binding |
| --- | --- | --- |
| `LOC-01` | Girls' Hostel | Opaque QR reference resolves to the active location |
| `LOC-02` | Boys' Hostel | Opaque QR reference resolves to the active location |
| `LOC-03` | Residential Area | Opaque QR reference resolves to the active location |

Administrators open **Directory → Drop points → Show QR** to print, download or rotate location QR codes and update storage notes. The live QR targets use the deployed frontend origin. Students may scan using the native phone camera or application QR scanner. Browser camera access requires a secure context. Existing donor tracking receipts remain valid independently of QR rotation.

## 6. Operational workflow and states

1. **Donate.** Resolve the location with `GET /v1/locations/resolve/{qrReference}`, create a draft with `POST /v1/donations`, request an upload URL using `POST /v1/donations/{id}/photo-upload`, upload the image and submit through `POST /v1/donations/{id}/submit`. The client sends the draft credential in `X-Donation-Draft` and a unique `Idempotency-Key` for submission. The donor receives the private tracking token once. `POST /v1/donations/track` returns the sanitized donation status.
2. **Collect.** Volunteer uses `GET /v1/volunteers/pending-donations` filtered by location, creates a batch with `POST /v1/collection-batches`, assigns or claims it using `/assign` and confirms pickup using `/collect`. Admin may cancel an uncollected batch via `/cancel`, releasing the donation claims.
3. **Verify.** Volunteer inspects each selected donation and submits per-donation/category usable and rejected quantities through `POST /v1/collection-batches/{id}/verify`. An atomic transaction changes the donation and batch states and credits verified quantities into location/category/status inventory records. Rejected garments stay outside available stock.
4. **Request and allocate.** An NGO browses `GET /v1/ngos/inventory` and submits `POST /v1/ngos/requests`. An admin reviews in Requests and uses `POST /v1/admin/requests/{id}/approve` or `/reject`. Approval reserves verified stock using location-level allocations. Cancellation before delivery creation releases an eligible reservation atomically.
5. **Deliver.** Admin creates a delivery with `POST /v1/admin/deliveries` and assigns a volunteer via `/assign`. The volunteer records `/v1/volunteers/deliveries/{id}/pickup` and `/dispatch`. The owning NGO records `/v1/ngos/deliveries/{id}/confirm` or `/discrepancy`, completing the request and accounting for received and missing stock. Notifications are processed through EventBridge and stored per user.

| Entity | States |
| --- | --- |
| Donation | `DRAFT`, `PENDING_COLLECTION`, `COLLECTED`, `VERIFIED`, `PARTIALLY_VERIFIED`, `REJECTED`, `COMPLETED` |
| Batch | `CREATED`, `ASSIGNED`, `COLLECTED`, `VERIFIED`, `PARTIALLY_VERIFIED`, `CANCELLED` |
| Inventory | Separate stock rows for `AVAILABLE`, `RESERVED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `MISSING` |
| NGO stock request | `PENDING`, `APPROVED`, `PARTIALLY_APPROVED`, `REJECTED`, `CANCELLED`, `COMPLETED` |
| Delivery | `PENDING_ASSIGNMENT`, `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `DISCREPANCY` |
| Registration | `PENDING`, `APPROVING`, `APPROVED`, `REJECTED` |

Inventory quantities are nonnegative. Stock movements conserve the total verified quantity across all statuses, including missing items, subject to recorded admin adjustments.

## 7. AWS and data architecture

| Layer | Implementation |
| --- | --- |
| Frontend | React, TypeScript, Vite, Amplify static hosting |
| Local backend | Node.js 24, TypeScript, SQLite, Sharp, local dev-only identity provider |
| Cloud API | Regional API Gateway REST API with Cognito authorizer, 50 requests/sec and 100 burst staging throttling |
| Compute | Node.js 24 Linux x64 Lambda handlers and Zod validation |
| Data | Eleven on-demand DynamoDB tables with domain-specific keys and indexes, conditional writes and TTL |
| Storage | Private SSE-S3 bucket with managed lifecycle for abandoned staging uploads, Secrets Manager tracking pepper |
| Events | EventBridge domain bus, transactional audit outbox, five-minute retry rule, SQS DLQ |
| Monitoring | CloudWatch access and Lambda logs, retention and alarms for API server errors and DLQ messages |
| Optional protection | Regional WAF managed rules and IP rate limit are implemented behind the `--waf` deployment flag. WAF is not currently deployed |

Data entities are `Locations`, `Donations`, `TrackingTokens`, `IdempotencyKeys`, `CollectionBatches`, `Inventory`, `NgoRequests`, `Deliveries`, `Notifications`, `RegistrationRequests`, and `AuditLogs`. Staff credentials belong to Cognito. Local staff credentials use salted password hashes. Applicant PII is stored separately from anonymous donor data and accessible only through authorized admin review. The authoritative key definitions live in [table-schemas.json](../infrastructure/table-schemas.json).

See [database.md](database.md) for field and transaction definitions, [architecture.md](architecture.md) for the topology and security model and [api.md](api.md) for all REST routes, idempotency and payload contracts. [api-routes.json](../infrastructure/api-routes.json) is the actual deployed route manifest and IAM is defined by [permissions.ts](../infrastructure/permissions.ts).

## 8. Team workflow

- Pull the shared `main` branch into a feature branch. Work and test locally before raising a PR. Review role and object-level authorization, conditional writes, schema changes and idempotency before merging.
- Use Node.js 24 and npm 11+. Run `npm ci`, `npm run typecheck:frontend`, `npm --workspace backend test`, `npm run verify:routes`, `npm run test:local` and `npm run build:frontend`.
- For DynamoDB integration tests, run the local emulator and use `env DYNAMODB_ENDPOINT=http://127.0.0.1:8000 npm --workspace backend test`. The integration test creates unique localhost tables and cleans them up. Never point that test at AWS.
- Every AWS deployer authenticates with their own authorized IAM/Identity Center profile. For console-login profiles, `aws login --profile daanloop-deploy --region ap-south-1` renews the session. Confirm `aws sts get-caller-identity` before applying changes.
- Use the existing six stacks. Run `node infrastructure/staging.mjs status daanloop-deploy` before deployment. Preview infrastructure updates with `--plan`, then apply the relevant action. For a new DynamoDB table, run `database` before `backend`. For changes to Cognito or S3 CORS, run `auth` before the backend/frontend as required. Frontend-only changes use `publish`. Backend changes use `backend`. Verify with the `verify` action and check frontend JS/CSS assets.
- Preserve the staging tables, photos, tracking secret, admin account and Amplify application. Use an archive rooted at `frontend/dist` content with normal forward-slash paths. Never publish a stale or wrongly packaged build. Keep the live application in sync with merged code and record the deployment job ID for each release.
- The custom domain is a future change. After the owner supplies the purchased domain and DNS provider, configure Amplify and validate HTTPS. Update the configured API/S3 origins, Cognito callback/logout URLs and QR target origin, then republish and verify all login, donation and signup flows. The current origin is still the default Amplify address.

## 9. Security, reliability and operational rules

- Never store or commit AWS passwords, root credentials, MFA codes, access keys, CLI caches, Cognito passwords, refresh tokens, donor tracking tokens, draft credentials or the tracking pepper.
- Construct AWS policies from CDK, reuse deployment roles and scope runtime accesses through `infrastructure/permissions.ts`. The public registration handler has only DynamoDB `PutItem` for its dedicated table. Admin registration list/review handlers have their specific table/audit/directory permissions.
- Validate Cognito role and ownership for every protected operation. Staff/NGO roles have no IAM access to `TrackingTokens` or the pepper. Anonymous and applicant routes use staging API throttling. WAF can be reviewed for future production abuse protection.
- Photo upload URLs expire in five minutes. The submission handler validates bytes and sanitizes EXIF/GPS metadata. S3 blocks public access and enforces HTTPS. TTL expires abandoned drafts after two hours, and a one-day S3 lifecycle expires staging uploads. Tracking tokens are stored as keyed hashes, never plaintext.
- Core stock mutations use transactions with nonnegative conditional checks. Retried submission, verification, NGO approval, delivery receipt and discrepancy must respect idempotency and state gates. Approval of registrations uses a conditional claim and recoverable final review transaction.
- Do not destroy or replace a data stack during routine updates. Review CloudFormation replacement/removal previews. Monitor failures through CloudWatch, DLQ, CloudFormation events and CloudTrail management event history.

## 10. Remaining acceptance and future scope

- [ ] Complete a real staging walkthrough with the initial admin, a temporary approved volunteer, a temporary approved NGO and a small anonymous donation. Test application approval/rejection and assigned-role isolation. Verify collection, inspection, inventory, NGO allocation, dispatch, receipt/discrepancy, notifications and donor tracking. Record results and handle test data deliberately.
- [ ] Confirm the owner controls the desired domain and configure DNS, HTTPS, origins and QR targets. Verify the new domain end to end.
- [ ] Establish a separately planned production environment and choose monitoring, alert destinations, retention, backups, least-privilege deployment access and WAF/cost settings before public rollout.
- [ ] Integrate deployment automation when the team agrees on GitHub Actions, credentials and staging/production promotion.
- [ ] Consider later improvements such as route optimization, duplicate photo detection, stock matching, reservation expiry, enhanced notifications and impact analytics.

Staging infrastructure, registration submission, direct sign-in and the deployed assets have been verified. The complete production release has its own acceptance criteria.
