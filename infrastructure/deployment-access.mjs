// Run as the account owner to print an IAM policy for a trusted staging deployer.
// This reads the existing bootstrap role names and makes no IAM changes.
import { execFileSync } from 'node:child_process';
const profile = process.argv[2];
if (!profile || profile.startsWith('-')) throw new Error('Usage: node infrastructure/deployment-access.mjs <owner-aws-profile>');
const region = 'ap-south-1';
const aws = args => JSON.parse(execFileSync('aws', [...args, '--profile', profile, '--region', region, '--output', 'json', '--no-cli-pager'], { encoding: 'utf8' }));
const account = aws(['sts', 'get-caller-identity']).Account;
const resources = aws(['cloudformation', 'list-stack-resources', '--stack-name', 'CDKToolkit']).StackResourceSummaries;
const roleNames = ['DeploymentActionRole', 'FilePublishingRole', 'LookupRole'];
const roleArns = roleNames.map(name => {
  const role = resources.find(resource => resource.LogicalResourceId === name && resource.ResourceType === 'AWS::IAM::Role');
  if (!role) throw new Error(`Bootstrap role ${name} not found.`);
  return `arn:aws:iam::${account}:role/${role.PhysicalResourceId}`;
});
const stackArn = `arn:aws:cloudformation:${region}:${account}:stack`;
const amplifyBranch = `arn:aws:amplify:${region}:${account}:apps/*/branches/staging`;
const policy = { Version: '2012-10-17', Statement: [
  { Sid: 'AssumeCdkBootstrapRoles', Effect: 'Allow', Action: ['sts:AssumeRole', 'sts:TagSession'], Resource: roleArns },
  { Sid: 'InspectDeploymentStacks', Effect: 'Allow', Action: ['cloudformation:DescribeStacks', 'cloudformation:ListStackResources', 'cloudformation:DescribeStackEvents'], Resource: [`${stackArn}/CDKToolkit/*`, `${stackArn}/DaanloopStaging*/*`] },
  { Sid: 'ListStackStatus', Effect: 'Allow', Action: 'cloudformation:ListStacks', Resource: '*' },
  { Sid: 'ReadBootstrapVersion', Effect: 'Allow', Action: ['ssm:GetParameter', 'ssm:GetParameters'], Resource: `arn:aws:ssm:${region}:${account}:parameter/cdk-bootstrap/hnb659fds/version` },
  { Sid: 'PublishTaggedStagingBranch', Effect: 'Allow', Action: ['amplify:CreateDeployment', 'amplify:StartDeployment'], Resource: amplifyBranch, Condition: { StringEquals: { 'aws:ResourceTag/Project': 'DAANLOOP', 'aws:ResourceTag/Environment': 'staging' } } },
  { Sid: 'ReadStagingPublishJob', Effect: 'Allow', Action: 'amplify:GetJob', Resource: `${amplifyBranch}/jobs/*` },
] };
console.log(JSON.stringify(policy, null, 2));
