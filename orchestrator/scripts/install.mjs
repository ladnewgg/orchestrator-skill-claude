#!/usr/bin/env node
// Installs the orchestrator into the current project (root of a git repository).
//   node <skill-folder>/scripts/install.mjs [--force] [--with-memory]
// --force rewrites agents, hooks and scripts; the config and settings.json are never overwritten.
// --with-memory adds a project-memory skeleton (root CLAUDE.md index, docs/TODO.md, ROADMAP.md, DECISIONS.md)
//   where those files don't exist yet; an existing CLAUDE.md is never touched.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diagnose, machineProfile } from './doctor.mjs';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const force = process.argv.includes('--force');
let project;
try {
  project = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {
  console.error('Run this script from inside a git repository (project root).');
  process.exit(1);
}

const summary = [];
const claude = path.join(project, '.claude');

function copy(source, target, overwrite) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target) && !overwrite) {
    summary.push(`kept       ${path.relative(project, target)}`);
    return;
  }
  fs.copyFileSync(source, target);
  summary.push(`written    ${path.relative(project, target)}`);
}

function copyDir(source, target, filter, overwrite) {
  for (const f of fs.readdirSync(source).filter(filter)) copy(path.join(source, f), path.join(target, f), overwrite);
}

// 1. Agents, hooks, scripts
copyDir(path.join(skill, 'agents'), path.join(claude, 'agents'), (f) => f.endsWith('.md'), force);
copyDir(path.join(skill, 'hooks'), path.join(claude, 'hooks'), (f) => f.endsWith('.mjs'), true);
for (const s of ['worktree.mjs', 'heavy.mjs', 'doctor.mjs']) copy(path.join(skill, 'scripts', s), path.join(claude, 'orchestrator', s), true);

