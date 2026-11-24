# Runs in the cloud

What Claude Code sessions in the cloud ran, newest first, so the Mac's session
can join their results to its own (`docs/testing.md`, In the cloud). A run
holds for its commit: after a merge or a change, run it again. Times here are
the cloud's and say nothing of the Mac's; counts and pass or fail carry over.

Each run: the date, the branch and commit, the machine, what ran, how long it
took, and every failure sorted three ways:

- **Any machine.** It fails on the Mac too: the test or the code is wrong.
  These are the run's findings.
- **The cloud's.** It fails for a reason only the container has (a timing on
  a slower machine, root, no model, Linux's key names or drawing). Nothing to
  change; the Mac's run covers it.
- **To check on the Mac.** Linux behaves otherwise and the cause isn't known.
  Run the spec on the Mac before changing anything for it.

## 2026-11-24, the first run

Branch `claude/laughing-faraday-ckuyyi`. The code under test is main's
b5cb7da: the branch's commits change specs, docs and the build script, not
the app. The machine: 4 cores of a 2.1 GHz Xeon, 16 GB, Linux, as root.

**For the Mac's session, in short:**

- Three failures on any machine, each a test left behind by a change:
  `take-away.test.ts` and `list_rows` (a13d682), the site's halo test and
  928e1ad, `adhoc-properties.spec.ts` and 38db98d's "node".
- Four e2e failures to run on the Mac (E2E, To check on the Mac).
- Two findings for a port to Linux or Windows, nothing to do for the Mac:
  the semantic kernel's relaxed SIMD sums wrongly on x86, and a binding of
  Ctrl alone never matches where Ctrl is the command key.
- Before the branch reaches main, on the Mac: a few specs that press Cmd
  (`at-key`, `undo-gestures`), and `welcome` and `workspace-vault`, which
  launch the app their own way; and after a `pnpm package`,
  `app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v6/` holding
  `darwin` alone, since the exclusions moved under `mac.files`.

**Checked on the Mac, 2026-11-24 evening** (main at a901e60e, a scratch build):

- The Mac's build packed the whole folder once the exclusions moved under
  `mac.files` (src, electron, e2e, audit and scripts: 1,407 files, 12.6 MB
  more in `app.asar`): a platform's list holding exclusions alone packs
  everything. a089be9a repeats the top-level list in `mac.files`; the bundle
  then holds main's files exactly, onnxruntime's `darwin` alone.
- Fixed: `take-away.test.ts` (94350314) and `adhoc-properties.spec.ts`
  (a901e60e). The site's halo test is open, with the site.
- Pass on the Mac: `at-key`, `undo-gestures`, `selection`, `rows-clipboard`,
  `mac-text-keys`, `custom-shortcuts`, `history`, `progressive-expand`
  (126 tests), then `welcome`, `workspace-vault`, `adhoc-properties` and the
  four below (36). The four are the cloud's.

### Unit tests and type checks

| Run | Took | Result |
|---|---|---|
| Desktop, `pnpm test:guarded --full`, Node 22 | 37 min, one worker | 3,144 passed, 51 failed, 18 skipped, of 3,213 |
| The 9 failing files again, Node 24 | | 113 passed, 11 failed |
| `@aleph/org` | 7 s | 264 passed |
| `@aleph/shared` | 9 s | 278 passed |
| `@aleph/api` | 1 s | 1 passed |
| `@aleph/embeddings` | | no test files (vitest exits 1 when it finds none) |
| `@aleph/site` | 9 s | 79 passed, 1 failed |
| `pnpm typecheck`, every package | 24 s for the desktop | clean |

40 of the desktop's 51 failures were Node 22's: it has no `Float16Array`,
which the semantic store uses (`indexer.test.ts`, `vector-store.test.ts`).
Under Node 24, the Node Electron 44 runs, they pass. The setup script says
so. The other 11:

**Any machine (2):**

