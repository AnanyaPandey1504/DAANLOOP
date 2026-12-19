import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';

const app = new cdk.App();
const stack = new cdk.Stack(app, 'DaanloopStagingStorage', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' },
});

const allowedOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const frontendOrigin = app.node.tryGetContext('frontendOrigin');
if (typeof frontendOrigin === 'string') {
  const url = new URL(frontendOrigin);
  if (url.protocol !== 'https:' || url.origin !== frontendOrigin) {
    throw new Error('frontendOrigin must be an HTTPS origin without a path.');
  }
  allowedOrigins.push(url.origin);
}

const photos = new s3.Bucket(stack, 'DonationPhotos', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  encryption: s3.BucketEncryption.S3_MANAGED,
  enforceSSL: true,
  removalPolicy: cdk.RemovalPolicy.RETAIN,
  cors: [{
    allowedOrigins,
    allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.HEAD, s3.HttpMethods.PUT],
    allowedHeaders: ['content-type', 'content-length', 'x-amz-*'],
  }],
  lifecycleRules: [{
    id: 'ExpireAbandonedUploads',
    prefix: 'staging/',
    expiration: cdk.Duration.days(1),
  }],
});

const pepper = new secretsmanager.Secret(stack, 'TrackingPepper', {
  secretName: 'daanloop/staging/tracking-pepper',
  generateSecretString: { passwordLength: 64, excludePunctuation: true },
  removalPolicy: cdk.RemovalPolicy.RETAIN,
});

new cdk.CfnOutput(stack, 'S3_PHOTOS_BUCKET', { value: photos.bucketName });
new cdk.CfnOutput(stack, 'TOKEN_PEPPER_SECRET_ARN', { value: pepper.secretArn });
app.synth();
