import * as cdk from 'aws-cdk-lib';
import * as amplify from 'aws-cdk-lib/aws-amplify';

const app = new cdk.App();
const stack = new cdk.Stack(app, 'DaanloopStagingHosting', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' },
});

const tags = [{ key: 'Project', value: 'DAANLOOP' }, { key: 'Environment', value: 'staging' }];
const web = new amplify.CfnApp(stack, 'Frontend', {
  name: 'daanloop-staging',
  platform: 'WEB',
  tags,
  customRules: [{
    source: '</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|otf|map|json|webp|avif)$)([^.]+$)/>',
    target: '/index.html',
    status: '200',
  }],
});
const branchName = 'staging';
const branch = new amplify.CfnBranch(stack, 'StagingBranch', {
  appId: web.attrAppId,
  branchName,
  enableAutoBuild: false,
  stage: 'DEVELOPMENT',
  tags,
});
new cdk.CfnOutput(stack, 'AppId', { value: web.attrAppId });
new cdk.CfnOutput(stack, 'BranchName', { value: branch.branchName });
new cdk.CfnOutput(stack, 'FrontendOrigin', { value: `https://${branchName}.${web.attrDefaultDomain}` });
app.synth();
