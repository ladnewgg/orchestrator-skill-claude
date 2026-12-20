#!/usr/bin/env node
// Machine-wide lock for heavy commands (builds, test suites, typecheck): `parallel.heavySlots` at a time
// (config, default 1; env ORCH_HEAVY_SLOTS wins), across all sessions. Cross-platform (no flock/lockf).
//   node .claude/orchestrator/heavy.mjs [--cwd <folder>] -- <command…>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
let cwd = process.cwd();
const iCwd = args.indexOf('--cwd');
if (iCwd !== -1) cwd = path.resolve(args[iCwd + 1]);
const iSep = args.indexOf('--');
const command = iSep === -1 ? [] : args.slice(iSep + 1);
if (!command.length) {
  console.error('Usage: node heavy.mjs [--cwd <folder>] -- <command…>');
  process.exit(64);
}

function slotCount() {
  if (Number(process.env.ORCH_HEAVY_SLOTS) >= 1) return Math.floor(Number(process.env.ORCH_HEAVY_SLOTS));
  try {
    // Installed at <project>/.claude/orchestrator/heavy.mjs: the config is one folder up.
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'orchestrator.config.json');
    const n = Number(JSON.parse(fs.readFileSync(file, 'utf8')).parallel?.heavySlots);
    return n >= 1 ? Math.floor(n) : 1;
  } catch {
    return 1;
  }
}
// Slot 0 keeps the historical file name, so sessions on an older heavy.mjs still share it.
const LOCKS = Array.from({ length: slotCount() }, (_, i) =>
  path.join(os.tmpdir(), i ? `orchestrator-heavy-${i}.lock` : 'orchestrator-heavy.lock'),
);
let LOCK = null;
const STALE_MS = Number(process.env.ORCH_HEAVY_STALE_MIN || 45) * 60_000;
const MAX_WAIT_MS = Number(process.env.ORCH_HEAVY_WAIT_MIN || 60) * 60_000;
const start = Date.now();

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

function tryLock(file) {
  try {
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, ts: Date.now(), cmd: command.join(' '), cwd }), { flag: 'wx' });
    return true;
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    try {
      const info = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!alive(info.pid) || Date.now() - info.ts > STALE_MS) {
        fs.rmSync(file, { force: true });
        return tryLock(file);
      }
    } catch {
      fs.rmSync(file, { force: true });
      return tryLock(file);
    }
    return false;
  }
}

function acquire() {
  for (const file of LOCKS) {
    if (tryLock(file)) {
      LOCK = file;
      return true;
    }
  }
  return false;
}

function release() {
  if (!LOCK) return;
  try {
    const info = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
    if (info.pid === process.pid) fs.rmSync(LOCK, { force: true });
  } catch {
    /* already released */
  }
}

let announced = false;
while (!acquire()) {
  if (!announced) {
    console.error(`[heavy] all ${LOCKS.length} slot(s) busy (${LOCKS[0]}), waiting…`);
    announced = true;
  }
  if (Date.now() - start > MAX_WAIT_MS) {
    console.error('[heavy] maximum wait exceeded: giving up. Report it to the floor above.');
    process.exit(75);
  }
  await new Promise((r) => setTimeout(r, 2000));
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    release();
    process.exit(130);
  });
}

const child = spawn(command.join(' '), { cwd, shell: true, stdio: 'inherit' });
child.on('exit', (code, signal) => {
  release();
  process.exit(code ?? (signal ? 1 : 0));
});
child.on('error', (e) => {
  console.error(`[heavy] ${e.message}`);
  release();
  process.exit(1);
});
