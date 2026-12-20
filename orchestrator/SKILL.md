---
name: orchestrator
description: Tiered multi-agent "company" mode to build or rework parts of an app, in three sizes - lead (default - an Opus lead runs Opus project managers per domain and calls a Fable architect only for hard decisions), light (one domain - rework a section or add a feature with one Opus PM plus independent review), full (Fable directs a large multi-domain job or an architecture change). Under the PMs, Sonnet devs write the code and Haiku agents read and check (CodeRabbit, Aikido, lint); an independent review lead judges every package. Invoke for a feature or a section rework touching roughly 5+ files, for several packages to run in parallel, or when the user says "orchestrate", "in parallel", "company mode" or /orchestrator. Do NOT invoke for a small fix, a question, a review on its own, or docs.
---

# Orchestrator — a tiered company of agents

This skill is a **tool**, not the default mode. Without it, a session works alone and has its non-trivial changes reviewed. Only enter here if the description above applies; when in doubt, ask the user.

## 0. Entry gate: pick the mode

| Mode | When | Top of the company | Start with |
|---|---|---|---|
| **light** | One domain: rework a section, add a feature in the front only, the API only, the DB only… roughly 5+ files | `lead` (Opus) with **one** PM + `review-lead` | `claude --agent lead` |
| **lead** (default) | A feature across 2–3 domains whose architecture is mostly set (contracts can be written without a redesign) | `lead` (Opus) with the PMs needed + `review-lead`; `architect` (Fable) on demand | `claude --agent lead` |
| **full** | A large job across 3+ domains, an architecture to define or change, or high risk stacked (schema migration + payments + auth) | `director` (Fable) | `claude --agent director` |
| solo (not this skill) | A fix, a question, docs, fewer than ~5 files | — | normal session |

1. **Choose** with the table; the config's `mode` is the default when it's a close call. If the user named a mode, use it.
2. **Model check**: `full` needs Fable as the main session (`director`); `lead` and `light` need Opus (`lead`). If the session doesn't match, say which command to restart with; don't play a role with the wrong model.
3. **Installation**: `.claude/agents/lead.md`, `.claude/agents/director.md` and `.claude/hooks/floors.mjs` exist in the project. If not: `node <skill-folder>/scripts/install.mjs` from the project root (see `references/installation.md`).
4. **Pre-flight** (once per session):
   - `node .claude/hooks/selftest.mjs`: the hooks decide correctly. A failure = report it before any dispatch.
   - `node .claude/orchestrator/doctor.mjs`: the tools, skills and MCP servers the agents will be told to use (CodeRabbit, Aikido, Playwright MCP, context7, the design skills, the db/Stripe MCP of the stack, the `houseSkills`), plus the machine profile. **If a required item is missing, stop and tell the user**: the list, with the install commands the doctor prints, then ask "install now (I re-run the doctor) or continue without?". Continuing without = each missing item goes under "Not run" in the briefs and in your final report. Never decide that alone.
5. **Announce** in one line: "Orchestration, mode <mode>: N packages, PMs X/Y, independent review." If the user declines or picks another mode, follow them.

In this file, **"you"** is the top of the company: `director` in full mode, `lead` in lead and light modes.

## 1. The floor rule

```
Floor 0  director (Fable, full)  ·or·  lead (Opus, lead/light)      ← talks to the user
Floor 1  pm-frontend · pm-backend · pm-db · pm-mobile · review-lead  (Opus)
         architect (Fable, advisor — lead/light only, spawns nobody)
Floor 2  dev-ui · dev-api · dev-sql · dev-mobile · e2e-inspector · auditor (Sonnet)
Floor 3  reader · checker          (Haiku)
```

- **An agent only spawns the floor directly below, and only reports to the floor directly above.** No skipping floors, no talking between siblings: two PMs coordinate *through you*.
- **Your context only receives floor-1 reports.** You never read floor-2 or floor-3 output, nor their working files. If a PM report is unclear, send it a question back; don't go digging below.
- **Each floor compresses before reporting up** (budgets in `references/protocol.md`): Haiku ≤ 15 lines, Sonnet ≤ 30, PM and architect ≤ 40.
- **Enforcement**: the `floors.mjs` hook (declared once in `.claude/settings.json`) refuses any spawn outside the allowed map; it knows the caller from the `agent_type` field that Claude Code passes to hooks. Haiku agents and `architect` have no `Agent` tool. Depth: `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=3`. A hook refusal is reported up, never worked around.

