# rankd

A personal ranking engine: make a list, drag things into tiers or an exact order. Next.js 15 (App Router), React 19,
Tailwind 4, shadcn/ui on Base UI, dnd-kit, Postgres through `pg`. How it's built and run: `README.md`.

**This repo is public.** No secrets, hostnames or list contents in code, commits, PRs or this file.

**No em dashes anywhere**: UI copy, data, comments, docs, commit messages.

## Code standards

Rules: `~/Documents/claude/projects/code-standards/core.md`. `npm run format` writes the shared Prettier formatting (110
characters, sorted Tailwind classes). `npm run validate` runs types, lint (Oxlint, shared rules), formatting and the tests; it
passes before every commit, and GitHub runs it plus the build on every PR.

Tests are in `test/`: the ranking rules, the save queue, the API on a throwaway database (`rankd_test`), and the pages against a
pretend server. They never touch the live database or Stacks.

## Shipping

A PR from a worktree under `.claude/worktrees/`. After the merge, in the main checkout: `git pull`, `npm ci`,
`npm run prod:deploy` (migrate, build, restart), then check http://localhost:3010. Back up first with
`pg_dump -Fc rankd > ~/Backups/postgres/rankd-<date>.dump`.

## Gotchas

- There's no sign-in, so only this Mac and the tailnet get an answer (`lib/tailnet.ts`, applied in `server.ts`, which
  `npm run start` runs). `npm run dev` doesn't check.
- `.env.local` points at the **live** database, in dev too. To try things, pass your own `DATABASE_URL` for a scratch database
  and use a port other than 3010.
- Schema changes are the next numbered file in `db/migrations/`. Never edit one that has run.
- Every change reads the whole list, edits it and saves it back. `ListService` runs them one after another per list
  (`inTurn`), so put new changes through it too. Two devices at once: the last save wins.
- The API leaves out a book's author, because it comes from Stacks. Don't put a PUT's answer on screen.
- A list that isn't there is `null` or a 404. A database that's down is an error. Keep them apart, or the page says "deleted".
- There's no `app/error.tsx` on purpose: on Next 15.5 it makes slow pages redraw (React error 418). `global-error.tsx` is the
  only error page. Try again after the Next 16 upgrade.
- Dialogs keep their content in state separately from `open`, so the closing animation has something to show
  (`app/list/[id]/list-detail.tsx`). Modals go through `components/responsive-modal.tsx`.
- `components/ui/` is shadcn code that we own and edit. Base UI takes `render`, not `asChild`. Colours are shadcn's names in
  `app/globals.css`, plus `faint` and `border-strong`; don't bring back the old `surface`, `line` or `danger`.
- In a hidden browser pane, `requestAnimationFrame` stalls and dialogs look stuck. Check them in a real window.
- A book's title and cover are Stacks's. Change them there.

## Open work

As of **2026-12-24**. Ideas offered to Mario, none decided:

1. Tier rows: drag to reorder them (there are Move up and Move down buttons), and "Clear row".
2. Linear view on wide screens: rows are 1152px, so notes run long. Narrow it, or use two columns.
3. Titles are cut to one line, but descriptions and notes to two. Match them?
4. A wider page (1280px or edge to edge), closer to TierMaker.

Code standards are done ([PR #4](https://github.com/webdevmario/rankd/pull/4), 2026-12-24): lint, stricter types, checks on
GitHub, clear messages when something fails, and the first tests. Dependencies are up to date (2026-12-24).
