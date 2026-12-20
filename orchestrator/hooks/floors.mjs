#!/usr/bin/env node
// PreToolUse hook (Agent/Task tool), declared in every agent's frontmatter:
//   node "$CLAUDE_PROJECT_DIR/.claude/hooks/floors.mjs" <calling-agent-name>
// Enforces the floor rule: an agent only spawns the floor directly below, as listed in MAP.
import { readInput, projectDir, readConfig, deny, allow } from './lib.mjs';

const MAP = {
  // floor 0 → floor 1
  director: ['pm-frontend', 'pm-backend', 'pm-db', 'pm-mobile', 'review-lead'],
  lead: ['pm-frontend', 'pm-backend', 'pm-db', 'pm-mobile', 'review-lead', 'architect'],
  // floor 1 → floor 2
  'pm-frontend': ['dev-ui'],
  'pm-backend': ['dev-api'],
  'pm-db': ['dev-sql'],
  'pm-mobile': ['dev-mobile'],
  'review-lead': ['e2e-inspector', 'auditor'],
  architect: [], // advisor: spawns nobody
  // floor 2 → floor 3
  'dev-ui': ['reader', 'checker'],
  'dev-api': ['reader', 'checker'],
  'dev-sql': ['reader', 'checker'],
  'dev-mobile': ['reader', 'checker'],
  'e2e-inspector': ['reader', 'checker'],
  auditor: ['reader', 'checker'],
  // floor 3: spawns nothing
  reader: [],
  checker: [],
};

const caller = process.argv[2];
const input = readInput();
const tool = input.tool_name;

if (tool !== 'Agent' && tool !== 'Task') allow();

const config = readConfig(projectDir(input));
const map = { ...MAP };
for (const [name, targets] of Object.entries(config.extraFloorMap || {})) {
  map[name] = [...new Set([...(map[name] || []), ...targets])];
}

const target = input.tool_input?.subagent_type || 'general-purpose';

if (!caller || !(caller in map)) {
  deny(`unknown calling agent ("${caller ?? 'none'}"): add it to the floor map.`);
}

const allowed = map[caller];
if (!allowed.includes(target)) {
  const list = allowed.length ? allowed.join(', ') : 'no agent (last floor)';
  deny(
    `${caller} cannot spawn "${target}". It can only spawn: ${list}. ` +
      `Floor rule: you only spawn the floor directly below; a need from another domain goes up to the floor above.`,
  );
}

allow();
