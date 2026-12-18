#!/usr/bin/env node
// PreToolUse hook (Write/Edit/MultiEdit/NotebookEdit) declared in an agent's frontmatter:
//   node "$CLAUDE_PROJECT_DIR/.claude/hooks/scope.mjs" <fragment> [<fragment>…]
// Allows a write only if the path contains one of the fragments (e.g. tests/e2e/, docs/orchestration/runs/).
import path from 'node:path';
import { readInput, deny, allow, toSlash } from './lib.mjs';

const fragments = process.argv.slice(2).map((f) => toSlash(f).replace(/^\.?\//, ''));
const input = readInput();
const tools = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
if (!tools.includes(input.tool_name)) allow();

const raw = input.tool_input?.file_path || input.tool_input?.notebook_path || '';
if (!raw) deny('write without a file path.');

const absolute = toSlash(path.resolve(input.cwd || process.cwd(), raw));
const ok = fragments.some((f) => absolute.includes(`/${f}`) || absolute.endsWith(`/${f.replace(/\/$/, '')}`));

if (!ok) {
  deny(
    `write outside this agent's scope: ${absolute}. Allowed folders: ${fragments.join(', ')}. ` +
      `Describe the expected fix in your report instead of editing the file.`,
  );
}
allow();
