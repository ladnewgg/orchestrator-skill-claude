# orchestrator — a Claude Code skill

A Claude Code skill that makes AI agents work like a **tiered company** to build, change or extend an app — from reworking one section to a large multi-domain job:

- at the top, either an **Opus lead** that calls a **Fable architect** only for hard decisions (most jobs), or **Fable** itself directing (large jobs, architecture changes);
- **Opus project managers** each run one domain (frontend, backend, database, mobile), and an independent **review lead** judges every package;
- **Sonnet devs** write most of the code;
- **Haiku** agents read code and run the checks (CodeRabbit, Aikido, lint, typecheck).

Core rule: **each floor only spawns the floor directly below and only reports to the floor directly above.** The top agent's context only receives short reports from a handful of Opus agents, so it stays clean even on a large job.

> Version 1.1, built to improve over runs (lessons ledger included). What changed after the first benchmark: see [below](#whats-new-in-11).

## Three modes

| Mode | For | Top | Start with |
|---|---|---|---|
| **light** | Rework a section or add a feature in **one** domain | Opus `lead`, one PM + review lead | `claude --agent lead` |
| **lead** (default) | A feature across 2–3 domains | Opus `lead`, PMs + review lead, Fable `architect` on demand (≤ 2 calls per run by default) | `claude --agent lead` |
| **full** | Large job across 3+ domains, architecture to define or change | Fable `director` | `claude --agent director` |

The entry gate picks the mode (the config's `mode` breaks ties) and tells you if you started the wrong command. Small fixes, questions and docs stay out of the skill: a normal session handles them. In lead and light modes, the architect is consulted for hard-to-reverse design choices (data model, access rules, payments, auth), for a 2nd review rejection on a sensitive package, and for the final review of a risky one.

## The floors

```mermaid
flowchart TD
    user(["User"])

    subgraph f0 ["Floor 0 — top of the company"]
        lead["lead (Opus): lead and light modes"]
        director["director (Fable): full mode"]
    end

    architect["architect (Fable): advisor on demand"]

    subgraph f1 ["Floor 1 — Opus: project managers"]
        pmFront["pm-frontend"]
        pmBack["pm-backend"]
        pmDb["pm-db"]
        pmMobile["pm-mobile (optional)"]
        reviewLead["review-lead: no write access"]
    end

    subgraph f2 ["Floor 2 — Sonnet: dev team"]
        devUi["dev-ui: components, animations"]
        devApi["dev-api"]
        devSql["dev-sql"]
        devMobile["dev-mobile"]
        inspector["e2e-inspector: Playwright"]
        auditor["auditor: reads the diff"]
    end

    subgraph f3 ["Floor 3 — Haiku: reading and checks"]
        reader["reader: path:line"]
        checker["checker: CodeRabbit, Aikido, lint"]
    end

    user <-->|"request and delivery"| lead & director
    lead -.->|"hard decision"| architect
    f0 -->|"BRIEF"| pmFront & pmBack & pmDb & pmMobile
    f0 -->|"branch to judge"| reviewLead
    pmFront --> devUi
    pmBack --> devApi
    pmDb --> devSql
    pmMobile --> devMobile
    reviewLead --> inspector & auditor
    f2 -->|"precise question"| reader
    f2 -->|"files to scan"| checker

    style f0 fill:#DCCCFF,stroke:#874FFF
    style f1 fill:#C2E5FF,stroke:#3DADFF
    style f2 fill:#CDF4D3,stroke:#66D575
    style f3 fill:#FFECBD,stroke:#FFC943
    style reviewLead fill:#FFE0C2,stroke:#FF9E42
    style architect fill:#DCCCFF,stroke:#874FFF
```

Only one of `lead` or `director` runs at a time, depending on the mode. Arrows show briefs going down. Reports travel back up the same path, one floor at a time, with a length cap: 15 lines (Haiku), 30 (Sonnet), 40 (project manager, architect).

## A run, step by step

```mermaid
flowchart TD
    gate{"Feature or section rework, about 5+ files?"}
    solo(["Work solo"])
    open["Pick the mode, pre-flight (selftest + doctor), open the run, read the memory"]
    plan[/"PLAN.md: packages, scopes, contracts, threats, critical path"/]
    planReview["review-lead reviews the plan"]
    approved{"Plan approved by the user?"}
    wt["One worktree per package"]
    pms["PMs break down the work, spawn devs with a budget, integrate as they go"]
    devs["Sonnet devs code, Haiku checks"]
    commit["The PM commits"]
    review["review-lead judges the package + contract delta"]
    verdict{"Verdict?"}
    round{"Which rejection?"}
    fix["Fix with a new commit"]
    arbitrate["Top agent arbitrates, or the architect if sensitive"]
    stop(["Package stopped, lesson logged, back to the human"])
    push["Top agent pushes the branch"]
    merge{"Merge: human or auto?"}
    integration["review-lead: end-to-end review of the merged result"]
    close(["Close the run: lessons, worktrees, report"])

    gate -->|"No"| solo
    gate -->|"Yes"| open --> plan --> planReview --> approved
    approved -->|"No"| plan
    approved -->|"Yes"| wt --> pms --> devs --> commit --> review --> verdict
    verdict -->|"REJECTED"| round
    round -->|"1st"| fix
    round -->|"2nd"| arbitrate
    round -->|"3rd"| stop
    arbitrate -->|"fix it this way"| fix
    arbitrate -->|"stop"| stop
    fix --> review
    verdict -->|"CONFIRMED"| push --> merge --> integration --> close

    style stop fill:#FFCDC2,stroke:#FF7556
    style push fill:#CDF4D3,stroke:#66D575
    style arbitrate fill:#DCCCFF,stroke:#874FFF
    style review fill:#FFE0C2,stroke:#FF9E42
```

## Project memory: nobody reads everything

The orchestrator never rebuilds its picture of a project from the code. It reads a **project memory** split so that each agent only pays for the context it needs, and every run keeps it up to date.

| File | Loaded | Read by |
|---|---|---|
| `CLAUDE.md` (root) — short index: stack, folder map, cross-cutting pitfalls, commands (≤ 60 lines) | always | everyone |
| `<brick>/CLAUDE.md` — structure, conventions, helpers, pitfalls of one brick (≤ 100 lines) | only when an agent works in that folder | the PM and devs of that brick, the reviewers |
| `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` | never automatically | the top agent only (lead or director) |
| `~/.claude/CLAUDE.md` — your personal preferences | always, every project | everyone |

- **At the start of a run**, the top agent reads the index and `docs/`, and asks for reconnaissance only for what the memory doesn't cover.
- **Briefs point to brick files** instead of copying them.
- **Each PM updates its brick files in the same commit as the code**; the review lead rejects a package whose brick files contradict the code.
- **At the end of a run**, the top agent updates the index, the TODO, the roadmap and the decisions on a memory branch. A code pitfall seen twice is promoted into the right brick file.

Your own cross-project conventions go into **house skills** (`houseSkills` in the config), named automatically in every brief of their domain. Details: [`references/project-memory.md`](orchestrator/references/project-memory.md).

## Installation

Requirements: a recent Claude Code (nested sub-agents, `hooks`, `skills` and `model: fable` fields in agent files), Node.js 18+, a git repository.

```bash
# 1. Install the skill at user level
git clone https://github.com/ladnewgg/orchestrator-skill-claude.git
mkdir -p ~/.claude/skills
cp -r orchestrator-skill-claude/orchestrator ~/.claude/skills/orchestrator

# 2. Install it into a project (from the project root)
#    --with-memory adds a project-memory skeleton where missing (never touches an existing CLAUDE.md)
node ~/.claude/skills/orchestrator/scripts/install.mjs --with-memory

# 3. Check the tools, skills and MCP servers (prints the install command of what is missing)
node .claude/orchestrator/doctor.mjs

# 4. Check the hooks (add --live once per Claude Code update: a real Haiku run through the floors)
node .claude/hooks/selftest.mjs

# 5. Start the company
claude --agent lead        # lead and light modes (most jobs)
claude --agent director    # full mode (large job, Fable directs)
```

`install.mjs` copies the agents to `.claude/agents/`, the hooks to `.claude/hooks/` and the scripts to `.claude/orchestrator/`. It creates `.claude/orchestrator.config.json` (stack, commands, merge mode) and `docs/orchestration/`, then merges the required settings into `.claude/settings.json`, after backing it up. Details: [`references/installation.md`](orchestrator/references/installation.md).

External tools the agents use: CodeRabbit CLI, the Aikido plugin, the Playwright MCP, the context7 MCP, the Supabase or Neon MCP, the Stripe MCP, and the design skills `design-taste-frontend`, `ui-ux-pro-max`, `apple-design` and `impeccable`. `doctor.mjs` checks them at install and at every start; the top agent tells you what is missing and asks before going on without it. See [`references/tools.md`](orchestrator/references/tools.md).

## What's inside

```
orchestrator/
├── SKILL.md                  the top agent's operating procedure (mode gate, floors, run cycle, delivery)
├── agents/                   16 agents: lead, director, architect, 4 PMs + review-lead, 6 Sonnet, 2 Haiku
├── hooks/
│   ├── lib.mjs               shared helpers + FLOORS and SCOPES tables
│   ├── floors.mjs            enforces the "who can spawn whom" map
│   ├── scope.mjs             limits writes by the top agents, the architect and the review agents
│   ├── guard.mjs             git bans, .env files, prod / SQL / Stripe confirmations
│   ├── shell.mjs             splits a Bash command into the commands it actually runs
│   ├── metrics.mjs           one line per finished sub-agent
│   ├── budget.mjs            dev budget: reminds a dev past its budget to hand back
│   ├── selftest.mjs          pre-flight (124 checks)
│   └── live.mjs              selftest --live: real run director → PM → dev → checker
├── scripts/
│   ├── install.mjs           installs into a project
│   ├── worktree.mjs          one git worktree per package (cross-platform)
│   ├── heavy.mjs             machine lock: N heavy commands at a time (parallel.heavySlots)
│   └── doctor.mjs            pre-check: tools, skills, MCP servers, machine profile
├── references/               brief/report protocol, project memory, stack, tools, PLAN template, installation
└── templates/                project config, settings.json fragment, active lessons, project-memory skeleton
```

## Guardrails

- Hooks rather than plain instructions: the floor map, write scopes and git bans are checked on every tool call. All of them are declared once in `.claude/settings.json` and identify the calling agent from the `agent_type` field of the hook input, never from the agents' frontmatter (with `claude --agent X`, X's frontmatter hooks would apply to every sub-agent too).
- Never `git add -A`, force pushes, `reset --hard`, `rebase` or `--amend`.
- No production action (applied migration, Stripe live, prod deploy) without a human "yes" for that specific action. In an unattended run (`ORCH_NO_HUMAN=1`), these actions are denied.
- At most 2 fix rounds per package; on the 3rd rejection the package stops and goes back to the human.
- Fable (director, or architect when consulted) handles **design-level** security. Code scans (Aikido, CodeRabbit) run on floor 3, which avoids triggering Fable's cyber safeguards on code auditing.

## Default stack

Next.js + Tailwind + React Bits, Postgres (Supabase or Neon), Stripe, Resend, Flutter for mobile. Everything can be changed in `.claude/orchestrator.config.json`. To add a domain (e.g. `pm-infra`), use the `extraFloorMap` field, without touching the hooks.

## What's new in 1.1

Lessons from the first benchmark (Val Neige POC, full mode, a Raspberry Pi 4): the run worked with no human intervention, but cost about 8× a single Opus session and took 6× longer, mostly because one dev spent ~1 h 25 alone on a 3D map with no limit, and its PM supervised it turn after turn.

- **Pre-flight doctor**: CodeRabbit, Aikido, Playwright, context7, the design skills, the stack's MCP servers and your house skills are checked at install and at every start; the top agent lists what is missing with the install commands and asks before going on without it.
- **Dev budget** (`devBudget`: minutes, commands, render checks): past it, a dev hands back `BLOCKED`/`PARTIAL` with options and the PM decides. The `budget.mjs` hook reminds the dev.
- **Critical path**: the plan names the tasks that set the end date; risky ones are split into a minimal deliverable version and an upgrade.
- **Machine constraints** (`machine.notes`, sized at install) go into every brief; `heavy.mjs` accepts several slots on a bigger machine.
- **Contracts that move safely**: a PM sends a contract change request to the top agent as soon as it knows; the review returns a contract delta for each package, sent to the consumer PMs.
- **PMs as continuous integrators**: early review of partial diffs, integration tests against the contracts, budget follow-up, a defined way to wait for devs.
- **Reviews at both ends**: `review-lead` also reviews the plan before dispatch and the merged result before close.
- **Checks where they pay**: Aikido on every dev task, CodeRabbit once per package (`checks`); a missing scanner is reported, never silently skipped.
- **Cost**: parallelism, budgets and the PM model per package (`models.pm` / `models.pmSimple`) come from the config instead of hard-coded numbers.

## Known limitations

- Report length isn't checked by a hook yet: it relies on the agents' instructions.
- The number of devs per PM (`parallel.devsPerManager`) is an instruction, not enforced by a hook.
- The doctor only reads local files: a claude.ai connector or a skill provided another way can show as missing (add it to `preflight.optional`).
- Sub-agents start in the session's folder, not in the worktree: the absolute worktree path is passed down in every brief.
- Tested on one benchmark so far (a POC built on a Raspberry Pi 4): feedback from runs will feed `LESSONS-ACTIVE.md` and the next versions.

## Credits

Inspired by a multi-package orchestration skill shared by a friend (entry gate, disjoint packages, bounded review loop, lessons ledger), generalized and reorganized into floors.
