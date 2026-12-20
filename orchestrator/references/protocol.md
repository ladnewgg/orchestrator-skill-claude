# Communication protocol between floors

One rule: **you go down with a brief, you come up with a report, always one floor at a time.** Detail stays at the bottom; only the essentials travel up.

## Run files

```
docs/orchestration/runs/<YYYY-MM-DD>-<task>/
├── PLAN.md            ← top agent: director (full) or lead (lead/light), only it writes this
├── DECISIONS.md       ← top agent: decisions (and each architect call: question — ruling) + reasons, one line each
├── metrics.jsonl      ← SubagentStop hook
├── <package>/
│   ├── BRIEF.md       ← top agent → PM
│   ├── REPORT.md      ← PM → top agent (copy of its final report)
│   └── work/          ← PM's notes and its devs' reports (the top agent does NOT read)
├── architect-<n>.md   ← architect → lead (ruling n, lead and light modes)
└── review/
    ├── plan.md            ← review-lead → top agent (plan review, before dispatch)
    ├── <package>-<n>.md   ← review-lead → top agent (verdict for round n)
    └── integration-<n>.md ← review-lead → top agent (merged result, before close)
```

The top agent (`director` in full mode, `lead` otherwise) only reads `PLAN.md`, `DECISIONS.md`, `BRIEF.md` files, `REPORT.md` files, `architect-*.md` and `review/*.md`. Never `work/`.

## Going down: the brief

A brief holds **what is needed to succeed, nothing more**. No conversation history, no reasoning from the floor above.

```markdown
# BRIEF <package> — <pm-xxx>
Goal: <one sentence, as an observable result>
Worktree: <ABSOLUTE path>  · Branch: <branch>  · Base: <base>
Scope (only files you may modify): <globs, including the brick CLAUDE.md files of the folders changed>
Read first: root CLAUDE.md + <brick>/CLAUDE.md, … (project memory — replaces exploring the code)
Invariant: <what must never break>
Contracts: consumes <…>; produces <…> (see PLAN.md §Contracts — do not modify)
Done when: <verifiable criteria, 3 to 6>
Skills to invoke: <list, including the config's houseSkills for this domain and "all">  · MCP: <list, read-only unless stated>
Memory upkeep: update <brick>/CLAUDE.md in the same commit as the code
Checks: <commands, through heavy.mjs; scanners per config `checks` (Aikido per dev task, CodeRabbit per package by default)>
Not run (missing on this machine, user chose to go without): <tools/skills/MCP — or "none">
Machine: <config machine.notes, one line each>
Critical path / risky tasks: <the tasks that set the end date; each risky one split into minimal version + upgrade>
Active lessons that apply: <0 to 3 lines>
Budget: ≤ <parallel.devsPerManager> devs in parallel, ≤ 2 fix rounds per dev, per dev task <devBudget: minutes, commands, render checks>
```

A PM briefing a dev uses the same template, cut down to the dev's task (one task = a set of files disjoint from the other devs'), and always keeps the **Machine**, **Not run** and **Budget** lines. A dev spawning a Haiku agent gives: the precise question, the paths to look at, the expected answer format.

## Budget spent

A dev task has a budget (`devBudget`: minutes, commands, browser render checks). Past it, the dev **stops** and hands back, even mid-task (the `budget.mjs` hook reminds it at every command):

```markdown
STATUS: BLOCKED | PARTIAL   (budget spent: <what>)
Works: <what is done and verified>
Blocks: <the problem, with the evidence>
Tried: <hypotheses already tested, one line each>
Options: 1. <option> — cost <estimate> · 2. <option> — cost <estimate>
```

The PM decides: simplify (ship the minimal version, move the upgrade to TODO), re-brief with a narrower task, or escalate to the top agent. A budget is not a failure: it is the moment a senior looks at the problem.

## While your devs work (PMs)

Devs run in the background; their report wakes you when it arrives, even in the middle of a command. Use the waiting time instead of only waiting:

1. **Early review**: halfway through a task, read the dev's partial diff (`git -C <worktree> diff -- <its files>`). A wrong direction caught now costs one message (`SendMessage` to the dev), not a fix round.
2. **Integration tests against the contracts**: write the tests that check your package against the PLAN's contracts (routes, shapes, error codes; UI states for the front). They validate the package and feed the contract check of the review.
3. **Budgets**: know where each dev stands; when one reports budget spent, decide at once.
4. **Report and commit message**: draft them as tasks land.

