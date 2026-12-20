#!/usr/bin/env node
// PostToolUse hook (settings.json, matcher Bash): the dev budget. Counts the commands and the minutes of each
// floor-2 dev (agent type starting with "dev-") and, once `devBudget` of the config is spent, reminds it on every
// further command to stop and hand back a BLOCKED or PARTIAL report (protocol: "Budget spent"). Never blocks:
// the dev must still be able to write its report. State: one JSON file per project in the OS temp folder.
// Why: a dev debugging alone has no limit otherwise (benchmark 2026-12-20: one dev ran ~1 h 25 on a 3D map).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { readInput, projectDir, readConfig, callerOf } from './lib.mjs';

const input = readInput();
const caller = callerOf(input);
const id = input.agent_id;
if (!caller || !caller.startsWith('dev-') || !id) process.exit(0);

const project = projectDir(input);
const budget = readConfig(project).devBudget || {};
const maxCommands = Number(budget.commands) || 0;
const maxMinutes = Number(budget.minutes) || 0;
if (!maxCommands && !maxMinutes) process.exit(0);

const key = crypto.createHash('sha1').update(project).digest('hex').slice(0, 12);
const file = path.join(process.env.ORCH_BUDGET_DIR || os.tmpdir(), `orchestrator-budget-${key}.json`);
let state = {};
try {
  state = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {}

const now = Date.now();
const entry = (state[id] ||= { type: caller, start: now, commands: 0 });
entry.commands += 1;
// Forget agents idle for a day, so the file doesn't grow forever.
for (const [k, v] of Object.entries(state)) if (now - (v.last || v.start) > 86_400_000) delete state[k];
entry.last = now;
try {
  fs.writeFileSync(file, JSON.stringify(state));
} catch {}

const minutes = Math.floor((now - entry.start) / 60_000);
const over = [];
if (maxCommands && entry.commands > maxCommands) over.push(`${entry.commands} commands (budget ${maxCommands})`);
if (maxMinutes && minutes > maxMinutes) over.push(`${minutes} min (budget ${maxMinutes})`);
if (!over.length) process.exit(0);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext:
        `[orchestrator] Budget spent: ${over.join(', ')}. Stop here and hand back your report now with status ` +
        'BLOCKED or PARTIAL: what works, what blocks, the hypotheses already tested, 2 options with their cost. ' +
        'Your PM decides (simplify, re-brief, escalate). Do not start another verification loop.',
    },
  }),
);
process.exit(0);