- `services/take-away.test.ts`, "reads every table of the index it must":
  `list_rows`, added by a13d682 (2026-11-22), is in none of the test's three
  lists of tables (owned, kept from those, elsewhere).
- `packages/site`, `test/glyphs.test.ts`, "draws the halo as the app does":
  928e1ad made the app's halo a `<span>` with a conic gradient, and the test
  still reads an SVG circle from `BulletShape.tsx`. The site's halo follows
  the app's, or the test goes.

**The cloud's (9):**

- Timings on a slower machine, with the e2e suite running beside them:
  `services/value-labels.test.ts` (a step under 50 ms: 85 and 99 ms here),
  `services/place-pins.test.ts` and `src/lib/map/clusters.test.ts` (seeds 1
  to 3; walks past vitest's 5 s). A unit test that asserts milliseconds is
  the Mac's.
- Root: `workspace-trash.test.ts`, "replaces an unreadable file", and
  `open-workspace.test.ts`, "unreadable: the index stands". Both make a file
  unreadable with `chmod 000`, which root reads anyway.
- x86: `semantic/kernel.test.ts`, "the relaxed build", and two of
  `semantic/vector-store.test.ts` (the index's rows, a search ranked as a
  float search). The kernel's relaxed SIMD dot product is one the standard
  lets differ by processor, and on x86 it gives other sums (-63,314 for
  -7,762). On Apple silicon it's right. **For a port:** search by meaning on
  an Intel or AMD machine would rank wrongly until the kernel picks the
  standard build there.

### E2E

| Run | Took | Result |
|---|---|---|
| The whole suite at 09c2930, one runner, a second beside it for the last 81 files | 1 h 31 min | 869 passed, 117 failed, 13 skipped, of 999 |
| The 117 again at 5358305, the Graph's WebGL and History's git found | 41 min | 44 of them pass |
| **The result** | | **913 passed, 73 failed, 13 skipped** |

About 7 s a test on one runner. Three fixes went into the specs on the way,
none of which changes the Mac's run: the Cmd key as `ControlOrMeta`
(2a795b9), the window shown on Linux (09c2930: hidden, it painted no frame
and every screenshot timed out), and software WebGL on Linux with History's
git where a Linux build keeps it (5358305: without WebGL the Graph and the
Map never drew).

The 73, by why they fail. The Mac's own last full e2e run isn't recorded
here; its next one confirms the calls.

- **Any machine, 1.** 38db98d's copy says "on 1 task node", and
  `adhoc-properties.spec.ts` still expects "task block".
- **To check on the Mac, 4.** The cause isn't known: a tooltip in the Graph's
  corner 41 px out, a text drag past a line's start (`selection.spec.ts`,
  already flaky on the Mac: EA15b part 2d, one failure in four), the Graph's
  search field not taking focus from the keyboard, and the Trash's scroll.
- **The cloud's, 68.**
  - Linux's key names, 9: the app shows "Ctrl+Alt+Space" for "⌃⌥Space".
  - Keys the two systems read otherwise, 16: Cmd+arrows go to a line's ends
    on the Mac and by word on Linux; Option+arrows, Alt+Backspace, a
    character typed with Option, Ctrl's Emacs keys. Each of these specs
    presses such chords; not each failure was traced to its chord.
  - Ctrl+Tab, 3. **A finding for a port:** on Linux and Windows Ctrl is the
    command key, so `eventMatches` (`src/lib/keymap.ts`) never matches a
    binding of Ctrl alone, and Ctrl+Tab steps no tab there.
  - No model for search by meaning, 7: huggingface.co is refused.
  - macOS's own, 3: `chflags`, Location Services' settings, the global key of
    quick capture.
  - What the container can't fetch, 4: the Map's built-in world (3) and the
    spell checker's dictionaries.
  - Timings, 6: over their bounds on a slower machine drawing WebGL in
    software (the Graph's frames and levels, a theme's fade, the accent strip
    warmed in idle time, the emoji panel).
  - Drawing measured in pixels, 20: the virtual display draws at 1× where the
    Mac draws at 2×, with Linux's fonts and software WebGL (caret, ink,
    corners, halo, a row's layout).

