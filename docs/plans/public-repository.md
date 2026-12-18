# One public repository: the code and its releases together

Decided 2026-12-18, at the author's word: "one single public Aleph repo, containing both the source code and the releases", ahead of the website, which comes later. The friends who installed the test releases will have to download again, and he accepts that: "better now than later".

This file goes public with the code. It names no person, client or company from the workspace.

**Status: all phases done on 2026-12-18. `macedotavares/aleph` is public with Discussions, private vulnerability reporting and a ruleset that blocks deleting or force-pushing `main`. v0.1.77 is its first release, and `aleph-releases` is archived with a pointer README.**

## Decided

1. **One repository, `macedotavares/aleph`, public, holds the source and the releases.** The download button, the updater's feed and the release script all point at it. `aleph-releases` is archived with a README that sends visitors to the new releases page. No bridge release: a friend downloads once by hand.
2. **The name stays Aleph for the repository.** His answer, 2026-12-18. GitHub forwards a renamed repository's old address, so a later rename keeps links and downloads alive. The product's own rename (window title, data folder, signing identity, icon) is a separate job. `plans/website.md` question 7 stays open for it.
3. **The backlog stays private; the public repository has its own issues.** His answer, 2026-12-18. `macedotavares/aleph-backlog` keeps his queue, the board and the Inbox. A public issue is linked from a private item (`docs/backlog.md`, Filing). Items move public one at a time, once scrubbed.
4. **Carried over from `plans/website.md`, answered 2026-11-21:**
   - the history is cleaned and kept (question 1, answer A);
   - every commit shows GitHub's private address (question 2);
   - `packages/api` is AGPL-3.0, the rest GPL-3.0 (question 4);
   - the place to talk is GitHub Discussions (question 5);
   - no commit, file or message keeps the work address or the employer's name (question 6);
   - the current private repository becomes `aleph-archive`, and a fresh public `aleph` starts from the cleaned history.
5. **The Windows plan simplifies.** One repository means no read-only key from a releases repository into private source: the Windows job runs in the same repository, on GitHub's free runners for public repositories. `plans/windows-releases.md` is revised in phase 3.

## Done 2026-12-18, after the first draft

- **The website left.** It is the private repository `macedotavares/aleph-site`, with its 38 commits, linking to a sibling `aleph` checkout. Phase 4's filter drops `packages/site` from every commit. Removing it from the tree touches protected gate files (`.dependency-cruiser.cjs`, `eslint.config.mjs`, `dependencies-known.json`, the baseline, `scripts/quality/hooks/`), so it waits for a session started with `ALEPH_GATES_OVERRIDE` (board note posted). Its references, for that session: `knip.json`, `package.json` (the two `prelint` scripts), `pnpm-lock.yaml`, `docs/quality/{readme-rules,test-inventory,baseline}.json`, `eslint-suppressions.json`, `scripts/quality/{baseline,files,measures,repo-map-lib}.ts`, two quality tests, six `README.md` files naming it in "Must not import", `docs/{testing,design-system,repo-map}.md`.
- **The employer's name is out of the tree** (6 files). A dry run of phase 4's filter on a scratch clone left no match in any message, any file version, or any author, committer or tagger address.
- **Icons.** The production and dev icons and their exports live in `packages/desktop/build/` (`icon.icon`, `icon-dev.icon`, `exports/`). The Windows icon reads one export, unverified until a Windows build runs.
- **The releases repository's one commit** carried an address the author no longer uses. It came from the GitHub account's default commit address: the commit was made through the contents API with no author given. It is now rewritten under GitHub's private address, and the release tags moved with it. Commits made through the API name their author from now on.
- **Backups** are in `~/Documents/claude-backups/aleph-2026-12-18` (mirrors, bundle, stash, untracked files, issues, release files) and a zip of the folder.
- **`evalspace`** is the author's own large evaluation workspace and its generator (kept out of git). 95 tracked files mention it, 62 of them plans, plus the defaults of three scripts. Phase 1 renames the term to a generic one and makes the scripts take `--workspace`.

## Phases 1 to 4, as they ran (2026-12-18)

