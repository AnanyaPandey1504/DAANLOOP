import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const templatePath = process.argv[2];
if (!templatePath) throw new Error('Usage: node infrastructure/verify-backend-template.mjs <synthesized-template.json>');
const manifest = JSON.parse(readFileSync(new URL('./api-routes.json', import.meta.url), 'utf8'));
const { Resources: resources } = JSON.parse(readFileSync(templatePath, 'utf8'));
const all = Object.entries(resources);
const methods = new Map();
function resourcePath(reference) {
  if (reference['Fn::GetAtt']) return '';
  const resource = resources[reference.Ref];
  assert.equal(resource.Type, 'AWS::ApiGateway::Resource');
  return resourcePath(resource.Properties.ParentId) + '/' + resource.Properties.PathPart;
}
for (const [, resource] of all) {
  if (resource.Type !== 'AWS::ApiGateway::Method' || resource.Properties.HttpMethod === 'OPTIONS') continue;
  const method = resource.Properties;
  const path = resourcePath(method.ResourceId);
  const fn = method.Integration.Uri['Fn::Join'][1].find(part => typeof part === 'object' && part['Fn::GetAtt'])['Fn::GetAtt'][0];
  methods.set(method.HttpMethod + ' ' + path, { method, handler: resources[fn].Properties.Handler });
}
assert.equal(methods.size, manifest.routes.length);
for (const route of manifest.routes) {
  const observed = methods.get(route.method + ' ' + route.path);
  assert.ok(observed, `Missing ${route.method} ${route.path}`);
  assert.equal(observed.handler, route.handler);
  assert.equal(observed.method.AuthorizationType, route.roles.length ? 'COGNITO_USER_POOLS' : 'NONE', route.path);
}
const functions = all.filter(([, resource]) => resource.Type === 'AWS::Lambda::Function');
for (const consumer of manifest.eventConsumers) assert.ok(functions.some(([, fn]) => fn.Properties.Handler === consumer.handler), consumer.handler);
for (const [, fn] of functions) {
  const { Handler: handler, Role: role, Runtime: runtime, Architectures: architectures } = fn.Properties;
  const roleId = role['Fn::GetAtt'][0];
  const policies = all.filter(([, resource]) => resource.Type === 'AWS::IAM::Policy' && resource.Properties.Roles?.some(item => item.Ref === roleId));
  const policy = JSON.stringify(policies);
  const tokenAccess = ['handlers/donations/index.submitDonation', 'handlers/donations/index.trackDonation'].includes(handler);
  assert.equal(policy.includes('daanloop-staging-TrackingTokens'), tokenAccess, `Tracking token policy for ${handler}`);
  assert.equal(policy.includes('secretsmanager:GetSecretValue'), tokenAccess, `Pepper secret policy for ${handler}`);
  assert.equal(runtime, 'nodejs24.x');
  assert.deepEqual(architectures, ['x86_64']);
}
assert.equal(all.filter(([, resource]) => resource.Type === 'AWS::Lambda::EventInvokeConfig').length, manifest.eventConsumers.length, 'Each event consumer must have asynchronous failure handling');
assert.ok(all.length <= 500, `CloudFormation resource limit exceeded: ${all.length}`);
console.log(`Verified ${manifest.routes.length} API integrations, ${manifest.eventConsumers.length} event consumers, Lambda runtime, token isolation and ${all.length} CloudFormation resources.`);
