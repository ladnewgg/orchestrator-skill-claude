---
name: orchestrator
description: Tiered multi-agent "company" mode for a LARGE job on an app - Fable directs (system design, design-level security, context), Opus project managers each run one domain (frontend, backend, db, mobile) plus an independent review lead, Sonnet devs write the code, Haiku agents read and check (CodeRabbit, Aikido, lint). Invoke only if at least two conditions hold - several independent work packages to run in parallel; more than about 10 files across at least 2 domains (UI + API + SQL, web + mobile); the user explicitly says "orchestrate", "in parallel", "company mode" or /orchestrator. Do NOT invoke for a fix, a question, a review on its own, docs, or a single-domain task.
---

# Orchestrator — a tiered company of agents

This skill is a **tool**, not the default mode. Without it, a session works alone and has its non-trivial changes reviewed. Only enter here if the description above applies; when in doubt, ask the user.

## 0. Entry gate

1. **Model**: you must be **Fable** (session started with `claude --agent director`, recommended, or `claude --model fable`). If not, say so and offer to restart; do not play Fable's role with another model.
2. **Installation**: `.claude/agents/director.md` and `.claude/hooks/floors.mjs` exist in the project. If not: `node <skill-folder>/scripts/install.mjs` from the project root (see `references/installation.md`).
3. **Pre-flight** (10 s, once per session): `node .claude/hooks/selftest.mjs`. A failure = report it before any dispatch (the hooks are your guardrails).
4. **Announce** in one line: "Switching to orchestration mode: N packages, PMs X/Y/Z, independent review." If the user declines, go back to solo mode.

## 1. The floor rule

```
Floor 0  director (Fable)          ← talks to the user
Floor 1  pm-frontend · pm-backend · pm-db · pm-mobile · review-lead   (Opus)
Floor 2  dev-ui · dev-api · dev-sql · dev-mobile · e2e-inspector · auditor (Sonnet)
Floor 3  reader · checker          (Haiku)
```

- **An agent only spawns the floor directly below, and only reports to the floor directly above.** No skipping floors, no talking between siblings: two PMs coordinate *through you*.
- **Your context only receives floor-1 reports.** You never read floor-2 or floor-3 output, nor their working files. If a PM report is unclear, send it a question back; don't go digging below.
- **Each floor compresses before reporting up** (budgets in `references/protocol.md`): Haiku ≤ 15 lines, Sonnet ≤ 30, PM ≤ 40.
- **Enforcement**: the `floors.mjs` hook (declared in every agent file) refuses any spawn outside the allowed map; in `--agent director` mode your `Agent(...)` list also enforces it natively. Haiku agents have no `Agent` tool. Depth: `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=3` (3 floors below you, the default value). A hook refusal is reported up, never worked around.

## 2. Roster, models and tools

| Agent | Floor · model | Role | Key tools / skills / MCP | Can spawn |
|---|---|---|---|---|
| `director` | 0 · fable | System design, design-level security, work breakdown, context, arbitration, delivery | Read/Write run files and project memory (`CLAUDE.md` files, `docs/`), git (read + push), `worktree.mjs`; no code editing | floor 1 |
| `pm-frontend` | 1 · opus | Senior front-end: visual direction, component breakdown, dev review | skills: `design-taste-frontend` (direction), `ui-ux-pro-max` (reference), `apple-design` (motion), `impeccable` (critique); MCP Playwright (screenshots), context7 | `dev-ui` |
| `pm-backend` | 1 · opus | Senior back-end: routes, server actions, Stripe, Resend, auth | context7, Stripe MCP (read), Sentry (read if connected) | `dev-api` |
| `pm-db` | 1 · opus | Senior data: schema, migrations, RLS, indexes | Supabase or Neon MCP (read + read-only SQL), context7 | `dev-sql` |
| `pm-mobile` | 1 · opus | Senior Flutter: parity with web, screens | context7 | `dev-mobile` |
| `review-lead` | 1 · opus | **Independent** review, no code writing; rules CONFIRMED / REJECTED | MCP Playwright, `impeccable` (UI audit), git read | `e2e-inspector`, `auditor` |
| `dev-ui` | 2 · sonnet | Components, pages, animations | skill named by the PM, Tailwind, React Bits, `apple-design` for motion | `reader`, `checker` |
| `dev-api` | 2 · sonnet | Handlers, actions, integrations | context7 | `reader`, `checker` |
| `dev-sql` | 2 · sonnet | Migrations + SQL/RLS tests (files only, never applied) | database MCP read-only | `reader`, `checker` |
| `dev-mobile` | 2 · sonnet | Flutter screens and widgets | context7 | `reader`, `checker` |
| `e2e-inspector` | 2 · sonnet | Playwright journeys, screenshots, a11y; writes only under `tests/e2e/` and `e2e/` | MCP Playwright | `reader`, `checker` |
| `auditor` | 2 · sonnet | Reviews the diff against the invariant, no writing | git read, `impeccable` | `reader`, `checker` |
| `reader` | 3 · haiku | Locate, read, map: returns `path:line` | Read/Grep/Glob | — |
| `checker` | 3 · haiku | Mechanical checks: CodeRabbit, Aikido, typecheck, lint, tests | `coderabbit review --prompt-only`, Aikido MCP, `heavy.mjs` | — |