- **Names.** 25 workspace names were replaced by invented ones in 87 files, then 32 in the whole history through a rewrite callback that keeps the case of what it replaces. Prefix queries in the search tests and fixtures follow the new names. Two tests of `blocks.test.ts` and two of `outline-edit.test.ts` fail with and without this work. The Swift tests and the e2e specs that changed were not run.
- **The history.** One pass of `git filter-repo` on a single-branch clone of main: `packages/site` dropped from every commit, both addresses mapped to GitHub's private address, the employer's name and the work address replaced in files and messages, names replaced. Checks on the result: 3,650 commits, 12 tags, `pnpm private-scan --history` finds 0 matches, no match for the employer in any message, file version or path, authors and committers only the private address, Claude and GitHub, gitleaks' 7 known false positives (their fingerprints moved to the new ids). The tree equals main's except three identifiers and two stray names the history pass caught.
- **Where things are.** `macedotavares/aleph-archive` (private) is the old repository, with its parked branches (`f9-repro`, `vz3-nested-windows`, `website-p7`) and all history. The new `macedotavares/aleph` is private until phase 5. The checkout at `~/Documents/claude/aleph` points at it. `release/` and the untracked files are untouched.
- **References.** 3,699 commit ids in 126 files moved to the new history (`docs/quality/security-findings.md` keeps its old ids, since a changed line there trips the secrets scan). The ids quoted in the backlog's issues and comments (not the board's notes) moved too, by the same map. The workspace needed nothing: its Done list left with the move to issues.
- **Releases.** `electron-builder.yml` and `scripts/release.ts` publish to `macedotavares/aleph`. The first release there is part of phase 5. The two test releases stay on `aleph-releases` until it is archived with its pointer README.

## What phase 5 still holds

1. The author's word to flip the repository public.
2. `gh repo edit macedotavares/aleph --visibility public --accept-visibility-change-consequences`, then private vulnerability reporting, Discussions, Actions and branch rules.
3. The first signed release from `pnpm release`, so the Releases page and the updater's feed exist.
4. `aleph-releases` gets its pointer README and is archived. The friends are told once.
5. Phase 2's contributor path is walked from a fresh clone: it installs and runs the `shared` and `org` tests. A full app build from the README has not been walked.

## What changes for people

| Who | Today | After |
|---|---|---|
| A friend with a test release | the app checks `aleph-releases` for updates | the old feed stops. The archived `aleph-releases` README names the new releases page. They download and drag the app in once. Their workspace is untouched. |
| A visitor | no source, a downloads-only repository | source, issues, Discussions and downloads at one address |
| A contributor | cannot read or build it | clones, builds with the README's steps and opens a pull request |

## Phase 0: freeze and inventory (any model)