## 2. Roster, models and tools

| Agent | Floor · model | Role | Key tools / skills / MCP | Can spawn |
|---|---|---|---|---|
| `director` | 0 · fable | Full mode: system design, design-level security, breakdown, context, arbitration, delivery | Run files and project memory (`CLAUDE.md` files, `docs/`), git (read + push), `worktree.mjs`; no code editing | floor 1 PMs, `review-lead` |
| `lead` | 0 · opus | Lead / light mode: same job as `director`, calls `architect` for hard decisions | same as `director` | floor 1 PMs, `review-lead`, `architect` |
| `architect` | 1 · fable | Advisor: one hard decision per call (design, arbitration, final review of a risky package); returns a short ruling | read-only code and memory; writes only to the run folder | — |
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
| `checker` | 3 · haiku | Mechanical checks: typecheck, lint, tests, Aikido, CodeRabbit (when: `checks` in the config) | `coderabbit review --prompt-only`, Aikido, `heavy.mjs` | — |

Method details: each `agents/<name>.md` file. Tool installation: `references/tools.md`. Stack and conventions: `references/stack.md`.

**In every brief, name the skills and MCP servers to use**: an agent doesn't guess them. Name only what the doctor found; what the user chose to go without is written under "Not run" in the brief, so nobody looks for it.

**Numbers come from the config, never from memory**: PMs in parallel `parallel.projectManagers`, devs per PM `parallel.devsPerManager`, heavy commands at once `parallel.heavySlots` (enforced by `heavy.mjs`), dev budget `devBudget` (reminded by the `budget.mjs` hook), when each scanner runs `checks`.

## 3. Your part: system design, security, context

- **System design**: you set the architecture, the contracts between domains (shared types, routes, schema) and the delivery order *before* dispatch. Cross-domain contracts live in `PLAN.md`; no PM changes them alone.
- **Calling the architect** (lead and light modes): at most `architect.maxCallsPerRun` calls (config, default 2), each for **one** precise question, only for:
  - a design decision that is hard to reverse or sensitive: data-model change, migration touching access rules, payments, authentication, a new contract between domains you can't settle with confidence;
  - a 2nd `review-lead` rejection on a sensitive package (§4 step 6);
  - the final review of a risky package before asking the user for a production "yes".
  Give it the question, the PLAN excerpt, the paths and the options you see; it returns a ruling (decision, reasons, risks, PLAN changes). Log each call in `DECISIONS.md` (question — ruling). If the job keeps needing it, say so and suggest switching to full mode.
