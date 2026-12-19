import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const { tables } = JSON.parse(readFileSync(join(__dirname, 'table-schemas.json'), 'utf8'));
const app = new cdk.App();
const stack = new cdk.Stack(app, 'DaanloopStagingDatabase', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' },
});
const stringKey = (name: string) => ({ name, type: dynamodb.AttributeType.STRING });

for (const schema of tables) {
  const table = new dynamodb.Table(stack, schema.name, {
    tableName: `daanloop-staging-${schema.name}`,
    partitionKey: stringKey(schema.partitionKey),
    sortKey: schema.sortKey ? stringKey(schema.sortKey) : undefined,
    billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
    timeToLiveAttribute: schema.ttl,
    removalPolicy: cdk.RemovalPolicy.RETAIN,
  });
  for (const index of schema.indexes) {
    table.addGlobalSecondaryIndex({
      indexName: index.name,
      partitionKey: stringKey(index.partitionKey),
      sortKey: index.sortKey ? stringKey(index.sortKey) : undefined,
      projectionType: dynamodb.ProjectionType.ALL,
    });
  }
  new cdk.CfnOutput(stack, schema.environment, { value: table.tableName });
}
app.synth();
