import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const mode = process.argv[2] === 'preview' ? 'preview' : 'dev';
const BACKEND_PORT = Number(process.env.PORT || 5000);
const FRONTEND_PORT = mode === 'preview' ? 4173 : 5173;
const viteBin = path.join(rootDir, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForBackendHealth(maxWaitMs = 8000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${BACKEND_PORT}/api/health`);
      if (res.ok) return true;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const backendBusy = await isPortOpen(BACKEND_PORT);
if (backendBusy) {
  console.error(
    `[dev-runner] Port ${BACKEND_PORT} is already in use. Stop the existing backend process first so duplicate backends do not conflict.`
  );
  process.exit(1);
}

const frontendBusy = await isPortOpen(FRONTEND_PORT);
if (frontendBusy) {
  console.error(
    `[dev-runner] Port ${FRONTEND_PORT} is already in use. Stop the existing frontend process on port ${FRONTEND_PORT} first.`
  );
  process.exit(1);
}

const backendProc = spawn(process.execPath, ['server.js'], {
  cwd: path.join(rootDir, 'backend'),
  stdio: 'inherit'
});

let frontendProc = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (frontendProc && !frontendProc.killed) frontendProc.kill();
  if (backendProc && !backendProc.killed) backendProc.kill();
  setTimeout(() => process.exit(exitCode), 250).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

backendProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[dev-runner] Backend exited with code ${code}. Stopping frontend.`);
    shutdown(code || 1);
  }
});

const ready = await waitForBackendHealth();
if (!ready) {
  console.error('[dev-runner] Backend did not pass /api/health in time. Aborting startup.');
  shutdown(1);
} else {
  const viteArgs =
    mode === 'preview'
      ? [viteBin, 'preview', '--port', String(FRONTEND_PORT), '--strictPort']
      : [viteBin, '--port', String(FRONTEND_PORT), '--strictPort'];

  frontendProc = spawn(process.execPath, viteArgs, {
    cwd: path.join(rootDir, 'frontend'),
    stdio: 'inherit'
  });

  frontendProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[dev-runner] Frontend exited with code ${code}. Stopping backend.`);
      shutdown(code || 1);
    }
  });
}