Method details: each `agents/<name>.md` file. Tool installation: `references/tools.md`. Stack and conventions: `references/stack.md`.

**In every brief, name the skills and MCP servers to use**: an agent doesn't guess them. If a skill or MCP server is missing on the machine, the agent carries on without it and says so in its report.

## 3. Your part: system design, security, context

- **System design**: you set the architecture, the contracts between domains (shared types, routes, schema) and the delivery order *before* dispatch. Cross-domain contracts live in `PLAN.md`; no PM changes them alone.
- **Design-level security**: a short threat model in `PLAN.md` (lightweight STRIDE: actors, trust boundaries, sensitive data, secrets, payments, webhooks). Code scans (Aikido, CodeRabbit) are done on floor 3 and only reach you as a summary. Fable has strict cyber safeguards: if one of them blocks or reroutes one of your security answers, hand the question to `review-lead` and note it in `DECISIONS.md`.
- **Context management**: give each PM a **minimal sufficient brief** (template in `references/protocol.md`), never the conversation history. Your working memory lives in files: `PLAN.md`, `DECISIONS.md`, floor-1 `REPORT.md` files, and the lessons ledger.
- **Project memory** (`references/project-memory.md`): the project describes itself in a short root `CLAUDE.md` index, one `CLAUDE.md` per brick (loaded only by agents working there) and `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` (read by you only). You read the memory instead of re-exploring the code, you point briefs at the right brick files instead of copying them, and every run leaves the memory more accurate than it found it.
- **House skills**: the config's `houseSkills` lists the user's own convention skills per domain (`frontend`, `backend`, `db`, `mobile`, `all`). Name them in every brief of that domain, next to the skills from §2.

## 4. A run, step by step

0. **Open**: create `docs/orchestration/runs/<YYYY-MM-DD>-<task>/` and write the marker that turns metrics on:
   `node -e "require('fs').writeFileSync('docs/orchestration/runs/.active','<YYYY-MM-DD>-<task>')"`.
   Read `docs/orchestration/ledger/LESSONS-ACTIVE.md`, `.claude/orchestrator.config.json` (stack, commands, merge mode, house skills) and the **project memory**: root `CLAUDE.md`, `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`. No root index, or one over ~150 lines mixing everything: propose the bootstrap package from `references/project-memory.md` before any feature work.
1. **Reconnaissance, only for the gaps**: the memory answers first. Ask the relevant PMs only for what it doesn't cover ("state of your domain for <task>, starting from <brick>/CLAUDE.md, ≤ 20 lines, path:line"). Only read yourself what you need to decide.
2. **Plan**: write `PLAN.md` from `references/plan-template.md`. For each package:
   - the PM in charge and its branch;
   - the **file scope** (two packages never share a file), **including the brick `CLAUDE.md` files** of the folders it changes;
   - the brick `CLAUDE.md` files the PM must read first;
   - the invariant to hold and the "done" criteria;
   - the contracts consumed and produced;
   - the skills (including `houseSkills`) and MCP servers to name;
   - the checks and the merge order.
   Have any non-trivial plan approved by the user.
