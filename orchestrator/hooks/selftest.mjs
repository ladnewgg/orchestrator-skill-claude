#!/usr/bin/env node
// Orchestrator pre-flight: checks that the hooks decide correctly and that the agents are consistent.
//   node .claude/hooks/selftest.mjs           decisions of the hooks + consistency of agents and settings
//                                             (tools, skills and MCP servers: .claude/orchestrator/doctor.mjs)
//   node .claude/hooks/selftest.mjs --live    also a real run director → pm-backend → dev-api → checker
//                                             (Haiku, throwaway repo, needs `claude` signed in; see live.mjs)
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
  if (r.status === 0 && r.stdout.includes('"additionalContext"')) return 'remind';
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

// Floors. The caller is the `agent_type` field that Claude Code puts in the hook input.
const from = (caller, payload) => (caller ? { ...payload, agent_type: caller } : payload);
const floors = (caller, payload) => run('floors.mjs', [], from(caller, payload));
expect('director → pm-frontend', floors('director', agent('pm-frontend')), 'ok');
expect('director → review-lead', floors('director', agent('review-lead')), 'ok');
expect('director → dev-ui (skip)', floors('director', agent('dev-ui')), 'deny');
expect('director → general-purpose', floors('director', agent('general-purpose')), 'deny');
expect('director → no type', floors('director', { tool_name: 'Agent', tool_input: {} }), 'deny');
expect('director → architect (lead mode only)', floors('director', agent('architect')), 'deny');
expect('lead → pm-backend', floors('lead', agent('pm-backend')), 'ok');
expect('lead → review-lead', floors('lead', agent('review-lead')), 'ok');
expect('lead → architect', floors('lead', agent('architect')), 'ok');
expect('lead → dev-api (skip)', floors('lead', agent('dev-api')), 'deny');
expect('lead → general-purpose', floors('lead', agent('general-purpose')), 'deny');
expect('architect → anything', floors('architect', agent('reader')), 'deny');
expect('pm-frontend → architect', floors('pm-frontend', agent('architect')), 'deny');
expect('pm-frontend → dev-ui', floors('pm-frontend', agent('dev-ui')), 'ok');
expect('pm-backend → dev-api (incident 2026-12-20)', floors('pm-backend', agent('dev-api')), 'ok');
expect('pm-frontend → dev-api (other domain)', floors('pm-frontend', agent('dev-api')), 'deny');
expect('pm-frontend → pm-backend (sibling)', floors('pm-frontend', agent('pm-backend')), 'deny');
expect('pm-db → reader (skip)', floors('pm-db', agent('reader')), 'deny');
expect('review-lead → e2e-inspector', floors('review-lead', agent('e2e-inspector')), 'ok');
expect('review-lead → dev-ui', floors('review-lead', agent('dev-ui')), 'deny');
expect('dev-ui → checker', floors('dev-ui', agent('checker')), 'ok');
expect('dev-api → checker', floors('dev-api', agent('checker')), 'ok');
expect('dev-ui → dev-ui (sibling)', floors('dev-ui', agent('dev-ui')), 'deny');
expect('auditor → reader', floors('auditor', agent('reader')), 'ok');
expect('reader → reader', floors('reader', agent('reader')), 'deny');
expect('plugin-namespaced caller', floors('orchestrator:pm-backend', agent('dev-api')), 'ok');
expect('plain session (no agent_type)', floors(null, agent('pm-backend')), 'ok');
expect('agent outside the orchestrator', floors('Explore', agent('general-purpose')), 'ok');
expect('argument ignored, input wins', run('floors.mjs', ['director'], from('pm-backend', agent('dev-api'))), 'ok');
expect('non-Agent tool ignored', floors('reader', bash('ls')), 'ok');

