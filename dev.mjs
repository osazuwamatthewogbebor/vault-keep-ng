import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const serverEnv = path.join(root, 'server', '.env');

if (!existsSync(serverEnv)) {
  console.error('Missing server/.env. Copy server/.env.example to server/.env and configure your Supabase values first.');
  process.exit(1);
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const services = [];
const host = '127.0.0.1';

async function portAvailable(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, host, () => probe.close(() => resolve(true)));
  });
}

async function findPort(startAt, excluded = new Set()) {
  for (let port = startAt; port < startAt + 100; port += 1) {
    if (!excluded.has(port) && await portAvailable(port)) return port;
  }
  throw new Error(`No available port found starting at ${startAt}`);
}

async function apiIsReady(port) {
  try {
    const response = await fetch(`http://${host}:${port}/health`, { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch {
    return false;
  }
}

const preferredApiPort = Number(process.env.API_PORT || 3001);
let apiPort = preferredApiPort;
if (!(await apiIsReady(apiPort))) {
  apiPort = await findPort(preferredApiPort);
  services.push(spawn(npm, ['--prefix', 'server', 'run', 'dev'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(apiPort), PUBLIC_URL: `http://${host}:${apiPort}` },
  }));
}

const webPort = await findPort(Number(process.env.WEB_PORT || 3000), new Set([apiPort]));
console.log(`VaultKeep API: http://${host}:${apiPort}`);
console.log(`VaultKeep web: http://${host}:${webPort}`);
services.push(spawn(npm, ['--prefix', 'frontend', 'run', 'dev', '--', '--port', String(webPort)], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_API_URL: `http://${host}:${apiPort}`,
    NEXT_DIST_DIR: `.next-dev-${webPort}`,
  },
}));

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const service of services) {
    if (!service.killed) service.kill('SIGTERM');
  }
  process.exitCode = code;
}

for (const service of services) {
  service.on('error', (error) => {
    console.error('Could not start a development service:', error.message);
    stop(1);
  });
  service.on('exit', (code) => {
    if (!stopping) stop(code || 0);
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));