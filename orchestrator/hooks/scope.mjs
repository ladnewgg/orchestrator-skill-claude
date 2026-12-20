#!/usr/bin/env node
// PreToolUse hook (Write/Edit/MultiEdit/NotebookEdit), declared ONCE in .claude/settings.json:
//   node "$CLAUDE_PROJECT_DIR/.claude/hooks/scope.mjs"
// Limits the writes of the agents listed in SCOPES (lib.mjs, plus `extraScopes` in the config).
// The caller comes from the hook input (`agent_type`): see floors.mjs for why.
// A fragment ending with "/" is a folder (any file below it); otherwise it is a file name matched exactly.
import path from 'node:path';
import { readInput, projectDir, readConfig, deny, allow, toSlash, callerOf, scopeMap } from './lib.mjs';

const input = readInput();
const tools = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
if (!tools.includes(input.tool_name)) allow();

const caller = callerOf(input);
if (!caller) allow();
const scopes = scopeMap(readConfig(projectDir(input)));
if (!(caller in scopes)) allow();

const fragments = scopes[caller].map((f) => toSlash(f).replace(/^\.?\//, ''));
const raw = input.tool_input?.file_path || input.tool_input?.notebook_path || '';
if (!raw) deny('write without a file path.');

const absolute = toSlash(path.resolve(input.cwd || process.cwd(), raw));
const ok = fragments.some((f) => (f.endsWith('/') ? absolute.includes(`/${f}`) : absolute.endsWith(`/${f}`)));

if (!ok) {
  deny(
    `${caller} writes outside its scope: ${absolute}. Allowed: ${fragments.join(', ')}. ` +
      `Describe the expected change in your report instead of editing the file.`,
  );
}
allow();
