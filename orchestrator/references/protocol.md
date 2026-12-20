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
    └── <package>-<n>.md   ← review-lead → top agent (verdict for round n)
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
Checks: <commands, through heavy.mjs>
Active lessons that apply: <0 to 3 lines>
Budget: ≤ 3 devs in parallel, ≤ 2 fix rounds per dev
```

A PM briefing a dev uses the same template, cut down to the dev's task (one task = a set of files disjoint from the other devs'). A dev spawning a Haiku agent gives: the precise question, the paths to look at, the expected answer format.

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
Scans: CodeRabbit <n blocking>, Aikido <n critical/high>, e2e <x/y>
```

## Escalation

- On every floor: **at most 2 fix rounds** on the same piece of work. After that, the agent reports `BLOCKED` with both attempts summarized; the floor above decides.
- An agent that needs another domain (e.g. the front end needs an API field) **does not contact its neighbour**: it reports the need up; the top agent updates the contracts in `PLAN.md` and re-briefs.
- A hook refusal (`floors`, `scope`, `guard`) is reported as is, with the refused command. Nobody looks for a workaround.

## Lessons ledger

`docs/orchestration/ledger/lessons.jsonl`, one JSON line per rejection, failure or human correction:

```json
{"date":"2026-12-18","run":"2026-12-18-payments","package":"api","floor":2,"symptom":"…","cause":"…","rule_candidate":"…"}
```

Never any secret, email address, name or personal data. A rule seen two or more times is promoted:
- a **code pitfall** → the Pitfalls section of the brick's `CLAUDE.md` (or the root index if it crosses bricks), so every agent working there gets it automatically;
- a lesson about the **orchestration process** (briefs, budgets, dispatch, tools) → `LESSONS-ACTIVE.md` (≤ 30 lines, most useful first), which the top agent re-reads when opening each run and quotes in the briefs.
