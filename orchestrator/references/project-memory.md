# Project memory: split CLAUDE.md so nobody reads everything

The orchestrator never rebuilds its picture of a project from scratch. It reads a **project memory** that the project keeps up to date, and each run leaves that memory more accurate than it found it.

## Why split

Claude Code loads these files differently, and that sets where each piece of knowledge goes:

| File | Loaded when | Paid by |
|---|---|---|
| `CLAUDE.md` at the root | **always**, at the start of every session and every sub-agent | everyone, Haiku included |
| `<folder>/CLAUDE.md` | **only** when an agent reads files in that folder | agents working on that brick |
| `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` | **never automatically**, only when someone opens them | whoever is told to read them |
| `~/.claude/CLAUDE.md` | always, in every project | everyone, everywhere |

`@path` imports inside a CLAUDE.md are expanded at load time: they organize files but save no context. To make a file on-demand, mention its path **without** `@`.

## Layout

```
~/.claude/CLAUDE.md          personal, all projects: language rules, response style, things you never want
<project>/
├── CLAUDE.md                INDEX, 40–60 lines: what the project is, stack, folder map with pointers,
│                            cross-cutting pitfalls, everyday commands
├── <brick>/CLAUDE.md        one per brick (templates/, static/, app/api/, db/, mobile/…), ≤ 100 lines:
│                            structure, conventions, helpers, pitfalls of THIS brick
└── docs/
    ├── TODO.md              open work, short, prioritized (top agent only)
    ├── ROADMAP.md           steps and milestones (top agent only)
    └── DECISIONS.md         structural decisions: date — decision — reason — rejected alternative
```

Templates: `templates/project-memory/`.

## Rules

1. **One fact, one place.** Brick-specific knowledge lives in the brick's file; the index only points to it. Duplicates drift apart and agents end up reading the wrong copy.
2. **Size budgets.** Root ≤ 60 lines, brick ≤ 100. Going over means something belongs in a brick, in `docs/`, or in a house skill.
3. **Personal preferences** (response style, UI language, "no over-engineering") go to `~/.claude/CLAUDE.md`, not to the project.
4. **Conventions you reuse across projects** (soft-delete, audit log, timestamps, naming) go to a house skill (`houseSkills` in the config), not copied into every project.
5. **No plans in CLAUDE.md.** TODOs, steps and roadmaps change every week and are useless to a dev editing a component: they live in `docs/`.
6. **Pitfalls are lessons.** A code pitfall seen twice in `lessons.jsonl` is promoted to the **Pitfalls** section of the brick's CLAUDE.md (or the index if it crosses bricks). `LESSONS-ACTIVE.md` keeps only lessons about the orchestration process itself.

## Who reads what

| Agent | Reads |
|---|---|
| `director` / `lead` (top agent) | root index, `docs/TODO.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` |
| `pm-*` | root index + the brick CLAUDE.md files of its scope (named in the brief) |
| `dev-*` | root index + brick files loaded automatically for the folders it touches |
| `review-lead`, `auditor` | root index + brick files of the package, to check the code against the stated conventions |
| `reader`, `checker` | root index only (keep it short) |

## Upkeep, every run

- **Open**: the top agent (`director` or `lead`) reads the index and `docs/`; it asks PMs for reconnaissance **only for what the memory doesn't cover**.
- **Plan**: every package's scope includes the brick CLAUDE.md files of the folders it changes.
- **Deliver**: each PM updates its brick files in the same commit as the code (new routes, components, helpers, pitfalls met). `review-lead` rejects a package whose brick files contradict the code.
- **Close**: the top agent updates the root index, `docs/TODO.md` and `docs/DECISIONS.md` on a memory branch (see SKILL.md §4 step 9).

## Bootstrap (project without a memory)

If the project has no root CLAUDE.md, or one over ~150 lines mixing everything:
1. The top agent proposes a memory package to the user before any feature work.
2. Each PM drafts the brick files for its domain from the code (≤ 100 lines each); the top agent writes the index and moves plans and decisions into `docs/`.
3. An oversized existing CLAUDE.md is **split, not rewritten**: every line moves to its place (index, brick, `docs/`, `~/.claude/CLAUDE.md` or a house-skill candidate), and the user approves anything that leaves the project.
