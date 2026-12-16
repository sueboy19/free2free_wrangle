#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_dev } from 'wrangler';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
process.env.WRANGLER_SEND_METRICS = 'false';
const host = '127.0.0.1';
const args = process.argv.slice(2);
const projects = ['api', 'chromium', 'mobile'];
const index = args.findIndex((arg) => arg === '--project' || arg.startsWith('--project='));
const [flag, value] = index < 0 ? [] : args.splice(index, args[index] === '--project' ? 2 : 1);
const selected = flag === '--project' ? value : flag?.split('=')[1];
const suites = flag ? [selected] : args.length ? projects.slice(1) : projects;
if (suites.some((name) => !projects.includes(name)))
  throw Error('Use --project=api, chromium or mobile');

const controller = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => controller.abort());
}

async function run(script, params, { env, cwd = '.', quiet = false } = {}) {
  controller.signal.throwIfAborted();
  const child = spawn(process.execPath, [resolve(script), ...params], {
    cwd,
    env: { ...process.env, ...env },
    stdio: quiet ? ['ignore', 'ignore', 'inherit'] : 'inherit',
    windowsHide: true,
  });
  const stop = () => child.kill();
  controller.signal.addEventListener('abort', stop);
  try {
    const [code, signal] = await once(child, 'close');
    if (code !== 0) throw Error(script + ' exited with ' + (signal || code));
  } finally {
    controller.signal.removeEventListener('abort', stop);
  }
}

async function freePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function initialize(dir, origin, suite) {
  // Only this disposable config is given to Wrangler. No account, production ID or remote binding.
  const config = join(dir, 'wrangler.json');
  const persistTo = join(dir, 'state');
  await writeFile(
    config,
    JSON.stringify({
      name: 'free2free-e2e',
      compatibility_date: '2024-04-03',
      compatibility_flags: ['nodejs_compat'],
      d1_databases: [
        { binding: 'DB', database_name: 'e2e', database_id: randomUUID(), remote: false },
      ],
      vars: {
        ENVIRONMENT: 'development',
        ENABLE_MOCK_LOGIN: 'true',
        JWT_SECRET: randomUUID(),
        CORS_ORIGINS: origin,
        FRONTEND_URL: origin,
      },
    })
  );
  const files = (await readdir('migrations')).filter((file) => file.endsWith('.sql')).sort();
  const sql = await Promise.all(files.map((file) => readFile(join('migrations', file), 'utf8')));
  sql.push(await readFile('scripts/reset-test-data.sql', 'utf8'));
  if (suite !== 'api') sql.push(await readFile('frontend/e2e/farm-fixture.sql', 'utf8'));
  const seed = join(dir, 'seed.sql');
  await writeFile(seed, sql.join('\n'));
  await run(
    'node_modules/wrangler/bin/wrangler.js',
    [
      'd1',
      'execute',
      'DB',
      '--local',
      '--config',
      config,
      '--persist-to',
      persistTo,
      '--file',
      seed,
    ],
    { quiet: true }
  );
  return unstable_dev(resolve('src/index.ts'), {
    config,
    persistTo,
    local: true,
    port: 0,
    logLevel: 'error',
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true, forceLocal: true },
  });
}

async function testSuite(name) {
  console.log('[' + name + '] Creating isolated local D1');
  const dir = await mkdtemp(resolve('.wrangler', 'e2e-' + name + '-'));
  let worker;
  try {
    const origin = 'http://' + host + ':' + (await freePort());
    worker = await initialize(dir, origin, name);
    const api = 'http://' + host + ':' + worker.port;
    const response = await fetch(api + '/activities', { redirect: 'error' });
    if (!response.ok || !(await response.json()).data?.length)
      throw Error('Missing local D1 fixtures');
    console.log('[' + name + '] local Worker ' + api);
    if (name === 'api') {
      const report = join(dir, 'vitest.json');
      await run(
        'node_modules/vitest/vitest.mjs',
        [
          'run',
          '--config',
          'test/e2e/vitest.config.ts',
          '--silent',
          '--reporter=default',
          '--reporter=json',
          '--outputFile.json=' + report,
        ],
        {
          env: { E2E_API_PORT: String(worker.port) },
        }
      );
      const results = JSON.parse(await readFile(report, 'utf8'));
      if (!results.numPassedTests || results.numPassedTests !== results.numTotalTests)
        throw Error('Incomplete API run');
      return results.numPassedTests;
    } else {
      await run(
        'frontend/e2e/node_modules/@playwright/test/cli.js',
        ['test', '--project=' + name, '--retries=0', ...args],
        {
          cwd: 'frontend/e2e',
          env: {
            BASE_URL: origin,
            VITE_API_BASE_URL: api,
            VITE_ENABLE_MOCK_LOGIN: 'true',
            E2E_SUITE: name,
          },
        }
      );
      if (args.length) return;
      const { stats } = JSON.parse(
        await readFile('frontend/e2e/test-results/' + name + '.json', 'utf8')
      );
      if (!stats.expected || stats.skipped || stats.flaky || stats.unexpected)
        throw Error('Incomplete ' + name + ' run');
      return stats.expected;
    }
  } finally {
    await worker?.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

await mkdir('.wrangler', { recursive: true });
let total = 0;
for (const name of suites) {
  controller.signal.throwIfAborted();
  const count = await testSuite(name);
  if (count) {
    console.log('[' + name + '] ' + count + ' passed');
    total += count;
  }
}
if (total) console.log('E2E: ' + total + ' passed');
