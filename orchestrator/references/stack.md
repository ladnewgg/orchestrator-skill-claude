# Default stack and per-domain conventions

A project's actual stack is in `.claude/orchestrator.config.json` (`stack` field). This file gives the conventions to recall in briefs. A project may depart from them: the config wins.

## Web — Next.js (App Router) + Tailwind
- Server components by default; `"use client"` only for interactivity, as low in the tree as possible.
- Data: read in server components or route handlers; mutations through server actions or route handlers, **validated on the server** (zod schema or equivalent).
- Tailwind: design-system tokens (colors, radii, spacing) in the Tailwind config or CSS variables. No repeated magic values.
- Animations: **React Bits** for ready-made animated components (installed with the CLI given on reactbits.dev), `apple-design` for motion rules (springs, interruptibility, `prefers-reduced-motion` mandatory).
- `next dev`: only one server per `distDir` (lock file `<distDir>/lock`, seen on Next 16.5). Playwright tests next to a running `npm run dev`, or two worktrees sharing a build folder, need a separate `distDir`.
- Inspiration (Awwwards, reference sites): only at `pm-frontend` level to set the direction; devs get instructions, not links.
- WebGL / 3D (MapLibre, three.js…): a headless browser without a GPU renders it in software, slowly, and may freeze the page. Build and verify the 2D or flat version first; treat the 3D layer as an upgrade task with a capped number of render checks (`devBudget.renderChecks`); detect software rendering at runtime and fall back to the flat version.

## Design skills: one job each
| Skill | When | Who |
|---|---|---|
| `design-taste-frontend` (taste) | set the visual direction of a screen or page | pm-frontend, then dev-ui if the PM names it |
| `ui-ux-pro-max` | reference: palettes, fonts, UX guidelines, accessibility | pm-frontend, dev-ui |
| `apple-design` | gestures, transitions, springs, materials, fine typography | dev-ui (animations) |
| `impeccable` | critique, audit, polish of an existing interface | pm-frontend (review), review-lead, auditor |

**One direction skill per package** (taste *or* impeccable in design mode), named in the brief, to avoid conflicting instructions. All four are checked by `doctor.mjs` at the entry gate.

## Machine constraints
`machine.notes` in the config (filled by `install.mjs` from `doctor.mjs`, editable) is copied into every brief. On a small machine (little RAM, few cores, no GPU, ARM): one heavy command at a time (`parallel.heavySlots`), never two dev servers or browsers at once, batched screenshots, 2D before 3D.

## Database — Postgres (Supabase or Neon)
- `config.stack.db` = `"supabase"` or `"neon"`; don't mix them in one project.
- Versioned migrations in the repo, one per logical change, reversible where possible. **No agent ever applies to prod**: the file is written and tested; applying it is a human action (or the director's after an explicit "yes").
- Supabase: RLS enabled on every exposed table; every policy has a test (an allowed query that passes, a forbidden query that fails). `service_role` key on the server only.
- Neon: Neon branches for experiments; least-privilege application roles.
- Index every column filtered or joined in a hot query; check with a read-only `EXPLAIN`.

## Payments — Stripe
- Test mode by default; any live-mode action needs a human "yes".
- Webhooks: signature verification mandatory, idempotent handling (event key stored), fast 2xx response then asynchronous work.
- Amounts computed on the server, never sent by the client. Idempotency keys on creates.
- Secrets in environment variables, never in code or logs.

## Email — Resend
- Versioned templates (React Email or equivalent), checked in preview.
- Non-prod environments: test domain or allow-listed recipients; no real sends without a "yes".

## Mobile — Flutter
- Web rules (Tailwind, React Bits) **do not apply**. Design: Material 3 or Cupertino depending on target, central theme (`ThemeData`), reusable widgets.
- Functional parity with web is described by the PLAN's contracts (same API routes, same validation rules).
- Checks: `flutter analyze`, `flutter test` (through heavy.mjs).

## Shared quality rules
- Typecheck, lint and targeted tests pass before any `DONE` report.
- CodeRabbit and Aikido run on the package's diff (floor 3); critical or high findings block the package.
- No `console.log` of sensitive data, no hard-coded secrets, no TODO without a ticket.