**For the next cloud run:** a failure on the list below is known; one that
isn't is new, and is the run's to report.

#### Any machine

- adhoc-properties.spec.ts › is offered as Create property from …, and picking it binds (fixed, a901e60e: a later run that shows it reports it)

#### The cloud's: checked on the Mac, where they pass

- graph-drag.spec.ts › a tooltip over a node at the bottom-right corner stays inside the window
- selection.spec.ts › a text drag past its line's start stays the text's, and one into the next row sweeps rows
- text-fields.spec.ts › the corner holds when the keyboard focuses a control: the Graph's field and a title bar button
- trash-scroll.spec.ts › scrolling up the Trash moves only up, and reaches its top

#### The cloud's: Linux's key names

- command-palette.spec.ts › Cmd+K lists the actions with their keys, and runs one
- command-palette.spec.ts › every command with keys is in the palette: a level of the outline expands from it
- custom-shortcuts.spec.ts › new keys for Bold run it, the old ones do nothing, and a relaunch keeps them
- custom-shortcuts.spec.ts › keys another action had move, and it says so
- expansion-guard.spec.ts › a step past 1,000 rows asks, and Cmd+Opt+→ again takes it
- expansion-guard.spec.ts › Hoist into this row opens the caret's row as its page
- open-elsewhere.spec.ts › Shift inside the side pane opens the node in the main view, and the pane’s menu offers it with ⇧
- open-elsewhere.spec.ts › a result in Cmd+F opens to the side with Shift, in a new tab with Cmd, and the panel lists the keys
- quick-capture.spec.ts › the global key is held, and Settings › Shortcuts gives it others

#### The cloud's: keys the two systems read otherwise

- attachments.spec.ts › copying a chip keeps the link, and pasting it lands live
- attachments.spec.ts › Enter on a selected chip is the click, and a split between chips never duplicates
- attachments.spec.ts › two chips traverse left to right and back, and both dress while open
- attachments.spec.ts › a text selection lays its band over the chips and links it covers, and Cmd+A selects a pill
- cut-links.spec.ts › cutting text that holds a pill keeps the link, undoes, and pastes live
- mac-text-keys.spec.ts › ↓ at the end of a two-line row's first line goes to its second line, and ↑ from there leaves it
- mac-text-keys.spec.ts › Opt+↑/↓ go by paragraph, a row being one
- mac-text-keys.spec.ts › Ctrl keeps the Mac text keys: Ctrl+F moves the caret, Ctrl+K and Ctrl+Y cut and paste back
- pill-backspace.spec.ts › Delete from the start takes a leading space before the pill
- progressive-expand.spec.ts › Cmd+←/→ move the caret to the ends of the line and expand nothing
- readier-input.spec.ts › @ typed with Option on an empty day's + row opens the mention list in a new row
- selection-toolbar.spec.ts › a mouse selection brings the toolbar, its buttons style it, and highlight splits around a pill
- typing-survives-switch.spec.ts › a hoisted title typed and left by Cmd+1 keeps its text
- undo-gestures.spec.ts › a deleted word comes back
- undo-gestures.spec.ts › a value's text edited is put back
- value-children.spec.ts › Shift+Tab on a value in the Properties table rings and stays; ← at its start goes to the field's name

#### The cloud's, and a finding for a port: Ctrl+Tab

- tabs-and-windows.spec.ts › a row opens in a new tab; each tab keeps its view; Ctrl+Tab steps; × closes
- tabs-and-windows.spec.ts › a tab fades in as it comes, and the tabs after a closed one move up as it fades
- tabs-and-windows.spec.ts › a tab drags to a new place, and the drag is no click

#### The cloud's: no model for search by meaning

