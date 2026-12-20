# External tools: installation and use by the agents

Install commands change over time: check each tool's docs if one fails. A missing tool doesn't stop the run; the agent concerned lists it under "Not run".

## CodeRabbit (AI review of the diff) — floor 3, `checker`
- Install: CodeRabbit CLI + authentication (docs.coderabbit.ai/cli), or the CodeRabbit Claude Code plugin.
- Use by the checker, inside the package's worktree:
  `node .claude/orchestrator/heavy.mjs -- coderabbit review --prompt-only`
  (or `coderabbit review --agent` depending on the version). The output is agent-readable text; the checker cuts it down to ≤ 15 lines of `path:line — severity — problem`.

## Aikido (SAST, secrets, IaC) — floor 3, `checker`
- Install: `/plugin install aikido@claude-plugins-official`, then `/aikido:setup` (browser login, or a token for a machine without a browser).
- Use: the checker asks Aikido to scan the package's changed files (`git -C <worktree> diff --name-only <base>...HEAD`). Critical and high findings are blocking.

## Playwright — `review-lead`, `e2e-inspector`, `pm-frontend` (screenshots)
- MCP: `claude mcp add playwright -- npx @playwright/mcp@latest`.
- Versioned tests: `npx playwright test` under `tests/e2e/` or `e2e/` (through heavy.mjs).
- Expected evidence: screenshots of key states (desktop + mobile), journey results, console errors.

## context7 (up-to-date library docs) — floors 1 and 2
- MCP: `claude mcp add context7 -- npx -y @upstash/context7-mcp`.
- Rule: before using a Next.js, Stripe, Supabase, Flutter… API where the version matters, check context7 rather than the model's memory.

## Database MCP — `pm-db`, `dev-sql` (read)
- Supabase MCP or Neon MCP depending on `config.stack.db` (URL and auth: see each service's docs).
- Free reads (catalog, advisors, `SELECT`, `EXPLAIN`). Any write or `apply_migration` triggers a confirmation request from `guard.mjs`.

## Stripe MCP — `pm-backend` (read)
- Reads objects in test mode. Any create, update or cancel triggers a confirmation.

## Design skills — front-end floor
`design-taste-frontend` (`/plugin marketplace add Leonxlnx/taste-skill` then `/plugin install taste-skill@taste-skill`), `ui-ux-pro-max`, `apple-design`, `impeccable`: install at user or project level depending on your machine. See `stack.md` for who uses what.

## Skill scripts (copied into the project by install.mjs)
| Script | Role |
|---|---|
| `.claude/orchestrator/worktree.mjs add/remove/list` | one worktree per package, cross-platform (`node_modules` linked optionally) |
| `.claude/orchestrator/heavy.mjs -- <cmd>` | machine lock: only one heavy command at a time |
| `.claude/hooks/guard.mjs` | git bans, environment files, prod/SQL/Stripe confirmations |
| `.claude/hooks/floors.mjs` | floor map: who can spawn whom (caller read from the hook input) |
| `.claude/hooks/scope.mjs` | limits the writes of the agents listed in `SCOPES` (`lib.mjs`) |
| `.claude/hooks/shell.mjs` | splits a Bash command into the commands it runs, for `guard.mjs` |
| `.claude/hooks/metrics.mjs` | one line per finished sub-agent in `metrics.jsonl` |
| `.claude/hooks/selftest.mjs` | pre-flight: checks that the hooks decide correctly and that agents and settings are consistent |
| `.claude/hooks/live.mjs` | `selftest.mjs --live`: a real Haiku run through the floors in a throwaway repo |