1. Settle the other lines of work. Today: worktrees `cfg`, `lint-nn` and `website-p7`; the branch `claude/trusting-bell-j2qh2p` (merged); parked `f9-repro` and `vz3-nested-windows` (each keeps its reason in git; they go to the archive repository's history, or are pushed there as branches before the cut).
2. No other session or scheduled run during phase 4.
3. List every place that names the repository: the hooks that call `gh` on it, the unit-test workflow, `docs/cloud-runs.md`, the cloud environment and its scheduled tasks, docs that quote its address. Each gets a line in the phase 3 and 5 checks.

## Phase 1: clean the tree (sonnet, medium)

`plans/website.md` Part 7, steps 5 to 7, applies. State at `website-p7`'s base: 26 workspace names in about 100 files (834 matches); the employer's name in 6 files (3 plans, 2 tests, 1 source comment); local paths in 28 files; the root tracks `TASKS.md`, `ideas.md` and four loose icon files.

1. Merge `website-p7` (it carries `pnpm private-scan`, the README, CONTRIBUTING, SECURITY and the issue forms). Re-run `pnpm private-scan` on current main, since main has grown.
2. Replace each name with an invented one from a list kept in the scratchpad (kept for phase 4). Same length where a test reads lengths.
3. Replace the employer's name and local paths with neutral text.
4. `TASKS.md` and `ideas.md` go to `docs/archive/` if they hold anything current, and are deleted otherwise. The icon files move under `packages/desktop/build/` or `docs/assets/`.
5. Check: `pnpm private-scan` exits 0; `pnpm test:guarded` on each changed test file; `pnpm check:readmes`.

## Phase 2: the contributor's front door (sonnet, medium)

1. Root README: what Aleph is, its state, how to build and run, the repository map, the licence, where to get the app (the releases page).
2. CONTRIBUTING, SECURITY, issue forms and the pull request template (from `website-p7`), plus `CODE_OF_CONDUCT.md` and a short "made with Claude Code" note: what `CLAUDE.md` is, and that AI-assisted pull requests are welcome when the author has read and run the change.
3. `docs/README.md`: an index of the 240 plans and the audits, saying which are history. One page, `docs/architecture-in-a-page.md`, for a first-time reader, written from `CLAUDE.md` and `docs/engine.md`.
4. The session hooks (`.claude/hooks/session-board.mjs`, the stop gate) stay silent for anyone without access to the private backlog. Check from a clone with no `gh` login.
5. The commit hooks: a contributor's `pnpm install` sets up lefthook. The checks are the same ones CI runs, each with its message saying how to fix it. The `ratchet:` rule and the override stay documented in `docs/quality/gates.md` as maintainers' business, with the contributor path in CONTRIBUTING: a pull request that raises a number is flagged by CI and the maintainer decides.
6. CI, free on a public repository: the unit-test workflow runs on pull requests as well as pushes to main. It reports and blocks nothing until the author says otherwise (his rule on tests in pipelines).
7. A starter set of `good first issue` items, published from the private backlog by hand, each scrubbed and self-contained.
8. Check: a fresh clone in the scratchpad, no private access, builds and runs the unit tests for one package with exactly the README's steps, on macOS. Windows and Linux builds are stated in the README as not yet supported.

## Phase 3: releases in the same repository (opus, high)

Why: the updater is the one path that, wrong, strands every user.

1. `packages/desktop/electron-builder.yml`'s `publish` block, `scripts/release.ts` and the release README text point at `macedotavares/aleph`. Check the feed URL the built app reads, in `latest-mac.yml`'s neighbour config, from a packaged build.
2. Tags: only release tags (`v0.1.7x` onward) go public. The stage tags (`v0.phase.stage`) and the release tags share one numbering today; the phase confirms which of the 12 local tags are releases and pushes only those.
3. `scripts/release.ts` creates a draft release and publishes it once the Mac artifacts (and, after the Windows plan, the Windows installer) are in. This is `plans/windows-releases.md`'s change, made first.
4. Revise `plans/windows-releases.md`: drop the read-only key and the second repository; the Windows job runs in `macedotavares/aleph`, triggered by the release's tag.
5. Archive `aleph-releases` with a README: "Aleph's downloads moved to <new releases page>". The latest download URL pattern (`…/releases/latest/download/Aleph.dmg`) is checked on the new repository.
6. Check, in this order: the build run against a scratch copy of the new repository (a private test repository the author creates and deletes), an installed older build updating to it, and the download link opening a disk image.

## Phase 4: the history (opus, high, after his word)

`plans/website.md` Part 8, steps 1 to 8, applies word for word, with these changes:

- Its preconditions hold, and `main` equals `origin/main` after a push he approved.
- gitleaks already scanned the 3,496 commits reachable on 2026-12-18 and found nothing. It runs again on the mirror.
- The mailmap maps both of his addresses to GitHub's private address. Its checks include the employer's name and the work address absent from every commit, file and message.
- The new repository is created private. It becomes public only in phase 5.
- The unpublished parked branches are either pushed to the archive repository or dropped, as he says.

## Phase 5: launch (sonnet, medium, after his word on each step)

1. Every phase-1 to phase-3 check is green. He says go.
2. `gh repo edit macedotavares/aleph --visibility public --accept-visibility-change-consequences`.
3. Private vulnerability reporting on, Discussions on, Actions on, branch rules (the maintainer pushes to main; outside changes arrive as pull requests), labels, the description, topics and the licence badge.
4. The first release is cut in the new repository (phase 3, step 6 repeated for real).
5. `aleph-releases` is archived. The friends are told once, by him.
6. CLAUDE.md gains the line it needs (`plans/website.md`, For CLAUDE.md): the repository is public; no name from the workspace enters it; `pnpm private-scan` runs before every push. The check: `scripts/quality` holds a test that the line exists, per CLAUDE.md's rule that a rule joins with its check.

## After the launch

The website (`plans/website.md`, Parts 1 to 6 and 9) builds from this repository and deploys from it to GitHub Pages. It is planned separately and is not on the critical path.

## Risks

| Risk | Caught by |
|---|---|
| A name from the workspace stays in a file or an old commit | `pnpm private-scan`, then `pnpm private-scan --history` on the mirror |
| A cloud run or scheduled task keeps writing to the old repository name | phase 0's inventory; the checks of phases 3 and 5 |
| An updater that reads the wrong feed strands every installed build | phase 3, step 6 |
| A rename of the old repository leaves local clones with a dead remote | phase 4 step 6 (`set-url`, fetch, reset) |
| The public repository lacks a contributor path nobody walked | phase 2, step 8, a clone with no private access |

## Order and size

About four sessions at Claude's pace: phases 0 to 2 in one or two, phase 3 in one, phase 4 and 5 in one. Phase 4 is one shot with every commit id changing, so it runs alone, on the strongest model the author allows.
