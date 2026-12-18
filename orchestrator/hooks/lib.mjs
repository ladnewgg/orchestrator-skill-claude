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

export function toSlash(p) {
  return String(p || '').replace(/\\/g, '/');
}
