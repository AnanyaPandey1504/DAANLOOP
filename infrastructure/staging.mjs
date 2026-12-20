import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const region = 'ap-south-1';
const [action, profile, ...options] = process.argv.slice(2);
const validActions = ['status', 'database', 'hosting', 'auth', 'backend', 'publish', 'verify'];
if (!validActions.includes(action) || !profile || profile.startsWith('-') || options.some(option => option !== '--waf' && option !== '--plan')) {
  console.error('Usage: node infrastructure/staging.mjs <status|database|hosting|auth|backend|publish|verify> <aws-profile> [--plan] [--waf]');
  process.exit(1);
}
const planOnly = options.includes('--plan');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
function command(program, args, { cwd = root, env = process.env, capture = false } = {}) {
  const result = spawnSync(program, args, { cwd, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', shell: process.platform === 'win32' && program.endsWith('.cmd'), maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) {
    // Amplify create-deployment returns an upload URL on stdout. Never log captured stdout.
    if (capture && result.stderr) console.error(result.stderr.trim());
    throw new Error(`${program} ${args[0]} failed (${result.status ?? result.error?.message})`);
  }
  return result.stdout;
}
function aws(args) {
  return JSON.parse(command('aws', [...args, '--profile', profile, '--region', region, '--output', 'json', '--no-cli-pager'], { capture: true }));
}
function stack(name) {
  const result = aws(['cloudformation', 'describe-stacks', '--stack-name', name]);
  const row = result.Stacks[0];
  if (!['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'].includes(row.StackStatus)) {
    throw new Error(`${name} is in ${row.StackStatus}; resolve it in CloudFormation before continuing.`);
  }
  return Object.fromEntries((row.Outputs ?? []).map(({ OutputKey, OutputValue }) => [OutputKey, OutputValue]));
}
function value(outputs, key) {
  if (!outputs[key]) throw new Error(`Missing expected CloudFormation output ${key}`);
  return outputs[key];
}

function deploy(component, context = {}) {
  const cdk = join(root, 'node_modules', 'aws-cdk', 'bin', 'cdk');
  const args = [
    '--app',
    `npx --no-install tsx infrastructure/${component}.ts`,
    '--profile',
    profile,
    '--output',
    join(root, '.deployment', 'cdk', component),
  ];

  for (const [key, val] of Object.entries(context)) {
    args.push('-c', `${key}=${val}`);
  }

  command(process.execPath, [cdk, ...args, 'diff']);

  if (component === 'backend') {
    command(process.execPath, [
      'infrastructure/verify-backend-template.mjs',
      join(root, '.deployment', 'cdk', component, 'DaanloopStagingBackend.template.json'),
    ]);
  }

  if (!planOnly) {
    command(process.execPath, [cdk, ...args, 'deploy']);
  }
}

const identity = aws(['sts', 'get-caller-identity']);
console.log(`AWS account ${identity.Account}, region ${region}, profile ${profile}.`);

// This handoff intentionally expects the already deployed stacks rather than re-creating
// their data. A missing stack fails immediately before modifying other resources.
stack('CDKToolkit');
stack('DaanloopStagingDatabase');
const storage = stack('DaanloopStagingStorage');
const photosBucket = value(storage, 'S3PHOTOSBUCKET');
const pepperArn = value(storage, 'TOKENPEPPERSECRETARN');

// Amplify can report success even when only index.html is reachable.
async function verifyFrontend(origin, expectedHtml) {
  const page = await fetch(origin, { signal: AbortSignal.timeout(30000) });
  assert.ok(page.ok, `Homepage returned HTTP ${page.status}`);
  const html = await page.text();
  assert.ok(html.includes('id="root"'), 'Missing frontend root element');
  const assets = [...html.matchAll(/(?:src|href)="(\/(?:assets|fonts)\/[^"]+)"/g)].map(match => match[1]);
  assert.ok(assets.some(path => path.endsWith('.js')), 'Missing application script');
  assert.ok(assets.some(path => path.endsWith('.css')), 'Missing application stylesheet');
  if (expectedHtml) assert.equal(html, expectedHtml, 'Amplify is serving a different build');
  await Promise.all(assets.map(async path => {
    const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(30000) });
    assert.ok(response.ok, `${path} returned HTTP ${response.status}`);
    const type = response.headers.get('content-type') ?? '';
    const expected = path.endsWith('.js') ? /javascript/ : path.endsWith('.css') ? /text\/css/ : /font|woff/;
    assert.match(type, expected, `${path} returned unexpected content type ${type}`);
    assert.ok((await response.arrayBuffer()).byteLength, `${path} is empty`);
  }));
  console.log(`Homepage and ${assets.length} frontend assets verified`);
}