// 1b. Agents kept from an older version still declare floors/scope hooks in their frontmatter. Started with
// --agent, the top agent's frontmatter hooks judge every sub-agent's calls under its own name, which blocks
// the whole run (incident 2026-12-20). Those hooks now live in settings.json only.
const stale = fs
  .readdirSync(path.join(claude, 'agents'))
  .filter((f) => f.endsWith('.md'))
  .filter((f) => {
    const text = fs.readFileSync(path.join(claude, 'agents', f), 'utf8');
    const front = (text.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
    return /(floors|scope)\.mjs/.test(front) || (/^name:\s*(director|lead)\s*$/m.test(front) && /^tools:\s*Agent\(/m.test(front));
  });
if (stale.length) {
  summary.push(
    `WARNING    ${stale.length} agent(s) from an older version (floors/scope hooks or an Agent(...) list in the frontmatter): ` +
      `${stale.join(', ')}. Full and lead modes will block. Re-run with --force, or remove those lines by hand.`,
  );
}

// 2. Project config (never overwritten). A new config gets the machine profile: its constraints go into every
// brief, and the parallelism is sized for the machine (see doctor.mjs).
const configFile = path.join(claude, 'orchestrator.config.json');
const freshConfig = !fs.existsSync(configFile);
copy(path.join(skill, 'templates', 'orchestrator.config.json'), configFile, false);
if (freshConfig) {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const m = machineProfile(config.domains || []);
  config.machine = { ...config.machine, notes: m.notes, profile: `${m.os}, ${m.cores} cores, ${m.ramGb} GB RAM` };
  config.parallel = { ...config.parallel, heavySlots: m.suggested.heavySlots, devsPerManager: m.suggested.devsPerManager };
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
  summary.push(`sized      machine: ${m.cores} cores, ${m.ramGb} GB RAM → heavySlots ${m.suggested.heavySlots}, devsPerManager ${m.suggested.devsPerManager}`);
}

// 3. Ledger and runs folder
const ledger = path.join(project, 'docs', 'orchestration', 'ledger');
copy(path.join(skill, 'templates', 'LESSONS-ACTIVE.md'), path.join(ledger, 'LESSONS-ACTIVE.md'), false);
if (!fs.existsSync(path.join(ledger, 'lessons.jsonl'))) {
  fs.writeFileSync(path.join(ledger, 'lessons.jsonl'), '');
  summary.push('written    docs/orchestration/ledger/lessons.jsonl');
}
const runs = path.join(project, 'docs', 'orchestration', 'runs');
fs.mkdirSync(runs, { recursive: true });
if (!fs.existsSync(path.join(runs, '.gitkeep'))) fs.writeFileSync(path.join(runs, '.gitkeep'), '');

// 3b. Project memory skeleton (only with --with-memory, never overwrites)
if (process.argv.includes('--with-memory')) {
  const memory = path.join(skill, 'templates', 'project-memory');
  copy(path.join(memory, 'CLAUDE.root.md'), path.join(project, 'CLAUDE.md'), false);
  for (const f of ['TODO.md', 'ROADMAP.md', 'DECISIONS.md']) copy(path.join(memory, f), path.join(project, 'docs', f), false);
  summary.push('note       brick template: <skill>/templates/project-memory/CLAUDE.brick.md');
}

// 4. Merge settings.json (additions only, backup first)
const settingsFile = path.join(claude, 'settings.json');
const fragment = JSON.parse(fs.readFileSync(path.join(skill, 'templates', 'settings.fragment.json'), 'utf8'));
let settings = {};
if (fs.existsSync(settingsFile)) {
  try {
    settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  } catch {
    console.error('.claude/settings.json is not valid JSON: fix it and run again. Nothing was merged.');
    process.exit(1);
  }
  fs.copyFileSync(settingsFile, `${settingsFile}.bak`);
  summary.push('backed up  .claude/settings.json.bak');
}
settings.env = { ...fragment.env, ...(settings.env || {}) };
settings.permissions = settings.permissions || {};
settings.permissions.deny = [...new Set([...(settings.permissions.deny || []), ...fragment.permissions.deny])];
settings.hooks = settings.hooks || {};
for (const [event, entries] of Object.entries(fragment.hooks)) {
  const existing = settings.hooks[event] || [];
  for (const entry of entries) {
    const script = entry.hooks[0].command.match(/hooks\/([\w-]+\.mjs)/)[1];
    const present = existing.some((e) => (e.hooks || []).some((h) => String(h.command || '').includes(script)));
    if (!present) existing.push(entry);
  }
  settings.hooks[event] = existing;
}
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');
summary.push('merged     .claude/settings.json');

// 5. .gitignore
const gitignore = path.join(project, '.gitignore');
const lines = ['.claude/worktrees/', 'docs/orchestration/runs/.active', '.claude/settings.json.bak'];
const current = fs.existsSync(gitignore) ? fs.readFileSync(gitignore, 'utf8') : '';
const missing = lines.filter((l) => !current.split(/\r?\n/).includes(l));
if (missing.length) {
  fs.appendFileSync(gitignore, `${current && !current.endsWith('\n') ? '\n' : ''}# orchestrator\n${missing.join('\n')}\n`);
  summary.push(`updated    .gitignore (${missing.length} line(s))`);
}

// 6. Pre-check of the tools, skills and MCP servers the agents will be told to use
const doctor = diagnose(project);
summary.push(
  doctor.missing.length
    ? `MISSING    ${doctor.missing.join(', ')} — details and install commands: node .claude/orchestrator/doctor.mjs`
    : 'doctor     every required tool, skill and MCP server is installed',
);

console.log(summary.join('\n'));
console.log(`
Next steps:
  1. edit .claude/orchestrator.config.json (base branch, stack, commands, merge mode, machine notes);
  2. install what is missing: node .claude/orchestrator/doctor.mjs   (the top agent runs it again at every start);
  3. check: node .claude/hooks/selftest.mjs   (add --live for a real Haiku run through the floors);
  4. start: claude --agent lead   (lead / light modes, Opus + Fable on demand)
     or     claude --agent director   (full mode, Fable directs)`);
