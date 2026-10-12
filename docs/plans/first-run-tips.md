# First-run tips

A slice of R1's onboarding (`docs/roadmap.md`, phase 3), pulled forward on
2026-10-12 for a friend testing a private build. The full onboarding, import
among it, stays in R1.

## Decided (2026-10-12, with the author)

- **Which workspace**: the first one on a Mac, the one the Welcome screen
  creates. The workspace switcher's "Create new workspace", and the setup
  screen when a configured workspace has gone missing, start empty.
- **What**: tips only, no sample story. Each tip is a row that shows its
  feature in place: a tagged row, a link, a search node, a task.
- **Calendar**: today's day node only, created with the workspace. Nothing
  is dated in the past.

## How

- The tips are an org file in the repo,
  `packages/desktop/electron/main/first-run.org`, bundled as text. It is
  edited like any org file, in Emacs or by writing the tips in Aleph and
  copying the rows over.
- `createWorkspace` writes it in place of the empty file when no workspace
  has been set up on the Mac (no config, no file from before workspaces
  were folders). The main process decides; the renderer asks nothing.
- The open loads it like a file written in Emacs: headings with no `:ID:`
  get fresh ones, and the write after the load gives every heading its
  drawer. The template fills in only `{{id:name}}` (a fresh id per name,
  for links and search sources) and `{{year}}`, `{{month}}`, `{{day}}`
  (today, as the calendar names it). Ids are fresh per workspace, so no two
  people's tips share a block id when publishing arrives.
- The tips sit flat under Home, each followed by its demo. The main outline
  opens a row with children folded, and fold state is view state, kept out
  of the file, so a tip nested under a "Start here" row, or a demo nested
  under its tip, would open hidden. One tip keeps a folded child on purpose:
  it is the demo of folding.
- The app opens on today's day node (spec §13.2), so that page's first row
  points to Home.
- The tips go into the history as the file's first version, like anything
  else the open finds.

## Tests

- `first-run.test.ts`: the template renders with no placeholder left, loads
  with the tips under Home and today's day under Calendar, every link
  resolves, and the file Aleph writes back loads to the same outline.
- `workspace.test.ts`: the first workspace gets the tips; one created once a
  config exists is empty.
