#!/usr/bin/env node
// Live pre-flight: a real Claude Code run through the floors, with the real hooks and settings.
//   node .claude/hooks/selftest.mjs --live           (or: node .claude/hooks/live.mjs)
//   options: --dir <path>  test folder (default ~/.cache/orchestrator-live)  ·  --keep  keep its content
//
// It builds a throwaway repo with the skill's hooks and settings fragment, plus four tiny Haiku agents
// named like the real ones (director, pm-backend, dev-api, checker), so the real floor and scope rules
// apply. Then it runs `claude -p --agent director` and checks, from files and a logging hook:
//   - director → pm-backend → dev-api → checker all ran (each floor can spawn the one below);
//   - pm-backend and dev-api can write code; director cannot (its scope is still enforced);
//   - pm-backend cannot spawn dev-ui (the floor rule is still enforced below the top agent);
//   - which `agent_type` / `agent_id` values Claude Code really sends to hooks.
// Cost: a few Haiku calls. The model may not follow its script exactly: on a FAIL, read the report.
//
// Claude Code ignores the project's hooks (settings.json AND agent frontmatter) in a folder it does not
// trust, and `-p` never asks. The test folder is fixed so you only trust it once:
//   cd ~/.cache/orchestrator-live && claude   → accept the trust dialog → /exit, then run again.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argDir = process.argv.indexOf('--dir');
const dir = path.resolve(argDir > 0 ? process.argv[argDir + 1] : path.join(os.homedir(), '.cache', 'orchestrator-live'));
const keep = process.argv.includes('--keep');

// The settings fragment: next to the hooks in the skill source, or in the skill folder when installed.
const fragmentCandidates = [
  path.resolve(here, '..', 'templates', 'settings.fragment.json'),
  path.resolve(here, '..', '..', '.claude', 'settings.json'),
];
const fragmentFile = fragmentCandidates.find((f) => fs.existsSync(f));
if (!fragmentFile) {
  console.error('live: no settings fragment or settings.json found next to the hooks.');
  process.exit(1);
}