- connect-trail.spec.ts › a path by meaning beside what you wrote; once that is gone, Answer again shows the closest by meaning, marked
- connect-trail.spec.ts › Connect…’s picker finds Y by meaning, as Cmd+F does
- global-search.spec.ts › meaning finds a note that shares no word with the query
- related-blocks.spec.ts › a page lists what is near it in meaning and tied to it by nothing, and Copy Link copies a link
- related-blocks.spec.ts › a page filed in the Library lists a tagged item filed beside it, and leaves out the row beside it under Home
- search-meaning.spec.ts › a meaning clause finds the closest block, and the list completes as the index does
- semantic-index.spec.ts › indexes the workspace, finds by meaning, keeps up with an edit, and outlives a relaunch

#### The cloud's: macOS's own

- attachments.spec.ts › Clean up moves every file it can, counts again, and offers Finder for a file the system kept
- quick-capture.spec.ts › a draft lands at the end of today on Enter, and nothing of it before
- where-made.spec.ts › Settings says when the system can’t tell where you are, and where to allow it

#### The cloud's: what the container can't fetch

- map.spec.ts › the Map draws the built-in world, asks once, and reaches the web only after a yes
- map.spec.ts › the credit unfolds and folds, its words centred on its glass, in both themes
- map.spec.ts › with no network, an area never seen draws its coast cut from the built-in world, and the credit says Offline
- tag-wave.spec.ts › a word the spell checker marks takes the band as the words around it do

#### The cloud's: timings

- graph-frames.spec.ts › a zoom burst and hover hops on 300 nodes keep their frames in budget
- graph-levels.spec.ts › a large first layout shows its summary first, names its progress, and ends with every node placed and kept
- graph-levels.spec.ts › a switch flipped during the levels lays out every node it shows, and the layout ends
- settings-appearance.spec.ts › the first opening after launch paints at once: the accent strip is warmed in idle time
- theme-switch.spec.ts › a theme switch fades the whole window at once over slow, and the native theme follows under its cover
- workspace-settings.spec.ts › the emoji panel opens whole at the first click, with Recent, its tabs and the tone you picked

#### The cloud's: drawing measured in pixels

- block-notes.spec.ts › a row's note starts where its text starts, past a task's box
- bullet-halo.spec.ts › a folded row's halo is a seamless oklab gradient through its tags' colours
- button-ink.spec.ts › the small buttons stand on the centre of their neighbour, both themes
- caret-look.spec.ts › is drawn 2.5px and rounded in the accent, breathes, and holds still while you type
- caret-look.spec.ts › a pill draws the same caret
- caret-look.spec.ts › is 3px at 1×, and re-centres on its boundary when the density changes
- corners.spec.ts › a field, a button, a chip, a menu and the Cmd+F modal are squircles; a switch and a clear wash stay round
- drawn-caret.spec.ts › is as tall as the selection band, on a row, beside a pill, in code, a note, the title and a field
- graph-glass.spec.ts › the graph's panel is frosted from the first frame of each opening, in the dark theme
- inverse-relations.spec.ts › a field on two tags sets each one’s heading and switch apart, and the value lists them apart
- map.spec.ts › a name the map writes under a pin hides while the pin covers it, and shows once it has room
- pill-row-box.spec.ts › a one-line pill row's box sits centred on its bullet and on its text: a field's name, a row, a tagged row
- pill-row-box.spec.ts › with the caret beside a pill row, no ring: its text breathes, and right of it the caret stands after its tags
- row-layout.spec.ts › the caret stands as far from the first tag in an empty row as after text, emptied by typing too
- row-layout.spec.ts › the caret centres on its chip and its bullet in a tagged row, with text, empty, and a task
- side-pane-tabs.spec.ts › the × and the names sit on their marks, light
- side-pane-tabs.spec.ts › the × and the names sit on their marks, dark
- today-marker.spec.ts › today's marker stands centred on its date's line, on the page and on the Calendar's heading
- web-embeds.spec.ts › a web link's pill shows its site's icon once a preview has shown from its site, and none is read before
- workspace-settings.spec.ts › a name and an emoji set in Settings show in the switcher and the title, and outlive a relaunch
