#!/usr/bin/env node
// Orchestrator pre-flight: checks that the hooks decide correctly and that the agents are consistent.
//   node .claude/hooks/selftest.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const emptyProject = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-selftest-'));
let failures = 0;
let total = 0;

function run(hook, args, input, env = {}) {
  const r = spawnSync(process.execPath, [path.join(here, hook), ...args], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: emptyProject, ORCH_NO_HUMAN: '', ...env },
  });
  if (r.status === 2) return 'deny';
  if (r.status === 0 && r.stdout.includes('"permissionDecision":"ask"')) return 'ask';
  if (r.status === 0) return 'ok';
  return `error(${r.status}) ${r.stderr}`;
}

function expect(name, got, wanted) {
  total++;
  if (got !== wanted) {
    failures++;
    console.log(`FAIL  ${name}: expected ${wanted}, got ${got}`);
  }
}

const agent = (type) => ({ tool_name: 'Agent', tool_input: { subagent_type: type, prompt: 'x' } });
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const write = (file_path) => ({ tool_name: 'Write', tool_input: { file_path, content: 'x' } });

// Floors
expect('director → pm-frontend', run('floors.mjs', ['director'], agent('pm-frontend')), 'ok');
expect('director → review-lead', run('floors.mjs', ['director'], agent('review-lead')), 'ok');
expect('director → dev-ui (skip)', run('floors.mjs', ['director'], agent('dev-ui')), 'deny');
expect('director → general-purpose', run('floors.mjs', ['director'], agent('general-purpose')), 'deny');
expect('director → no type', run('floors.mjs', ['director'], { tool_name: 'Agent', tool_input: {} }), 'deny');
expect('director → architect (lead mode only)', run('floors.mjs', ['director'], agent('architect')), 'deny');
expect('lead → pm-backend', run('floors.mjs', ['lead'], agent('pm-backend')), 'ok');
expect('lead → review-lead', run('floors.mjs', ['lead'], agent('review-lead')), 'ok');
expect('lead → architect', run('floors.mjs', ['lead'], agent('architect')), 'ok');
expect('lead → dev-api (skip)', run('floors.mjs', ['lead'], agent('dev-api')), 'deny');
expect('lead → general-purpose', run('floors.mjs', ['lead'], agent('general-purpose')), 'deny');
expect('architect → anything', run('floors.mjs', ['architect'], agent('reader')), 'deny');
expect('pm-frontend → architect', run('floors.mjs', ['pm-frontend'], agent('architect')), 'deny');
expect('pm-frontend → dev-ui', run('floors.mjs', ['pm-frontend'], agent('dev-ui')), 'ok');
expect('pm-frontend → dev-api (other domain)', run('floors.mjs', ['pm-frontend'], agent('dev-api')), 'deny');
expect('pm-frontend → pm-backend (sibling)', run('floors.mjs', ['pm-frontend'], agent('pm-backend')), 'deny');
expect('pm-db → reader (skip)', run('floors.mjs', ['pm-db'], agent('reader')), 'deny');
expect('review-lead → e2e-inspector', run('floors.mjs', ['review-lead'], agent('e2e-inspector')), 'ok');
expect('review-lead → dev-ui', run('floors.mjs', ['review-lead'], agent('dev-ui')), 'deny');
expect('dev-ui → checker', run('floors.mjs', ['dev-ui'], agent('checker')), 'ok');
expect('dev-ui → dev-ui (sibling)', run('floors.mjs', ['dev-ui'], agent('dev-ui')), 'deny');
expect('auditor → reader', run('floors.mjs', ['auditor'], agent('reader')), 'ok');
expect('reader → reader', run('floors.mjs', ['reader'], agent('reader')), 'deny');
expect('unknown caller', run('floors.mjs', ['intruder'], agent('dev-ui')), 'deny');
expect('non-Agent tool ignored', run('floors.mjs', ['reader'], bash('ls')), 'ok');

// Scope
const root = path.join(emptyProject, 'app');
expect('inspector writes tests/e2e', run('scope.mjs', ['tests/e2e/', 'e2e/'], write(path.join(root, 'tests', 'e2e', 'a.spec.ts'))), 'ok');
expect('inspector writes src', run('scope.mjs', ['tests/e2e/', 'e2e/'], write(path.join(root, 'src', 'app.tsx'))), 'deny');
expect('director writes PLAN', run('scope.mjs', ['docs/orchestration/'], write(path.join(root, 'docs', 'orchestration', 'runs', 'r', 'PLAN.md'))), 'ok');
expect('director writes code', run('scope.mjs', ['docs/orchestration/'], write(path.join(root, 'lib', 'x.ts'))), 'deny');
const directorScope = ['docs/', 'CLAUDE.md', '.claude/orchestrator.config.json'];
expect('director writes root CLAUDE.md', run('scope.mjs', directorScope, write(path.join(root, 'CLAUDE.md'))), 'ok');
expect('director writes docs/TODO.md', run('scope.mjs', directorScope, write(path.join(root, 'docs', 'TODO.md'))), 'ok');
expect('director writes config', run('scope.mjs', directorScope, write(path.join(root, '.claude', 'orchestrator.config.json'))), 'ok');
expect('director writes app code', run('scope.mjs', directorScope, write(path.join(root, 'app.py'))), 'deny');
expect('architect writes its ruling', run('scope.mjs', ['docs/orchestration/runs/'], write(path.join(root, 'docs', 'orchestration', 'runs', 'r', 'architect-1.md'))), 'ok');
expect('architect writes code', run('scope.mjs', ['docs/orchestration/runs/'], write(path.join(root, 'app', 'page.tsx'))), 'deny');
expect('director writes CLAUDE.md.bak trick', run('scope.mjs', directorScope, write(path.join(root, 'src', 'CLAUDE.md.ts'))), 'deny');
expect('../ escape attempt', run('scope.mjs', ['docs/orchestration/'], write(path.join(root, 'docs', 'orchestration', '..', '..', 'lib', 'x.ts'))), 'deny');