- **Design-level security**: a short threat model in `PLAN.md` (lightweight STRIDE: actors, trust boundaries, sensitive data, secrets, payments, webhooks). Code scans (Aikido, CodeRabbit) are done on floor 3 and only reach you as a summary. Fable has strict cyber safeguards: if one blocks or reroutes a security answer (yours in full mode, the architect's otherwise), hand the question to `review-lead` and note it in `DECISIONS.md`.
- **Contracts can change, but only through you**: a PM that finds a contract unworkable sends you a **CCR** (contract change request, format in `references/protocol.md`) with `SendMessage`, as soon as it knows, without waiting for the end of its package. You decide: accept → record it in the "Contract changes" log of `PLAN.md` (version, date, reason) and send the delta to every PM that produces or consumes that contract; refuse → answer with the reason. PMs never negotiate a contract between themselves.
- **Machine constraints**: copy `machine.notes` of the config into every brief. Verification loops (dev server, browser, test suite) are what makes a run slow on a small machine; the briefs must say so up front.
- **PM model and cost**: each package in the PLAN is `standard` or `simple`. A simple package (one domain, clear contracts, no payments, auth, access rules or migration) gets a PM on `models.pmSimple` (pass `model` when spawning it); the others `models.pm`. Most of a run's cost is the PMs re-reading their context at each turn: fewer, more useful PM turns (budgets, a good breakdown) is the main lever.
- **Context management**: give each PM a **minimal sufficient brief** (template in `references/protocol.md`), never the conversation history. Your working memory lives in files: `PLAN.md`, `DECISIONS.md`, floor-1 `REPORT.md` files, and the lessons ledger.
- **Project memory** (`references/project-memory.md`): the project describes itself in a short root `CLAUDE.md` index, one `CLAUDE.md` per brick (loaded only by agents working there) and `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` (read by you only). You read the memory instead of re-exploring the code, you point briefs at the right brick files instead of copying them, and every run leaves the memory more accurate than it found it.
- **House skills**: the config's `houseSkills` lists the user's own convention skills per domain (`frontend`, `backend`, `db`, `mobile`, `all`). Name them in every brief of that domain, next to the skills from §2.

## 4. A run, step by step

Light mode follows the same steps with one PM and usually one package; the plan can be a few lines, and steps 3 and 8 still apply (a worktree and a branch even for one package).

0. **Open**: create `docs/orchestration/runs/<YYYY-MM-DD>-<task>/` and write the marker that turns metrics on:
   `node -e "require('fs').writeFileSync('docs/orchestration/runs/.active','<YYYY-MM-DD>-<task>')"`.
   Read `docs/orchestration/ledger/LESSONS-ACTIVE.md`, `.claude/orchestrator.config.json` (mode, stack, commands, merge mode, house skills, architect budget, parallelism, dev budget, machine notes, checks, reviews) and the **project memory**: root `CLAUDE.md`, `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`. No root index, or one over ~150 lines mixing everything: propose the bootstrap package from `references/project-memory.md` before any feature work.
1. **Reconnaissance, only for the gaps**: the memory answers first. Ask the relevant PMs only for what it doesn't cover ("state of your domain for <task>, starting from <brick>/CLAUDE.md, ≤ 20 lines, path:line"). Only read yourself what you need to decide.
2. **Plan**: write `PLAN.md` from `references/plan-template.md`. For each package:
   - the PM in charge and its branch;
   - the **file scope** (two packages never share a file), **including the brick `CLAUDE.md` files** of the folders it changes;
   - the brick `CLAUDE.md` files the PM must read first;
   - the invariant to hold and the "done" criteria;
   - the contracts consumed and produced;
   - the skills (including `houseSkills`) and MCP servers to name;
   - the checks and the merge order;
   - `standard` or `simple` (PM model).
   Then the **critical path**: the chain of tasks that sets the end date, and the **risky tasks** on it (GPU/3D rendering, a third-party integration, performance on this machine, an unknown library). Each risky task is split into a minimal deliverable version first and an upgrade second (e.g. a 2D map, then the 3D relief), so the upgrade can fail without blocking the package.
   In lead mode, a hard design call is the moment for an `architect` call.
2b. **Plan review** (if `reviews.plan`, default on): spawn `review-lead` in **plan mode** with `PLAN.md` only. It checks contracts (complete, typed, error codes), scopes (disjoint), critical path and risky tasks, machine risks, and returns findings in ≤ 20 lines. Fix the plan, then have any non-trivial plan approved by the user.
3. **Worktrees**: one per package, from the config's base branch:
   `node .claude/orchestrator/worktree.mjs add <package> <branch> [base]` → `.claude/worktrees/<package>`.
   Sub-agents start in the session's folder, not in the worktree: **always pass the absolute worktree path**, which each floor hands down to the next.
4. **Floor-1 dispatch**: one PM per package with its `BRIEF.md`; at most `parallel.projectManagers` in parallel. The PM breaks the work down, spawns its devs (≤ `parallel.devsPerManager` in parallel, each with the `devBudget`), works as a continuous integrator while they code (`references/protocol.md`, "While your devs work"), reviews them, commits in its worktree, then reports to you. While PMs run, you handle their CCRs (§3) as they come.
5. **Independent review**: when a package is delivered, spawn `review-lead` in **package mode** with the branch, scope, invariant, criteria and the PLAN's contracts — **not** the PM's report (it judges the result, not the story). It returns CONFIRMED or REJECTED with evidence, and a **contract delta** for every contract the package produces: what the delivered code actually exposes vs `PLAN.md` (routes, response shapes, shared types, error codes). An empty delta: nothing to do. A non-empty delta: either the producer fixes it (REJECTED), or you accept it as a contract change (log it like a CCR) and send it to the consumer PMs, who adapt their calls in a targeted fix.
6. **Fix loop**: on REJECTED, send the findings to the package's PM; it fixes with a new commit; new review. **At most 2 rounds.** On the 2nd rejection, arbitrate: in full mode yourself; in lead or light mode yourself for an ordinary package, through `architect` for a sensitive one (it reads the targeted diff and both rejections: "fix it this way" or "stop"). On the 3rd rejection, stop the package: archive the patch (`git diff <base>...<branch> > runs/<run>/<package>/stopped.patch`), add a line to `lessons.jsonl`, hand back to the human.
7. **Heavy checks**: every test suite, build or typecheck goes through the machine lock `node .claude/orchestrator/heavy.mjs -- <command>` (one at a time, across all sessions).
8. **Delivery**:
   - devs don't commit; **the PM commits** in its worktree after checking that `git diff --name-only` ⊆ scope: stage explicit paths (never `git add -A`), conventional commit message that says what was verified; it doesn't push. The commit includes the update of the brick `CLAUDE.md` files (new routes, components, helpers, pitfalls met): code and memory move together;
   - **you push** the package branch after `review-lead`'s CONFIRMED; a fix = a new commit (never `--amend`, never rewrite history);
   - **merge** into the base branch: if `merge` is `"human"` in the config (default), you prepare the PR or the command and stop; if `"auto"`, you merge once all dependent packages are CONFIRMED, the PLAN's order is respected and typecheck, lint and tests pass **on the merged result** (`git merge --no-ff`, re-read `git status` right before);
   - **integration review** (if `reviews.integration`, default on): on the merged result (or, with `merge: "human"`, on a throwaway integration worktree merging every CONFIRMED branch), spawn `review-lead` in **integration mode**: end-to-end journeys across packages, the app as a user sees it. It catches what only shows once the pieces meet (a front calling a route the way the PLAN said, not the way the back delivered). REJECTED → a targeted fix package, same review rules;
   - **production** (applied migrations, Stripe live mode, prod deploys, real emails): never without an explicit "yes" from the user for THAT action. The `guard.mjs` hook asks again anyway.
9. **Close**:
   - complete `lessons.jsonl` (`symptom`, `cause`, `rule_candidate`, no secrets or personal data). A lesson seen 2 or more times is promoted: a **code pitfall** goes to the Pitfalls section of the brick's `CLAUDE.md` (or the root index if it crosses bricks); a lesson about the **orchestration process** goes to `LESSONS-ACTIVE.md`;
   - **update the project memory** in a dedicated worktree (`worktree.mjs add memory chore/orch-<run>-memory`): root index (map, cross-cutting pitfalls, commands), `docs/TODO.md` (done items removed, new ones added), `docs/ROADMAP.md` (status), structural decisions of the run's `DECISIONS.md` copied into `docs/DECISIONS.md`. Respect the budgets (root ≤ 60 lines, brick ≤ 100); commit, push the branch, merge per the `merge` setting;
   - empty the `.active` marker; remove the worktrees (`worktree.mjs remove <package>`); commit `PLAN.md`, the run's `DECISIONS.md` and the ledger.

## 5. Guardrails (do not work around)

- `guard.mjs` (all sessions, all agents): refuses `git add -A`, force pushes, `reset --hard`, `rebase`, `clean -f`, `rm -rf`, writing environment files; asks for confirmation for the production commands listed in the config, SQL writes via MCP, Stripe writes, and `.github/workflows/**`.
- `floors.mjs`: enforces the floor map. `scope.mjs`: limits writes by `director`, `lead`, `architect`, `review-lead`, `auditor` and `e2e-inspector`. Both are declared once in `settings.json` and read the caller from the hook input; their rules are the `FLOORS` and `SCOPES` tables of `hooks/lib.mjs` (plus `extraFloorMap` / `extraScopes` in the config).
- `guard.mjs` judges the commands a Bash call **runs**, not the text it carries: a brief written with a heredoc, a commit message or an `echo` may mention `git add -A` or `vercel --prod`. `bash -c`, `eval`, `$(…)` and a heredoc fed to a shell are still checked.
- `permissions.deny` in `.claude/settings.json` doubles the git bans.
- Unattended run (SDK, overnight, CI): start the process with `ORCH_NO_HUMAN=1`; `guard.mjs` then refuses any merge or push to the base branch and any production command (instead of asking).

## 6. Output to the user

- the mode used, and the `architect` calls made (question — ruling) in lead or light mode;
- delivered packages: pushed branch, commits (`git log --oneline <base>..<branch>`), merged or not and why;
- stopped packages, with the reason and the archived patch;
- the pre-flight: what the doctor found missing and what the user chose (installed, or went without);
- the contract changes of the run (CCRs and contract deltas accepted), and the integration review verdict;
- what didn't run (missing skills or MCP servers, skipped checks);
- what changed in the project memory (index, brick files, TODO), with the memory branch;
- actions left to the human (merge, production, secrets).
