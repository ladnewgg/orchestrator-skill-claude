# PLAN — <task> (<YYYY-MM-DD>)

## Goal
<2 to 3 sentences: what the user gets at the end.>

## Chosen architecture
<Short text sketch of the components involved and how they connect. Structural choices and the rejected alternative, one line each.>

## Contracts between domains (v1, changed only through a CCR)
| Contract | Produced by | Consumed by | Definition (types, route, table, error codes) |
|---|---|---|---|
| | | | |

### Contract changes
| Version | Date | Contract | Change | Why | From (CCR / review delta) |
|---|---|---|---|---|---|
| | | | | | |

## Threat model (lightweight STRIDE)
- Sensitive assets: <personal data, payments, secrets…>
- Trust boundaries: <browser ↔ API, API ↔ DB, incoming webhooks, third-party services>
- Threats kept and countermeasure: <spoofing → auth X; tampering → validation Y; disclosure → RLS Z; denial → rate limit…>
- Areas for floor 3 to scan: <files / routes>

## Packages
| Package | PM (standard / simple) | Branch | Scope (globs, incl. brick CLAUDE.md) | Read first (brick CLAUDE.md) | Invariant | Done when | Skills (incl. houseSkills) · MCP | Depends on |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

## Critical path and risky tasks
- Critical path: <the chain of tasks that sets the end date>
- Risky tasks: <task — why (GPU/3D, third party, performance here, unknown library) — minimal version first: … — upgrade: …>

## Machine and pre-flight
- Machine: <config machine.notes>
- Missing, user chose to go without: <tools/skills/MCP — or "none">

## Project memory
- What the memory already answered: <…>
- Gaps covered by reconnaissance: <…>
- Expected memory updates: <brick files per package; root index, TODO, ROADMAP, DECISIONS at close>

## Checks
- Per dev task: <typecheck, lint, targeted tests, Aikido (config checks)>
- Per package: <CodeRabbit (config checks), review-lead with contract delta>
- On the merged result: <typecheck, lint, tests, e2e, integration review>

## Merge order
1. <package> …

## Actions reserved for the human
- <prod migration, keys, deploy, merge if "human">
