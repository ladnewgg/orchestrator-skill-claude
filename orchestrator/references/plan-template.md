# PLAN — <task> (<YYYY-MM-DD>)

## Goal
<2 to 3 sentences: what the user gets at the end.>

## Chosen architecture
<Short text sketch of the components involved and how they connect. Structural choices and the rejected alternative, one line each.>

## Contracts between domains (frozen for the run)
| Contract | Produced by | Consumed by | Definition (types, route, table) |
|---|---|---|---|
| | | | |

## Threat model (lightweight STRIDE)
- Sensitive assets: <personal data, payments, secrets…>
- Trust boundaries: <browser ↔ API, API ↔ DB, incoming webhooks, third-party services>
- Threats kept and countermeasure: <spoofing → auth X; tampering → validation Y; disclosure → RLS Z; denial → rate limit…>
- Areas for floor 3 to scan: <files / routes>

## Packages
| Package | PM | Branch | Scope (globs, incl. brick CLAUDE.md) | Read first (brick CLAUDE.md) | Invariant | Done when | Skills (incl. houseSkills) · MCP | Depends on |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

## Project memory
- What the memory already answered: <…>
- Gaps covered by reconnaissance: <…>
- Expected memory updates: <brick files per package; root index, TODO, ROADMAP, DECISIONS at close>

## Checks
- Per package: <typecheck, lint, targeted tests, CodeRabbit, Aikido>
- On the merged result: <typecheck, lint, tests, e2e>

## Merge order
1. <package> …

## Actions reserved for the human
- <prod migration, keys, deploy, merge if "human">
