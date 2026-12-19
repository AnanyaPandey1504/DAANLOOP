import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';

const app = new cdk.App();
const stack = new cdk.Stack(app, 'DaanloopStagingAuth', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' },
});

const origins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const frontendOrigin = app.node.tryGetContext('frontendOrigin');
if (typeof frontendOrigin === 'string') {
  const url = new URL(frontendOrigin);
  if (url.protocol !== 'https:' || url.origin !== frontendOrigin) {
    throw new Error('frontendOrigin must be an HTTPS origin without a path.');
  }
  origins.push(url.origin);
}

const pool = new cognito.UserPool(stack, 'StaffUserPool', {
  userPoolName: 'daanloop-staging-staff',
  selfSignUpEnabled: false,
  signInAliases: { email: true },
  signInCaseSensitive: false,
  autoVerify: { email: true },
  standardAttributes: { email: { required: true, mutable: true }, fullname: { required: false, mutable: true } },
  accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
  passwordPolicy: {
    minLength: 10,
    requireLowercase: true,
    requireUppercase: true,
    requireDigits: true,
    requireSymbols: true,
  },
  featurePlan: cognito.FeaturePlan.LITE,
  removalPolicy: cdk.RemovalPolicy.RETAIN,
});

const client = pool.addClient('FrontendClient', {
  userPoolClientName: 'daanloop-staging-web',
  generateSecret: false,
  preventUserExistenceErrors: true,
  authFlows: { userPassword: true, userSrp: true, custom: true },
  enableTokenRevocation: true,
  supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.COGNITO],
  oAuth: {
    flows: { authorizationCodeGrant: true },
    scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
    callbackUrls: origins.map(origin => `${origin}/auth/callback`),
    logoutUrls: origins.map(origin => `${origin}/login`),
  },
});

const domain = pool.addDomain('LoginDomain', {
  cognitoDomain: { domainPrefix: `daanloop-staging-${stack.account}` },
  managedLoginVersion: cognito.ManagedLoginVersion.CLASSIC_HOSTED_UI,
});

for (const role of ['ADMIN', 'VOLUNTEER', 'NGO']) {
  new cognito.CfnUserPoolGroup(stack, `${role}Group`, {
    userPoolId: pool.userPoolId,
    groupName: role,
  });
}

new cdk.CfnOutput(stack, 'UserPoolId', { value: pool.userPoolId });
new cdk.CfnOutput(stack, 'ClientId', { value: client.userPoolClientId });
new cdk.CfnOutput(stack, 'CognitoDomain', { value: domain.baseUrl() });
app.synth();
