import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../', import.meta.url));
const asset = join(root, '.deployment', 'lambda');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function run(args, cwd) {
  const result = spawnSync(npm, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`npm ${args[0]} failed`);
}

// Use the committed workspace lockfile but install only backend production dependencies
// for the actual Lambda platform, including Sharp's Linux x64/glibc binaries.
rmSync(join(root, 'backend', 'dist'), { recursive: true, force: true });
run(['--workspace', 'backend', 'run', 'build'], root);
const temporary = mkdtempSync(join(tmpdir(), 'daanloop-lambda-'));
try {
  for (const file of ['package.json', 'package-lock.json', 'backend/package.json', 'frontend/package.json', 'infrastructure/package.json']) {
    const target = join(temporary, file);
    mkdirSync(resolve(target, '..'), { recursive: true });
    cpSync(join(root, file), target);
  }
  run(['ci', '--workspace', 'backend', '--include-workspace-root=false', '--omit=dev', '--ignore-scripts', '--os=linux', '--cpu=x64', '--libc=glibc', '--no-audit', '--no-fund'], temporary);
  rmSync(asset, { recursive: true, force: true });
  mkdirSync(asset, { recursive: true });
  cpSync(join(root, 'backend', 'dist'), asset, {
    recursive: true,
    filter: source => !source.split(/[\\/]/).includes('__tests__') && !/\.(?:test|spec)\./.test(source),
  });
  for (const modules of [join(temporary, 'node_modules'), join(temporary, 'backend', 'node_modules')]) {
    if (!existsSync(modules)) continue;
    cpSync(modules, join(asset, 'node_modules'), {
      recursive: true,
      filter: source => !['.bin', '@daanloop', '.package-lock.json'].includes(source.split(/[\\/]/).pop()) && !lstatSync(source).isSymbolicLink(),
    });
  }
  const nativeDirectory = join(asset, 'node_modules', '@img', 'sharp-linux-x64');
  if (!existsSync(nativeDirectory)) throw new Error('Linux x64 Sharp native package is missing.');
  const require = createRequire(join(asset, 'package.json'));
  const manifest = JSON.parse(readFileSync(join(root, 'infrastructure', 'api-routes.json'), 'utf8'));
  for (const { handler } of [...manifest.routes, ...manifest.eventConsumers]) {
    const split = handler.lastIndexOf('.');
    if (typeof require('./' + handler.slice(0, split))[handler.slice(split + 1)] !== 'function') throw new Error('Missing packaged handler ' + handler);
  }
  if (process.platform === 'linux' && process.arch === 'x64' && process.report.getReport().header.glibcVersionRuntime) {
    // Test the packaged Sharp binary on a matching host without accessing AWS.
    await require('sharp')({ create: { width: 4, height: 4, channels: 3, background: 'green' } }).jpeg().toBuffer();
  }
  function bytes(path) {
    return statSync(path).isDirectory() ? readdirSync(path).reduce((sum, child) => sum + bytes(join(path, child)), 0) : statSync(path).size;
  }
  const size = bytes(asset);
  if (size > 250 * 1024 * 1024) throw new Error('Lambda artifact exceeds the uncompressed package limit.');
  console.log(`Prepared ${manifest.routes.length} API routes and ${manifest.eventConsumers.length} event consumers in ${Math.ceil(size / 1024 / 1024)} MiB.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
