// One command to start both servers.
//   npm run dev     FastAPI on :8000 + Vite dev server on :5173 (open http://localhost:5173)
//   npm run serve   build, then FastAPI serves API + built site on :8000 (most reliable for recording)
//   npm test        pytest (repo + web) then the TypeScript typecheck
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(web, '..');
const venvPy = [join(web, '.venv', 'Scripts', 'python.exe'), join(web, '.venv', 'bin', 'python')].find(existsSync);
const py = venvPy ?? 'python';
if (!venvPy) console.warn('web/.venv not found, using `python` from PATH. See web/README.md to create the venv.');
const flag = process.argv[2];

if (flag === '--test') {
  const t = spawnSync(py, ['-m', 'pytest', '-q'], { cwd: root, stdio: 'inherit' });
  if (t.status !== 0) process.exit(t.status ?? 1);
  const tsc = join(web, 'node_modules', 'typescript', 'bin', 'tsc');
  process.exit(spawnSync(process.execPath, [tsc, '--noEmit'], { cwd: web, stdio: 'inherit' }).status ?? 1);
}

const children = [];
const run = (cmd, args, cwd, name) => {
  const c = spawn(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  c.on('exit', (code) => { console.log(`[${name}] exited (${code})`); shutdown(code ?? 0); });
  children.push(c);
};
let closing = false;
const shutdown = (code = 0) => {
  if (closing) return;
  closing = true;
  for (const c of children) { try { c.kill(); } catch { /* already gone */ } }
  setTimeout(() => process.exit(code), 200);
};
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

run(py, ['-m', 'uvicorn', 'server.app:app', '--app-dir', 'web', '--port', '8000'], root, 'api');
if (flag === '--serve') {
  console.log('\n  Site + API: http://localhost:8000   (demo: http://localhost:8000/demo/)\n');
} else {
  const vite = join(web, 'node_modules', 'vite', 'bin', 'vite.js');
  run(process.execPath, [vite, '--host', '127.0.0.1'], web, 'vite');
  console.log('\n  Open http://localhost:5173   (demo: http://localhost:5173/demo)\n');
}
