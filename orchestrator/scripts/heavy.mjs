#!/usr/bin/env node
// Machine-wide lock for heavy commands (builds, test suites, typecheck): one at a time,
// across all sessions. Cross-platform (no flock/lockf).
//   node .claude/orchestrator/heavy.mjs [--cwd <folder>] -- <command…>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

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

const LOCK = path.join(os.tmpdir(), 'orchestrator-heavy.lock');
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

function acquire() {
  try {
    fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, ts: Date.now(), cmd: command.join(' '), cwd }), { flag: 'wx' });
    return true;
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    try {
      const info = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
      if (!alive(info.pid) || Date.now() - info.ts > STALE_MS) {
        fs.rmSync(LOCK, { force: true });
        return acquire();
      }
    } catch {
      fs.rmSync(LOCK, { force: true });
      return acquire();
    }
    return false;
  }
}

function release() {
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
    console.error(`[heavy] lock busy (${LOCK}), waiting…`);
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
