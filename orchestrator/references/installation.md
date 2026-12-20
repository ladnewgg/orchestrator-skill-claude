# Installing into a project

1. Put the skill at user level: `~/.claude/skills/orchestrator/` (or at project level: `.claude/skills/orchestrator/`).
2. From the project root (a git repository):
   ```bash
   node ~/.claude/skills/orchestrator/scripts/install.mjs
   ```
   The script:
   - copies the agents into `.claude/agents/` (without overwriting an existing file, unless `--force`);
   - copies the hooks into `.claude/hooks/` and the scripts into `.claude/orchestrator/`;
   - creates `.claude/orchestrator.config.json` if it doesn't exist, sized for the machine (`parallel.heavySlots`, `parallel.devsPerManager`, `machine.notes`);
   - merges into `.claude/settings.json` (backing it up to `settings.json.bak` first): depth variables, `PreToolUse`, `PostToolUse` (dev budget) and `SubagentStop` hooks, git bans;
   - runs the doctor and lists the required tools, skills and MCP servers that are missing;
   - creates `docs/orchestration/ledger/` and `docs/orchestration/runs/`;
   - adds `.claude/worktrees/` and `docs/orchestration/runs/.active` to `.gitignore`;
   - with `--with-memory`: creates a project-memory skeleton where files are missing (root `CLAUDE.md` index, `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`). An existing `CLAUDE.md` is never touched: if it is long and mixes everything, the top agent proposes splitting it on the first run (`references/project-memory.md`, "Bootstrap").
3. Edit `.claude/orchestrator.config.json`: default `mode`, `architect.maxCallsPerRun`, base branch, stack, check commands, merge mode, production commands, your `houseSkills`, the `projectMemory` paths if yours differ, and if needed `parallel`, `devBudget`, `machine.notes`, `checks`, `models`, `reviews`, `preflight`.
4. Install what is missing: `node .claude/orchestrator/doctor.mjs` prints the command for each item (`references/tools.md`). The top agent runs it again at every start and asks you before going on without a required item.
5. Check: `node .claude/hooks/selftest.mjs`. Once per Claude Code update, also `node .claude/hooks/selftest.mjs --live`: a real Haiku run director → pm-backend → dev-api → checker in a throwaway repo (`~/.cache/orchestrator-live`), which checks that each floor can spawn the one below and write in its scope. Claude Code ignores a project's hooks in a folder it does not trust and `-p` never asks, so trust that folder once (`cd ~/.cache/orchestrator-live && claude`, accept, `/exit`).
6. Start, then describe the job (the floor map is enforced by `floors.mjs` in both cases):
   - lead or light mode (most jobs): `claude --agent lead` — Opus as the main session, Fable `architect` on demand;
   - full mode (large job, architecture to define): `claude --agent director` — Fable as the main session.
   If you start the wrong one, the entry gate tells you which command to use.

## Updating
Re-run `install.mjs --force` after updating the skill: agents and hooks are rewritten; the config and `settings.json` are never overwritten (only missing entries are added). An existing config doesn't get the new fields (`devBudget`, `machine`, `checks`, `models`, `reviews`, `preflight`, `parallel.heavySlots`): the hooks and scripts use their defaults; copy them from `templates/orchestrator.config.json` to tune them, and fill `machine.notes` from `node .claude/orchestrator/doctor.mjs`.

Upgrading from a version that declared `floors.mjs` / `scope.mjs` in the agents' frontmatter (before the fix of the 2026-12-20 incident): `--force` is required. With `claude --agent <name>`, the frontmatter hooks of that agent apply to the whole session, sub-agents included, so the old hooks judged every PM's and dev's call under the top agent's name. `install.mjs` and `selftest.mjs` both flag leftover agents.

## Adding a domain (e.g. `pm-infra`)
1. Copy `agents/pm-backend.md` to `pm-infra.md`, adapt the role, skills and MCP servers. Don't add hooks to its frontmatter: `floors.mjs` and `scope.mjs` already run for every agent from `settings.json`.
2. Create its floor-2 dev (`dev-infra.md`).
3. Add both to the map, either in `extraFloorMap` in `.claude/orchestrator.config.json` (no hook edit needed) or in `FLOORS` in `.claude/hooks/lib.mjs`. To limit where an agent may write, use `extraScopes` (or `SCOPES` in `lib.mjs`).
4. Re-run `node .claude/hooks/selftest.mjs`.
