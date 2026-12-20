#!/usr/bin/env node
// PreToolUse hook (Agent/Task), declared ONCE in .claude/settings.json, never in an agent's frontmatter:
//   node "$CLAUDE_PROJECT_DIR/.claude/hooks/floors.mjs"
// Enforces the floor rule: an agent only spawns the floor directly below (FLOORS in lib.mjs).
// The caller comes from the hook input (`agent_type`), not from an argument: frontmatter hooks of the
// agent started with `--agent` apply to the whole session, so an argument would name the wrong caller
// for every sub-agent (incident 2026-12-20, "director cannot spawn dev-api").
import { readInput, projectDir, readConfig, deny, allow, callerOf, floorMap } from './lib.mjs';

const input = readInput();
const tool = input.tool_name;
if (tool !== 'Agent' && tool !== 'Task') allow();

const caller = callerOf(input);
// No agent_type: plain session (no --agent), outside the orchestrator. Not ours to restrict.
if (!caller) allow();

const map = floorMap(readConfig(projectDir(input)));
// An agent outside the orchestrator (Explore, the user's own agents…): not ours to restrict either.
// It cannot be reached from inside the orchestrator, since no floor lists it as a target.
if (!(caller in map)) allow();

const target = input.tool_input?.subagent_type || 'general-purpose';
const allowed = map[caller];
if (!allowed.includes(target)) {
  const list = allowed.length ? allowed.join(', ') : 'no agent (last floor)';
  deny(
    `${caller} cannot spawn "${target}". It can only spawn: ${list}. ` +
      `Floor rule: you only spawn the floor directly below; a need from another domain goes up to the floor above.`,
  );
}

allow();