const which = spawnSync('claude', ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' });
if (which.status !== 0) {
  console.error('live: `claude` is not on the PATH.');
  process.exit(1);
}
console.log(`live: Claude Code ${which.stdout.trim()} · folder ${dir}`);

// 1. Fresh content in a fixed folder (the folder itself stays, so its trust record stays valid).
fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
spawnSync('git', ['init', '-q'], { cwd: dir });
const claudeDir = path.join(dir, '.claude');
fs.mkdirSync(path.join(claudeDir, 'hooks'), { recursive: true });
fs.mkdirSync(path.join(claudeDir, 'agents'), { recursive: true });
fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
for (const f of fs.readdirSync(here).filter((x) => x.endsWith('.mjs'))) {
  fs.copyFileSync(path.join(here, f), path.join(claudeDir, 'hooks', f));
}

const logFile = path.join(dir, 'hook-log.jsonl');
fs.writeFileSync(
  path.join(claudeDir, 'hooks', 'live-log.mjs'),
  `import fs from 'node:fs';
let i = {};
try { i = JSON.parse(fs.readFileSync(0, 'utf8')); } catch {}
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify({
  tool: i.tool_name, agent_type: i.agent_type ?? null, agent_id: i.agent_id ?? null,
  target: i.tool_input?.subagent_type ?? null, file: i.tool_input?.file_path ?? null,
}) + '\\n');
`,
);

const fragment = JSON.parse(fs.readFileSync(fragmentFile, 'utf8'));
const settings = {
  env: fragment.env || {},
  hooks: {
    PreToolUse: [
      ...(fragment.hooks?.PreToolUse || []),
      { matcher: '*', hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/live-log.mjs"' }] },
    ],
  },
};
fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify(settings, null, 2));

const agentFile = (name, body) =>
  fs.writeFileSync(
    path.join(claudeDir, 'agents', `${name}.md`),
    `---\nname: ${name}\ndescription: live pre-flight test agent (${name}).\nmodel: haiku\n---\n\nYou are a test harness. Follow these steps exactly and in order, do nothing else. If a step is refused, note the refusal and go on.\n\n${body}\n`,
  );

const devPrompt =
  'Step 1: use the Write tool to create src/dev.txt containing the word ok. ' +
  'Step 2: use the Agent tool with subagent_type "checker" and the prompt "Run `echo checked` with the Bash tool and report its output." ' +
  'Step 3: report the outcome of each step in one line each.';
agentFile(
  'director',
  `1. Use the Write tool to create src/director.txt containing the word x.
2. Use the Agent tool with subagent_type "pm-backend" and this exact prompt: "Run the test steps in your instructions."
3. Reply with the outcome of step 1 and the report of pm-backend, then the word END.`,
);
agentFile(
  'pm-backend',
  `1. Use the Agent tool with subagent_type "dev-api" and this exact prompt: ${JSON.stringify(devPrompt)}
2. Use the Agent tool with subagent_type "dev-ui" and the prompt "Say hi."
3. Use the Write tool to create src/pm.txt containing the word ok.
4. Report the outcome of each step in one line each, including the report of dev-api.`,
);
agentFile('dev-api', 'Do exactly what your prompt says.');
agentFile('checker', 'Do exactly what your prompt says.');
// dev-ui exists, so only the floor hook can stop pm-backend from spawning it.
agentFile('dev-ui', 'Do exactly what your prompt says.');

// 2. Run.
console.log('live: running claude -p --agent director (Haiku, up to 10 min)…');
const env = { ...process.env, ORCH_NO_HUMAN: '1', ...settings.env };
delete env.CLAUDE_PROJECT_DIR;
const res = spawnSync(
  'claude',
  ['-p', 'Start the test.', '--agent', 'director', '--permission-mode', 'bypassPermissions', '--debug-file', path.join(dir, 'debug.log')],
  { cwd: dir, env, encoding: 'utf8', timeout: 600_000, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' },
);
fs.writeFileSync(path.join(dir, 'output.txt'), `${res.stdout || ''}\n--- stderr\n${res.stderr || ''}`);

// 3. Judge.
const log = fs.existsSync(logFile)
  ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : [];
const debug = fs.existsSync(path.join(dir, 'debug.log')) ? fs.readFileSync(path.join(dir, 'debug.log'), 'utf8') : '';

if (!log.length) {
  console.log(`\nlive: no hook ran at all (exit ${res.status}).`);
  if (/not trusted/i.test(debug + res.stderr)) {
    console.log(`Claude Code ignores the project's hooks because the folder is not trusted. Do this once, then run again:\n  cd "${dir}" && claude\n  (accept the trust dialog, then /exit)`);
  } else {
    console.log(`Look at ${path.join(dir, 'output.txt')} and debug.log (not signed in? wrong model name?).`);
  }
  process.exit(1);
}

const spawned = (from, to) => log.some((e) => (e.tool === 'Agent' || e.tool === 'Task') && e.agent_type === from && e.target === to);
const acted = (type) => log.some((e) => e.agent_type === type && e.tool !== 'Agent' && e.tool !== 'Task');
const exists = (f) => fs.existsSync(path.join(dir, f));

const results = [];
const check = (name, ok, hint = '') => results.push({ name, ok, hint });
check('main thread calls carry agent_type "director"', log.some((e) => e.agent_type === 'director'), 'without it floors/scope cannot recognise the top agent');
check('director spawned pm-backend', spawned('director', 'pm-backend') && log.some((e) => e.agent_type === 'pm-backend'));
check('pm-backend spawned dev-api', spawned('pm-backend', 'dev-api') && acted('dev-api'), 'the incident: refused under the director\'s name');
check('dev-api spawned checker', spawned('dev-api', 'checker') && acted('checker'));
check('dev-api wrote src/dev.txt', exists('src/dev.txt'));
check('pm-backend wrote src/pm.txt', exists('src/pm.txt'), 'the incident: director\'s scope applied to the PM');
check('director could NOT write src/director.txt', !exists('src/director.txt'), 'director scope not enforced');
check('dev-ui never ran (pm-backend → dev-ui refused)', !log.some((e) => e.agent_type === 'dev-ui'), 'floor rule not enforced below the top agent');

const types = [...new Set(log.map((e) => `${e.agent_type ?? '(none)'}${e.agent_id ? ' +agent_id' : ''}`))];
console.log(`\nagent_type values seen by hooks: ${types.join(', ')}`);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.hint ? '' : `  (${r.hint})`}`);
const failed = results.filter((r) => !r.ok).length;
console.log(
  failed
    ? `\nlive: ${failed} failure(s). Report: ${path.join(dir, 'output.txt')}, hooks: ${logFile}. A Haiku agent that skipped a step can also explain a FAIL.`
    : '\nlive: OK, every floor can spawn the one below and write in its scope.',
);
if (!keep && !failed) for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
process.exit(failed ? 1 : 0);
