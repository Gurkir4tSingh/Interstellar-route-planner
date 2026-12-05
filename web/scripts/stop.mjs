// npm run stop: stop the servers started by `npm run dev` / `npm run serve`.
// It only touches the processes the launcher recorded in web/.run/servers.json, nothing else.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pidFile = join(dirname(fileURLToPath(import.meta.url)), '..', '.run', 'servers.json');

if (!existsSync(pidFile)) {
  console.log(
    'No recorded servers (nothing was started with `npm run dev` / `npm run serve`, or it already stopped).\n' +
    'If something still answers on :8000 or :5173 it was started another way. Find and stop it:\n' +
    '  Windows (PowerShell):  Get-NetTCPConnection -LocalPort 8000,5173 -State Listen | Select OwningProcess\n' +
    '                         Stop-Process -Id <pid>\n' +
    '  macOS / Linux:         lsof -ti :8000,:5173   then   kill <pid>');
  process.exit(0);
}

const rec = JSON.parse(readFileSync(pidFile, 'utf8'));
const pids = [rec.launcher, rec.api?.pid, rec.vite?.pid].filter(Boolean);
for (const pid of pids) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });   // whole tree
  else { try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ } }
}
rmSync(pidFile, { force: true });
console.log(`Stopped: ${[rec.api && `API :${rec.api.port}`, rec.vite && `dev server :${rec.vite.port}`].filter(Boolean).join(', ') || 'launcher'}`);
