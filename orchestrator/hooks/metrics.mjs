#!/usr/bin/env node
// SubagentStop hook (settings.json). If a run is active (docs/orchestration/runs/.active not empty),
// appends one line per finished sub-agent to runs/<run>/metrics.jsonl. Never blocks.
import fs from 'node:fs';
import path from 'node:path';
import { readInput, projectDir } from './lib.mjs';

try {
  const input = readInput();
  const project = projectDir(input);
  const runs = path.join(project, 'docs', 'orchestration', 'runs');
  const run = fs.readFileSync(path.join(runs, '.active'), 'utf8').trim();
  if (run && /^[\w.-]+$/.test(run)) {
    const folder = path.join(runs, run);
    fs.mkdirSync(folder, { recursive: true });
    const line = {
      ts: new Date().toISOString(),
      agent: input.agent_type || input.subagent_type || 'unknown',
      agent_id: input.agent_id || null,
      session: input.session_id || null,
    };
    fs.appendFileSync(path.join(folder, 'metrics.jsonl'), JSON.stringify(line) + '\n');
  }
} catch {
  // no active run or missing file: nothing to do
}
process.exit(0);
