# DAANLOOP AWS staging deployment and operations runbook

Use this guide to maintain the existing DAANLOOP AWS staging environment with your own authorized account identity. Commands run from the repository root on Linux, macOS or WSL, using Node.js 24, npm 11+, AWS CLI v2, Git and Info-ZIP (`zip`). They work in Fish and Bash. The deployment runner packages the build on those platforms and reads the actual CloudFormation outputs.

## 1. Live AWS staging resources

Verified 19 December 2026 (IST). Region **Asia Pacific (Mumbai), `ap-south-1`**, environment **staging**.

| CloudFormation stack | Status | Resources |
|---|---|---|
| `CDKToolkit` | CREATE_COMPLETE | CDK deployment roles, asset bucket and bootstrap resources |
| `DaanloopStagingDatabase` | UPDATE_COMPLETE | Eleven `daanloop-staging-*` DynamoDB tables including `RegistrationRequests`, indexes and TTL settings |
| `DaanloopStagingStorage` | UPDATE_COMPLETE | Private donation-photo bucket with staging lifecycle and Secrets Manager tracking pepper |
| `DaanloopStagingHosting` | CREATE_COMPLETE | Amplify static hosting application and `staging` branch |
| `DaanloopStagingAuth` | UPDATE_COMPLETE | Cognito user pool, public browser client with password-auth flow and token revocation, ADMIN/VOLUNTEER/NGO groups |
| `DaanloopStagingBackend` | UPDATE_COMPLETE | 63 Lambda functions, 62 REST endpoints, Cognito authorizer, EventBridge bus and scheduled retry, SQS dead-letter queue, CloudWatch log groups and alarms |