3. **Worktrees**: one per package, from the config's base branch:
   `node .claude/orchestrator/worktree.mjs add <package> <branch> [base]` → `.claude/worktrees/<package>`.
   Sub-agents start in the session's folder, not in the worktree: **always pass the absolute worktree path**, which each floor hands down to the next.
4. **Floor-1 dispatch**: one PM per package with its `BRIEF.md`; at most 4 in parallel. The PM breaks the work down, spawns its devs (≤ 3 in parallel), reviews them, commits in its worktree, then reports to you.
5. **Independent review**: when a package is delivered, spawn `review-lead` with the branch, scope, invariant and criteria — **not** the PM's report (it judges the result, not the story). It returns CONFIRMED or REJECTED with evidence.
6. **Fix loop**: on REJECTED, send the findings to the package's PM; it fixes with a new commit; new review. **At most 2 rounds.** On the 2nd rejection, you arbitrate yourself (read the targeted diff and both rejections: "fix it this way" or "stop"). On the 3rd rejection, stop the package: archive the patch (`git diff <base>...<branch> > runs/<run>/<package>/stopped.patch`), add a line to `lessons.jsonl`, hand back to the human.
7. **Heavy checks**: every test suite, build or typecheck goes through the machine lock `node .claude/orchestrator/heavy.mjs -- <command>` (one at a time, across all sessions).
8. **Delivery**:
   - devs don't commit; **the PM commits** in its worktree after checking that `git diff --name-only` ⊆ scope: stage explicit paths (never `git add -A`), conventional commit message that says what was verified; it doesn't push. The commit includes the update of the brick `CLAUDE.md` files (new routes, components, helpers, pitfalls met): code and memory move together;
   - **you push** the package branch after `review-lead`'s CONFIRMED; a fix = a new commit (never `--amend`, never rewrite history);
   - **merge** into the base branch: if `merge` is `"human"` in the config (default), you prepare the PR or the command and stop; if `"auto"`, you merge once all dependent packages are CONFIRMED, the PLAN's order is respected and typecheck, lint and tests pass **on the merged result** (`git merge --no-ff`, re-read `git status` right before);
   - **production** (applied migrations, Stripe live mode, prod deploys, real emails): never without an explicit "yes" from the user for THAT action. The `guard.mjs` hook asks again anyway.
9. **Close**:
   - complete `lessons.jsonl` (`symptom`, `cause`, `rule_candidate`, no secrets or personal data). A lesson seen 2 or more times is promoted: a **code pitfall** goes to the Pitfalls section of the brick's `CLAUDE.md` (or the root index if it crosses bricks); a lesson about the **orchestration process** goes to `LESSONS-ACTIVE.md`;
   - **update the project memory** in a dedicated worktree (`worktree.mjs add memory chore/orch-<run>-memory`): root index (map, cross-cutting pitfalls, commands), `docs/TODO.md` (done items removed, new ones added), `docs/ROADMAP.md` (status), structural decisions of the run's `DECISIONS.md` copied into `docs/DECISIONS.md`. Respect the budgets (root ≤ 60 lines, brick ≤ 100); commit, push the branch, merge per the `merge` setting;
   - empty the `.active` marker; remove the worktrees (`worktree.mjs remove <package>`); commit `PLAN.md`, the run's `DECISIONS.md` and the ledger.

## 5. Guardrails (do not work around)

- `guard.mjs` (all sessions, all agents): refuses `git add -A`, force pushes, `reset --hard`, `rebase`, `clean -f`, `rm -rf`, writing environment files; asks for confirmation for the production commands listed in the config, SQL writes via MCP, Stripe writes, and `.github/workflows/**`.
- `floors.mjs`: enforces the floor map. `scope.mjs`: limits writes by `director`, `review-lead`, `auditor` and `e2e-inspector`.
- `permissions.deny` in `.claude/settings.json` doubles the git bans.
- Unattended run (SDK, overnight, CI): start the process with `ORCH_NO_HUMAN=1`; `guard.mjs` then refuses any merge or push to the base branch and any production command (instead of asking).

## 6. Output to the user

- delivered packages: pushed branch, commits (`git log --oneline <base>..<branch>`), merged or not and why;
- stopped packages, with the reason and the archived patch;
- what didn't run (missing skills or MCP servers, skipped checks);
- what changed in the project memory (index, brick files, TODO), with the memory branch;
- actions left to the human (merge, production, secrets).
