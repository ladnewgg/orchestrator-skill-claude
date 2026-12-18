# orchestrator — a Claude Code skill

A Claude Code skill that makes AI agents work like a **tiered company** to build, change or extend an app:

- **Fable** directs: system design, design-level security, context and agent management;
- **Opus project managers** each run one domain (frontend, backend, database, mobile), and an independent **review lead** judges every package;
- **Sonnet devs** write most of the code;
- **Haiku** agents read code and run the checks (CodeRabbit, Aikido, lint, typecheck).

Core rule: **each floor only spawns the floor directly below and only reports to the floor directly above.** Fable's context only receives short reports from a handful of Opus agents, so it stays clean even on a large job.

> Version 1, built to improve over runs (lessons ledger included).

## The floors

```mermaid
flowchart TD
    user(["User"])

    subgraph f0 ["Floor 0 — Fable"]
        director["director: system design, threats, context"]
    end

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

    user <-->|"request and delivery"| director
    director -->|"BRIEF"| pmFront & pmBack & pmDb & pmMobile
    director -->|"branch to judge"| reviewLead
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
```

Arrows show briefs going down. Reports travel back up the same path, one floor at a time, with a length cap: 15 lines (Haiku), 30 (Sonnet), 40 (project manager).

## A run, step by step

```mermaid
flowchart TD
    gate{"Large job?"}
    solo(["Work solo"])
    open["Open the run and read the lessons"]
    plan[/"PLAN.md: packages, scopes, contracts, threats"/]
    approved{"Plan approved by the user?"}
    wt["One worktree per package"]
    pms["PMs break down the work and spawn devs"]
    devs["Sonnet devs code, Haiku checks"]
    commit["The PM commits"]
    review["review-lead judges the package"]
    verdict{"Verdict?"}
    round{"Which rejection?"}
    fix["Fix with a new commit"]
    arbitrate["Fable arbitrates"]
    stop(["Package stopped, lesson logged, back to the human"])
    push["Fable pushes the branch"]
    merge{"Merge: human or auto?"}
    close(["Close the run: lessons, worktrees, report"])

    gate -->|"No"| solo
    gate -->|"Yes"| open --> plan --> approved
    approved -->|"No"| plan
    approved -->|"Yes"| wt --> pms --> devs --> commit --> review --> verdict
    verdict -->|"REJECTED"| round
    round -->|"1st"| fix
    round -->|"2nd"| arbitrate
    round -->|"3rd"| stop
    arbitrate -->|"fix it this way"| fix
    arbitrate -->|"stop"| stop
    fix --> review
    verdict -->|"CONFIRMED"| push --> merge --> close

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
| `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` | never automatically | the director only |
| `~/.claude/CLAUDE.md` — your personal preferences | always, every project | everyone |

- **At the start of a run**, the director reads the index and `docs/`, and asks for reconnaissance only for what the memory doesn't cover.
- **Briefs point to brick files** instead of copying them.
- **Each PM updates its brick files in the same commit as the code**; the review lead rejects a package whose brick files contradict the code.
- **At the end of a run**, the director updates the index, the TODO, the roadmap and the decisions on a memory branch. A code pitfall seen twice is promoted into the right brick file.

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

# 3. Check the hooks
node .claude/hooks/selftest.mjs

# 4. Start Fable as the director
claude --agent director
```

`install.mjs` copies the agents to `.claude/agents/`, the hooks to `.claude/hooks/` and the scripts to `.claude/orchestrator/`. It creates `.claude/orchestrator.config.json` (stack, commands, merge mode) and `docs/orchestration/`, then merges the required settings into `.claude/settings.json`, after backing it up. Details: [`references/installation.md`](orchestrator/references/installation.md).

Recommended external tools: CodeRabbit CLI, the Aikido plugin, the Playwright MCP, the context7 MCP, the Supabase or Neon MCP, the Stripe MCP, and the design skills `design-taste-frontend`, `ui-ux-pro-max`, `apple-design` and `impeccable`. See [`references/tools.md`](orchestrator/references/tools.md).

## What's inside

```
orchestrator/
├── SKILL.md                  Fable's operating procedure (entry gate, floors, run cycle, delivery)
├── agents/                   14 agents: director, 4 PMs + review-lead, 6 Sonnet agents, 2 Haiku agents
├── hooks/
│   ├── floors.mjs            enforces the "who can spawn whom" map
│   ├── scope.mjs             limits writes by director and the review agents
│   ├── guard.mjs             git bans, .env files, prod / SQL / Stripe confirmations
│   ├── metrics.mjs           one line per finished sub-agent
│   └── selftest.mjs          pre-flight (69 checks)
├── scripts/
│   ├── install.mjs           installs into a project
│   ├── worktree.mjs          one git worktree per package (cross-platform)
│   └── heavy.mjs             machine lock: one heavy command at a time
├── references/               brief/report protocol, project memory, stack, tools, PLAN template, installation
└── templates/                project config, settings.json fragment, active lessons, project-memory skeleton
```

## Guardrails

- Hooks rather than plain instructions: the floor map, write scopes and git bans are checked on every tool call.
- Never `git add -A`, force pushes, `reset --hard`, `rebase` or `--amend`.
- No production action (applied migration, Stripe live, prod deploy) without a human "yes" for that specific action. In an unattended run (`ORCH_NO_HUMAN=1`), these actions are denied.
- At most 2 fix rounds per package; on the 3rd rejection the package stops and goes back to the human.
- Fable handles **design-level** security. Code scans (Aikido, CodeRabbit) run on floor 3, which avoids triggering Fable's cyber safeguards on code auditing.

## Default stack

Next.js + Tailwind + React Bits, Postgres (Supabase or Neon), Stripe, Resend, Flutter for mobile. Everything can be changed in `.claude/orchestrator.config.json`. To add a domain (e.g. `pm-infra`), use the `extraFloorMap` field, without touching the hooks.

## Known limitations (v1)

- Report length isn't checked by a hook yet: it relies on the agents' instructions.
- Sub-agents start in the session's folder, not in the worktree: the absolute worktree path is passed down in every brief.
- Not yet tested at scale on a real job: feedback from runs will feed `LESSONS-ACTIVE.md` and the next versions.

## Credits

Inspired by a multi-package orchestration skill shared by a friend (entry gate, disjoint packages, bounded review loop, lessons ledger), generalized and reorganized into floors.