// Scope. Same: the caller comes from `agent_type`.
const root = path.join(emptyProject, 'app');
const scope = (caller, file) => run('scope.mjs', [], from(caller, write(file)));
expect('inspector writes tests/e2e', scope('e2e-inspector', path.join(root, 'tests', 'e2e', 'a.spec.ts')), 'ok');
expect('inspector writes src', scope('e2e-inspector', path.join(root, 'src', 'app.tsx')), 'deny');
expect('director writes PLAN', scope('director', path.join(root, 'docs', 'orchestration', 'runs', 'r', 'PLAN.md')), 'ok');
expect('director writes code', scope('director', path.join(root, 'lib', 'x.ts')), 'deny');
expect('director writes root CLAUDE.md', scope('director', path.join(root, 'CLAUDE.md')), 'ok');
expect('director writes docs/TODO.md', scope('director', path.join(root, 'docs', 'TODO.md')), 'ok');
expect('director writes config', scope('director', path.join(root, '.claude', 'orchestrator.config.json')), 'ok');
expect('director writes app code', scope('director', path.join(root, 'app.py')), 'deny');
expect('lead writes code', scope('lead', path.join(root, 'lib', 'x.ts')), 'deny');
expect('architect writes its ruling', scope('architect', path.join(root, 'docs', 'orchestration', 'runs', 'r', 'architect-1.md')), 'ok');
expect('architect writes code', scope('architect', path.join(root, 'app', 'page.tsx')), 'deny');
expect('review-lead writes code', scope('review-lead', path.join(root, 'app', 'page.tsx')), 'deny');
expect('director writes CLAUDE.md.ts trick', scope('director', path.join(root, 'src', 'CLAUDE.md.ts')), 'deny');
expect('../ escape attempt', scope('director', path.join(root, 'docs', '..', 'lib', 'x.ts')), 'deny');
const wt = path.join(root, '.claude', 'worktrees', 'engine');
expect('pm-backend writes lib/shared (incident 2026-12-20)', scope('pm-backend', path.join(wt, 'lib', 'shared', 'types.ts')), 'ok');
expect('dev-api writes code', scope('dev-api', path.join(wt, 'app', 'api', 'route.ts')), 'ok');
expect('plain session writes code', scope(null, path.join(root, 'lib', 'x.ts')), 'ok');
expect('argument ignored, input wins', run('scope.mjs', ['docs/'], from('pm-backend', write(path.join(wt, 'lib', 'x.ts')))), 'ok');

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
// Guard judges what runs, not the text a command carries (incident 2026-12-20, §5.2)
const brief = "cat > BRIEF.md <<'EOF'\nRules: stage explicit paths, never git add -A; never vercel --prod.\nEOF";
expect('heredoc brief mentioning git add -A', run('guard.mjs', [], bash(brief)), 'ok');
expect('heredoc then a real git add -A', run('guard.mjs', [], bash(`${brief}\ngit add -A`)), 'deny');
expect('heredoc fed to bash', run('guard.mjs', [], bash("bash <<'EOF'\ngit add -A\nEOF")), 'deny');
expect('heredoc piped to sh', run('guard.mjs', [], bash("cat <<'EOF' | sh\ngit reset --hard\nEOF")), 'deny');
expect('commit message mentioning --amend', run('guard.mjs', [], bash('git commit -m "docs: a fix is a new commit, never --amend"')), 'ok');
expect('echo mentioning vercel --prod', run('guard.mjs', [], bash('echo "deploy later with vercel --prod"')), 'ok');
expect('grep for rm -rf', run('guard.mjs', [], bash("grep -rn 'rm -rf' scripts/")), 'ok');
expect('bash -c git add -A', run('guard.mjs', [], bash('bash -c "git add -A"')), 'deny');
expect('sh -lc force push', run('guard.mjs', [], bash("sh -lc 'cd x && git push --force origin feat/x'")), 'deny');
expect('eval reset --hard', run('guard.mjs', [], bash('eval "git reset --hard HEAD"')), 'deny');
expect('$(git add -A)', run('guard.mjs', [], bash('echo "$(git add -A)"')), 'deny');
expect('backtick git add .', run('guard.mjs', [], bash('echo `git add .`')), 'deny');
expect('quoted -A', run('guard.mjs', [], bash('git add "-A"')), 'deny');
expect('chained after tests', run('guard.mjs', [], bash('npm test 2>&1 | tail -5 && git add -A')), 'deny');
expect('rm -rf on a quoted path', run('guard.mjs', [], bash('rm -rf "my dir"')), 'deny');
expect('prod behind env and npx', run('guard.mjs', [], bash('FOO=1 npx vercel --prod')), 'ask');
expect('unbalanced quote: raw text judged', run('guard.mjs', [], bash("echo 'x; git add -A")), 'deny');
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

