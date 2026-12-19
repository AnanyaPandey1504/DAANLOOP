# DAANLOOP AWS staging deployment handoff

This guide is for the teammate completing the DAANLOOP deployment in the account owner's existing AWS account. The code is on `main`. The commands use AWS CLI v2, CDK v2 and temporary AWS credentials. Run them from the repository root on Linux, macOS or WSL with Node.js 24, npm 11+, AWS CLI, Git and the `zip` command installed. The commands work in Fish and Bash.

## 1. Existing resources and remaining work

Region: **Asia Pacific (Mumbai), `ap-south-1`**. Environment: **staging**.

The following stacks were confirmed deployed when the handoff was prepared:

| CloudFormation stack | Status | Resources |
|---|---|---|
| `CDKToolkit` | CREATE_COMPLETE | Standard CDK deployment roles, asset bucket and bootstrap resources |
| `DaanloopStagingDatabase` | CREATE_COMPLETE | Ten `daanloop-staging-*` DynamoDB tables, indexes and TTL settings |
| `DaanloopStagingStorage` | CREATE_COMPLETE | Private donation-photo bucket and Secrets Manager tracking pepper |
| `DaanloopStagingHosting` | To deploy | Amplify static hosting application and `staging` branch |
| `DaanloopStagingAuth` | To deploy | Cognito user pool, public OAuth client, login domain and ADMIN/VOLUNTEER/NGO groups |
| `DaanloopStagingBackend` | To deploy | Lambda handlers, REST API, Cognito authorizer, EventBridge bus and scheduled retry, dead-letter queue, CloudWatch logs/alarms and optional WAF |

All ten DynamoDB tables were active, the three campus locations were seeded, and the photo bucket's four public access blocks were enabled. The deployment runner reuses the existing stacks. It does not recreate the database, bucket, secret or seed records. It updates the existing S3 CORS rules in place to include the final Amplify origin.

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

Check the returned account ID against the one supplied by the owner. If the identity is the wrong AWS account, stop and sign in to the correct one. If credentials expire, repeat the appropriate login command. Each script command below includes the profile explicitly.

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

If you already have a clone, pull `main` into your working branch instead of cloning again. The `status` action checks the three existing stacks and prints their state. With a local DynamoDB emulator running, `env DYNAMODB_ENDPOINT=http://127.0.0.1:8000 npm --workspace backend test` also enables the production-handler integration test. It uses isolated temporary localhost tables. If a required stack is missing, confirm you are in the correct account and region. For this existing deployment, skip database bootstrap, table creation and seed commands. Do not hardcode account IDs, physical bucket names, app IDs or secrets into the source files.

## 4. Deploy the remaining infrastructure, in order

The `staging.mjs` runner reads outputs from existing CloudFormation stacks and passes their values to CDK. It prints a CDK diff before each deploy. Add `--plan` to preview a step without executing `cdk deploy`. CDK diff may use a temporary CloudFormation change set for its preview. Review each change and respond to CDK's approval prompts. The real deployment creates billable AWS resources. All stages use Mumbai.

### 4.1 Amplify hosting

```sh
node infrastructure/staging.mjs hosting daanloop-deploy --plan
node infrastructure/staging.mjs hosting daanloop-deploy
```

This creates the static Amplify app and its `staging` branch, giving us a stable HTTPS origin for API CORS, S3 CORS and Cognito callbacks. The React app is published later, after the API is ready. No GitHub access token is needed because the frontend is published as a build archive.

### 4.2 Cognito and upload CORS

```sh
node infrastructure/staging.mjs auth daanloop-deploy --plan
node infrastructure/staging.mjs auth daanloop-deploy
```

The runner reads the actual Amplify HTTPS address, updates only the S3 origin allowlist in the existing storage stack and creates/updates the Cognito stack. The user pool has admin-only account creation, email sign-in, a password policy, the three application role groups and an authorization-code OAuth client without a client secret for the browser. The Amplify callback and logout URLs are included automatically. Local callback origins are retained for development.

### 4.3 Lambda, API Gateway and events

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

### 4.5 Verify deployment

```sh
node infrastructure/staging.mjs verify daanloop-deploy
```

It verifies health, all three public locations, authenticated-route denial without a token, CORS preflight, frontend SPA rewrites, and prints the frontend/API URLs. The full signed-in workflow still needs the initial admin user and a browser test.

## 5. Create the initial application admin and test the full workflow

The account owner should open [Cognito in Mumbai](https://ap-south-1.console.aws.amazon.com/cognito/v2/idp/user-pools?region=ap-south-1), select the `daanloop-staging-staff` pool, create the initial user using the desired email and a temporary password, and add that user to the `ADMIN` group. The owner signs in through the deployed `/login` and changes the temporary password. Keep the password out of Git and chat.

1. Open the deployed frontend URL printed by the verify command.
2. Sign in as the admin. Create a volunteer and an NGO account in the Directory tab using test accounts.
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
| `AccessDenied` | Check `aws sts get-caller-identity --profile daanloop-deploy`, confirm correct account and ask owner to check the specific denied permission. |
| `87 feature flags are not configured` | Informational CDK notice when no flag configuration is set. Check synth/diff exits successfully. |
| Cannot see tables in AWS console | Select `ap-south-1` (Mumbai), and confirm account ID. |
| CDK cannot assume deployment/file-publishing role | Owner verifies the teammate's permission policy and existing `CDKToolkit` trust policy; do not re-bootstrap the shared environment blindly. |
| Frontend login `redirect_mismatch` | Check actual Amplify URL matches the Cognito callback/logout URLs; re-run the auth step. |
| S3 upload CORS error | Verify the storage stack was updated using the auth step with the actual Amplify origin and validate API authorization. |
| Lambda `Runtime.ImportModuleError`/Sharp load error | Rebuild the Lambda artifact using the provided packaging script and check Node 24 + Linux x64 package selection. |
| Amplify upload failed or job timed out | Inspect the Amplify job, fix the cause, rerun the publish step. |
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

## 7. Reference files

- `infrastructure/database.ts`, `storage.ts`: exact existing stack definitions.
- `infrastructure/hosting.ts`, `cognito.ts`, `backend.ts`: remaining CDK stacks.
- `infrastructure/permissions.ts`: per-handler domain-level IAM access.
- `infrastructure/build-lambda.mjs`, `verify-backend-template.mjs`: locked production Linux Lambda packaging and synthesized API/infrastructure validation.
- `infrastructure/staging.mjs`: step-by-step deployment, publish and HTTP smoke checks.
- `infrastructure/deployment-access.mjs`: account-owner-generated deployment access policy.
- `infrastructure/table-schemas.json`, `api-routes.json`: authoritative data schemas and active API routes.
- `docs/database.md`, `docs/api.md`: data and API architecture documentation.

AWS references: [CDK deployment](https://docs.aws.amazon.com/cdk/v2/guide/deploy.html), [CDK security](https://docs.aws.amazon.com/cdk/v2/guide/best-practices-security.html), [AWS CLI console login](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), [IAM Identity Center CLI configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html), [Amplify manual deployment](https://docs.aws.amazon.com/amplify/hosting/userguide/manual-deploys.html).
