import * as cdk from 'aws-cdk-lib';
import * as apiGateway from 'aws-cdk-lib/aws-apigateway';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as destinations from 'aws-cdk-lib/aws-lambda-destinations';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as waf from 'aws-cdk-lib/aws-wafv2';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { accessFor, type HandlerAccess, type TableName } from './permissions';

interface TableSchema { name: TableName; environment: string; indexes: { name: string }[] }
interface Route { method: string; path: string; handler: string; roles: string[] }
interface Consumer { source: string; handler: string; schedule?: string }
const { tables: schemas } = JSON.parse(readFileSync(join(__dirname, 'table-schemas.json'), 'utf8')) as { tables: TableSchema[] };
const { routes, eventConsumers } = JSON.parse(readFileSync(join(__dirname, 'api-routes.json'), 'utf8')) as { routes: Route[]; eventConsumers: Consumer[] };

const app = new cdk.App();
const stack = new cdk.Stack(app, 'DaanloopStagingBackend', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' },
});
function required(name: string): string {
  const value = app.node.tryGetContext(name);
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing CDK context ${name}. Run the staging deployment script.`);
  return value;
}
const frontendOrigin = required('frontendOrigin');
const frontendUrl = new URL(frontendOrigin);
if (frontendUrl.protocol !== 'https:' || frontendUrl.origin !== frontendOrigin) throw new Error('frontendOrigin must be an HTTPS origin.');
const photos = s3.Bucket.fromBucketName(stack, 'ExistingPhotos', required('photosBucket'));
const pepper = secretsmanager.Secret.fromSecretCompleteArn(stack, 'ExistingPepper', required('pepperArn'));
const pool = cognito.UserPool.fromUserPoolId(stack, 'ExistingUserPool', required('userPoolId'));
const tableMap = new Map<TableName, { table: dynamodb.ITable; environment: string }>();
for (const schema of schemas) {
  const table = dynamodb.Table.fromTableAttributes(stack, `Existing${schema.name}`, {
    tableName: `daanloop-staging-${schema.name}`,
    globalIndexes: schema.indexes.map(index => index.name),
  });
  tableMap.set(schema.name, { table, environment: schema.environment });
}

const assetDirectory = resolve(__dirname, '../.deployment/lambda');
if (!existsSync(join(assetDirectory, 'handlers', 'health.js'))) throw new Error('Run node infrastructure/build-lambda.mjs first.');
const code = lambda.Code.fromAsset(assetDirectory);
const bus = new events.EventBus(stack, 'OperationalEvents', { eventBusName: 'daanloop-staging-events' });
const deadLetters = new sqs.Queue(stack, 'EventDeadLetters', {
  encryption: sqs.QueueEncryption.SQS_MANAGED,
  enforceSSL: true,
  retentionPeriod: cdk.Duration.days(14),
});
const roles = new Map<string, iam.Role>();
function roleFor(access: HandlerAccess): iam.Role {
  const key = JSON.stringify(access);
  const existing = roles.get(key);
  if (existing) return existing;
  const role = new iam.Role(stack, `HandlerRole${createHash('sha256').update(key).digest('hex').slice(0, 12)}`, {
    assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole')],
  });
  for (const name of new Set([...(access.read ?? []), ...(access.write ?? [])])) {
    const { table } = tableMap.get(name)!;
    if (name === 'RegistrationRequests' && access.registrationSubmit) {
      role.addToPolicy(new iam.PolicyStatement({ actions: ['dynamodb:PutItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem'], resources: [table.tableArn] }));
    } else if (name === 'TrackingTokens') {
      // Only submit and tracking functions receive these individual token-table actions.
      role.addToPolicy(new iam.PolicyStatement({
        actions: access.write?.includes(name) ? ['dynamodb:PutItem'] : ['dynamodb:GetItem'],
        resources: [table.tableArn],
      }));
    } else if (access.write?.includes(name)) table.grantReadWriteData(role);
    else table.grantReadData(role);
  }
  if (access.events) bus.grantPutEventsTo(role);
  if (access.pepper) pepper.grantRead(role);
  if (access.photos === 'upload') photos.grantPut(role, 'staging/*');
  if (access.photos === 'submit') {
    photos.grantRead(role, 'staging/*');
    photos.grantPut(role, 'donations/*');
    photos.grantDelete(role, 'staging/*');
    photos.grantDelete(role, 'donations/*');
  }
  if (access.photos === 'read') photos.grantRead(role, 'donations/*');
  if (access.registrationSubmit) {
    // Public registration can only stage a disabled, ungrouped user in Cognito (never enable or assign role groups).
    role.addToPolicy(new iam.PolicyStatement({
      actions: ['cognito-idp:AdminCreateUser', 'cognito-idp:AdminDisableUser', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:AdminDeleteUser'],
      resources: [pool.userPoolArn],
    }));
  }
  if (access.directory) {
    const actions = ['cognito-idp:ListUsersInGroup'];
    if (access.directory === 'write') actions.push(
      'cognito-idp:AdminCreateUser', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:AdminAddUserToGroup',
      'cognito-idp:AdminDeleteUser', 'cognito-idp:AdminDisableUser', 'cognito-idp:AdminEnableUser',
      'cognito-idp:AdminUserGlobalSignOut', 'cognito-idp:AdminListGroupsForUser',
    );
    role.addToPolicy(new iam.PolicyStatement({ actions, resources: [pool.userPoolArn] }));
  }
  roles.set(key, role);
  return role;
}

const functions = new Map<string, lambda.Function>();
function functionFor(handler: string): lambda.Function {
  const existing = functions.get(handler);
  if (existing) return existing;
  const access = accessFor(handler);
  const id = handler.replace(/^handlers\//, '').replace(/[^a-zA-Z0-9]/g, '-') + '-' + createHash('sha256').update(handler).digest('hex').slice(0, 6);
  const environment: Record<string, string> = { ALLOWED_ORIGIN: frontendOrigin, NODE_OPTIONS: '--enable-source-maps' };
  for (const name of new Set([...(access.read ?? []), ...(access.write ?? [])])) {
    const { table, environment: variable } = tableMap.get(name)!;
    environment[variable] = table.tableName;
  }
  if (access.events) environment.EVENT_BUS_NAME = bus.eventBusName;
  if (access.photos) environment.S3_PHOTOS_BUCKET = photos.bucketName;
  if (access.pepper) environment.TOKEN_PEPPER_SECRET_ARN = pepper.secretArn;
  if (access.directory || access.registrationSubmit) environment.COGNITO_USER_POOL_ID = pool.userPoolId;
  const fn = new lambda.Function(stack, `Fn-${id}`, {
    runtime: lambda.Runtime.NODEJS_24_X,
    architecture: lambda.Architecture.X86_64,
    code, handler, environment,
    role: roleFor(access),
    memorySize: access.photos === 'submit' ? 1024 : 256,
    timeout: cdk.Duration.seconds(handler.includes('retry-events') ? 120 : 28),
    logGroup: new logs.LogGroup(stack, `Logs-${id}`, { retention: logs.RetentionDays.TWO_WEEKS }),
  });
  functions.set(handler, fn);
  return fn;
}

const apiLogs = new logs.LogGroup(stack, 'ApiAccessLogs', { retention: logs.RetentionDays.TWO_WEEKS });
const api = new apiGateway.RestApi(stack, 'DaanloopApi', {
  restApiName: 'daanloop-staging-api',
  endpointTypes: [apiGateway.EndpointType.REGIONAL],
  cloudWatchRole: true,
  cloudWatchRoleRemovalPolicy: cdk.RemovalPolicy.RETAIN,
  deployOptions: {
    stageName: 'staging',
    accessLogDestination: new apiGateway.LogGroupLogDestination(apiLogs),
    accessLogFormat: apiGateway.AccessLogFormat.jsonWithStandardFields({ caller: false, httpMethod: true, ip: false, protocol: true, requestTime: true, resourcePath: true, responseLength: true, status: true, user: false }),
    dataTraceEnabled: false,
    loggingLevel: apiGateway.MethodLoggingLevel.ERROR,
    metricsEnabled: true,
    throttlingRateLimit: 50,
    throttlingBurstLimit: 100,
  },
  defaultCorsPreflightOptions: { allowOrigins: [frontendOrigin], allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'], allowHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Donation-Draft'] },
});
const authorizer = new apiGateway.CognitoUserPoolsAuthorizer(stack, 'StaffAuthorizer', {
  cognitoUserPools: [pool],
  // The frontend sends a Cognito ID token. Restrict its audience to this web client.
  identitySource: 'method.request.header.Authorization',
  resultsCacheTtl: cdk.Duration.seconds(0),
});
// Pin the REST Cognito authorizer's audience using its ID-token validation expression.
(authorizer.node.defaultChild as apiGateway.CfnAuthorizer).identityValidationExpression = `^${required('clientId').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;

for (const route of routes) {
  let resource: apiGateway.IResource = api.root;
  for (const part of route.path.split('/').filter(Boolean)) {
    resource = resource.getResource(part) ?? resource.addResource(part);
  }
  resource.addMethod(route.method, new apiGateway.LambdaIntegration(functionFor(route.handler), { allowTestInvoke: false }), route.roles.length ? {
    authorizationType: apiGateway.AuthorizationType.COGNITO, authorizer,
  } : { authorizationType: apiGateway.AuthorizationType.NONE });
}
for (const [id, type] of [['Default4xx', apiGateway.ResponseType.DEFAULT_4XX], ['Default5xx', apiGateway.ResponseType.DEFAULT_5XX]] as const) {
  api.addGatewayResponse(id, {
    type,
    responseHeaders: {
      'Access-Control-Allow-Origin': `'${frontendOrigin}'`,
      'Access-Control-Allow-Headers': "'Content-Type,Authorization,Idempotency-Key,X-Donation-Draft'",
      'Access-Control-Allow-Methods': "'GET,POST,PATCH,PUT,DELETE,OPTIONS'",
    },
  });
}

for (const consumer of eventConsumers) {
  const rule = new events.Rule(stack, consumer.schedule ? 'RetryPendingEvents' : 'DispatchDomainEvents', consumer.schedule ? {
    schedule: events.Schedule.expression(consumer.schedule),
  } : { eventBus: bus, eventPattern: { source: [consumer.source] } });
  const consumerFunction = functionFor(consumer.handler);
  consumerFunction.configureAsyncInvoke({ onFailure: new destinations.SqsDestination(deadLetters), retryAttempts: 2, maxEventAge: cdk.Duration.hours(2) });
  rule.addTarget(new targets.LambdaFunction(consumerFunction, {
    deadLetterQueue: deadLetters,
    retryAttempts: 5,
    maxEventAge: cdk.Duration.hours(2),
  }));
}
new cloudwatch.Alarm(stack, 'EventDeadLetterAlarm', {
  metric: deadLetters.metricApproximateNumberOfMessagesVisible(),
  threshold: 1, evaluationPeriods: 1,
  treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
});
new cloudwatch.Alarm(stack, 'ApiServerErrorAlarm', {
  metric: api.metricServerError({ period: cdk.Duration.minutes(5), statistic: 'Sum' }),
  threshold: 5, evaluationPeriods: 1,
  treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
});

// Optional managed WAF for staging (additional per-rule/request charges).
if (app.node.tryGetContext('enableWaf') === 'true') {
  const visibility = (metricName: string) => ({ cloudWatchMetricsEnabled: true, sampledRequestsEnabled: false, metricName });
  const acl = new waf.CfnWebACL(stack, 'PublicApiProtection', {
    scope: 'REGIONAL', defaultAction: { allow: {} }, visibilityConfig: visibility('DaanloopStagingWaf'),
    rules: [
      { name: 'IpRateLimit', priority: 0, action: { block: {} }, statement: { rateBasedStatement: { aggregateKeyType: 'IP', limit: 600 } }, visibilityConfig: visibility('IpRateLimit') },
      { name: 'CommonRules', priority: 1, overrideAction: { none: {} }, statement: { managedRuleGroupStatement: {
        vendorName: 'AWS', name: 'AWSManagedRulesCommonRuleSet',
        // Verification payloads for large batches legitimately exceed the default 8 KB body limit.
        ruleActionOverrides: [{ name: 'SizeRestrictions_BODY', actionToUse: { count: {} } }],
      } }, visibilityConfig: visibility('CommonRules') },
    ],
  });
  const association = new waf.CfnWebACLAssociation(stack, 'ProtectRestApi', {
    webAclArn: acl.attrArn, resourceArn: `arn:${stack.partition}:apigateway:${stack.region}::/restapis/${api.restApiId}/stages/${api.deploymentStage.stageName}`,
  });
  association.node.addDependency(api.deploymentStage);
}
new cdk.CfnOutput(stack, 'ApiBaseUrl', { value: `${api.url}v1` });
new cdk.CfnOutput(stack, 'EventBusName', { value: bus.eventBusName });
new cdk.CfnOutput(stack, 'DeadLetterQueueUrl', { value: deadLetters.queueUrl });
app.synth();