// Dev budget (PostToolUse): reminds a dev past its budget, never blocks; other agents are not counted.
const budgetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-budget-'));
fs.mkdirSync(path.join(emptyProject, '.claude'), { recursive: true });
fs.writeFileSync(path.join(emptyProject, '.claude', 'orchestrator.config.json'), JSON.stringify({ devBudget: { commands: 2, minutes: 0 } }));
const budget = (caller, id) => run('budget.mjs', [], { ...bash('npm test'), agent_type: caller, agent_id: id }, { ORCH_BUDGET_DIR: budgetDir });
expect('dev command 1 of 2', budget('dev-ui', 'a1'), 'ok');
expect('dev command 2 of 2', budget('dev-ui', 'a1'), 'ok');
expect('dev command 3: budget spent', budget('dev-ui', 'a1'), 'remind');
expect('another dev has its own budget', budget('dev-api', 'a2'), 'ok');
expect('a PM is not budgeted', budget('pm-frontend', 'a3') + budget('pm-frontend', 'a3') + budget('pm-frontend', 'a3'), 'okokok');
expect('plain session is not budgeted', run('budget.mjs', [], bash('npm test'), { ORCH_BUDGET_DIR: budgetDir }), 'ok');
fs.rmSync(budgetDir, { recursive: true, force: true });
fs.rmSync(path.join(emptyProject, '.claude'), { recursive: true, force: true });

// Consistency of installed agents and settings (when run from an installed project)
const claudeDir = path.resolve(here, '..');
const agentsDir = path.join(claudeDir, 'agents');
if (fs.existsSync(agentsDir)) {
  for (const f of fs.readdirSync(agentsDir).filter((x) => x.endsWith('.md'))) {
    const text = fs.readFileSync(path.join(agentsDir, f), 'utf8');
    const front = (text.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
    // Frontmatter hooks of the agent started with --agent apply to every sub-agent: floors/scope there
    // judge sub-agents' calls under the top agent's name. They belong in settings.json only.
    expect(`agent ${f}: no floors/scope hook in frontmatter`, /(floors|scope)\.mjs/.test(front) ? 'present' : 'absent', 'absent');
    // A restricted Agent(...) list on a top agent narrows the Agent tool of every sub-agent too.
    const tools = (front.match(/^tools:\s*(.+)$/m) || [])[1] || '';
    if (/^name:\s*(director|lead)\s*$/m.test(front)) expect(`agent ${f}: no tools list on a top agent`, tools ? 'present' : 'absent', 'absent');
  }
  // Installed project: .claude/settings.json. Skill source: the fragment that install.mjs merges.
  const installed = path.basename(claudeDir) === '.claude';
  const settingsFile = installed ? path.join(claudeDir, 'settings.json') : path.join(claudeDir, 'templates', 'settings.fragment.json');
  let settings = {};
  try {
    settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  } catch {}
  const pre = JSON.stringify(settings.hooks?.PreToolUse || []);
  for (const hook of ['guard.mjs', 'floors.mjs', 'scope.mjs']) {
    expect(`${path.basename(settingsFile)} declares ${hook}`, pre.includes(hook) ? 'present' : 'absent', 'present');
  }
  const post = JSON.stringify(settings.hooks?.PostToolUse || []);
  expect(`${path.basename(settingsFile)} declares budget.mjs`, post.includes('budget.mjs') ? 'present' : 'absent', 'present');
}

// Doctor: runs and returns a machine profile (what it finds depends on the machine, so only its shape is checked).
const doctorFile = fs.existsSync(path.join(claudeDir, 'orchestrator', 'doctor.mjs'))
  ? path.join(claudeDir, 'orchestrator', 'doctor.mjs')
  : path.join(claudeDir, 'scripts', 'doctor.mjs');
if (fs.existsSync(doctorFile)) {
  const d = spawnSync(process.execPath, [doctorFile, '--json'], { cwd: emptyProject, encoding: 'utf8' });
  let shape = 'bad output';
  try {
    const j = JSON.parse(d.stdout);
    shape = Array.isArray(j.items) && j.machine?.cores > 0 && Array.isArray(j.missing) ? 'ok' : 'bad shape';
  } catch {}
  expect('doctor --json', shape, 'ok');
}

fs.rmSync(emptyProject, { recursive: true, force: true });
console.log(failures ? `\n${failures} failure(s) out of ${total} checks.` : `Pre-flight OK: ${total} checks.`);
if (failures) process.exit(1);

if (process.argv.includes('--live')) {
  const r = spawnSync(process.execPath, [path.join(here, 'live.mjs'), ...process.argv.slice(2).filter((a) => a !== '--live')], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
process.exit(0);