Waiting itself: `sleep 300` followed by a progress check (files changed, processes alive). A dev's report interrupts the sleep. No progress over two checks in a row → `SendMessage` to the dev asking where it stands; no answer or still stuck → treat it as budget spent. Don't code yourself: you review and integrate, devs write.

## Contract change request (CCR)

A PM that finds a contract unworkable (missing field, wrong shape, impossible error code) doesn't work around it and doesn't contact the other PM. It sends a CCR to the top agent with `SendMessage`, as soon as it knows:

```markdown
CCR <package> — <contract name>
Change: <current definition> → <proposed definition>
Why: <one or two lines, with evidence>
Impact: <packages that produce or consume it>
Meanwhile: <what the PM does while waiting: continue on other tasks | blocked>
```

The top agent answers ACCEPTED (with the new version, recorded in `PLAN.md` → "Contract changes") or REFUSED (with the reason). An accepted change is sent to every PM concerned; a consumer PM adapts its calls in a targeted task.

## Going up: the report

Possible statuses: `DONE`, `PARTIAL`, `BLOCKED` (for review: `CONFIRMED`, `REJECTED`).

**Strict budgets** (going over is the agent's fault; the floor above sends it back):

| From → to | Max length | Content |
|---|---|---|
| Haiku → Sonnet | 15 lines | findings as `path:line — fact`, no paraphrasing of code |
| Sonnet → PM | 30 lines | template below |
| PM → top agent | 40 lines | template below |
| review-lead → top agent | 40 lines | review template |
| architect → lead | 40 lines | ruling template (`agents/architect.md`) |

```markdown
STATUS: DONE | PARTIAL | BLOCKED
Done: <bullets, one line each>
Files: <list or "see commit <sha>">
Memory: <brick CLAUDE.md files updated, and what changed — or "no change needed">  (PM reports only)
Verified (with evidence): <command → result>  |  Inferred (not verified): <…>
Not run: <missing skills/MCP/checks>
Risks / questions for the floor above: <0 to 3>
```

```markdown
VERDICT: CONFIRMED | REJECTED   (package <package>, round <n>)
Criteria: <criterion → OK/KO + short evidence (screenshot, command output, path:line)>
Blocking findings: <path:line — problem — expected fix>
Non-blocking findings: <≤ 5>
Contract delta: <for each contract this package produces: "matches PLAN" or delivered vs PLAN (route, shape, type, code)>
Scans: CodeRabbit <n blocking>, Aikido <n critical/high>, e2e <x/y>
```

Plan review (before dispatch, ≤ 20 lines) and integration review (merged result, ≤ 40 lines) use the same template: `VERDICT: OK | CHANGES NEEDED` for a plan (findings as `PLAN section — problem — expected change`), `CONFIRMED | REJECTED` for the integration (criteria = the user journeys across packages).

## Escalation

- On every floor: **at most 2 fix rounds** on the same piece of work. After that, the agent reports `BLOCKED` with both attempts summarized; the floor above decides.
- An agent that needs another domain (e.g. the front end needs an API field) **does not contact its neighbour**: its PM sends a CCR to the top agent (above), which updates the contracts in `PLAN.md` and sends the delta to the PMs concerned.
- A hook refusal (`floors`, `scope`, `guard`) is reported as is, with the refused command. Nobody looks for a workaround.

## Lessons ledger

`docs/orchestration/ledger/lessons.jsonl`, one JSON line per rejection, failure or human correction:

```json
{"date":"2026-12-18","run":"2026-12-18-payments","package":"api","floor":2,"symptom":"…","cause":"…","rule_candidate":"…"}
```

Never any secret, email address, name or personal data. A rule seen two or more times is promoted:
- a **code pitfall** → the Pitfalls section of the brick's `CLAUDE.md` (or the root index if it crosses bricks), so every agent working there gets it automatically;
- a lesson about the **orchestration process** (briefs, budgets, dispatch, tools) → `LESSONS-ACTIVE.md` (≤ 30 lines, most useful first), which the top agent re-reads when opening each run and quotes in the briefs.
