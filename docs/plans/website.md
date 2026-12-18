# The website: a project page, with the code public

The backlog item under Open › Website (filed 2026-11-21, #feature, Ask first): "Aleph's website goes public as a project page, built from your brief, with the code public on GitHub to read and build." Planned 2026-11-21 from the brief under the Website initiative in the workspace and the roadmap's amendment of the same day ([roadmap.md](../roadmap.md), "Decided with the plan"). The item is Ask first: nothing here is built before Miguel has read this plan and answered its questions.

This file goes public with the code. It names no person, client or company from the workspace, and it quotes no transcript.

## Read and measured

- **The brief**, read in the workspace (read only) on 2026-11-21 at 15:24: Guidelines (visual style, tech stack, tone of voice, content management), What to include, and the CMS node (`01a1fe92-758f-7446-beaa-9f7aa6a123dc`), empty. The brief's "Nothing gets sent over the network with user's knowledge" is read as "without".
- **The icon.** His reference, `assets/icon-iOS-Default-1024@1x.png` in the workspace (1024 px, 16-bit), and its layers in [`packages/desktop/build/icon.icon/`](../../packages/desktop/build/icon.icon/). Measured from the reference's pixels: the halo is a disc of radius 286 centred at (472, 511); the bullet a disc of radius 115.5 at the same centre; the caret a bar 94 wide and 622 tall with round ends (radius 47), from x 713 to 806 and y 201 to 822, so it overlaps the halo by 45. The layer SVGs agree to within 1 %: bullet 0.406 of the halo's radius, caret 0.328 wide and 2.17 tall. The reference's colours, read from its pixels: ground `#f3f4eb`, halo `#744cc1` at its top left to `#b95c9a` at its bottom right, bullet `#f1eff1`, caret `#fc688a` at its top to `#e7446e` at its bottom, and `#ac2c4c` where the caret runs under the halo. The halo's own gradient in its layer runs `#4251F1` to `#FF2F63`. `#4251F1` sits at hue 272, the app's accent hue.
- **The app's marks.** The bullet is a disc of radius 3 in a 16 px box. The halo is a disc of radius 8 behind it at 30 % opacity, and it says "this row hides content" ([`BulletShape.tsx`](../../packages/desktop/src/components/BulletShape.tsx), `outliner.css`). The caret is drawn: 3 px wide (2.5 px on a 2× display), in the accent, breathing once a second ([`tokens.css`](../../packages/desktop/src/styles/tokens.css)).
- **Reading the workspace.** A scratch script read the folder through `@aleph/org` (`namedByLayout`, `joinFolder`, `parse`): 27 files, 2.9 MB, 9,273 headings. The read took 9 ms and the join and parse 60 ms. It found the Website subtree by id. A tagged row's home is in the Library, and under its parent it is a link line: `parse` returns that line with no id, and `parseSolePlacementHeading` names the node. `@aleph/shared`'s `linkPieces` reads a row's text into text, code, links, files and web links, each with its emphasis.
- **The stack, probed.** Astro 7.4.13, the current version on npm, built a page in the scratch folder in 1.46 s under Node 26.13. The page read `linkPieces` from `@aleph/shared`'s TypeScript source. It also built a PNG through `astro:assets` into three WebP sizes. The install brought 191 packages.
- **The network.** Every call in `electron/main` and the renderer was read. See The network today, below. The phone's Swift code makes no network call.
- **The history.** 2,018 commits on every branch, 2,011 on `main` (first commit 12 March 2026, commits on 88 days). All 14,607 file versions (550 MB) were scanned for keys, tokens, private keys and passwords. None was found. `docker-compose.yml` names the Supabase variables with no values. Two Xcode projects carry the Apple team id, which every signed app shows anyway. Commit identities: 1,937 commits carry the work email, 75 the personal one, 6 Claude's.
- **What the repository says about the workspace.** 165 names of people and organisations were taken from the workspace: the nodes tagged as a person, client, company, colleague, stakeholder, family or author, 4 characters or longer. 48 of them appear in 139 tracked files today, in plans, tests and code. Some are public figures (writers, a film-maker). Many are colleagues, family or clients, the most frequent appearing 258 times. Older versions of the files hold more of them. The names were read in a scratch folder and are written nowhere in the repository.
- **Commit references.** 186 different commits are named in the docs. The backlog's `Commit` field holds 325 values. 162 lines of commit messages name other commits.
- **Development numbers** (for the facts below). Commits by type: fix 637, feat 586, docs 444, perf 79, test 77. Commits by month: March 46, April 55, May 158, June 4, July 0, August 10, September 359, October 904, November 476. 143 plans. 347 unit test files and 222 e2e specs. 164,466 lines of TypeScript code and 102,178 lines of tests. 4,888 lines of Swift. 61,010 lines of docs. The backlog in the workspace holds 929 items: 352 of 365 bugs fixed, 319 of 338 improvements shipped, 93 of 131 features shipped. It also holds 463 `Your answer` rows across 298 items.
- **Prompts.** The transcripts in `~/.claude/projects/` for this repository were counted read only: 187 session files and 688 typed prompts. Claude Code deletes a transcript after 30 days, so the kept ones cover 1 October 2026 onwards without gaps (four prompts from 20 May survive alone). Only counts were read out.
- **GitHub.** `macedotavares/aleph`: private, issues on, discussions off, no Pages site. Four worktrees were open on 21 November (`claude-md-split`, `open-editors`, `paste-s1`, and the main checkout).
- Not built and not run: the desktop app, any e2e spec, anything in the repository.

## Goal and non-goals

**Goal.** A public project page for Aleph, built from the code in this repository, with its words and pictures written in Aleph under the CMS node. Alongside it, the code goes public on GitHub, its history cleaned of what isn't Miguel's to publish. The site says what Aleph is, what it does and doesn't do, where its ideas come from, how it compares, how it is made, what's ahead, the help it needs, and how to try it. Every number it states comes from a source a script reads, with its date.

**Non-goals.**

- No downloads, no signing, no notarization, no TestFlight. These stay in R1, the first public release ([roadmap.md](../roadmap.md), R1). The site's "Try Aleph" says so, and says how to build from the code today.
- No change to the app's behaviour, apart from one tightening of the window's content policy (Part 3).
- No analytics, cookies, trackers, third-party fonts or embeds on the site.
- No site search, newsletter, blog or translations.
- No roadmap stage: the site is a backlog item. It raises no version and takes no tag ([roadmap.md](../roadmap.md), Cross-roadmap conventions, applies to stages).

## Decisions already made

### From Miguel's brief and his answer (2026-11-21)

1. **The site goes public early, as a project page, with the code public on GitHub to read and to build.** His answer. He weighed two other paths: waiting for the first public release, and publishing downloads now.
2. **"How to try Aleph" points at the first public release**, which keeps the signed downloads, notarization and TestFlight. Testers come by invitation until then. His answer.
3. **The look is bold, modern, elegant, polished and clear, and uses the icon's bullet, halo and caret with thought.** His brief.
4. **No design value is written outside one tokens file.** His brief.
5. **The app's window and components are drawn in code, simplified where that keeps the eye on the feature. No screenshots.** His brief.
6. **The voice is friendly, clear, candid, transparent and honest, with no hype and no forced excitement.** His brief.
7. **Aleph is the CMS:** the source of the text and the store of the images, rooted at the CMS node, one child per page, one grandchild per section. His brief.
8. **Claude may draft placeholder text. The final words are written by both, and Miguel reviews them.** His brief.

### The stack

9. **Astro 7, pinned at 7.4.13, with no UI framework.** It produces plain HTML with no JavaScript unless a component asks for it. Its components take props and slots. It reads the content as TypeScript imports, and the probe showed it reads `@aleph/shared` from source and optimises images. The alternatives weighed:

| | Astro 7 | Eleventy 3 | Next.js 16, static export | Hugo |
|---|---|---|---|---|
| Keeping it up | one pnpm dependency tree, 191 packages; a major version about once a year | small and stable | large; React's server features unused here | a Go binary outside the pnpm toolchain |
| Components | `.astro` components with props and slots; React or Svelte parts can join later | templates (Nunjucks, WebC); weaker types | React components | Go templates and partials |
| Static output | HTML, no JavaScript by default | HTML | HTML plus React's runtime unless pruned | HTML |
| Reading the CMS | imports `cms.json` in TypeScript; `@aleph/shared` from source, measured | a data file; TypeScript needs a loader | imports JSON | reads `.org` files, without Aleph's placements or Library filing |
| Images | `astro:assets`, measured | a plugin | export mode needs a custom loader | built in |
| Hosting | any static host | any | any | any |

   React would allow importing the app's components. That gains nothing here: `OutlineItem` and its kin need the app's data layer and its IPC bridge (decision 22).
10. **A new package, `packages/site` (`@aleph/site`), in this monorepo.** CLAUDE.md asks for new capabilities as new packages. The site imports `@aleph/org` and `@aleph/shared` directly. It goes public with the code, as his answer says. A repository of its own would need published packages or copies, and a second public repository to keep in step. The cost: the lockfile grows by Astro's packages, and the desktop's build is untouched.
11. **The site's tests run in its own package: `vitest run` for units, Playwright for e2e.** The suite is small (no SQLite, seconds to run). `docs/testing.md`'s guard exists for the desktop's memory-heavy suite and runs only there. `docs/testing.md` gains a section saying so (Part 1).

### Aleph as the CMS

12. **Two steps. On Miguel's Mac, `pnpm --filter @aleph/site content` reads the workspace (read only) and writes `packages/site/content/`: `cms.json`, `facts.json`, `prompts.json` and `media/`. The content is committed. `astro build` then builds from the committed content anywhere, CI included.** The iCloud folder exists only on his Mac. A committed export makes what leaves the workspace a diff that can be read before each push. It also lets anyone build the site from a clone.
13. **The export reads the whole folder** (`namedByLayout`, `joinFolder`, `parse`; 60 ms) and finds the CMS node by its id, set in `site.config.ts`. Tagged rows sit in the Library with a link line under their parent, so only the whole folder resolves them.
14. **Nothing writes the workspace.** The export opens files there only to read them. It never calls `homeTimeZone` or any other helper that writes, and it reads the zone from `.aleph/settings.json` itself. A test runs it over a read-only copy of a fixture workspace and checks every file's bytes before and after.
15. **The tree's meaning:**
    - A child of CMS is a **page**. Its text is its title. Its note is its description: the page's meta description, and the line under its title.
    - The first page is the home page, at `/`. Every other page's route is its title, slugged (lower case, accents dropped, anything other than a letter or digit becomes `-`, runs of `-` joined, ends trimmed).
    - A child of a page is a **section**. Its text is its heading. Its note is the line under the heading. Its slug is its anchor, and a repeated slug on one page takes `-2`, `-3`.
    - A child of a section is a **block**. A row is a paragraph, its note a quieter line under it. Its children are a list under it, nested as deep as the outline goes, each item drawn with Aleph's bullet.
    - A row whose whole text is one file link to `assets/<name>.png|.jpg|.jpeg|.webp` is an **image**. The export copies the file to `content/media/`, and the row's note is the image's description for people who can't see it.
    - A row tagged `#insert` names something the site draws in code (a drawing, the network table, the timeline). Its text is the insert's name and its note the description.
    - A row tagged `#table` is a **table**: its children are its rows, their children its cells, and the first row is the header.
    - A code block (`:KIND: code`) is preformatted text, with its language from its header. A quote block is a quotation.
    - A node tagged `#rascunho`, with everything under it, is left out of the export. That is his tag for drafts already, so text written ahead stays in the workspace until he takes the tag off.
    - A search node is left out, with a warning.
    - Fields, times, task states, ids and anything else in a drawer are left out.

    The tag names live in one place, `site.config.ts` (`insert`, `table`, `rascunho`). A tagged row is filed in the Library as every tagged node is, so each insert and table row also shows there. This is how Aleph treats tags.
16. **Placements.** A link line `[[id:X]]` under the CMS is node X, with its own children from its home. A link line `[[ref:X]]` is a row whose text is the link. A node placed inside itself is read once (a set of visited ids).
17. **Where Aleph's markup ends.** A row's text is read by `linkPieces`. Bold, italic, underline, strike and highlight become `strong`, `em`, `u`, `s` and `mark`. Inline code becomes `code`. A web link becomes a link. A link to a node the export holds becomes a link to its page, at its section's anchor when it sits in one. A link to any other node becomes its label as plain text, so no outside id or title leaves the workspace. A file link inside running text becomes its label, with a warning. `cms.json` holds these pieces with the links resolved to routes and no workspace ids. The build renders them with Astro's escaping and never with `set:html`.
18. **Numbers in the text are Org macros, `{{{commits}}}`.** This is Org's own syntax for a value filled in later, so Emacs reads it. Aleph's editor treats braces as text. The build fills each from `facts.json`, formatted per the copy guide ("2,011"). An unknown name fails the build. A page that uses one ends with "Numbers as of 21 November 2026."
19. **Images: PNG, JPEG and WebP only, through `astro:assets`** (sizes 640, 1280 and 1920, WebP). Any other file the CMS names is an error naming its row. One image path to build and test.
20. **Who owns the words.** Miguel. Claude drafts to [voice-and-words.md](../voice-and-words.md) with a section for the site (Part 4), and Miguel rewrites and approves in Aleph. The maker's story ("How it's made", "Get involved") is written as "I", Miguel. Everything else names Aleph and says "you". One person makes Aleph, and the brief asks for candour.

### The visual system

21. **One tokens file, `packages/site/src/styles/tokens.css`.** Its first part copies, word for word, the app's declarations the site shares: the appearance knobs (`--chrome-*`, `--accent-h/-c/-l/-l-dark`, `--light-drop`, `--dark-drop`), the surfaces, inks and rules, the accent and its washes, `--selection`, the fonts, the radii, the shadows, the window lights and `--sidebar-material`, the motion durations and curves, and the caret's. It also copies the dark-scheme, 2× display and reduced-motion blocks' declarations of those names. `test/tokens.test.ts` holds each equal to the app's [`tokens.css`](../../packages/desktop/src/styles/tokens.css). Its second part holds the site's own: a type ramp for a page read at arm's length (base 18 px, ratio 1.25, display sizes by `clamp()`), space, the measure and the wide column, the mark's geometry and colours, and one breakpoint. Sharing the app's file would bring 758 lines of the app's own tokens and still need a second file. A generated file is a build step to keep. A copy held by a test keeps one file and the app's truth.
22. **The app's window and parts are standalone Astro components in the site**: `AppWindow`, `OutlineRow`, `Bullet`, `Pill`, `TagChip`, `SearchRow`, `PhoneFrame`. They draw from the shared tokens. Their glyphs are the app's path data, and `test/glyphs.test.ts` holds them equal to `BulletShape.tsx`. The app's components need its data layer and its bridge. The app's 7,000-line `outliner.css` would tie the site to class names that change weekly. Rule §10 asks for one renderer per block. These are illustrations with no data and no behaviour, and the exception is named in Part 1's and Part 6's commit messages.
23. **The marks, each with the meaning it has in the app:**
    - The **bullet** marks an item: every list on the site uses it.
    - The **halo** behind a bullet says there is more inside: links to a page carry one, as a collapsed row does in the app.
    - The **caret** says where you are: the current page in the navigation, and one breathing caret at the end of the home page's first line.
    - The **mark** (halo, bullet and caret, as in the icon) is the logo, small in the header and large on the home page.
    - Its colours are the reference image's, as tokens (`--mark-halo-start`, `--mark-halo-end`, `--mark-caret-start`, `--mark-caret-end`, `--mark-bullet`), and the overlap darkens in light and lightens in dark, as the icon's layers do (`--mark-overlap-blend`).
    - Its geometry is the measured one, as tokens on a 1024 grid (`--mark-halo-r: 286`, `--mark-bullet-r: 115.5`, caret x 713, y 201, 94 by 622, radius 47), drawn through CSS's SVG geometry properties.
    - The accent stays rare: the mark's pinks and violets appear in the mark and the caret alone. Links take the app's lapis accent, and text is ink.
24. **Type: Geist Variable and Geist Mono Variable, from `@fontsource-variable` 5.3.0** as the app bundles them, served from the site's own address.
25. **Light and dark follow the system** through `light-dark()`, as the app's tokens do. No switch on the page.
26. **Layout is fluid** (`clamp()`, `auto-fit` grids sized by tokens). A media query with a size uses the one breakpoint `tokens.css` declares, and `test/literals.test.ts` holds it there.
27. **Motion follows the design system's rules** ([design-system.md](../design-system.md), Motion). Each state:

| State | Motion | Token |
|---|---|---|
| Link or button, hover | colour tweens (rule 6) | `--motion-quick`, `--ease-out` |
| Focus, press | at once (rule 6) | none |
| Theme change from the system | colours tween | `--motion-theme` |
| Page to page | an ordinary page load, no transition | none |
| The caret at rest | breathes, the one loop (rule 2) | `--caret-breath`, `--caret-floor`; under reduced motion it blinks at 1.06 s, as the app's does |
| A demo started by its Play button | rows travel on the row spring (rule 5), arrive at base, leave at quick (rule 4) | `--motion-travel` with `--ease-spring`, `--motion-base`, `--motion-quick` |
| A demo under reduced motion | no travel; fades at quick (rule 7) | `--motion-quick` |
| A drawing scrolled into view | still; nothing plays until pressed (rule 2) | none |

### The page map

28. **Eight pages** (The page map, below), seeded into the CMS by Part 4 through `pnpm backlog apply`, the workspace's one sanctioned writer (CLAUDE.md, Writing the workspace from outside). The CLI writes through Aleph's own services, checks the files, and History keeps the version before.

### The facts the site states

29. **`facts.json` comes from scripts. Each number has one source and a stated method** (The facts, below). The export writes it with the date.
30. **Prompts are counted from Claude Code's transcripts into a ledger, `content/prompts.json`, one count per day.** Each export takes for each day the larger of the ledger's count and the transcripts'. Claude Code deletes transcripts after 30 days, so a count read from them alone would shrink. Days before `PROMPTS_COUNTED_FROM` (`2026-10-01`, in `site.config.ts`) are left out: the kept transcripts cover that date onwards without gaps. The site says so. Only counts and dates leave the transcripts.
31. **The comparison table compares like with like, and is dated.** Every tool gets the same rows. Each cell is checked against that tool's own site or documentation on the day it is written. The table's note carries that date and invites corrections through an issue. Each tool's name links to its home page. Rows where other tools do more are kept (phone apps, working together, plugins, maturity, price). Aleph's missing pieces say "Not yet" and name the phase. A cell that can't be checked reads "Unclear".
32. **The network claim comes from an inventory in `@aleph/shared` (`network-inventory.ts`) that a desktop test holds to the code.** A new call to the network fails the test until the inventory names it, and the site's network table is drawn from the same list.
33. **The claim is checked twice.** An e2e spec watches every connection the app's processes open through a scenario, with everything at its defaults. Miguel also runs a network monitor for a day of his own use (Part 3).

### Going public

34. **No name of a person, client or company from the workspace enters the repository.** Counts and plain descriptions are fine. Plans, tests and docs use the corpus's invented names. `pnpm private-scan` in `packages/desktop` reads the workspace's people and organisations and lists any match in the tracked files, printing to the terminal only. It runs before each push. CLAUDE.md gains the rule (For CLAUDE.md, below). These are other people's details, and the repository is about to be readable by anyone.
35. **Bugs and ideas from outside arrive as GitHub issues** through two forms (bug, idea). Filing reads new issues into the Inbox, each with its address. The backlog stays in the workspace.
36. **Security reports go through GitHub's private vulnerability reporting**, described in `SECURITY.md`.
37. **Contributions come in under the repository's licence**, with no contributor agreement. That is GitHub's default, and the lightest for contributors. The cost: changing a licence later needs every contributor's agreement, which is why question 4 comes now.

### Hosting

38. **GitHub Pages, deployed by a workflow on a push to `main` that touches `packages/site/`, and by hand.** It costs nothing, it uses the account the code already lives in, and it stores no secret. A push already waits for Miguel's word, so the site changes only when he says. The workflow builds and deploys. It runs no tests: tests stay on demand, by Miguel's rule. Pages on a free account serves public repositories, so the first deploy comes with the code going public (Part 9). The hosts weighed:

| Host | Cost | What it needs | Limits |
|---|---|---|---|
| GitHub Pages | €0 | a public repository (it will be) | 1 GB site, about 100 GB a month of traffic, far above a project page |
| Cloudflare Pages | €0 | a Cloudflare account, its token kept in GitHub | generous traffic; a second account to look after |
| Netlify | €0 tier | an account, a token | usage credits on the free tier |
| Vercel Hobby | €0 | an account, a token | for non-commercial use only |

## The page map

The tree for the CMS node. Page titles give the routes. Part 4 writes it with first drafts. Miguel rewrites what he likes, and adds or moves anything: the export follows whatever the tree holds.

- **Aleph** (`/`). Note: a one-line description.
  - What Aleph is
    - insert: Outline window
  - What it does, in short (four rows, each linking to its section on What it does)
  - Where it stands (phase 1 of 5, by invitation, the code public)
  - Try it (a row linking to Try Aleph)
- **What it does** (`/what-it-does`)
  - Every line is a node (insert: Outline window)
  - Your notes are files you can read without Aleph (insert: The file)
  - One node, many places (insert: Clones)
  - Tags that bring their properties (insert: Tags and properties)
  - Searches that keep themselves current, by words and by meaning (insert: Search node)
  - The Graph, the Map and the Calendar (insert: Graph)
  - On your phone (insert: Phone)
  - What it doesn't do (not yet, each with its phase; and never, each with its reason)
- **Borrowed ideas** (`/borrowed-ideas`)
  - Vannevar Bush and the memex
  - Douglas Engelbart and the outline
  - Ted Nelson and transclusion
  - Tim Berners-Lee and the web of links
  - The note-taking boom of the 2020s
- **Compared** (`/compared`)
  - How Aleph sits beside Obsidian, Logseq, Tana, Workflowy and Notion
  - The table (`#table`; header row: the five tools and Aleph, each linked)
  - How this table is kept fair
- **How it's made** (`/how-its-made`)
  - Decades of trying every note-taking app
  - Ideas from many apps, and my own
  - Strong opinions
  - Scratching my own itch
  - Working with Claude (planning first; decisions, with `{{{answers}}}`; examples from architecture to performance to network governance)
  - What leaves your computer (insert: Network table)
  - The care it takes (insert: Commits by month; the numbers)
  - Read the code
- **Roadmap** (`/roadmap`)
  - Where Aleph is today
  - The five phases, one section each
- **Get involved** (`/get-involved`)
  - Code
  - Ports: Windows and Linux (untested), Android (not started)
  - Testing, and how to report a bug
  - Where to talk (after question 5)
- **Try Aleph** (`/try-aleph`)
  - Today: build it from the code (the steps)
  - Testers, by invitation
  - At the first public release: downloads for the Mac, TestFlight for the iPhone

## The facts

| Macro | Says | Source | Method | 21 November 2026 |
|---|---|---|---|---|
| `commits` | commits | git | `git rev-list --count main` | 2,011 |
| `firstCommit` | first commit | git | `git log --reverse --format=%as main`, first line | 12 March 2026 |
| `activeDays` | days with a commit | git | distinct dates of `git log --format=%as main` | 88 |
| `fixCommits`, `featCommits`, `perfCommits` | commits by type | git | subjects starting `fix`, `feat`, `perf` (with an optional scope) | 637, 586, 79 |
| `plans` | plans written | `docs/plans/` | entries at its top level | 143 |
| `itemsFiled` | backlog items | the workspace, then `aleph-backlog`'s issues through `gh api` (since 2026-12-10, backlog #179), each item counted once by the workspace id its issue names | headings with an id tagged `bug`, `improvement`, `feature`, `question` or `chore`, and issues with one of those labels | 929 |
| `bugsFixed` | bugs fixed | the workspace, then the issues | those tagged `bug` and done; issues labelled `bug` and closed as completed, where the workspace hadn't done them | 352 |
| `improvementsShipped` | improvements shipped | the workspace, then the issues | tagged `improvement`, done; the issues likewise | 319 |
| `featuresShipped` | features shipped | the workspace, then the issues | tagged `feature`, done; the issues likewise | 93 |
| `answers` | decisions Miguel answered | the workspace, then the issues | rows whose text starts "Your answer"; on an item's issue, its body's `Your answer` lines when the workspace doesn't hold the item, and its comments labelled `Your answer` or with no label | 463 |
| `prompts`, `promptsSince` | prompts typed | `prompts.json` | the ledger's days from `PROMPTS_COUNTED_FROM`, summed | 688 since 1 October 2026 |
| `unitTestFiles`, `e2eSpecs` | tests | git | `git ls-files` on `*.test.ts(x)`, `packages/desktop/e2e/*.spec.ts` | 347, 222 |
| `codeLines`, `testLines` | lines of TypeScript | git | lines of tracked `packages/**/*.ts(x)` without and with tests | 164,466, 102,178 |
| `commitsByMonth` | the timeline | git | commits per month of `main` | above |

A typed prompt is a transcript record that is `type: "user"`, neither `isSidechain` nor `isMeta`, whose content is text with no tool result in it, and whose text doesn't start with `<command-name>`, `<command-message>`, `<local-command`, `<bash-`, `<task-notification>`, `<system-reminder>`, `Caveat:`, `[Request interrupted` or `This session is being continued`. The folders read are `~/.claude/projects/` + the repository's path with `/` and `.` as `-`, and the same with `--claude-worktrees-*`. Only top-level `*.jsonl` files are read, which leaves subagents' transcripts out.

## The network today

What Aleph reaches, from the code on 21 November 2026. This is the inventory Part 3 writes into `@aleph/shared`.

| What | Reaches | When | At first |
|---|---|---|---|
| The Map's street detail | OpenFreeMap | after you choose the web in the Map's question | asks first |
| The Map's search of the world | Photon (komoot) | after you turn it on | asks first |
| Where notes are made (Settings › Locations) | OpenStreetMap's Nominatim, for each new location | while it's on | off |
| Your Mac's position, for the same | macOS Location Services, which may ask Apple | while it's on | off |
| Link previews | the linked page and its picture | when you show a preview, or for each new link once automatic previews are on | off |
| Sites' icons | the site's front page and its icon | for a site a preview has shown, or each site once automatic previews are on | off |
| Video players | YouTube (privacy-enhanced address) or Vimeo | when you show a video link's preview | off |
| Keep page | the page, its styles and its pictures | when you choose Keep page | on demand |
| Web archive | the Wayback Machine | when Keep page sends the address, after you say yes once | asks first |
| Opening a link, Help › GitHub | your browser | when you click | on demand |
| Connections (MCP, local API) | this Mac only | while they're on | off |

Building from the code also reaches the npm registry (`pnpm install`), Hugging Face (the meaning model, once a machine) and OpenFreeMap (the built-in world map, once). A sync service that holds the workspace folder (iCloud Drive, Dropbox) syncs it on its own account. The window's content policy allows websockets to any address (`connect-src … ws:` in [`index.html`](../../packages/desktop/index.html)), kept for the development server's reload. Nothing in the app opens one, and Part 3 drops it from the packaged build.

## Ordered steps

Parts 1 to 7 need no answer from Miguel and can start once he has approved this plan. Part 7's redaction needs his review of the names list. Part 8 needs questions 1, 2, 4 and 6. Part 9 needs questions 3 and 5. Each part is one commit or a few, checked before the next. Work happens in a worktree, `.claude/worktrees/website`, on branch `website`, since other sessions build in this repository. The session that briefed the executor merges into `main`. No push without Miguel's word.

### Part 1: the package and the visual system (opus, high)

Why: the visual system needs design judgement, and taste is hard to verify, so the executor stays at the planner's tier.

1. `packages/site/package.json`: name `@aleph/site`, private, `GPL-3.0-or-later`, `type: module`.
   - Scripts: `dev` (`astro dev`), `build` (`astro build`), `preview` (`astro preview`), `typecheck` (`astro check`), `content` (`tsx scripts/content.ts`), `test` (`vitest run`), `test:e2e` (`playwright test`).
   - Dependencies: `astro` 7.4.13, `@aleph/shared` `workspace:*`, `@fontsource-variable/geist` and `@fontsource-variable/geist-mono` 5.3.0.
   - Dev dependencies: `@aleph/org` `workspace:*`, `@astrojs/check` 0.9.12, `@playwright/test` 1.63.0, `@axe-core/playwright` (pinned to the version pnpm resolves), `tsx` `^4.11.0`, `typescript` `^5.4.0`, `vitest` `^3.2.7`.
   - Run `pnpm install` at the root of the worktree. Check: the install ends with no error, and `pnpm-lock.yaml` gains the site's entries.
2. `packages/site/site.config.ts` exports:
   - `CMS_NODE_ID = '01a1fe92-758f-7446-beaa-9f7aa6a123dc'`.
   - `TAGS = { insert: 'insert', table: 'table', draft: 'rascunho' }`.
   - `SITE_URL` and `BASE_PATH`: `'https://macedotavares.github.io'` and `'/aleph'` until question 3's answer.
   - `REPO_URL = 'https://github.com/macedotavares/aleph'`.
   - `PROMPTS_COUNTED_FROM = '2026-10-01'`.
   - `defaultWorkspace()`: `join(homedir(), 'Library/Mobile Documents/com~apple~CloudDocs/evalspace')`, as `scripts/backlog.ts` reads it, with `--workspace` overriding.
3. `packages/site/astro.config.mjs`: `output: 'static'`, `site` and `base` from `site.config.ts`, `vite.server.fs.allow` set to the repository's `packages/` folder, no integrations. `packages/site/tsconfig.json` extends `astro/tsconfigs/strict`.
4. `packages/site/src/styles/tokens.css`, in two parts with a header comment saying which is which:
   - First part: the shared declarations of decision 21, copied verbatim from the app's `:root`, its `@media (prefers-color-scheme: dark)`, `@media (min-resolution: 2dppx)` and `@media (prefers-reduced-motion: reduce)` blocks. Leave out any token the site doesn't use.
   - Second part, the site's own:
     - `--site-type-base: 18px`, `--site-type-ratio: 1.25`; the body, lead, h3, h2 and h1 sizes as `round()` steps of the ratio; a display size `clamp(2.75rem, 1.5rem + 5vw, 5.5rem)`; leadings; tracking (display `-0.03em`, h1 `-0.025em`, h2 `-0.02em`).
     - Space `--site-space-1` to `--site-space-9` (4, 8, 12, 16, 24, 32, 48, 72, 112 px).
     - `--site-measure: 66ch`, `--site-wide: 1160px`, `--site-gutter: clamp(20px, 5vw, 56px)`, `--site-break: 720px`.
     - The mark's geometry and colours from Read and measured, with `--mark-overlap-blend: light-dark(darken, lighten)`. If `light-dark()` doesn't take keywords there, use a `prefers-color-scheme` block.
     - The list bullet's size and gap.
5. `packages/site/src/styles/site.css`: element styles from tokens only. Body in `--ink` on `--ground`, links in `--accent` with an underline in `--accent-edge`, focus as `--focus-ring`, `color-scheme: light dark`.
6. `packages/site/src/components/`:
   - `Mark.astro`: an SVG with `viewBox="186 200 620 622"`, the halo, bullet and caret, sizes `header` and `hero` as token classes, `aria-label="Aleph"`.
   - `Bullet.astro`: the app's dot (radius 3 in 16); a `halo` prop adds the radius-8 disc at 30 %.
   - `Caret.astro`: a bar of `--caret-width` in `--caret-color`, breathing on the app's keyframes, copied, and blinking under reduced motion.
   - `BaseLayout.astro`: `lang="en-GB"`, title and description, the fonts' imports, `Nav`, `main`, `Footer`, and a skip link.
   - `Nav.astro`: pages in CMS order. The current page carries a caret, and the others a bullet with a halo.
   - `Footer.astro`: the code's link, the licence, the strings from `src/strings.ts`.
7. `packages/site/src/strings.ts`: the fixed strings ("Skip to content", "Numbers as of {date}.", "The code is on GitHub", "GPL-3.0"), written to the copy guide.
8. `packages/site/src/pages/specimen.astro`, with `noindex`: the type ramp, inks, accent, the mark at both sizes, bullets with and without the halo, the caret, a list, a link, in the order a designer reads a specimen. It stays as the visual reference.
9. Tests (vitest, `packages/site/test/`):
   - `tokens.test.ts`: each shared name's declaration in each copied block equals the app's, whitespace normalised. Every `var(--x)` used under `src/` is declared in `tokens.css`.
   - `literals.test.ts`: outside `tokens.css`, no colour literal (`#hex`, `rgb(`, `hsl(`, `oklch(`, named colours in style attributes), no length other than `0` and `1px` hairlines, and no duration. SVG `d` and `viewBox` attributes are exempt. A `@media` with a size uses `--site-break`'s value.
   - `glyphs.test.ts`: the site's bullet, halo, tag and search path data equal `BulletShape.tsx`'s, read as text.
10. E2E: `packages/site/playwright.config.ts` serves the built site (`pnpm build && pnpm preview --port 4329`, or `SITE_URL` when set) in Chromium and WebKit, one worker. `packages/site/e2e/site.spec.ts`, first tests:
    - `/specimen` loads.
    - No request leaves the site's origin (every `page.on('request')` URL checked).
    - Screenshots in light and dark (`colorScheme`) are saved under `test-results/` for review.
    - The mark's colours at the seven points of Read and measured are each within 0.03 (OKLab) of the measured values, read with `mainColour` and `colourDistance` from [`packages/desktop/e2e/ink.ts`](../../packages/desktop/e2e/ink.ts), imported by relative path.
11. Docs, in the same commit:
    - CLAUDE.md's Repository Structure gains `site/ ← the project's website (Astro); its words from the workspace's CMS node`.
    - [testing.md](../testing.md) gains "The site": its commands, and that its suite runs outside the guard.
    - [design-system.md](../design-system.md) gains "The website": its tokens file, the shared declarations held by `tokens.test.ts`, and the marks' meanings (decision 23).
12. Check: `pnpm --filter @aleph/site test` passes; `pnpm --filter @aleph/site typecheck` reports 0 errors; `pnpm --filter @aleph/site build` succeeds; `pnpm --filter @aleph/site test:e2e` passes in both browsers. The session shows Miguel the specimen's two screenshots. The commit message names rule §10's exception (decision 22).

### Part 2: the CMS reader and the facts (opus, medium)

Why: the only path by which workspace text leaves the Mac. A wrong rule publishes private words, so the executor stays at the planner's tier. Tests verify it well.

1. `packages/site/src/lib/cms-types.ts`:

```ts
import type { Emphasis } from '@aleph/shared'
export type Piece =
  | { kind: 'text'; text: string; em: Emphasis[] }
  | { kind: 'code'; text: string; em: Emphasis[] }
  | { kind: 'link'; to: string; label: string; internal: boolean; em: Emphasis[] }
export type Block =
  | { kind: 'row'; pieces: Piece[]; note: string; children: Block[] }
  | { kind: 'image'; file: string; alt: string }
  | { kind: 'insert'; name: string; alt: string }
  | { kind: 'table'; header: Piece[][]; rows: Piece[][][]; note: string }
  | { kind: 'code'; language: string | null; text: string }
  | { kind: 'quote'; pieces: Piece[] }
export interface Section { title: string; slug: string; note: string; blocks: Block[] }
export interface Page { title: string; route: string; note: string; sections: Section[] }
export interface Cms { pages: Page[] }
```

2. `packages/site/scripts/read-workspace.ts`: lists the folder's `.org` files (skipping folders whose names start with `.`), keeps those `namedByLayout` names, reads them, and returns `parse(joinFolder(files).text, zone)`. The zone is `.aleph/settings.json`'s `timeZone`, or `UTC` when there is none. It writes nothing.
3. `packages/site/scripts/cms-export.ts`: the tree's rules of decisions 15 to 17, a pure function from the parsed blocks to `{ cms, images, warnings }`. Children are the blocks after a heading with a level one deeper, up to the next heading at its level or above. A section with no rows is kept with its heading. A page with no sections is kept with its title.
4. `packages/site/scripts/facts.ts`: the facts table's methods. Git runs in the repository's root (`git rev-parse --show-toplevel`). The backlog counts come from the blocks already parsed. The prompt counter reads the transcripts line by line, keeps only `type`, `isSidechain`, `isMeta`, the content's kinds, the text's first 40 characters for the markers, and the timestamp's day, then merges into `content/prompts.json` (`{ "days": { "2026-10-01": 4, … } }`, each day the larger count). A missing transcripts folder keeps the ledger as it is and prints a warning.
5. `packages/site/scripts/content.ts`: the command.
   - Arguments: `[--workspace <folder>] [--watch]`.
   - It writes `content/cms.json` (2-space JSON, keys in a fixed order, ending in a newline), `content/facts.json` with `asOf` (today, ISO) and `content/prompts.json`, and copies each image to `content/media/`, deleting media files the export no longer names.
   - It prints the pages with their routes and section counts, the rows, images and inserts, every warning, and the routes added or gone since the last `cms.json`.
   - It exits 1 when the CMS node isn't found, an image is missing or of another kind, or an insert's name isn't in the registry (`src/inserts/names.ts`, which Part 5 fills; empty until then, so every insert warns in this part).
   - `--watch` re-exports 500 ms after the folder last changed (`fs.watch`, recursive, read only).
6. Fixture: `packages/site/test/fixture-workspace/`, a synthetic workspace with the corpus's invented names:
   - `home.org`, `tags.org`, `library/2026-11.org` with a page node holding a CMS node;
   - two pages, the first with three sections;
   - a row with bold, italic, code, a web link, a link to another page's section, and a link to a node outside the CMS;
   - a tagged row filed in the Library with a link line under its section;
   - a `[[ref:…]]` row; a `#table` with a header and two rows; an `#insert` row; an image row and `assets/pic.png` (a 4 × 4 PNG);
   - a `#rascunho` section holding a sentence the test searches the output for;
   - a code block, a quote block, a search node, and a node placed under itself.
7. Tests:
   - `reader.test.ts`: the fixture's export equals an expected `Cms`. The draft's sentence and the outside node's title and id appear nowhere in the output. The search node, the placement and the loop each give the result decision 15 or 16 names.
   - `readonly.test.ts`: the fixture is copied to a temporary folder (removed after), its files made read-only, the export run, and every file's bytes compared before and after.
   - `slug.test.ts`: accents, punctuation, repeats.
   - `facts.test.ts`: a synthetic transcript with one record of each kind in the definition gives the expected count. The ledger keeps the larger count per day and leaves out days before the start.
8. Run it on the workspace: `pnpm --filter @aleph/site content`. Expected today: "CMS has no pages yet", `cms.json` is `{ "pages": [] }`, and `facts.json` holds at least the numbers in The facts. Commit the code and the three files.

### Part 3: the network inventory, the quiet check, the content policy (opus, medium)

Why: a security claim the site makes in Miguel's name. The executor stays at the planner's tier.

1. `packages/shared/src/network-inventory.ts`: `export const NETWORK_INVENTORY: readonly NetworkUse[]`. Each entry has `what`, `reaches`, `when`, `atFirst` (`'asks' | 'off' | 'on demand'`), in the copy guide's words, as the table in The network today, and `files`: the main-process files holding its calls. Exported from `@aleph/shared`'s index. Types first (rule 3).
2. `packages/desktop/electron/main/network-inventory.test.ts`: scans `electron/main/**/*.ts` (tests left out) for `net.fetch(`, `fetch(`, `.loadURL(`, `http.request(`, `https.request(`, `new WebSocket(` and `openExternal(`. It fails when a file holding one isn't in some entry's `files`, or an entry names a file that holds none. `index.ts`'s `loadURL` of the development server, and its file-scheme `net.fetch`, are listed with their reasons in the test. Check: `pnpm test:guarded electron/main/network-inventory.test.ts` passes.
3. The content policy: `electron.vite.config.ts`'s renderer gains a plugin with a `transformIndexHtml` hook that removes ` ws:` from `connect-src` when `mode === 'production'`. Check: `out/renderer/index.html` after `electron-vite build` holds no `ws:`, and `pnpm dev` still reloads.
4. `packages/desktop/e2e/network-quiet.spec.ts`, against a scratch build ([testing.md](../testing.md), E2E):
   - The app launches through `launchWith` on a fresh workspace with every setting at its default.
   - A poller runs `lsof -a -n -P -i -p <pids>` every 50 ms over the app's process tree (`app.process().pid` and its descendants by `pgrep -P`, refreshed each turn).
   - The scenario: type ten rows; Cmd+K and a search; a search node; open the Graph; open the Map and leave its question unanswered; paste a web address into a row; wait 10 s; quit.
   - Expected: the poller saw at least one loopback connection (the harness's own; this shows it sees connections) and no connection to any other address.
   - Run: `env -u ELECTRON_RUN_AS_NODE E2E_APP=<scratch>/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/network-quiet.spec.ts --workers=1`.
5. Miguel's own check (his note on the brief). He installs LuLu (free, from Objective-See) or uses Little Snitch if he owns it, in its "alert on new connection" mode, and uses Aleph for a day as he does. The session gives him the table above as what to expect and writes his findings into the backlog item. A connection the table doesn't name is a finding to file before the site states the claim.
6. Commit: shared and desktop together, with the test, the spec and the policy.

### Part 4: the page map and first drafts in the CMS (opus, medium)

Why: copy in Miguel's voice, held to the guide and to facts. Judgement, and he reviews it.

1. [voice-and-words.md](../voice-and-words.md) gains "## The website":
   - The voice holds, with the brief's: friendly, candid, no hype.
   - The maker's story is "I", and everything else says "Aleph" and "you".
   - Headings in sentence case; a number carries its "as of" date.
   - A link is named by where it goes; another tool is named by its own name and linked.
   - The glossary's words hold, and "competitor" is left out.
2. Draft the tree of The page map as `pnpm backlog` ops (`add`, with `as` names for nesting; `tags: ["insert"]` or `["table"]` where the map says), in a file in the scratchpad.
   - Each section gets 2 to 5 rows of first-draft text. Every claim about Aleph is checked against [spec.md](../spec.md) and the roadmap, and the network ones against the inventory.
   - Numbers are macros.
   - The table's cells come from each tool's own site, read that day, and a cell that can't be checked reads "Unclear". The table's note says "Checked on <date>. Something wrong? Open an issue." The header links Obsidian (obsidian.md), Logseq (logseq.com), Tana (tana.inc), Workflowy (workflowy.com) and Notion (notion.com).
   - The table's rows: where your notes live; a format you can open without the app; works offline; an outliner; one node in several places; tags that bring properties; searches that stay current; search by meaning on your computer; a graph; a phone app; working together; publishing; plugins; open source and licence; platforms; price; first released.
   - No name from the workspace appears in any row.
3. Read the Inbox and the CMS node first (`pnpm backlog show 01a1fe92 --depth 8`). If the CMS node holds rows, add only the pages it lacks and touch none of his.
4. `pnpm backlog apply <ops> --dry-run`, then `pnpm backlog apply <ops>`. Check: `pnpm backlog show 01a1fe92 --depth 8` prints eight pages. `pnpm --filter @aleph/site content` reports 8 pages, the inserts by name, and no error.
5. Commit the guide's section and the new `content/`. Tell Miguel the tree is in his workspace to rewrite, with the list of "Unclear" cells.

### Part 5: pages from the CMS (sonnet, high)

Why: a clear goal on a known stack, verified by its tests and the e2e.

1. `packages/site/src/pages/[...route].astro`: `getStaticPaths` from `content/cms.json`, one path per page (`/` for the first). An empty CMS builds an index page with the mark and the description from `strings.ts`.
2. `src/components/Section.astro` (anchored `h2`, the note as a lead), `Blocks.astro` (each `Block` kind; a row's children as nested `ul` with `Bullet`), `Inline.astro` (pieces with their emphasis; macros filled from `facts.json` by `src/lib/facts.ts`, which formats with `Intl.NumberFormat('en-GB')` and dates as "12 March 2026"), `Figure.astro` (`astro:assets`, decision 19), `Table.astro` (`table` with `th` scope on the header row and a caption from the note).
3. `src/inserts/names.ts` lists each insert of The page map. `src/inserts/index.ts` maps each name to a component. Until Part 6 each drawing is a `Placeholder.astro` frame naming it, in `--ink-faint` on `--surface-sunken`.
   - `NetworkTable.astro` renders `NETWORK_INVENTORY`.
   - `CommitsByMonth.astro` draws `facts.commitsByMonth` as SVG bars in `--accent`, with month labels and a text table for screen readers.
4. `public/favicon.svg` (the mark); `public/apple-touch-icon.png` (180 px, from the repository's `icon.png` with `sips -Z 180`); `src/pages/og.astro`, 1200 × 630, the mark and the description, `noindex`. `og.png` is made by a Playwright screenshot (`e2e/og.spec.ts`, run by hand) into `public/og.png`. The layout links them.
5. E2E grows in `site.spec.ts`:
   - Every route answers 200 with an `h1` equal to its title.
   - Every internal link and anchor resolves.
   - No request leaves the origin on any page.
   - axe reports no serious or critical violation on any page, in either scheme.
   - Under `reducedMotion: 'reduce'` the caret's animation is the blink.
   - Each list bullet's ink centre sits within 0.75 px of the centre of its line's capitals (`textInk`, `elementInk`), on a fixture row starting with capitals.
6. `test/inline.test.ts`: pieces to HTML for each emphasis, code, both link kinds, a known macro and an unknown one (throws).
7. Check: every test passes in both browsers; `pnpm --filter @aleph/site build` builds 8 pages, plus `/specimen` and `/og`. The session shows Miguel screenshots of every page in both schemes and tells him the address `pnpm --filter @aleph/site dev` serves (`http://localhost:4321/aleph/`), with the export's `--watch` beside it, so his edits in Aleph show on the page within a second.

### Part 6: the drawings (opus, high)

Why: design judgement and pixel alignment, hard to verify by a test alone.

1. Under `src/inserts/drawings/`:
   - **Outline window:** an `AppWindow` with window lights, a sidebar (Home, Calendar, Library, Tags) and a page of rows, one collapsed with its halo, one tagged. Demo: Tab indents a row, which travels on the row spring.
   - **The file:** the same page as Org text in a plain editor frame beside the window.
   - **Clones:** one node in two places. Demo: text typed in one place appears in the other, a character a step at 120 ms; typing is still (rule 1).
   - **Tags and properties:** a row with a tag chip and its properties under it.
   - **Search node:** a search row with its results under it.
   - **Graph:** nodes and links in SVG, placed by a seeded force layout computed at build time.
   - **Phone:** an iPhone frame with today's day and a capture.

   Example content uses the corpus's style of invented names and books in the public domain.
2. Each drawing: `role="img"` with the insert's note as its label, the motion of decision 27, and a Play button for those with a demo (`aria-pressed` while it plays).
3. E2E: each drawing's bullets, chips and caret sit within 0.75 px of their row's text centre (the ink rule), in both schemes. Each demo plays and ends in its final state. Under reduced motion it reaches that state with no transform. Frames are sampled during a demo and saved for review.
4. `names.ts` drops the placeholders. Check as Part 5, and the session shows Miguel each drawing in both schemes, and a recording of each demo (frames joined with ffmpeg in the scratchpad).

### Part 7: the repository's public face, and the privacy guard (sonnet, medium)

Why: known files with set content, verified by reading them and by the scan.

1. Root `README.md`:
   - What Aleph is (one paragraph) and its state (phase 1 of 5, testers by invitation, the site's address).
   - Building it on a Mac: Node 22.23 or later, pnpm, `pnpm install`, then `pnpm package` in `packages/desktop`. The app lands in `packages/desktop/release/mac-arm64/`, unsigned, so macOS asks before it opens; the README says how to open it.
   - The repository's map (packages, `docs/` and what each holds, CLAUDE.md as the brief Claude works from).
   - The licence with "Copyright (C) 2026 Miguel Tavares".
   - Check: a clone in the scratchpad builds with exactly these steps. Packaging there writes to the clone's own folder, never to `packages/desktop/release/` in the repository.
2. `CONTRIBUTING.md`: how to build and run the tests (per [testing.md](../testing.md)); that a change lands with its tests; that issues come first for anything large; the two-sentence conduct note; contributions under the repository's licence (decision 37).
3. `SECURITY.md`: report privately through GitHub's form; what Aleph sends (link to the site's page).
4. `.github/ISSUE_TEMPLATE/bug.yml` (what happened, what you expected, steps, Aleph's version from Settings › About, the system and its version, whether the workspace sits in a synced folder), `idea.yml`, `config.yml` (blank issues off; a link to the place question 5 picks, once answered). `.github/pull_request_template.md` (what, why, tests).
5. `packages/desktop/scripts/private-scan.ts`, `pnpm private-scan`:
   - It reads the workspace like `backlog.ts`, read only.
   - It collects the names of nodes carrying the tags in its `--tags` list (default: the person, client, company, colleague, stakeholder, family and author tags of Read and measured), 4 characters or longer.
   - It lists each match in `git ls-files`' text files as `file:line`, the name and the line, on stdout, and exits 1 on any match. It writes nothing.
   - With `--history` it scans every version, as the measurement did, and prints counts by name.
6. The names list for Miguel. Run `pnpm private-scan` and give him the matches in chat (never in a file in the repository): name, how many places, the files. He marks which may stay (public figures, the corpus's own names). Stop here until he has. *His answer, 2026-11-21: no review; every match is replaced, and he looks at how it works out.*
7. Redact the working tree: each name he marked to go is replaced everywhere in tracked files by an invented name from a list in the scratchpad (`real==>invented`, one a line, kept in the scratchpad for Part 8). Same length where a test reads lengths. Then:
   - `pnpm test:guarded` on every changed unit test file;
   - the changed e2e specs against a scratch build;
   - `pnpm private-scan`, expected to exit 0.
8. CLAUDE.md gains the rule in For CLAUDE.md, below. Since 2026-12-02 (`docs/plans/backlog-in-issues.md`) public issues are filed as items of `macedotavares/aleph-backlog` that link to them (`docs/backlog.md`, Filing); nothing is read into the Inbox. The backlog skill's filing gains that, committed in `~/.claude` with its reason.
9. Commit (a few commits: the files; the redaction; CLAUDE.md).

### Part 8: the history, and the public repository (opus, high)

Why: one shot, every commit id changes, and the old objects must never become public. High blast radius.

Preconditions, each checked, each a stop if it fails:

- Questions 1, 2, 4 and 6 are answered.
- Part 7 is merged.
- `git worktree list` shows only the main checkout.
- Every branch other than `main` is merged or Miguel has said to drop it.
- `git status` is clean, and `main` equals `origin/main` after a push he approved.
- No other session runs.

Steps (for answer A to question 1; answer B is at the end):

1. `brew install git-filter-repo gitleaks`: tools on the Mac, outside the repository.
2. `git clone --mirror` the repository into the scratchpad. Run `gitleaks git <mirror> --report-path <scratch>/gitleaks.json` (or `gitleaks detect --source <mirror> --log-opts=--all` on an older gitleaks). Expected: no finding beyond the Supabase placeholder names. Any other finding is a stop.
3. In the mirror run `git filter-repo --replace-text <scratch>/names.txt --replace-text-file <scratch>/paths.txt --mailmap <scratch>/mailmap.txt`. (If this version takes one `--replace-text`, join the two lists into one file.)
   - `names.txt` is Part 7's list.
   - `paths.txt` holds `/Users/migueltavares==>~`.
   - `mailmap.txt` maps the work and personal addresses to the one question 2 picked, with the name "Miguel Tavares".
   - filter-repo rewrites commit-message references and tags itself, and writes `filter-repo/commit-map`.
4. Checks on the mirror:
   - `git rev-list --count main` is unchanged.
   - `main`'s tree id equals the pre-rewrite `main`'s tree id: Part 7 already redacted it, and the email lives outside trees.
   - `pnpm private-scan --history` against the mirror finds nothing.
   - `git log --all --format='%ae%n%ce' | sort -u` lists only the chosen address and Claude's.
5. On GitHub:
   - `gh repo rename aleph-archive -R macedotavares/aleph` keeps the old repository private.
   - `gh repo create macedotavares/aleph --private --description "A tool for thought"`.
   - Push the mirror's branches and tags (`git push --mirror`) after Miguel's go-ahead.

   A new repository holds none of the old objects, so no old commit can be fetched by its id once it is public.
6. The main checkout: `git remote set-url origin` to the new repository, `git fetch origin --tags --force`, `git reset --hard origin/main`. This happens only with a clean tree and no worktree, checked again first. Untracked files at the root stay as they are. Old local branches are deleted.
7. References:
   - A scratch script maps every old short id (7 to 12 characters) in tracked docs to the new one of the same length, from `commit-map`. Commit "docs: commit references follow the public history".
   - A second script builds `pnpm backlog` ops: for each `Commit` value node in the workspace's Done, an op `text` with the new short id. Run `--dry-run`, then apply. Expected: 325 or more changed. Check: `pnpm backlog show done --depth 3` shows new ids, and `git cat-file -e <id>^{commit}` holds for a sample of 20. Since 2026-12-02 the open items live in `macedotavares/aleph-backlog`, so the same script also rewrites the short ids in the bodies and comments of its issues (`gh api -X PATCH` on `issues/<n>` and on `issues/comments/<id>`).
8. Report to Miguel: commits kept, names replaced, references moved. The repository stays private until Part 9.

If question 1 is answered B: skip steps 2 to 4 and 7. Make one commit of today's redacted tree with the chosen address in a new repository and push it. The old repository stays private as `aleph-archive`.

### Part 9: hosting, the address, launch (sonnet, medium)

Why: configuration with clear checks.

1. `.github/workflows/site.yml`:
   - Triggers: `push` to `main` with `paths: ['packages/site/**', 'packages/shared/**']`, and `workflow_dispatch`.
   - Permissions: `contents: read`, `pages: write`, `id-token: write`.
   - Steps: checkout; `pnpm/action-setup@v4`; `actions/setup-node@v4` with Node 24; `pnpm install --frozen-lockfile --filter @aleph/site...`; `pnpm --filter @aleph/site build`; `actions/upload-pages-artifact@v3` with `packages/site/dist`; `actions/deploy-pages@v4`.
   - No tests. A header comment, in the voice of `ports.yml`'s, says what it does.
2. The address, per question 3.
   - With a domain: `site.config.ts`'s `SITE_URL` becomes it and `BASE_PATH` `''`. `packages/site/public/CNAME` holds it. Miguel adds at his registrar the four `A` records (185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153), the four `AAAA` records (2606:50c0:8000::153 to 8003::153) and `www` as a `CNAME` to `macedotavares.github.io`; the session gives him the exact list.
   - Without one, the values stay as Part 1 set them.
3. Launch, in this order, each after Miguel's word:
   - He says every page is reviewed.
   - `gh repo edit macedotavares/aleph --visibility public --accept-visibility-change-consequences`.
   - `gh api -X POST repos/macedotavares/aleph/pages -f build_type=workflow`.
   - `gh api -X PUT repos/macedotavares/aleph/private-vulnerability-reporting`.
   - Discussions on, if question 5 picks them (`gh repo edit --enable-discussions`).
   - `gh repo edit --homepage <address>`.
   - The push that deploys.
4. Check: the workflow's run succeeds. `SITE_URL=<address> pnpm --filter @aleph/site test:e2e` passes against the live site. `curl -sI` on each route answers 200 over HTTPS. Once the certificate is issued, enforce HTTPS: `gh api -X PUT repos/macedotavares/aleph/pages -F https_enforced=true`.
5. Tick the backlog item with its `Status:` row and the commit in `Commit`, per the skill.

## Verification

Tests written with the change, by part:

| Part | Tests | Expected |
|---|---|---|
| 1 | `test/tokens.test.ts`, `test/literals.test.ts`, `test/glyphs.test.ts`; `e2e/site.spec.ts` (specimen, no outside requests, mark colours, screenshots) | all pass; colours within 0.03 |
| 2 | `test/reader.test.ts`, `test/readonly.test.ts`, `test/slug.test.ts`, `test/facts.test.ts` | all pass; the draft sentence and the outside node absent; the fixture's bytes unchanged |
| 3 | `electron/main/network-inventory.test.ts`; `e2e/network-quiet.spec.ts` | pass; no non-loopback connection; at least one loopback seen |
| 4 | the export over the seeded tree | 8 pages, no error |
| 5 | `test/inline.test.ts`; `e2e/site.spec.ts` grown (routes, links, axe, reduced motion, ink alignment) | all pass in Chromium and WebKit |
| 6 | drawings' alignment and demos in `e2e/site.spec.ts` | every mark within 0.75 px; demos end in their final state |
| 7 | `pnpm private-scan`; the README's build in a scratch clone | exit 0; the app builds |
| 8 | the mirror's checks (count, tree id, scan, addresses); backlog sample | as listed |
| 9 | e2e against the live site | all pass |

Commands, run the project's way ([testing.md](../testing.md)):

- Site units: `pnpm --filter @aleph/site test`, seconds. Expected: all pass.
- Site types: `pnpm --filter @aleph/site typecheck`. Expected: 0 errors.
- Site build: `pnpm --filter @aleph/site build`, about 2 s plus images. Expected: success, the pages listed.
- Site e2e: `pnpm --filter @aleph/site test:e2e`, under a minute. Expected: all pass in both browsers.
- Desktop units touched: `pnpm test:guarded electron/main/network-inventory.test.ts` in `packages/desktop`, plus any unit file Part 7's redaction changes. Expected: pass.
- Desktop e2e touched: against a scratch build with `E2E_APP` and `env -u ELECTRON_RUN_AS_NODE`, `--workers=1`, the specs Parts 3 and 7 touch. A scratch build takes about a minute, and a spec 5 to 30 s. Expected: pass.
- The desktop's full unit suite runs once, at the end of Part 7, after asking Miguel (`pnpm test:guarded --full`, 25 to 40 s). Expected: pass.
- `pnpm private-scan` before every push from Part 7 on. Expected: exit 0.

## Risks and stop conditions

Stop and report when:

- **A test of Part 2's privacy fails, or the export's output holds text from outside the CMS**, a workspace id, or a `#rascunho` node. Nothing is committed.
- **The export would write anywhere outside `packages/site/content/`**, or `readonly.test.ts` sees a byte change.
- **The CMS node holds Miguel's rows when Part 4 starts.** Add only what's missing; if the tree's shape differs from the map, report and ask.
- **`network-quiet.spec.ts` sees a connection to a non-loopback address**, or Miguel's monitor shows one the inventory doesn't name. The site states no network claim until it is understood and filed.
- **Astro 7's APIs differ from what this plan uses** (`getStaticPaths`, `astro:assets`, `import.meta.glob`, `astro check`). Report the difference; don't switch tools.
- **`light-dark()` or CSS's SVG geometry properties fail in WebKit's e2e.** Report with the screenshot.
- **Any preconditions of Part 8 don't hold**, gitleaks finds anything beyond the placeholders, the rewritten `main`'s tree id differs, or the history scan finds a name. Nothing is pushed.
- **A push of any kind without Miguel's word**, including the deploy and the visibility change.
- **Question 6 is unanswered or uncertain.** The code doesn't go public.
- Other risks, carried and named:
  - Claude Code's transcripts before 1 October are gone, so the site's prompt count starts there.
  - The repository grows by Astro's packages in its lockfile.
  - Insert and table rows also show in the Library.
  - How far copyright covers code written by an AI under a person's direction is unsettled in law. The GPL's protection of the code depends on it. This plan can't settle it; Miguel may want advice before launch.
  - The work's employer relationship (question 6).

## Open questions

Each written for Miguel to decide. The plan's numbers have their scale beside them. Parts 1 to 7 start without these answers.

### 1. The code's past, as it goes public

**What's decided, and why now.** The code's history, all 2,011 versions since 12 March, goes public with the code. Once public, anyone can copy any of it, for good.

**What's there today.** No passwords or keys: all 14,607 file versions were checked. The history holds two other things:

- Names of people from your workspace: 48 names in 139 of today's files, more in older versions. Some are public figures. Many are colleagues, family and clients, quoted by plans as examples and reused in tests.
- Your work email on 1,937 of the 2,011 commits.

**A case.** A plan from October quotes one of your nodes by a colleague's full name. Anyone could find it with one search on GitHub.

| | A. Clean the past and keep it | B. Start fresh |
|---|---|---|
| What visitors see | 2,011 commits with their dates: the timeline your brief asks the site to show, checkable by anyone | one first commit holding today's code |
| What you do | review the list of names once, in chat | the same review |
| Work | about one session | about half a session |
| What can break | every commit's id changes; 325 `Commit` values in the backlog and 186 references in the docs move by script, checked by sample | the docs' 186 references point at commits nobody outside can see |
| Later | one history for everyone | the past lives in a private archive beside the public repository |

Either way, the names are replaced with invented ones first, and the current GitHub repository stays private as an archive. A fresh public one starts, so no old version can be fetched by its id.

**Recommendation: A.** Your brief wants the site to show this wasn't a one-shot app, and a history anyone can read shows it.

**Your answer, 2026-11-21: A, clean the past and keep it.** The website's build starts after the items you answered the same day, and the plan is approved.

### 2. The email the public commits show

**What's decided, and why now.** Every commit shows an email address, and the public history will show it to anyone who copies the code.

| | Your personal address | GitHub's private address (`<number>+macedotavares@users.noreply.github.com`) |
|---|---|---|
| Others see | your address in every commit | an address that forwards nothing |
| Credit | commits link to your profile | the same |
| Cost | addresses in public code get collected for spam | none: set once, here and in future commits |

**A case.** Someone clones the code and runs one command that lists every author's address.

**Recommendation: GitHub's private address.** It gives the same credit with nothing to collect.

**Your answer, 2026-11-21: GitHub's private address.**

### 3. The site's address

**What's decided, and why now.** Where the site lives. Links people share from launch day keep working only if the address never changes.

| | Your own domain | GitHub's free address |
|---|---|---|
| Looks like | aleph-something.org, a name you pick | macedotavares.github.io/aleph |
| Cost a year | about €12 (.org), €15 (.app), €50 (.io) | €0 |
| Your part | buy it (it needs your card) and add the records the session gives you, about 10 minutes | none |
| Later | moves with you to any host | moving later breaks every shared link |

**A case.** A tester posts the link in a forum in December. In March you buy a domain, and the December link breaks.

**Recommendation: your own domain, bought before launch.** Cloudflare Registrar and Porkbun sell at cost. The name is yours to choose. Tell the session the name, and it checks availability before you buy.

**Your answer, 2026-11-21: your own domain, bought before launch.** You name it; the session checks it's free before you buy.

### 4. The licence of the instance server

**What's decided, and why now.** The licence of `packages/api`, the server that publishes and federates in phases 3 to 5. Today everything is GPL-3.0. Changing it later needs every contributor's agreement. Today you are the only author.

**What changes.** The GPL asks for changes to be shared when someone hands the program to others. A server isn't handed over: people use it over the network. So under the GPL, someone can run a changed Aleph server for the Federation and keep their changes. The AGPL-3.0 adds one rule: whoever runs a changed server offers its code to the people using it.

**A case.** In phase 5 a company runs a popular Aleph instance with faster search. Under the GPL they owe nothing. Under the AGPL, their users can ask for that code, and it comes back to everyone.

| | Keep GPL-3.0 | AGPL-3.0 for `packages/api` |
|---|---|---|
| For the Federation | changes to servers can stay private | changes to servers come back |
| For contributors | no friction | some companies forbid AGPL code, so fewer may help with the server |
| The desktop and the phone | GPL-3.0 | GPL-3.0, unchanged |
| Work | none | one licence file and one line, minutes |

**Recommendation: AGPL-3.0 for `packages/api` only, now.** The Federation is a network of servers, the case the AGPL exists for, and today you can change it alone.

**Your answer, 2026-11-21: AGPL-3.0 for `packages/api`, now.**

### 5. Where people talk

**What's decided, and why now.** The "Get involved" page names one place, and your brief left it open. People will arrive from launch day.

| | GitHub Discussions | Discourse | Discord |
|---|---|---|---|
| For visitors | the same account as the code and the issues | a forum, its own account | chat, its own app |
| Finding old answers | searchable | searchable | hard |
| Cost | €0 | about $20 a month hosted, or a server to keep | €0 |
| Your time | a tab you already have | a place to run | a stream to watch |

**A case.** A tester asks how clones work. In Discussions the answer stays findable for the next person. In Discord it scrolls away within a day.

**Recommendation: GitHub Discussions at launch.** Move to Discourse if it outgrows them. Discord can stay unofficial, with no promise of answers, as your brief says.

**Your answer, 2026-11-21: GitHub Discussions at launch.**

### 6. Your work account (a confirmation)

1,937 commits carry your work email, and the repository lived on your work account until 20 November. Some employment contracts give the employer rights over work made with its accounts or in its hours. Only you can check yours. The code goes public once you confirm nothing stands in the way.

**Your answer, 2026-11-21:** "maybe it does. in any case, i'd rather not have my work email associated with commits", nor anything of your employer. So: no commit keeps the work address (the mailmap maps it to GitHub's private address); your employer's name joins Part 7's names list, in today's files and in the history; and the public repository starts fresh on GitHub, so the old pull requests from the work account stay in the private archive. Taking the name and the address out changes what people see. Who owns the work is the contract's question, so the code goes public only after you have checked it (an intellectual-property or inventions clause), and Parts 1 to 7 go ahead in private meanwhile.

**Your answer, later on 2026-11-21:** your contract doesn't stop you working on personal projects on your Mac, and says nothing about what they can be. Your one concern is your work address associated with the project: none of it may stay. So nothing stands in the way of going public once Part 7 and Part 8 have run, and Part 8's checks hold the work address and your employer's name absent from every commit, file and message.

### 7. The name (open, 2026-11-21)

Every domain with "Aleph" in it is taken or crowded, and you are weighing "Alef", with alef.network free. Still to decide, before Part 1 (the package's name, the mark's wording, the repository's name) and before the code goes public, after which a rename breaks links and search.

**Your answer, later on 2026-11-21:** the build starts now, before the name is settled, and adjusts later if needed. So the product's name lives in one place, `SITE_NAME` in `site.config.ts`, which the mark's label, the titles and the fixed strings read; the package keeps `@aleph/site` as a code name; and `SITE_URL` stays GitHub's address until a domain is bought.

## For CLAUDE.md

Part 7 adds, after "Writing the workspace from outside":

> **The repository is public** (since <date>, `docs/plans/website.md`). What's committed can be read by anyone, and so can its history. No name of a person, client or company from the workspace enters it: plans, tests and docs use the corpus's invented names, and a scenario from the workspace is described by its counts and shape. `pnpm private-scan` in `packages/desktop` lists any match, and it runs before every push. A decision brief in a session may use the workspace's own names; the plan it lands in doesn't.

Part 1 adds to Repository Structure: `site/ ← the project's website (Astro); its words from the workspace's CMS node, exported by `pnpm --filter @aleph/site content``.

