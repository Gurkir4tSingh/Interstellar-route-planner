// One command to start both servers.
//   npm run dev     FastAPI on :8000 + Vite dev server on :5173 (open http://localhost:5173)
//   npm run serve   build, then FastAPI serves API + built site on :8000 (most reliable for recording)
//   npm run stop    stop every server a launcher started (PORT=8001 npm run stop: only that one); works even if the terminal was closed
//   npm test        pytest (repo + web) then the TypeScript typecheck
// Ports: PORT=8001 npm run serve   (API/site port; the dev server proxies to it)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(web, '..');
const venvPy = [join(web, '.venv', 'Scripts', 'python.exe'), join(web, '.venv', 'bin', 'python')].find(existsSync);
const py = venvPy ?? 'python';
if (!venvPy) console.warn('web/.venv not found, using `python` from PATH. See web/README.md to create the venv.');
const flag = process.argv[2];
const apiPort = Number(process.env.PORT ?? 8000);
const vitePort = 5173;
const pidFile = join(web, '.run', `servers-${apiPort}.json`);       // one record per launcher/port

if (flag === '--test') {
  const t = spawnSync(py, ['-m', 'pytest', '-q'], { cwd: root, stdio: 'inherit' });
  if (t.status !== 0) process.exit(t.status ?? 1);
  const tsc = join(web, 'node_modules', 'typescript', 'bin', 'tsc');
  process.exit(spawnSync(process.execPath, [tsc, '--noEmit'], { cwd: web, stdio: 'inherit' }).status ?? 1);
}

const inUse = (port) => new Promise((resolve) => {
  const s = net.connect({ port, host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});
const ports = flag === '--serve' ? [apiPort] : [apiPort, vitePort];
for (const p of ports) {
  if (await inUse(p)) {
    console.error(`\n  Port ${p} is already in use: an earlier server is probably still running.\n` +
      `  Run \`npm run stop\`, or pick another port:  PORT=8001 npm run ${flag === '--serve' ? 'serve' : 'dev'}\n`);
    process.exit(1);
  }
}

const children = [];
const record = {};
const run = (cmd, args, cwd, name, port, env = {}) => {
  const c = spawn(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', ...env } });
  c.on('exit', (code) => { console.log(`[${name}] exited (${code})`); shutdown(code ?? 0); });
  children.push(c);
  record[name] = { pid: c.pid, port };
  writeRecord();
};
// read by `npm run stop`. Rewritten every 2 s so it self-heals if the file is ever deleted while we run.
const writeRecord = () => {
  mkdirSync(dirname(pidFile), { recursive: true });
  writeFileSync(pidFile, JSON.stringify({ launcher: process.pid, ...record }, null, 1));
};
let closing = false;
setInterval(() => { if (!closing && Object.keys(record).length) writeRecord(); }, 2000);
const shutdown = (code = 0) => {
  if (closing) return;
  closing = true;
  for (const c of children) { try { c.kill(); } catch { /* already gone */ } }
  rmSync(pidFile, { force: true });
  setTimeout(() => process.exit(code), 200);
};
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

run(py, ['-m', 'uvicorn', 'server.app:app', '--app-dir', 'web', '--port', String(apiPort)], root, 'api', apiPort);
if (flag === '--serve') {
  console.log(`\n  Site + API: http://localhost:${apiPort}   (demo: http://localhost:${apiPort}/demo/)\n  Stop with Ctrl+C, or \`npm run stop\` from web/.\n`);
} else {
  const vite = join(web, 'node_modules', 'vite', 'bin', 'vite.js');
  run(process.execPath, [vite, '--host', '127.0.0.1'], web, 'vite', vitePort, { API_PORT: String(apiPort) });
  console.log(`\n  Open http://localhost:${vitePort}   (demo: http://localhost:${vitePort}/demo)\n  Stop with Ctrl+C, or \`npm run stop\` from web/.\n`);
}
