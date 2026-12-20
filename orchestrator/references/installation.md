# Installing into a project

1. Put the skill at user level: `~/.claude/skills/orchestrator/` (or at project level: `.claude/skills/orchestrator/`).
2. From the project root (a git repository):
   ```bash
   node ~/.claude/skills/orchestrator/scripts/install.mjs
   ```
   The script:
   - copies the agents into `.claude/agents/` (without overwriting an existing file, unless `--force`);
   - copies the hooks into `.claude/hooks/` and the scripts into `.claude/orchestrator/`;
   - creates `.claude/orchestrator.config.json` if it doesn't exist;
   - merges into `.claude/settings.json` (backing it up to `settings.json.bak` first): depth variables, `PreToolUse` and `SubagentStop` hooks, git bans;
   - creates `docs/orchestration/ledger/` and `docs/orchestration/runs/`;
   - adds `.claude/worktrees/` and `docs/orchestration/runs/.active` to `.gitignore`;
   - with `--with-memory`: creates a project-memory skeleton where files are missing (root `CLAUDE.md` index, `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`). An existing `CLAUDE.md` is never touched: if it is long and mixes everything, the top agent proposes splitting it on the first run (`references/project-memory.md`, "Bootstrap").
3. Edit `.claude/orchestrator.config.json`: default `mode`, `architect.maxCallsPerRun`, base branch, stack, check commands, merge mode, production commands, your `houseSkills`, and the `projectMemory` paths if yours differ.
4. Install the useful external tools (`references/tools.md`).
5. Check: `node .claude/hooks/selftest.mjs`.
6. Start, then describe the job (the floor map is enforced natively in both cases):
   - lead or light mode (most jobs): `claude --agent lead` — Opus as the main session, Fable `architect` on demand;
   - full mode (large job, architecture to define): `claude --agent director` — Fable as the main session.
   If you start the wrong one, the entry gate tells you which command to use.

## Updating
Re-run `install.mjs --force` after updating the skill: agents and hooks are rewritten; the config and `settings.json` are never overwritten (only missing entries are added).

## Adding a domain (e.g. `pm-infra`)
1. Copy `agents/pm-backend.md` to `pm-infra.md`, adapt the role, skills, MCP servers and the name passed to `floors.mjs`.
2. Create its floor-2 dev (`dev-infra.md`).
3. Add both to the map, either in `extraFloorMap` in `.claude/orchestrator.config.json` (no hook edit needed) or in the `MAP` object of `.claude/hooks/floors.mjs`, and add `pm-infra` to the `Agent(...)` lists in `director.md` and `lead.md`.
4. Re-run `node .claude/hooks/selftest.mjs`.
