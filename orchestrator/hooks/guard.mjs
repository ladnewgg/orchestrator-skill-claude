#!/usr/bin/env node
// Global PreToolUse hook (settings.json), for every session and every agent.
// Denies destructive actions, asks for confirmation on production and external writes.
// Unattended run: ORCH_NO_HUMAN=1 in the environment of the process that starts claude → "ask" becomes "deny".
import path from 'node:path';
import { readInput, projectDir, readConfig, deny, ask, allow, toSlash } from './lib.mjs';
import { commands } from './shell.mjs';

const input = readInput();
const tool = input.tool_name || '';
const args = input.tool_input || {};
const config = readConfig(projectDir(input));
const noHuman = process.env.ORCH_NO_HUMAN === '1';

function confirm(message) {
  if (noHuman) deny(`${message} (unattended run: this action is reserved for a human).`);
  ask(`${message} — confirm only if the user said "yes" to THIS action.`);
}

const BASH_BANS = [
  [/\bgit\s+add\s+(?:[^;&|]*\s)?(-A|--all)\b/, 'git add -A / --all: stage files by explicit paths.'],
  [/\bgit\s+add\s+\.(\s|$|;|&|\|)/, 'git add .: stage files by explicit paths.'],
  [/\bgit\s+push\b[^;&|]*\s(--force(-with-lease)?|-f)\b/, 'force push is forbidden.'],
  [/\bgit\s+reset\s+[^;&|]*--hard\b/, 'git reset --hard is forbidden.'],
  [/\bgit\s+rebase\b/, 'rebase is forbidden (no history rewriting).'],
  [/\bgit\s+commit\b[^;&|]*--amend\b/, '--amend is forbidden: a fix is a new commit.'],
  [/\bgit\s+clean\s+-[a-zA-Z]*f/, 'git clean -f is forbidden.'],
  [/\bgit\s+branch\s+-D\b/, 'force-deleting a branch is forbidden.'],
  [/\brm\s+-[a-zA-Z]*(r[a-zA-Z]*f|f[a-zA-Z]*r)\b/, 'rm -rf is forbidden: use worktree.mjs remove or ask the human.'],
  [/(>|\btee\b[^;&|]*)\s*["']?[^\s"';&|]*\.env(\.(?!example\b|sample\b)[\w.-]+)?["']?(\s|$)/, 'writing an environment file is forbidden.'],
];

// Patterns are tested on each simple command that actually runs (shell.mjs), never on text that a
// command only carries (heredoc bodies, commit messages, briefs). See incident 2026-12-20, §5.2.
function checkBash(cmd) {
  const runs = commands(cmd);
  for (const c of runs) for (const [pattern, reason] of BASH_BANS) if (pattern.test(c)) deny(reason);

  for (const c of runs) {
    for (const prod of config.prodCommands || []) {
      if (prod && c.includes(prod)) confirm(`production command detected ("${prod}")`);
    }
  }

  const base = String(config.baseBranch || 'main').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const toBase = runs.some(
    (c) =>
      new RegExp(`\\bgit\\s+push\\b[^;&|]*\\s(origin\\s+)?(HEAD:)?(${base}|main|master)(\\s|$)`).test(c) ||
      /\bgh\s+pr\s+merge\b/.test(c) ||
      new RegExp(`\\bgit\\s+merge\\b[^;&|]*\\b(origin/)?(${base}|main|master)\\b`).test(c),
  );
  if (toBase) {
    if (noHuman) deny('merging or pushing to the base branch is forbidden in an unattended run.');
    if (config.merge !== 'auto') confirm('merge or push to the base branch (config merge = "human")');
  }
  allow();
}

function checkWrite(file) {
  const p = toSlash(file);
  const name = path.posix.basename(p);
  if (/^\.env(\..+)?$/.test(name) && !/^\.env\.(example|sample|template)$/.test(name)) {
    deny(`writing an environment file (${name}): secrets are handled by the human.`);
  }
  if (p.includes('/.github/workflows/')) confirm('changing a CI workflow (.github/workflows)');
  allow();
}

function checkMcp(toolName, toolArgs) {
  const n = toolName.toLowerCase();
  if (/apply_migration|deploy|create_branch|delete_branch|reset_branch|merge_branch|pause_project|restore_project|drop/.test(n)) {
    confirm(`MCP write action (${toolName})`);
  }
  if (/execute_sql|run_sql|\bquery\b|_query$|run_query/.test(n)) {
    const sql = String(toolArgs.query || toolArgs.sql || toolArgs.statement || '');
    const readOnly =
      /^\s*(select|with|explain|show|table|values)\b/i.test(sql) &&
      !/\b(insert|update|delete|merge|drop|alter|create|grant|revoke|truncate|comment|vacuum|copy|call|do)\b/i.test(sql);
    if (!readOnly) confirm(`SQL not proven read-only via MCP (${toolName})`);
  }
  if (/stripe/.test(n) && /(create|update|cancel|delete|refund|capture|finalize|pay|send|void)/.test(n)) {
    confirm(`Stripe write via MCP (${toolName})`);
  }
  if (/vercel/.test(n) && /(deploy|promote|rollback|delete)/.test(n)) {
    confirm(`Vercel action (${toolName})`);
  }
  allow();
}

if (tool === 'Bash' || tool === 'PowerShell') checkBash(args.command);
if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) checkWrite(args.file_path || args.notebook_path);
if (tool.startsWith('mcp__')) checkMcp(tool, args);
allow();
