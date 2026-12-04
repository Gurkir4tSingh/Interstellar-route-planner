// npm run stop: stop the servers started by `npm run dev` / `npm run serve`.
//   npm run stop            every launcher that is running
//   PORT=8001 npm run stop  only the launcher serving that port
// It only touches the processes each launcher recorded in web/.run/servers-<port>.json, nothing else.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '.run');
const files = existsSync(dir)
  ? readdirSync(dir).filter((f) => /^servers-\d+\.json$/.test(f) && (!process.env.PORT || f === `servers-${process.env.PORT}.json`))
  : [];

if (files.length === 0) {
  console.log(
    'No recorded servers (nothing was started with `npm run dev` / `npm run serve`, or it already stopped).\n' +
    'If something still answers on :8000 or :5173 it was started another way. Find and stop it:\n' +
    '  Windows (PowerShell):  Get-NetTCPConnection -LocalPort 8000,5173 -State Listen | Select OwningProcess\n' +
    '                         Stop-Process -Id <pid>\n' +
    '  macOS / Linux:         lsof -ti :8000,:5173   then   kill <pid>');
  process.exit(0);
}

for (const f of files) {
  const path = join(dir, f);
  const rec = JSON.parse(readFileSync(path, 'utf8'));
  for (const pid of [rec.launcher, rec.api?.pid, rec.vite?.pid].filter(Boolean)) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });   // whole tree
    else { try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ } }
  }
  rmSync(path, { force: true });
  console.log(`Stopped: ${[rec.api && `API :${rec.api.port}`, rec.vite && `dev server :${rec.vite.port}`].filter(Boolean).join(', ') || 'launcher'}`);
}