async function main() {
  if (action === 'status') {
    const result = aws(['cloudformation', 'list-stacks']);
    for (const item of result.StackSummaries.filter(item => item.StackName === 'CDKToolkit' || item.StackName.startsWith('DaanloopStaging'))) {
      if (item.StackStatus !== 'DELETE_COMPLETE') console.log(item.StackName, item.StackStatus);
    }
    return;
  }
  if (action === 'database') {
    deploy('database');
    return;
  }
  if (action === 'hosting') {
    deploy('hosting');
    return;
  }
  const hosting = stack('DaanloopStagingHosting');
  const frontendOrigin = value(hosting, 'FrontendOrigin');
  if (action === 'auth') {
    // Update the existing bucket's CORS in place, add the real Amplify callback URLs.
    deploy('storage', { frontendOrigin });
    deploy('cognito', { frontendOrigin });
    return;
  }
  const auth = stack('DaanloopStagingAuth');
  const userPoolId = value(auth, 'UserPoolId');
  const clientId = value(auth, 'ClientId');
  const cognitoDomain = value(auth, 'CognitoDomain');
  if (action === 'backend') {
    command(process.execPath, ['infrastructure/build-lambda.mjs']);
    const existingBackend = aws(['cloudformation', 'list-stacks']).StackSummaries.some(row => row.StackName === 'DaanloopStagingBackend' && row.StackStatus !== 'DELETE_COMPLETE');
    const existingWaf = existingBackend && aws(['cloudformation', 'list-stack-resources', '--stack-name', 'DaanloopStagingBackend']).StackResourceSummaries.some(row => row.ResourceType === 'AWS::WAFv2::WebACL');
    deploy('backend', { frontendOrigin, photosBucket, pepperArn, userPoolId, clientId, enableWaf: String(options.includes('--waf') || existingWaf) });
    return;
  }
  const backend = stack('DaanloopStagingBackend');
  const apiBase = value(backend, 'ApiBaseUrl');
  if (action === 'publish') {
    if (planOnly) throw new Error('--plan is only meaningful for the CDK deployment steps.');
    command(npm, ['run', 'build:frontend'], { env: {
      ...process.env, VITE_ENABLE_DEMO_AUTH: 'false', VITE_API_BASE_URL: apiBase, VITE_AWS_REGION: region,
      VITE_COGNITO_USER_POOL_ID: userPoolId, VITE_COGNITO_CLIENT_ID: clientId, VITE_COGNITO_DOMAIN: cognitoDomain,
      VITE_DONATION_QR_ORIGIN: frontendOrigin,
    } });
    const archive = join(root, '.deployment', 'frontend.zip');
    mkdirSync(join(root, '.deployment'), { recursive: true });
    rmSync(archive, { force: true });
    command('zip', ['-q', '-r', archive, '.'], { cwd: join(root, 'frontend', 'dist') });
    const appId = value(hosting, 'AppId');
    const branchName = value(hosting, 'BranchName');
    const deployment = aws(['amplify', 'create-deployment', '--app-id', appId, '--branch-name', branchName]);
    const upload = await fetch(deployment.zipUploadUrl, { method: 'PUT', body: readFileSync(archive) });
    if (!upload.ok) throw new Error(`Amplify ZIP upload failed: HTTP ${upload.status}`);
    aws(['amplify', 'start-deployment', '--app-id', appId, '--branch-name', branchName, '--job-id', deployment.jobId]);
    for (let attempt = 0; attempt < 120; attempt++) {
      const job = aws(['amplify', 'get-job', '--app-id', appId, '--branch-name', branchName, '--job-id', deployment.jobId]);
      const status = job.job.summary.status;
      console.log('Amplify deployment', status);
      if (status === 'SUCCEED') {
        await verifyFrontend(frontendOrigin, readFileSync(join(root, 'frontend', 'dist', 'index.html'), 'utf8'));
        console.log(`Frontend published at ${frontendOrigin}`);
        return;
      }
      if (['FAILED', 'CANCELLED'].includes(status)) throw new Error(`Amplify deployment ${status}; inspect job ${deployment.jobId} in the console.`);
      await delay(10000);
    }
    throw new Error(`Amplify deployment is still running. Check job ${deployment.jobId} in the console.`);
  }
  if (action === 'verify') {
    await verifyFrontend(frontendOrigin);
    for (const path of ['/health', '/locations']) {
      const response = await fetch(apiBase + path, { headers: { Origin: frontendOrigin }, signal: AbortSignal.timeout(30000) });
      assert.ok(response.ok, `${path} returned HTTP ${response.status}`);
      assert.equal(response.headers.get('access-control-allow-origin'), frontendOrigin);
      const body = await response.json();
      if (path === '/health') assert.equal(body.data.status, 'ok');
      else for (const id of ['LOC-01', 'LOC-02', 'LOC-03']) assert.ok(body.data.some(location => location.locationId === id), `Missing active location ${id}`);
      console.log(`${path} verified`);
    }
    const denied = await fetch(apiBase + '/admin/dashboard', { headers: { Origin: frontendOrigin }, signal: AbortSignal.timeout(30000) });
    assert.ok([401, 403].includes(denied.status), 'Protected API must reject anonymous access');
    const preflight = await fetch(apiBase + '/collection-batches', { method: 'OPTIONS', headers: { Origin: frontendOrigin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' }, signal: AbortSignal.timeout(30000) });
    assert.ok(preflight.ok, 'API CORS preflight failed');
    assert.equal(preflight.headers.get('access-control-allow-origin'), frontendOrigin);
    const site = await fetch(frontendOrigin + '/auth/callback', { signal: AbortSignal.timeout(30000) });
    assert.ok(site.ok && (await site.text()).includes('id="root"'), 'Amplify SPA routing failed');
    console.log('Health, locations, CORS, unauthorized access and frontend route checks passed.');
    console.log(`Frontend: ${frontendOrigin}\nAPI: ${apiBase}\nCognito pool: ${userPoolId}`);
  }
}
await main();