- [Live staging site](https://staging.d31dx9753ymi55.amplifyapp.com/) and [login](https://staging.d31dx9753ymi55.amplifyapp.com/login).
- [API health endpoint](https://klmv9sn08h.execute-api.ap-south-1.amazonaws.com/staging/v1/health).
- All eleven DynamoDB tables are present. The original three campus locations are seeded. The latest Amplify publishing job, job 7, succeeded at 11:00 PM IST on 19 December 2026.
- The first application administrator has been provisioned and activated. Volunteers and NGOs can submit applications for approval.
- A custom domain and separate production environment have yet to be configured. WAF is an optional CDK feature and is currently omitted from staging.

The runner reuses existing stacks and reads their outputs. Preserve database tables, seed records, the photo bucket, secret, Cognito pool and Amplify app when updating code.

```mermaid
flowchart LR
    DB[Existing DynamoDB] --> API[Backend stack]
    Storage[Existing S3 + secret] --> API
    Hosting[Amplify hosting stack] -->|HTTPS origin| Auth[Cognito auth stack]
    Hosting -->|HTTPS origin| Storage
    Auth -->|Pool + app client| API
    API -->|API URL| Publish[Build and publish React]
    Publish --> Hosting
    API --> Events[EventBridge + SQS DLQ]
    API --> Logs[CloudWatch]
```

## 2. Account access for the teammate

The owner should share the GitHub repository URL, the AWS account ID (as displayed in the owner's console), region `ap-south-1`, staging environment name, and an individual AWS sign-in invitation or account-specific sign-in URL. Each teammate must authenticate with their own authorized AWS identity. Keep the owner's root account password, MFA codes, browser sessions, long-lived access keys, CLI cache and tracking secret private.

### Account owner's one-time access setup

Use an individual IAM Identity Center user/permission set where available, or an individual IAM console user with MFA and the AWS managed `SignInLocalDevelopmentAccess` policy for the `aws login` flow. The owner can prepare the additional CDK deployment policy with:

```sh
mkdir -p .deployment
node infrastructure/deployment-access.mjs daanloop > .deployment/teammate-deploy-policy.json
```

`daanloop` in this command is the owner's existing authenticated profile. The command inspects the existing bootstrap role names and writes a policy document. It does not change IAM. Review that JSON and attach it as an inline or customer-managed policy to the teammate's individual deployment identity/permission set. The policy allows assumption of the existing CDK deployment, file-publishing and lookup roles; inspection of the project CloudFormation stacks; and manual deployment to DAANLOOP-tagged Amplify staging branches.

**Important permission scope:** the existing account was bootstrapped with the standard CDK execution role. By default, that execution role has broad CloudFormation provisioning privileges. A teammate who can assume the CDK deployment role is therefore a trusted infrastructure deployer. The generated policy is appropriate only for someone the owner trusts with those deployment capabilities. For a team requiring tighter separation, the account administrator should establish restricted CDK execution policies/permission boundaries and test them first. The Lambda runtime roles in this repository are separately scoped to their own required tables and services. Staff and NGO handlers have no permission to access the tracking-token table or pepper secret.

For an IAM console user, share the account-specific sign-in URL and the user's own onboarding details through a secure channel. For Identity Center, use the AWS access portal invitation and assigned account/permission set. The owner can remove the teammate's deployment assignment after the handoff is finished.

### Teammate terminal login

For an IAM console user, sign into the console using your own identity and run:

```sh
aws login --profile daanloop-deploy --region ap-south-1
aws configure set region ap-south-1 --profile daanloop-deploy
aws sts get-caller-identity --profile daanloop-deploy
```

For IAM Identity Center, use:

```sh
aws configure sso --profile daanloop-deploy
aws sso login --profile daanloop-deploy
aws configure set region ap-south-1 --profile daanloop-deploy
aws sts get-caller-identity --profile daanloop-deploy
```

Check the returned account ID against the one supplied by the owner. If the identity is the wrong AWS account, stop and sign in to the correct one. If credentials expire, repeat the appropriate login command. Each script command below includes the profile explicitly. Multiple teammates can work in the same AWS account concurrently using their own IAM users or Identity Center sessions. An individual IAM user changing its initial password affects any person using that same username. Check the `SignInLocalDevelopmentAccess` permission when the console works but `aws login` fails. Coordinate infrastructure deploys to the same stack so teammates do not overlap CloudFormation updates.

## 3. Get the code and check the existing deployment

```sh
git clone https://github.com/AnanyaPandey1504/DAANLOOP.git
cd DAANLOOP
git switch main
git pull --ff-only origin main
npm ci
npm --workspace backend test
npm run verify:routes
npm run test:local
npm run build:frontend
node infrastructure/staging.mjs status daanloop-deploy
```

If you already have a clone, pull `main` into your working branch instead of cloning again. The `status` action checks required infrastructure and prints all existing DAANLOOP stack states. With a local DynamoDB emulator running, `env DYNAMODB_ENDPOINT=http://127.0.0.1:8000 npm --workspace backend test` also enables the production-handler integration test. It uses isolated temporary localhost tables. If a required stack is missing, confirm you are in the correct account and region. For the existing environment, skip bootstrap and initial seed commands. Apply a database stack update only when the reviewed table schema requires it. The current deployment already includes `RegistrationRequests`. Read deployment identifiers from CloudFormation outputs. Keep secrets and credentials outside source control.

## 4. Update the deployed infrastructure and application

The `staging.mjs` runner reads outputs from existing CloudFormation stacks and passes their values to CDK. It prints a CDK diff before each deploy. Add `--plan` to preview a step without executing `cdk deploy`. CDK diff may use a temporary CloudFormation change set for its preview. Review each change and respond to CDK's approval prompts. The real deployment creates billable AWS resources. All stages use Mumbai.

### Choose the affected component

| Change | Commands to run in order |
|---|---|
| React screens, styling or frontend behavior | `publish`, then `verify` |
| Lambda code, API routes or runtime permissions | `backend --plan`, `backend`, then `verify` |
| Table schema or indexes | `database --plan`, `database`, `backend --plan`, `backend`, `publish` if needed, then `verify` |
| Cognito client or S3 CORS | `auth --plan`, `auth`, `backend` if origin/client references changed, `publish`, then `verify` |
| Hosting rules or branch infrastructure | `hosting --plan`, `hosting`, `publish`, then `verify` |
| Markdown or design documentation | Git commit and PR only |

Use the profile argument on every action. For a frontend-only update after merging a PR, the common sequence is:

```sh
git pull --ff-only origin main
npm ci
node infrastructure/staging.mjs publish daanloop-deploy
node infrastructure/staging.mjs verify daanloop-deploy
```

For local code review, run `env VITE_ENABLE_DEMO_AUTH=true npm run dev`. Application credentials are separate from the AWS CLI profile.

### 4.1 Amplify hosting

```sh
node infrastructure/staging.mjs hosting daanloop-deploy --plan
node infrastructure/staging.mjs hosting daanloop-deploy
```

This maintains the existing static Amplify app and its `staging` branch, which provide the HTTPS origin for API CORS, S3 CORS and Cognito callbacks. Publish the React app after required API changes complete. No GitHub access token is needed because the frontend is published as a build archive.

### 4.2 Cognito and upload CORS

```sh
node infrastructure/staging.mjs auth daanloop-deploy --plan
node infrastructure/staging.mjs auth daanloop-deploy
```

The runner reads the actual Amplify HTTPS address, runs the storage and Cognito CDK diffs and applies the reviewed changes. The user pool has admin-only account creation, email sign-in, a password policy, and the three application role groups. The public browser client permits direct username/password authentication on the DAANLOOP login page. It also retains the authorization-code flow and callback URLs for existing sessions. Password changes and email recovery codes are handled in the application, with credentials sent directly to Cognito. Local callback origins are retained for development.

### 4.3 Database, Lambda, API Gateway and events

The registration approval rollout added `RegistrationRequests` through the database action. It is already deployed. For future database changes, apply the reviewed database update before deploying code that uses the new schema.

```sh
node infrastructure/staging.mjs database daanloop-deploy --plan
node infrastructure/staging.mjs database daanloop-deploy
```

Then deploy the backend and publish the frontend.

```sh
node infrastructure/staging.mjs backend daanloop-deploy --plan
node infrastructure/staging.mjs backend daanloop-deploy
```

The script builds the TypeScript backend, installs only the locked production dependencies for Linux x64/glibc (including Sharp for image processing), validates the bundled handler exports, and deploys the backend stack. Docker is not required. API Gateway routes are generated from `infrastructure/api-routes.json`. Public donor endpoints are unauthenticated; protected endpoints require valid Cognito ID tokens, and the existing Lambda handlers enforce role/ownership checks. Lambda permissions are defined in `infrastructure/permissions.ts`. The EventBridge consumer and scheduled audit-outbox retry have a dead-letter queue, and API/queue alarms and log groups are configured.

To include the regional WAF web ACL with managed and rate-limit rules, use `--waf` on both commands. WAF has additional service charges. Once deployed, the runner retains the existing WAF on subsequent backend updates even when the flag is omitted.

```sh
node infrastructure/staging.mjs backend daanloop-deploy --waf --plan
node infrastructure/staging.mjs backend daanloop-deploy --waf
```

Choose the standard or WAF variant, rather than running both unnecessarily. The API has staging throttling regardless of WAF. The backend stack uses its CloudFormation output as the API base URL, including the stage and `/v1` prefix.

### 4.4 Build and publish the frontend

```sh
node infrastructure/staging.mjs publish daanloop-deploy
```

The script reads the deployed CloudFormation outputs, injects the real API URL, Cognito values and QR origin into the Vite production build, disables demo authentication, zips `frontend/dist`, and publishes it to the Amplify staging branch. It polls the Amplify job until success or failure. The generated artifact and local temporary outputs in `.deployment/` are ignored by Git. Only the public Cognito/API configuration enters the browser; the Secrets Manager value stays server-side.

#### Packaging note

Amplify serves the contents of the built `frontend/dist` directory. The archive must contain `index.html` at its root and asset paths such as `assets/index-<hash>.js` with forward slashes. Initial Windows-created ZIP deployments reported `SUCCEED` but returned 404 for the homepage or assets due to `./` prefixes and backslashes. Repackaging the same build with clean paths fixed the issue. Use the provided publish runner with Info-ZIP on Linux, macOS or WSL. Confirm root HTML, JavaScript, CSS, fonts and images return HTTP 200 after the job succeeds.

### 4.5 Verify deployment

```sh
node infrastructure/staging.mjs verify daanloop-deploy
```

It verifies health, all three public locations, authenticated-route denial without a token, CORS preflight, frontend SPA rewrites, and prints the frontend/API URLs. It verifies public smoke checks. The first admin is available and live direct login has been tested separately. A full authenticated donation-to-delivery walkthrough remains required for release acceptance.

## 5. Application accounts and full workflow verification

The initial application administrator has been created in Cognito and activated. Use the admin's credentials supplied securely by the owner. Application ADMIN group membership is separate from AWS IAM access.

If a future administrator needs provisioning, the AWS account owner can open [Cognito in Mumbai](https://ap-south-1.console.aws.amazon.com/cognito/v2/idp/user-pools?region=ap-south-1), select `daanloop-staging-staff`, create the approved identity with a temporary password and add it to the `ADMIN` group. The administrator signs in on `/login?role=admin` and chooses a new password. Do not record passwords or tokens in the repository. An applicant cannot register for ADMIN from the public signup page.

For volunteer/NGO onboarding, direct users to `/signup?role=volunteer` or `/signup?role=ngo`. They submit a registration request, then an admin opens **Registrations**, verifies details and approves the request with an initial password or rejects it. Account provisioning adds the assigned Cognito group. The administrator communicates the approved account details securely. Password reset is available in the login page through Cognito email recovery for verified emails.

1. Open the deployed frontend URL printed by the verify command.
2. Submit one volunteer and one NGO registration request with designated test identities. Approve both in **Admin → Registrations** and confirm each user can sign in to the correct role portal. Test rejection using an additional designated test request. Existing accounts are managed in **Directory**.
3. Sign out and create a small anonymous test donation from a drop point. Upload a valid JPEG/PNG/WebP photograph and keep the donation ID and tracking token. Verify that tracking returns `PENDING_COLLECTION`.
4. Sign in as the volunteer, create a collection batch and assign it. Check that only the assigned volunteer or an admin can view the donation photos, then collect and verify it. Confirm usable quantities enter inventory and donor tracking reflects the verification.
5. Sign in as the NGO and request available stock. As admin, approve and assign a delivery. As volunteer, pick up and dispatch it. As NGO, confirm receipt or report missing quantities.
6. Check stock movements, role-based visibility, notifications, audit logs and donor tracking. Test admin cancellation of an uncollected batch and confirm its donation claims are released.
7. Review [CloudWatch Logs](https://ap-south-1.console.aws.amazon.com/cloudwatch/home?region=ap-south-1#logsV2:log-groups), the `DaanloopStagingBackend` stack and its SQS DLQ. Confirm no unintended test data or errors before inviting more users.

A successful unauthenticated smoke check alone does not establish that the complete live workflow works. Share the staging URL and the results of the authenticated tests with the owner before production rollout.

## 6. Useful fixes and lookups

| Symptom | Action |
|---|---|
| `NoRegionError` | `aws configure set region ap-south-1 --profile daanloop-deploy` |
| `Your session has expired` | Re-run `aws login --profile daanloop-deploy --region ap-south-1` or the appropriate SSO login, then confirm identity. |
| `AccessDenied` | Check `aws sts get-caller-identity --profile daanloop-deploy`, confirm correct account and ask owner to check the specific denied permission. |
| `87 feature flags are not configured` | Informational CDK notice when no flag configuration is set. Check synth/diff exits successfully. |
| Cannot see tables in AWS console | Select `ap-south-1` (Mumbai), and confirm account ID. |
| CDK cannot assume deployment/file-publishing role | Owner verifies the teammate's permission policy and existing `CDKToolkit` trust policy; do not re-bootstrap the shared environment blindly. |
| Cognito redirects to its hosted login screen | Refresh the Amplify page and verify the latest deployed build. Current UI sends credentials directly to Cognito and stays on the application origin. Legacy callback URLs remain for prior sessions. |
| `USER_PASSWORD_AUTH flow not enabled` | Preview and deploy the `auth` action with the current `infrastructure/cognito.ts`, then publish the frontend. |
| Cannot sign in as admin | Confirm the application account is enabled and belongs to Cognito `ADMIN`. Complete first-time password activation if required. AWS root/IAM credentials are unrelated. |
| S3 upload CORS error | Verify the storage stack was updated using the auth step with the actual Amplify origin and validate API authorization. |
| Lambda `Runtime.ImportModuleError`/Sharp load error | Rebuild the Lambda artifact using the provided packaging script and check Node 24 + Linux x64 package selection. |
| Amplify upload failed or job timed out | Inspect the Amplify job, fix the cause, rerun the publish step. |
| Successful Amplify job but HTTP 404 or blank page | Inspect ZIP root and individual asset paths. Repackage the build with clean forward-slash paths and publish using the runner. |
| Application registration cannot be reviewed | Confirm `RegistrationRequests` table exists, backend registration endpoints are deployed and the signed-in user has the `ADMIN` group. |
| CloudFormation stack failed | Inspect stack events before retrying. A stack in `ROLLBACK_COMPLETE` requires investigation and explicit recovery before redeploy. Preserve existing data stacks. |

For a failed stack, use its exact stack name:

```sh
aws cloudformation describe-stack-events --stack-name DaanloopStagingBackend --profile daanloop-deploy --region ap-south-1 --max-items 15
```

To look up public deployment outputs:

```sh
aws cloudformation describe-stacks --stack-name DaanloopStagingHosting --profile daanloop-deploy --query 'Stacks[0].Outputs'
aws cloudformation describe-stacks --stack-name DaanloopStagingAuth --profile daanloop-deploy --query 'Stacks[0].Outputs'
aws cloudformation describe-stacks --stack-name DaanloopStagingBackend --profile daanloop-deploy --query 'Stacks[0].Outputs'
```

Do not run `cdk destroy` on the already deployed database or storage stacks. They have retention policies for data. Make changes through CDK, review diffs and retain backup/rollback plans. All these instructions are for the staging environment; a production deployment needs separate environment configuration, monitoring/retention and cost decisions and live validation.

## 7. Custom domain and production follow-up

The current application uses its default `amplifyapp.com` HTTPS origin. Once the owner confirms the purchased domain and DNS provider, add the domain in Amplify Hosting and verify the DNS records and managed HTTPS certificate. Update the CDK `frontendOrigin` configuration for API Gateway CORS, Lambda responses, Cognito callback/logout paths and S3 upload CORS. Ensure publishing injects the new canonical origin for QR code generation, then verify all routes, login, signup, uploads and QR links. Previously printed QR codes must continue resolving or be reprinted as required. Do not purchase or modify DNS until the owner confirms the exact domain.

The repository currently has a manual CDK/Amplify release process. Plan a separate production environment and automated GitHub Actions promotion after the staging walkthrough, cost/monitoring decisions and team review. Keep a record of the deployed commit, CloudFormation updates, Amplify job ID, test results and rollback plan.

## 8. Initial setup history and operational audit

The original staging deployment followed this order: configure the CLI region and verify the account, bootstrap CDK, deploy the database and seed the three campus locations, deploy storage, create Amplify hosting, update Cognito and photo upload CORS with the Amplify origin, deploy the backend, publish the frontend, verify the application, and provision the first application administrator. Later, the registration feature added one DynamoDB table, four API routes and the approval UI. The direct-login release updated the existing Cognito client and republished the frontend.

For historical reference, the initial bootstrap/database commands were equivalent to the following (replace `ACCOUNT_ID` and use an authorized profile on a fresh environment). The shared staging environment already has these resources.

```sh
aws configure set region ap-south-1 --profile daanloop-deploy
aws sts get-caller-identity --profile daanloop-deploy
npx cdk bootstrap aws://ACCOUNT_ID/ap-south-1 --profile daanloop-deploy
npx cdk --app "npx tsx infrastructure/database.ts" --profile daanloop-deploy synth
npx cdk --app "npx tsx infrastructure/database.ts" --profile daanloop-deploy diff
npx cdk --app "npx tsx infrastructure/database.ts" --profile daanloop-deploy deploy
```

The original seed records use `locationId`, `locationName`, unique opaque `qrReference` and `active: true` for `LOC-01` Girls' Hostel, `LOC-02` Boys' Hostel and `LOC-03` Residential Area. Preserve these records and existing references during ordinary updates. To inspect the current locations without exposing private credentials, use the public locations API or inspect the table in DynamoDB Mumbai.

For an operational audit, CloudTrail Event History is queried by region and time. Search writes using the `ReadOnly=false` lookup attribute. Project infrastructure is in Mumbai; global IAM actions can appear in US East (N. Virginia). Review login, user/policy changes, CloudFormation stack updates and unexpected resource creation in all enabled regions. Event History covers management events; data events such as individual DynamoDB item accesses are outside that view unless separately logged. The earlier four-hour audit confirmed database, storage, IAM, hosting and Cognito activity, including failed IAM-user sign-in attempts. One enabled region timed out. Current CloudFormation status, Amplify jobs and live smoke tests provide the deployment status. Use UTC timestamps for the CloudTrail query.

```sh
aws cloudtrail lookup-events --profile daanloop-deploy --region ap-south-1 \
  --lookup-attributes AttributeKey=ReadOnly,AttributeValue=false \
  --start-time 2026-12-19T07:00:00Z --end-time 2026-12-19T11:00:00Z
```

An owner needs CloudTrail read permission for audit queries. The teammate deployment policy does not grant broad account audit access by default. Keep exported audit data private and omit any sensitive request parameters.

## 9. Reference files

- `infrastructure/database.ts`, `storage.ts`: exact existing stack definitions.
- `infrastructure/hosting.ts`, `cognito.ts`, `backend.ts`: deployed CDK stack definitions.
- `infrastructure/permissions.ts`: per-handler domain-level IAM access.
- `infrastructure/build-lambda.mjs`, `verify-backend-template.mjs`: locked production Linux Lambda packaging and synthesized API/infrastructure validation.
- `infrastructure/staging.mjs`: step-by-step deployment, publish and HTTP smoke checks.
- `infrastructure/deployment-access.mjs`: account-owner-generated deployment access policy.
- `infrastructure/table-schemas.json`, `api-routes.json`: authoritative data schemas and active API routes.
- `docs/database.md`, `docs/api.md`: data and API architecture documentation.

AWS references: [CDK deployment](https://docs.aws.amazon.com/cdk/v2/guide/deploy.html), [CDK security](https://docs.aws.amazon.com/cdk/v2/guide/best-practices-security.html), [AWS CLI console login](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), [IAM Identity Center CLI configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html), [Amplify manual deployment](https://docs.aws.amazon.com/amplify/hosting/userguide/manual-deploys.html).
