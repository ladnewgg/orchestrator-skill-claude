// Shared helpers for the orchestrator hooks (Node >= 18, cross-platform).
import fs from 'node:fs';
import path from 'node:path';

export function readInput() {
  try {
    const raw = fs.readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function projectDir(input = {}) {
  return process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
}

export const DEFAULT_CONFIG = {
  baseBranch: 'main',
  merge: 'human',
  prodCommands: [
    'supabase db push',
    'supabase migration up --linked',
    'prisma migrate deploy',
    'drizzle-kit push',
    'neonctl',
    'vercel --prod',
    'vercel deploy --prod',
    'stripe --live',
    'flutter build appbundle',
    'flutter build ipa',
  ],
  extraFloorMap: {},
  extraScopes: {},
  devBudget: { minutes: 20, commands: 25, renderChecks: 3 },
};

export function readConfig(project) {
  const file = path.join(project, '.claude', 'orchestrator.config.json');
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function deny(message) {
  process.stderr.write(`[orchestrator] DENIED: ${message}\n`);
  process.exit(2);
}

export function ask(message) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: `[orchestrator] ${message}`,
      },
    }),
  );
  process.exit(0);
}

export function allow() {
  process.exit(0);
}

// Floor map: who may spawn whom. Extended by `extraFloorMap` in the project config.
export const FLOORS = {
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

// Write scopes: an agent listed here may only write inside these folders (ending with "/")
// or to files with these exact names. Agents not listed are not limited by scope.mjs.
// Extended or overridden per agent by `extraScopes` in the project config.
export const SCOPES = {
  director: ['docs/', 'CLAUDE.md', '.claude/orchestrator.config.json'],
  lead: ['docs/', 'CLAUDE.md', '.claude/orchestrator.config.json'],
  architect: ['docs/orchestration/runs/'],
  'review-lead': ['docs/orchestration/runs/'],
  auditor: ['docs/orchestration/runs/'],
  'e2e-inspector': ['tests/e2e/', 'e2e/', 'docs/orchestration/runs/'],
};

// The agent a tool call comes from, read from the hook input (never from the command line):
// Claude Code sets `agent_type` inside a sub-agent (its own type wins) and on the main thread
// of a session started with `--agent <name>`. Absent: a plain session, outside the orchestrator.
// A plugin agent may arrive as "plugin:name": only the name counts.
export function callerOf(input = {}) {
  const raw = String(input.agent_type || '').trim();
  if (!raw) return null;
  return raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1) : raw;
}

export function floorMap(config = {}) {
  const map = { ...FLOORS };
  for (const [name, targets] of Object.entries(config.extraFloorMap || {})) {
    map[name] = [...new Set([...(map[name] || []), ...targets])];
  }
  return map;
}

export function scopeMap(config = {}) {
  return { ...SCOPES, ...(config.extraScopes || {}) };
}

export function toSlash(p) {
  return String(p || '').replace(/\\/g, '/');
}