// Global guard
expect('git status', run('guard.mjs', [], bash('git status')), 'ok');
expect('git add -A', run('guard.mjs', [], bash('git add -A')), 'deny');
expect('git add .', run('guard.mjs', [], bash('git add .')), 'deny');
expect('git add paths', run('guard.mjs', [], bash('git add src/a.ts src/b.ts')), 'ok');
expect('git push --force', run('guard.mjs', [], bash('git push --force origin feat/x')), 'deny');
expect('git push -f', run('guard.mjs', [], bash('git push -f origin feat/x')), 'deny');
expect('git push package branch', run('guard.mjs', [], bash('git push -u origin feat/orch-ui')), 'ok');
expect('git push main (merge human)', run('guard.mjs', [], bash('git push origin main')), 'ask');
expect('git push main unattended', run('guard.mjs', [], bash('git push origin main'), { ORCH_NO_HUMAN: '1' }), 'deny');
expect('gh pr merge', run('guard.mjs', [], bash('gh pr merge 12')), 'ask');
expect('git reset --hard', run('guard.mjs', [], bash('git reset --hard HEAD~1')), 'deny');
expect('git rebase', run('guard.mjs', [], bash('git rebase main')), 'deny');
expect('commit --amend', run('guard.mjs', [], bash('git commit --amend -m x')), 'deny');
expect('rm -rf', run('guard.mjs', [], bash('rm -rf build')), 'deny');
expect('echo > .env', run('guard.mjs', [], bash('echo X=1 > .env.local')), 'deny');
expect('cat .env.example', run('guard.mjs', [], bash('cat .env.example')), 'ok');
expect('supabase db push', run('guard.mjs', [], bash('npx supabase db push')), 'ask');
expect('supabase db push unattended', run('guard.mjs', [], bash('npx supabase db push'), { ORCH_NO_HUMAN: '1' }), 'deny');
expect('write .env', run('guard.mjs', [], write('/p/.env')), 'deny');
expect('write .env.production', run('guard.mjs', [], write('/p/.env.production')), 'deny');
expect('write .env.example', run('guard.mjs', [], write('/p/.env.example')), 'ok');
expect('write CI workflow', run('guard.mjs', [], write('/p/.github/workflows/ci.yml')), 'ask');
expect('write code', run('guard.mjs', [], write('/p/src/a.ts')), 'ok');
expect('MCP SELECT', run('guard.mjs', [], { tool_name: 'mcp__supabase__execute_sql', tool_input: { query: 'select * from t' } }), 'ok');
expect('MCP WITH read', run('guard.mjs', [], { tool_name: 'mcp__Supabase__execute_sql', tool_input: { query: 'with a as (select 1) select * from a' } }), 'ok');
expect('MCP DELETE', run('guard.mjs', [], { tool_name: 'mcp__supabase__execute_sql', tool_input: { query: 'delete from t' } }), 'ask');
expect('MCP trapped SELECT', run('guard.mjs', [], { tool_name: 'mcp__neon__run_sql', tool_input: { sql: 'select 1; drop table t' } }), 'ask');
expect('MCP apply_migration', run('guard.mjs', [], { tool_name: 'mcp__supabase__apply_migration', tool_input: {} }), 'ask');
expect('MCP Stripe read', run('guard.mjs', [], { tool_name: 'mcp__stripe__list_customers', tool_input: {} }), 'ok');
expect('MCP Stripe write', run('guard.mjs', [], { tool_name: 'mcp__stripe__create_refund', tool_input: {} }), 'ask');

// Consistency of installed agents (if present)
const agentsDir = path.resolve(here, '..', 'agents');
if (fs.existsSync(agentsDir)) {
  for (const f of fs.readdirSync(agentsDir).filter((x) => x.endsWith('.md'))) {
    const text = fs.readFileSync(path.join(agentsDir, f), 'utf8');
    const name = (text.match(/^name:\s*(.+)$/m) || [])[1]?.trim();
    const call = text.match(/floors\.mjs"\s+([\w-]+)/);
    if (call) expect(`agent ${f}: name passed to floors.mjs`, call[1], name);
  }
}

fs.rmSync(emptyProject, { recursive: true, force: true });
console.log(failures ? `\n${failures} failure(s) out of ${total} checks.` : `Pre-flight OK: ${total} checks.`);
process.exit(failures ? 1 : 0);
