# Plan: Port Aleph from Tauri to Electron

**Status**: proposed — not started. Decisions in §4 must be answered before Stage A1.
**Author**: planning pass, 2026-09-11.
**Supersedes**: `spec.md` §4 "Tech Stack" and §4.1 "Why Tauri" (both need rewriting; see §11).

---

## 1. The premise, assessed honestly

The ask is a full port to Electron with total feature parity, plus a
visual overhaul. Before planning it, the premise deserves a straight
answer, because part of it is right and part of it is not.

### 1.1 What the codebase confirms

There is a real, citable cluster of WKWebView-specific defects that
exist **only** because the app runs in Safari's engine. These are not
imagined and not generic browser friction:

| Workaround | Location | What WebKit does wrong |
|---|---|---|
| Right-click word-select suppression | `src/App.tsx:422-445` | WKWebView ignores `preventDefault` on mousedown; selection must be snapshotted and restored after the fact |
| `beforeinput` Enter safety net | `src/hooks/useBlockEditor.ts:611-623` | WebKit intermittently bypasses `keydown.preventDefault()` for Enter after IME, landing a literal `<br>` in content |
| `PillWidget` exists at all | `src/components/PillWidget.tsx:1-22` | WebKit snaps the native caret inside atomic inline elements; a whole non-contenteditable widget with a hand-drawn caret was built to escape it |
| `setDragImage` clone dance | `src/components/SearchClauseRow.tsx:113-130` | WKWebView resolves the drag image as a live reference, so styling the source row erases the floating preview |
| `opacity:0` instead of `visibility:hidden` | `src/styles/outliner.css:2805-2819` | `visibility:hidden` cancels an active drag in WKWebView |
| Marquee selection shield | `src/components/outliner/OutlinerShell.tsx:144-152` | WKWebView's selection algorithm needs a physical overlay to deny it an anchor |

Six workarounds, several of them structural rather than cosmetic. The
`PillWidget` one is the most expensive: an entire parallel rendering
path was designed around a WebKit caret behaviour. On Chromium most of
these collapse or disappear. That is a genuine, recurring tax, and it
is reasonable to stop paying it.

There is a second, larger argument the complaint does not make but
which is stronger than the bug list: **every reference implementation
of this product category runs on Chromium.** Logseq, Obsidian, Notion.
Every contenteditable article, every Stack Overflow answer, every
editor library's test suite assumes Chrome. Building a bespoke
outliner on the one engine nobody targets means every hard problem is
solved alone and from first principles. That is the real cost, and it
compounds.

### 1.2 What the port will *not* fix

This must be said plainly, because the expectation matters.

**A large share of the debugging pain is not Tauri's fault.** The
evidence is in the repo right now:

- `ACME.org.pre-schema-recover.bak` sitting in the repo root — a
  recovery artefact from an org round-trip failure.
- `docs/archive/fixes-and-improvements.md:224` — anchor blocks re-stamped with fresh
  `:CREATED:` on every launch, dirtying the source of truth with no
  user edit.
- `docs/archive/fixes-and-improvements.md:81` — orphan value blocks lose pill
  content across restart, because the org format cannot encode it.

None of these are WebKit bugs or Tauri bugs. They are bugs in the org
serialization logic, which is Aleph's hardest and most bespoke
subsystem. Rewriting it in TypeScript does not fix them. **A naive
port carries every one of them across**, and a sloppy port adds new
ones on top, in the layer that owns the user's actual data.

So the port's value is real but specific: it removes the WebKit tax,
aligns with the ecosystem, and collapses two languages into one. It
does not make the org layer correct. §6 is built around that.

**Second-system risk.** "Total feature parity" and "rebuild everything
to be visually impressive" are opposing forces when done at once. If
both land together, every bug becomes ambiguous — port regression, or
intended redesign change? There is no baseline to diff against. This
plan therefore splits them (§3.3), and that split is its single most
important structural recommendation.

### 1.3 What is genuinely gained

Beyond killing the six workarounds:

- **One language, one type system.** Today `Block`, `Placement`,
  `PropertyValue` and ~15 other shapes exist twice: as Rust structs in
  `commands/blocks.rs` and as TypeScript interfaces in
  `packages/shared`. They are hand-mirrored and free to drift. After
  the port, `packages/shared` is the single definition consumed by
  both processes. An entire class of bug stops being possible.
- **One debugger.** Breakpoints across the whole data path instead of
  `eprintln!` on one side and DevTools on the other.
- **Faster iteration.** No Rust compile in the edit loop.
- **The spec already wanted this.** `spec.md` §4.2 names uniorg — a
  JS/TS org parser — as the intended parser. The Rust org layer was
  always the awkward half.

### 1.4 What is lost

Report faithfully; these are real and permanent.

| | Tauri (today) | Electron (after) |
|---|---|---|
| App bundle | ~10-15 MB | ~150-200 MB |
| Idle memory | Lower (shared system WebView) | Higher (bundled Chromium) |
| Cold start | Fast shell | Slower shell |
| Security patching | Follows OS updates | Must ship Electron upgrades |

On cold start the practical difference is smaller than it looks: today's
startup is dominated by parsing the full org file and rebuilding SQLite,
not by shell init. On a 1,729-heading workspace that work dwarfs the
runtime's own startup cost either way.

The bundle size is the honest loss. For a local-first tool for thought
used daily, 150 MB on disk is a fair trade for the engine everyone
targets. But it is a real regression and the decision is the user's.

**Recommendation: proceed with the port.** The reasoning is the
ecosystem alignment and the single-language data path, not the bug
count. The bug count is what makes it urgent; the ecosystem is what
makes it correct.

---

## 2. What is actually being ported

### 2.1 The Rust side — replaced entirely

| Module | Lines | Rust tests | Nature of port |
|---|---:|---:|---|
| `org/mod.rs` | 3,234 | 48 | **Hard.** Bespoke parser + serializer, format contract v4, backward compat with v3/legacy formats |
| `commands/blocks.rs` | 3,434 | 20 | Mechanical. SQL is portable verbatim |
| `commands/placements.rs` | 1,827 | 0 | Mechanical, but untested today |
| `commands/search.rs` | 679 | 6 | Mechanical. Query AST → SQL translation |
| `commands/graph.rs` | 471 | 0 | Mechanical |
| `commands/trash.rs` | 308 | 4 | Mechanical |
| `commands/workspace.rs` | 131 | 0 | Rewrite against Electron APIs |
| `db/mod.rs` + `schema.rs` + `seed.rs` | 871 | 0 | Mechanical. 16 migrations, schema constants portable verbatim |
| `lib.rs` + `config.rs` + `error.rs` + `main.rs` | 329 | 0 | Rewrite as Electron main-process bootstrap |
| **Total** | **11,290** | **78** | |

### 2.2 The frontend — kept almost entirely

21,206 lines of TS/TSX and 3,686 lines of CSS across 40 components and
26 hooks. Tauri coupling is confined to **three files**:

| File | Lines | Coupling |
|---|---:|---|
| `src/lib/tauri.ts` | 482 | 77 exported wrappers: 75 `invoke()` calls + 2 window-control calls |
| `src/services/workspace-service.ts` | 45 | 2 dynamic imports of `@tauri-apps/plugin-dialog` |
| `src/App.tsx` | 626 | Calls `startWindowDrag` / `toggleWindowMaximize` from `lib/tauri.ts` |

Nothing else in the renderer imports `@tauri-apps/*`. Verified by
grep across all `.ts`/`.tsx`.

### 2.3 Why this is tractable — the seam already exists

This is the finding that makes the port a contained job rather than a
rewrite, and it is worth stating explicitly.

`CLAUDE.md` rule §1 ("components never touch data directly") has been
followed. Every data call in the app goes through the
`LocalDataService` interface — **70 methods**, one implementation
class, itself a thin passthrough to `lib/tauri.ts`. The 40 components
and 26 hooks program against the interface and have no idea a Rust
backend exists.

```
components / hooks  →  LocalDataService (70 methods)  →  lib/tauri.ts (77 fns)  →  Rust
                       ↑ unchanged by the port          ↑ the only thing that changes
```

The port replaces the right-hand side of that diagram. The interface
and everything left of it are untouched. **The architectural
discipline already in the codebase is what makes this affordable** —
that is worth noting, because it is the payoff for two rules that
looked like overhead when they were written.

---

## 3. Target architecture

### 3.1 Process layout

```
packages/
  desktop/
    electron/
      main/            ← Electron main process (Node)
        index.ts       ← app bootstrap, window, lifecycle
        workspace.ts   ← config, workspace resolution, org-file location
        db/            ← SQLite open, 16 migrations, seed
        services/      ← ported command logic (blocks, placements,
                          search, graph, trash) — business logic only
        ipc/           ← channel registration; routing only, no logic
      preload/
        index.ts       ← contextBridge surface, the ONLY renderer entry
    src/               ← renderer. Unchanged except lib/ipc.ts + 2 files
  org/                 ← NEW. Pure-TS org parser + serializer, no Node,
                          no Electron. Independently testable.
  shared/              ← unchanged. Now the SINGLE type definition,
                          consumed by main + preload + renderer
  api/                 ← unchanged (published graph, out of scope)
```

`packages/org` being a separate package with zero Electron/Node
dependencies is deliberate: it is the highest-risk code, so it must be
testable in isolation, in a plain vitest run, with no app around it.

### 3.2 How architectural rules survive

The existing rules map onto Electron cleanly. This is not a rewrite of
the architecture, only of its bottom layer.

| Rule | Tauri today | Electron after |
|---|---|---|
| §1 components never touch data | Components → `LocalDataService` → invoke | Identical. `LocalDataService` unchanged |
| §2 one responsibility per file | Tauri commands = routing, services = logic | `ipc/` = routing, `main/services/` = logic |
| §3 shared types first | Types duplicated Rust/TS | **Improved.** One definition in `packages/shared` |
| §6 migrations forward-only | 16 migrations in `db/schema.rs` | Ported verbatim, same version counter |
| §10 decorate don't duplicate | Renderer concern | Untouched by the port |

The org-file rules (source of truth, lazy `:ID:` drawers, no `:ID:`
"for safety") are format rules, not implementation rules. They carry
over unchanged and the differential harness in §6 enforces them
mechanically.

### 3.3 Sequencing: parity first, redesign second

**The recommendation.** Part A ports the app to Electron against a
**frozen UI** — zero intentional visual change, zero feature change.
Part B then does the visual overhaul on a stable Electron base.

Why this matters concretely: at the end of Part A the app can be
diffed against the Tauri build screen for screen, and the org file it
writes can be byte-compared against the org file Tauri writes. Both are
binary pass/fail. If the redesign is interleaved, neither check exists,
and the org layer — the part that touches real user data — loses its
only objective verification.

The cost of the split is one extra pass over some CSS files. The
benefit is that "did the port break something?" stays answerable.

Both parts are fully specified below. The split is about order, not
about deferring Part B.

---

## 4. Decisions required before Stage A1

**All answered as of 2026-09-11.** Full log in §12. They appear below in
the order they were resolved, so D8 sits next to D2 that produced it:
D1 driver, D2 parser, D8 licensing, D3 bug policy, D4 window chrome,
D5 icon font, D6 auto-update. D7, the parity-then-redesign split, is
§3.3.

### D1 — SQLite driver

| Option | For | Against |
|---|---|---|
| **`better-sqlite3`** *(recommended)* | Mature, universal in Electron, synchronous API maps 1:1 onto current rusqlite call style, FTS5 included | Native module; needs rebuild against Electron ABI via `@electron/rebuild` |
| `node:sqlite` | Zero dependencies, built into Electron's Node 24 | Still flagged **experimental**; API can change under us — the exact instability we are trying to leave |

Verified locally on Node 25: `node:sqlite` does support FTS5, WAL and
`json_extract`, so it is a viable fallback. But "experimental" is
disqualifying for the layer holding the user's data. Native rebuild is
one line of `electron-builder` config and is thoroughly trodden ground.

**Recommend: `better-sqlite3` 13.x.**

### D2 — Org parser: uniorg *(answered — with a verified refinement)*

> Resolved together with D8: the library is **uniorg**, and Aleph adopts
> GPL-3.0 deliberately as a consequence.

**Answered: rebuild on uniorg.** Before writing this into the plan the
choice was tested against real Aleph content, and the probe changed the
picture in three ways. All three are verified, not predicted.

**Finding 1 — uniorg parses Aleph's format correctly.** The original
recommendation against it was wrong on the read path. Probed against
real headings from `ACME.org`, `uniorg-parse` 3.2.2 produces:

```
headline level=2 raw="Bruno Dutra" tags=["person"]
property-drawer
  node-property key="ID"      value="76559332-4cd5-4477-8ab2-3b7088dfd25f"
  node-property key="company" value="[[id:c2000000-...][Acme Corp]]"
headline level=2 raw="[[id:87ef...][Bruno Dutra]]"
  link linkType="id" path="87ef6c69-b5fb-4cec-8875-ad3b1d94d36f"
    text "Bruno Dutra"
```

Custom drawer keys, heading tags, and id-links with labels all come
through cleanly. This is exactly the shape Aleph's loader wants, and it
replaces roughly 1,500–2,000 lines of hand-written tokenizing.

**Finding 2 — no JS stringifier can be trusted with the write path.**
`uniorg-stringify` does **not** round-trip byte-identically. On real
content:

```
in : "*** Bruno Dutra  :person:"
out: "*** Bruno Dutra :person:"
```

It normalizes Aleph's two-space gap before heading tags to one space.
That single difference would rewrite every tagged heading in the
workspace on the first save, and it surfaced in a 60-line sample —
over 4,098 lines there will be more.

**Finding 3 — the whole uniorg family is GPL-3.0-or-later.** See D8.
Answered: Aleph adopts GPL-3.0 deliberately and uses uniorg.

**Therefore, the implementation of this decision:**

| Path | Approach | Why |
|---|---|---|
| **Read** (org → SQLite) | **`uniorg-parse`** | Verified to handle Aleph's format; deletes the most tedious hand-written code |
| **Write** (SQLite → org) | **Hand-port the Rust serializer** | Byte-identity is non-negotiable; no stringifier preserves it |

This is not a hedge against the decision — nobody adopts uniorg for its
stringifier. It is what "rebuild on uniorg" means once the write path is
examined, and it has a large additional benefit: **the differential
oracle survives intact** (§6.1). The read path is verified by comparing
resulting database rows, which is implementation-independent, so the
parser can be a third-party library without weakening the check. The
write path stays byte-comparable because it is a faithful port.

The serializer is roughly 1,000 of the 3,234 Rust lines (`serialize`,
`write_block_mem`, `load_serialize_data`, `format_org_timestamp`,
`slugify_property_name`, `build_property_slug_index`,
`property_drawer_key`). The other ~2,200 lines of read path are where
the library earns its place.

### D8 — Licensing *(answered: GPL-3.0, twice)*

> **Re-affirmed 2026-09-11, after its original premise collapsed.** D8 first
> adopted GPL-3.0 because uniorg is GPL-3 and was to be the org read path.
> A1 then found uniorg unusable in production (four divergences from
> Aleph's scanner, two of them data-corrupting, and no source positions to
> guard them with), so it is now a **test-only** cross-check. A dev
> dependency is not distributed, so nothing forced the licence any more.
> Put back to the user as a live choice with the constraint removed, the
> answer was to **keep GPL-3.0 on the merits** — a deliberate decision
> about Aleph, no longer a consequence of a dependency. The original
> reasoning below still describes the obligations correctly.

Surfaced by the D2 probe, which found the whole uniorg family is
**GPL-3.0-or-later**. Aleph had no LICENSE file and `license = ""` in
`Cargo.toml`, so the position was undecided.

**Answered: Aleph adopts GPL-3.0, and uniorg is the parser.** Taken
deliberately with the consequences on the table, not stumbled into via a
dependency.

What this commits Aleph to:

- The app ships under GPL-3.0, with source available to anyone who
  receives a binary.
- Derivative works must also be GPL-3.0. A proprietary Aleph is closed
  off from here.
- Selling Aleph remains permitted. GPL restricts licensing terms, not
  commerce.
- **`packages/api` is unaffected as a hosted service.** GPL-3 is not
  AGPL-3, so running the instance server over a network is not
  distribution. The managed-sync revenue path in `spec.md` §4.3 stays
  open.
- Coherent with the openness posture already in `spec.md` §17: open
  block format, documented protocol, supported self-hosting.

**Consequent tasks, in A0:**

1. Add `LICENSE` at the repo root with the GPL-3.0 text.
2. Set `"license": "GPL-3.0-or-later"` in every `package.json`.
3. Add the standard header to `spec.md` §17 and `README` if one exists.
4. Note that `orga` (MIT) was the considered alternative, rejected in
   favour of a deliberate GPL-3 commitment. Recorded so the reasoning
   survives.

`orga` 4.7.1 was probed and also handles Aleph's format, so it remains
the fallback if the licensing position is ever revisited. Because the
read path sits behind Aleph's own interface in `packages/org`, swapping
parsers later is a contained change that the differential harness would
police.

### D3 — Fix org bugs during the port, or after?

Three known org-layer bugs are listed in §1.2.

**Recommend: port them faithfully, bugs included, then fix after
parity is signed off.** Fixing during the port destroys the
byte-comparison oracle. Each fix then lands as its own small PR with
the harness proving exactly what changed. The anchor `:CREATED:` churn
bug is the first candidate and should be queued immediately after A7.

### D4 — Window chrome *(answered: CSS drag regions on inert spacers only)*

Researched against Electron 44.3.0's actual type definitions, not from
memory. The finding reshaped the decision.

**There is no mechanism choice.** Electron has no programmatic
window-drag API. The only `startDrag` in the entire public surface is
`webContents.startDrag(item)`, which drags files *out of* the window.
There is no equivalent to Tauri's `startDragging()`. Window movement in
Electron is exclusively the CSS `-webkit-app-region` mechanism.

That is uncomfortable, because it is structurally the declarative
hit-testing model Aleph deliberately abandoned in Tauri, for reasons
written down at `App.tsx:21-25`. The same failure class exists in
Electron today: drag regions ignore all pointer events by design, and
there is an open bug where a region goes stale after a sibling layout
change.

**Answered: mark only the inert spacer divs draggable.** Specifically
`.main-traffic-gap`, `.main-titlebar-drag`, `.sidebar-titlebar` and
`.window-drag-strip` — elements that are empty by construction. The
button rows are never inside a drag region, so no `no-drag` exclusions
are needed at all.

The reasoning is the same instinct that drove the original Tauri
decision. The failure mode of marking the whole titlebar draggable is a
missed rectangular exclusion making a control silently dead. Marking
only empty spacers makes that structurally impossible. The cost is a few
pixels of grab area around button padding, and the two are
interchangeable in four CSS declarations if the smaller target feels
wrong.

Consequent changes, all in A5:

- `titleBarStyle: 'hidden'` (not `frame: false`, which hides the traffic
  lights, and not `customButtonsOnHover`, which is experimental).
- `trafficLightPosition: {x:24, y:32}`, expecting to re-tune. The
  coordinate semantics are not identical to Tauri's.
- Delete `startWindowDrag`, `toggleWindowMaximize`, `isInteractiveTarget`,
  `onTitlebarMouseDown` and `onTitlebarDoubleClick`. macOS handles
  double-click zoom natively on drag regions, and has since Electron 23.
- Pin the Electron floor above 42.1.0. Right-clicking a drag region on a
  frameless window crashed the main process on macOS 26 until then, and
  `.window-drag-strip` spans the full window width.

**Gotchas that will bite** (carried into A5's checklist):

- **The marquee shield stops shielding the titlebar.** Today the
  full-viewport shield sits above the chrome, so a titlebar click during
  an active marquee never reaches it. Drag regions are computed from a
  layout union the shield does not contribute to, so that click will
  start a window drag instead. Add
  `.outliner-marquee-shield { -webkit-app-region: no-drag }` to preserve
  current semantics.
- **The hidden sidebar may leave a phantom drag strip.** It is moved with
  a transform, and transform handling is exactly the open stale-region
  bug. Verify with `ELECTRON_DEBUG_DRAGGABLE_REGIONS=1` that no dead
  strip remains at the window's left edge when the sidebar is hidden.
- **Never put a `draggable="true"` element inside a drag region.** The
  region wins before JS, so `dragstart` never fires. The search clause
  rows are safe because they live in the content area, but this is a
  standing rule.
- **Full-screen mode ignores drag regions**, and also removes the traffic
  lights. The window insets and traffic-light clearance need a
  full-screen variant. This is a pre-existing gap worth closing during
  the port.

A hand-rolled drag over IPC was evaluated and rejected. It costs a
round-trip per frame against AppKit's compositor-driven drag, loses
window snapping, Spaces and drag-to-fullscreen, and breaks across
displays with different scale factors.

### D5 — Icon font *(answered: local subset with a drift test)*

`index.html` loads Material Symbols Rounded from Google's CDN, so every
icon breaks with no network in an offline-first tool. Worse than
assumed: icons are addressed by ligature, so a missing font renders the
**literal name**. The sidebar would read `library_books` in body text,
not show a tofu box.

Measured, not estimated:

| Artefact | Bytes |
|---|---:|
| Full variable woff2 | 5,373,444 |
| Google `icon_names=` subset | 27,420 |
| Local `pyftsubset` subset | 21,392 |

Established by the research:

- The app uses **exactly 24 distinct icons**, and every name is
  statically analysable. The only indirection is one section-icon map
  and two ternaries.
- **All four variable axes are genuinely used.** FILL flips 0 to 1 on the
  active sidebar icon, weight takes three values, optical size takes two.
  So the shipped font must stay variable.
- **Nothing animates the axes.** No transition on them, no JS writing
  them. So a glyph subset carries no interpolation risk.
- The font is **Apache-2.0**, one-way compatible with the GPL-3.0
  commitment in D8.

**Answered: commit the 21 KB variable subset, generated by a script,
guarded by a drift test.** A test asserts that a grep of the source for
icon names equals the shipped manifest, so adding an icon without
regenerating fails loudly instead of shipping a broken glyph.

**Gotchas:**

- **Subsetting naively does almost nothing.** Passing the icon names as
  `--text` yields 4,781,032 bytes, an 11% saving, because layout closure
  over the letters a to z pulls in 3,689 of the font's ligatures. The
  working recipe is explicit `--glyphs` **plus** `--no-layout-closure`,
  keeping the ligature layout features. This is the single most likely
  way to lose an afternoon here.
- **A missing glyph fails ugly, not invisibly** — hence the drift test
  mattering more than it would for a normal font.
- **Do not instantiate the axes away.** Five static instances total the
  same size as one variable subset, with far more CSS churn.
- **Use `font-display: block`**, or there is a visible flash of literal
  ligature words during load.
- **Ship the Apache-2.0 licence text separately.** Apache §4 requires
  attribution with the redistributed binary. Do not let it be swallowed
  by the repo-root GPL file.
- **Delete all three lines from `index.html`**, including both preconnect
  tags, not just the stylesheet link.

### D6 — Auto-update *(answered: defer entirely)*

**The gate is signing, not effort.** Squirrel.Mac, which drives
`electron-updater` on macOS, refuses to install an update unless the app
carries a valid code signature. There is no supported flag to disable
it. "Auto-update, unsigned" is not a degraded mode, it is a non-mode, so
enabling it means enrolling in the Apple Developer Program at 99 USD a
year before anything works.

The repo evidence is one-sided. No continuous integration of any kind,
no tags, no releases, no LICENSE, no README, a private remote, and a
single human author across 273 commits. There is no second user for an
updater to serve.

**Answered: defer entirely.** Record the reason, not just the verdict.

Two things to preserve so nothing is foreclosed:

- **Keep the default disk-image and zip bundle targets in A6.** The zip
  target is what generates the update metadata. Trimming to disk-image
  only breaks auto-update later with a non-obvious error.
- **Add a distribution item to `roadmap.md`** so this resurfaces when
  there is someone to distribute to.

**Worth knowing when it does resurface:**

- **Notify-only is the cheap first step.** A version check with an
  in-app banner and an external download link is the one update
  mechanism macOS signing does not gate, so it works unsigned.
- **An unsigned app is worse than the familiar dialog.** It carries an
  invalid ad-hoc signature, so macOS reports it as *damaged*, and since
  Sequoia the Control-click bypass is gone. Anyone handed an unsigned
  build needs written instructions or they will assume it is corrupt.
- **A private repo cannot be the update feed.** That mode needs a token
  on the end user's machine and is disowned by its own documentation.
  Auto-update would force a separate decision to make the repo public.
- **GPL-3 §6 multiplies with releases.** Every pushed version is a
  conveyance requiring a source offer. A public repo with a tag per
  release discharges it cleanly; private binaries require a written
  three-year offer instead.
- **The native SQLite module makes notarization harder.** Hardened
  runtime plus a native module means every binary in the bundle must be
  signed, and Electron needs specific entitlements. Budget the first run
  as debugging.
- **Apple enrolment is not instant.** Verification commonly takes days.
  This is the one part money cannot accelerate.

---

## 5. Part A — the port (parity, frozen UI)

One stage per PR, per `roadmap.md` conventions. Each stage lists its
own exit criterion.

### A0 — Scaffold and decision gate ✅ *(shipped 2026-09-11)*

- Answer §4 decisions; record them in this file's decisions log.
- Add `electron`, `electron-vite`, `electron-builder`, `better-sqlite3`
  to `packages/desktop`. Pin exact versions.
- `electron-vite` config: main / preload / renderer. Renderer config
  inherits today's Vite setup, dropping `envPrefix: TAURI_` and the
  `TAURI_DEBUG` branches.
- Bare window loading a placeholder. Rust untouched and still runnable.
- **Exit**: `pnpm electron:dev` opens a window. Tauri build still works.

**What shipped**: Electron 44.3.0, electron-vite 5.0.0,
electron-builder 26.15.3, better-sqlite3 13.0.3, all pinned exact.
`electron/main` + `electron/preload` + a placeholder renderer, building
to `out/`. Window already carries the D4 chrome (`titleBarStyle:
'hidden'`, traffic lights at 24/32) and the A4 security posture
(`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
A contextBridge ping round-trips main → preload → renderer, verified in
a running window. GPL-3.0 LICENSE added and `license` set in all four
`package.json` files (D8). Rust untouched; both suites still 78/78.

**Three findings worth carrying forward:**

1. **Electron 44 ships no postinstall hook.** The binary download is an
   explicit `install-electron` bin. A plain `pnpm install` gets the
   package but not the runtime, so a `postinstall` script was added to
   `packages/desktop`. Anyone hitting "Electron failed to install
   correctly" should run that.
2. **electron-vite 5.0.0 needs Vite 6+ types.** It imports Vite's
   `BuildEnvironmentOptions`, which Vite 5.4 does not export, so every
   `build.*` option in `electron.vite.config.ts` types as unknown. The
   config file is excluded from `tsconfig.node.json` as a result; the
   build itself still validates it. **Scheduled into A4**, which also
   has to move Vitest (2.x → 4.x) since it is pinned to Vite 5.
3. **`pnpm build` was already broken on `main` before this stage.**
   Three `tsc` errors in `src/services/history/history-store.test.ts`:
   `.at()` needs `lib: es2022`, and `tsconfig.json` sets `es2020`.
   Because `build` is `tsc && vite build`, and Tauri's
   `beforeBuildCommand` is `pnpm build`, **the Tauri production build
   has been failing too** — only `tauri dev` works, since it runs
   `vite` without `tsc`. Left unfixed: out of A0's scope and it is a
   one-line `lib` bump the user should choose to take. Queue it.

### A1 — `packages/org` (the hard one) ✅ *(shipped 2026-09-11)*

This is the stage that carries the data risk. It gets the most care and
is deliberately isolated. Per D2 the two directions are built
differently, so they are listed separately.

**A1.0 — spike ✅ (done 2026-09-11).** Confirmed `uniorg-parse` against
all four real workspace files (9,631 lines, 4,022 headings): headings,
levels, heading tags and drawer key/value pairs all recovered exactly,
with key case preserved. Script at `packages/org/scripts/spike-parse.mjs`.

It also fixed the division of labour, which the reader must follow:

| Concern | Owner |
|---|---|
| Heading levels, tags, drawer key/value pairs, links in content | `uniorg-parse` |
| `[[id:…][label]]` **inside a drawer value** | Aleph's own parse |

A drawer value is a raw string per the org spec, so links inside one are
never AST link nodes. The Rust reader already parses these itself. The
counts split exactly 572 in-drawer / 375 in-heading on `ACME.org`, which
is what made this unambiguous.

**The differential oracle is built** (`src-tauri/src/bin/org-oracle.rs`,
deleted with the rest of src-tauri at A7). It drives the Rust round-trip
and emits `serialized.org` for byte comparison plus `tables.json` for
structural comparison. `db` and `org` were made `pub` in `lib.rs` so a
binary can reach them; that is the only production-code change.

**First oracle run reproduced a known bug deterministically.** Round-tripping
`ACME.org` through Rust is byte-identical on **4,092 of 4,098 lines**. The
six differences are all `:CREATED:` on the six anchor blocks — Root,
Library, Calendar, Tags, Properties, Favorites. This is
`docs/archive/fixes-and-improvements.md:224`, now with a reproducible case.

*Root cause*: `load_into_sqlite` pre-creates the anchors with `now` to
satisfy foreign keys from property definitions, then the real insert uses
`ON CONFLICT(id) DO UPDATE SET …` whose update list **omits
`created_at`**. The pre-created timestamp therefore wins and the file's
parsed `:CREATED:` is discarded. Non-anchors never hit it, having no
pre-create. The fix is one line in the conflict clause.

*Not fixed now*, per D3. Fixing it in TypeScript but not Rust would make
the two outputs diverge and forfeit byte-identity; fixing both would mean
editing the implementation being ported from. So the harness **normalises
the six anchor `:CREATED:` lines** before comparing, and everything else
must be byte-identical. Queue the one-line fix immediately after A7.

**A1.0b — specification ✅ (done 2026-09-11).** The Rust module was read
exhaustively and specified in
[`plans/a1-org-spec/`](./a1-org-spec/README.md): 149 rules, 79 traps, and
all 48 tests with verbatim fixtures, across four documents. The port is
written against those, not against the Rust.

**This moved the package boundary.** `load_into_sqlite` turned out not to
be a pure parse: after the parsing passes it runs **eleven repair passes**
that mutate the database — trashing empty template ghosts, resurrecting
stubs for dangling links, backfilling Library placements, collapsing
duplicate placements — and calls out into `commands::blocks::sync_tag_template`.

So A1 splits along purity, mirroring the Rust rather than the file layout:

| Layer | Package | Stage |
|---|---|---|
| `parse(text) → OrgBlock[]` | `packages/org`, pure | **A1** |
| `serialize(data) → text` | `packages/org`, pure | **A1** |
| `OrgBlock[]` → SQLite rows | desktop main process | A2/A3 |
| the eleven repair passes | desktop main process | A2/A3 |

`packages/org` therefore stays free of Node, Electron and SQLite, which
is what makes the riskiest logic unit-testable in isolation. A1's own
acceptance test is byte-identical serialization plus the pure-function
tests; the row-level database comparison moves to A3.

**A1.1 — `parse` ✅ (done 2026-09-11).** Hand-ported line scanner, not
uniorg. See the D2 note: uniorg is correct on the real corpus but
diverges on four constructs and offers no source positions to guard them,
so a raw line scan is needed regardless. uniorg is retained as a
test-only cross-check and agrees with the scanner across all 9,631
corpus lines.

**A1.2 — `serialize` ✅ (done 2026-09-11).** Byte-identical to the Rust
writer on all four real files — 384,416 bytes of serialized org.

The oracle dumps the exact `SerializeData` struct the Rust writer
consumed, so both writers run on identical input and the SQLite query
layer (A3) is out of the comparison. The harness was confirmed
non-vacuous by injecting one character into a fixture, which it reports
precisely. Only the six anchor `:CREATED:` lines are masked, for the
reason in A1.0.

**A1.3 — tests 🟡 (58 of the pure ones done).** Every pure-function test
from the Rust is ported with its fixture verbatim, plus guards for the
JavaScript-specific traps. The remainder are SQLite round-trip tests,
which belong with the database fold in A3. Names are already
enumerated (`round_trip_org_timestamp`,
`plain_block_gets_no_property_drawer`,
`linked_block_keeps_id_so_inline_link_resolves`, `roundtrip_is_idempotent`,
`legacy_space_joined_refs_still_parse`, …).

**A1.4 — differential harness (§6.1).** Not optional, not a follow-up.
Run it over the real local corpus: `ACME.org` (4,098 lines, 1,729
headings), `workspace.org` (535 lines, 190 headings), and the two `.bak`
files.

The rules with no room for interpretation, restated from `CLAUDE.md`
because this is where they are enforced: property drawers are written
**only** when the block is an anchor, is link-referenced, has supertags,
or has non-empty property values. Never add `:ID:` "for safety".

**Exit**: 48/48 ported tests green; database comparison clean on the read
path; byte-identical serializer output across the full local corpus.

**A1.4 — differential harness ✅ (done 2026-09-11).** Three layers, all
green across the four real corpus files:

| Check | Scope |
|---|---|
| Serializer vs oracle, byte-identical | given the same `SerializeData` |
| Fold vs oracle, structurally identical | path-keyed, so regenerated uuids do not matter |
| Full round trip, byte-identical | org in, org out, first AND second pass |

**The anchor-`:CREATED:` bug is fixed** (2026-09-11), in both the Rust and
the TypeScript so the harness stays valid. The pre-create now seeds each
anchor from the value the file actually carries. `ACME.org` round-trips
byte-identically, down from 24 diff lines per launch, and the tests no
longer mask anything — the comparison is raw bytes end to end.

**A second suspected bug turned out not to be one, and this corrects the
earlier claim.** The round trip looked non-idempotent across a relaunch:
113 diff lines on `workspace.org`. Measured across repeated passes it
converges, and a file already in the current format never moves at all:

| File | pass 1 | pass 2 | pass 3 |
|---|---:|---:|---:|
| `ACME.org` (current format) | 0 | 0 | 0 |
| `workspace.org` | 476 | 113 | 0 |
| `ACME.org.bak.org` (old format) | 2,316 | 400 | 0 |

The second-pass change is the canonical placement of a multi-placed block
migrating to document order. It settles once and stays settled. That is
format migration, not churn. Avoiding it would mean changing the
canonical-selection rule, which moves where content lives in the file for
no real gain, so it is deliberately left alone.

### A2 — Database layer ✅ *(shipped 2026-09-11)*

- Port `schema.rs` constants verbatim. All 16 migrations, same
  `SCHEMA_VERSION` counter, same forward-only discipline (rule §6).
- Port the `PRAGMA table_info` probes that stand in for the V14/V15/V16
  `ALTER TABLE` migrations.
- Port `seed.rs`: 6 anchors with their hardcoded UUIDs, placements at
  positions `a0`–`a4`.
- Port `db/mod.rs` open logic, including the read-only connection used
  by the background flusher.
- **Exit**: a fresh database from migrations is schema-identical to one
  Rust produces. Compare via `sqlite_master` dump.

### A3 — Main-process services ✅ *(shipped 2026-09-11)*

Port ~6,800 lines of command logic. Mechanical: the SQL is portable
verbatim; only the rusqlite call idiom changes.

Order, by dependency:
1. `blocks` (3,434 lines, 20 tests) — largest, most depended on
2. `placements` (1,827 lines) — includes reference/backlink logic
3. `search` (679 lines, 6 tests) — query AST → SQL
4. `trash` (308 lines, 4 tests) — includes template cascade
5. `graph` (471 lines)

Port the 30 Rust tests that live in these modules alongside.

Two things to preserve deliberately:
- **The background org flusher.** `lib.rs:140-168` — debounce writes,
  flush after 1s of silence, final synchronous flush on window close.
  Keep the semantics exactly; this is what keeps typing latency off the
  file-I/O path. In Electron this becomes a debounced async task plus a
  `before-quit` handler.
- **`AppError` → renderer.** The Rust enum serializes to a string. Keep
  an equivalent shape so renderer error handling is unchanged.

**Exit**: 30 ported service tests green. Each service callable from a
main-process test harness.

### A4 — IPC bridge and preload ✅ *(shipped 2026-09-11)*

The stage where the seam gets swapped.

- `preload/index.ts` exposes exactly 75 channels over `contextBridge`,
  with `contextIsolation: true` and `nodeIntegration: false`.
- `ipc/` registers handlers. **Routing only** — per rule §2, no logic
  in this layer, exactly as the Tauri commands were thin wrappers.
- Rename `src/lib/tauri.ts` → `src/lib/ipc.ts`. Keep all 77 function
  signatures byte-identical so `local-data-service.ts` needs **no
  change at all**. The two window-control functions re-point at window
  IPC.
- Update the 4 import sites in `local-data-service.ts` and
  `workspace-service.ts`.
- **Upgrade Vite to 6 or 7 and Vitest to match** (carried from A0). The
  renderer's `build.target` moves off `chrome105` here anyway, and the
  upgrade restores electron-vite's config typings. Re-run the 78
  renderer tests as the acceptance check.
- Repoint the renderer at `index.html` + `src/`, and delete
  `electron/placeholder/`.
- Argument marshalling: Tauri's `invoke` takes a named-argument object
  and converts camelCase to snake_case. Electron IPC is positional.
  Keep the object-argument convention in `ipc.ts` so call sites are
  unchanged, and destructure in the handler.

**Exit**: the app runs on Electron against the real workspace. No
component or hook file has been modified.

### A5 — Shell, window, dialogs, menus ✅ *(shipped 2026-09-11)*

Window and chrome, per D4:
- 1200×800, `titleBarStyle: 'hidden'`, `trafficLightPosition: {x:24, y:32}`.
  Expect to re-tune the traffic-light coordinates.
- `-webkit-app-region: drag` on the four inert spacer divs only. No
  `no-drag` exclusions needed, since no interactive element is inside a
  region.
- Add `-webkit-app-region: no-drag` to the marquee shield to preserve
  today's behaviour of titlebar clicks not reaching the window during an
  active marquee.
- Delete `startWindowDrag`, `toggleWindowMaximize`, `isInteractiveTarget`,
  `onTitlebarMouseDown`, `onTitlebarDoubleClick`. macOS handles
  double-click zoom natively.
- Verify with `ELECTRON_DEBUG_DRAGGABLE_REGIONS=1` in four states:
  sidebar shown, sidebar hidden, mid-transition, and full screen.
- Confirm double-click zoom honours the system preference across all
  three of its settings. If not, fall back to reading the preference and
  handling it in JS, remembering its default is an empty string.

Platform plumbing:
- `workspace-service.ts`: the Tauri dialog plugin becomes
  `dialog.showOpenDialog` in main, with the same `.org` filter and
  directory-picker modes.
- `open_url` becomes `shell.openExternal`, keeping the http(s)-only guard.
- `app.restart()` becomes `app.relaunch()` plus `app.quit()`, preserving
  the wipe-index-then-restart flow.
- Crash log: the Rust panic hook becomes an `uncaughtException` handler
  writing to the same `crash.log` path.
- Disable the default context menu app-wide, as today.

Icon font, per D5:
- Generator script, 21 KB committed subset, manifest drift test.
- Use explicit `--glyphs` **and** `--no-layout-closure`. The naive
  `--text` recipe saves only 11%.
- `font-display: block`; declare `@font-face` in `global.css`, not
  `outliner.css`, so it is not conditional on which view mounts.
- Ship the Apache-2.0 licence text alongside the GPL LICENSE from D8.

CSP, introduced here for the first time:
- Tauri ran with CSP disabled entirely, so this is new surface, not a
  relaxation. Self-hosting the font means the first policy can name no
  third-party origin at all.
- Budget for what else it surfaces: inline styles, and blob or data URLs
  in the graph view.
- Expect the dev policy to need `'unsafe-inline'` for styles even if
  production does not, because Vite injects style tags for hot reload.
  Verify rather than assume.

**Exit**: workspace creation, switching, and first-launch onboarding all
work end to end. Drag regions verified in all four window states.

### A6 — Build and packaging ✅ *(shipped 2026-09-11)*

- `electron-builder` for macOS (primary), with Windows/Linux targets
  configured but unverified.
- Native rebuild of `better-sqlite3` against the Electron ABI.
- **Keep the default disk-image and zip bundle targets.** Per D6 the zip
  target is what generates update metadata; trimming it forecloses
  auto-update later with a non-obvious error.
- Port icons from `src-tauri/icons/` (`.icns`, `.ico`, PNG set already
  exist).
- Update `packages/desktop/package.json` scripts: `dev`, `build`,
  `package`. Update `turbo.json` — its `test` task currently lists
  `src-tauri/**/*.rs` and `Cargo.toml` as inputs.
- Ship unsigned per D6. Note in the README that an unsigned build reports
  as *damaged* on current macOS, with the Privacy and Security override
  steps, so nobody assumes a corrupt download.
- **Exit**: an unsigned `.app` launches from `/Applications` and opens an
  existing workspace.

### A7 — Parity verification and Rust removal *(blocked on a manual pass)*

The mechanical half is done and green; the interaction half needs hands on
the keyboard. The checklist is at
[`plans/a7-parity-checklist.md`](./a7-parity-checklist.md).

**Do not delete the Rust before it passes.** The differential oracle lives
in `src-tauri/src/bin/org-oracle.rs`, and it is the only thing that can
regenerate the comparison fixtures. Once the Rust goes, those tests become
regression tests against a frozen snapshot rather than a live comparison —
the right trade at A7, but a decision rather than a surprise.

Run the full protocol in §6. Only when it passes:

- Delete `packages/desktop/src-tauri/` entirely.
- Remove `@tauri-apps/*` dependencies.
- Per "No Orphaned Code": remove every Tauri reference in configs,
  scripts, `turbo.json`, and docs.
- **Exit**: parity checklist signed off; no `tauri` string remains in
  the repo outside historical docs.

### A8 — Reclaim the workarounds *(blocked on the same manual pass)*

Each of the six is a behaviour change that can only be confirmed by
performing the gesture it guards: right-click a block, drag a search
clause, marquee-select across rows. Removing them unverified would be
exactly the "code presence is not proof" mistake. They are listed with
their verification gesture in the parity checklist.

The payoff stage. Each of the six workarounds in §1.1 is re-tested on
Chromium and removed if the underlying defect is gone. One commit each,
with a note on what was verified.

The `PillWidget` case needs judgement rather than deletion: it may
still be the right design on its merits (the interaction genuinely is
discrete, as its own comment argues), even once WebKit's caret
behaviour is no longer forcing it. Evaluate, do not reflexively revert.

**Exit**: dead workarounds removed; each removal verified by hand
against the behaviour it was guarding.

Your answer, 2026-10-13: Claude verifies each gesture in the hidden
packaged app, driven through Chromium's input pipeline (CDP), with no OS
mouse events. The defects were WebKit's, so Chromium's own input path is
the test. `PillWidget` stays, a design on its merits now (the ↑/↓ column
fix of 2026-10-13 builds on it); the other five are checked and removed.

Claude, 2026-10-14, autopilot: checked in the hidden packaged app over
CDP, nothing removed, since each removal turned out to be a behaviour
choice. (1) Right-click word select (`App.tsx`): Chromium selects no
word, with the app's mousedown handler or without it, so the snapshot and
restore are dead for that defect; but the mousedown `preventDefault` also
keeps focus and the caret in the row being edited when another row is
right-clicked, and the restore clears a caret, so removing them moves the
caret on a right-click. Your call: keep the caret where it was (keep the
`preventDefault`, drop the restore) or let the click place it. (2) The
`beforeinput` Enter net (`useBlockEditor.ts`): an Enter after an IME
composition reached no `insertParagraph` past the keydown, nor did
Ctrl+O; the WebKit defect is gone. It is still the one guard that keeps a
newline out of a block from any other source (dictation's "new line",
Writing Tools), so recommended: keep it, its comment rewritten to that
reason. (3) `setDragImage` and (4) `opacity: 0` (`SearchClauseRow`): both
concern a native HTML5 drag's image and its cancel, which CDP's
intercepted drags bypass and a real one is an OS drag session (no real
mouse events), so they wait for a drag by hand. (5) The marquee shield
(`OutlinerShell.tsx`): with it hidden, a sweep from text down three rows
selected the rows and no text, so the WebKit defect is gone; the shield
also sets the default cursor and keeps hover and link previews off rows
during a sweep, which would show without it. Your call: drop it, or keep
it for those.

Your answers, 2026-10-15: all three as recommended, and a real OS drag
allowed for (3) and (4) with you away. Claude, 2026-10-16, overnight:
(1) The restore is gone and the mousedown `preventDefault` stays. The
restore was worse than dead: it cleared a collapsed caret on every
right-click, so after another row's menu the caret came back at the
start of the row being edited and the next key landed there (seen in
the hidden packaged app over CDP: caret at 3, a right-click on the row
below, then "X" typed gave "Xalpha…"; now "alpXha…"). A selection
survives the menu as before. `e2e/right-click-caret.spec.ts` holds both.
(2) The Enter net stays, its comment rewritten to dictation and Writing
Tools. (5) The shield stays, its comment rewritten to the cursor, hover
and link previews. `PillWidget`'s header now gives its reason on its
merits (the three slots, which the ↑/↓ column reads). (3) and (4) wait:
the Mac's session was locked overnight, so a real drag had no window to
reach. What to try once the screen is unlocked, in a visible test
instance: the drag image with `setDragImage(row)` in place of the clone
(React's microtask flush may put `is-dragging` on the row before
Chromium paints the image), and `visibility: hidden` in place of
`opacity: 0`, which would also stop the source's slot taking the
dragover that keeps it a drop target.

---

## 6. Verification — how parity gets proven

Parity is not a vibe check. Three mechanisms, in decreasing strength.

### 6.1 Differential org testing (the primary oracle)

The single most valuable safety measure in this plan.

Keep the Rust binary alive through all of Part A as a reference
implementation. Build a harness that, for a given `.org` input:

1. Loads it into SQLite via Rust; serializes back out.
2. Loads it into SQLite via TypeScript; serializes back out.
3. **Read path — compares the two databases row for row** across
   `blocks`, `placements`, `block_tags`, `block_properties`,
   `block_property_values`, `property_definitions`, `tag_properties`.
   This check is implementation-independent, which is what lets the read
   path use a third-party parser (D2) without weakening the oracle.
4. **Write path — byte-compares the two serialized outputs.** This check
   only holds because the serializer is a faithful hand-port; it is why
   D2 splits the two directions.

Corpus: the four real org files already on disk, plus generated
fixtures (flat, deeply nested, property-heavy, legacy-format) and every
fixture embedded in the 48 existing Rust tests.

Any byte difference is a bug in the port, full stop. This converts the
riskiest part of the work from judgement into a binary check, and it is
why D3 recommends porting bugs faithfully rather than fixing en route.

### 6.2 Test suite parity

Baseline recorded 2026-09-11, both suites green:

| Suite | Count |
|---|---:|
| Rust (`cargo test --lib`) | 78 |
| Frontend (`vitest run`) | 78 |

All 78 Rust tests must have TypeScript equivalents: 48 in
`packages/org`, 30 across the main-process services. The 78 frontend
tests must still pass **unmodified** — if a renderer test needs
changing, the port has leaked past its seam, which is a signal to stop
and look.

`CLAUDE.md` lists "Org file → SQLite index sync" as a critical path
requiring tests. The differential harness discharges that obligation
properly for the first time.

### 6.3 Manual parity checklist

Driven by hand against both builds, side by side, on a copy of the real
workspace. Grouped by surface:

- **Outliner**: create, edit, split, merge, indent, outdent, collapse,
  expand, drag-reorder, marquee multi-select, batch delete, undo/redo.
- **Editor**: `@` mentions, tag autocomplete, pill rendering, pill
  selection and reify, auto-linked URLs, multi-line paste.
- **Tags**: apply, remove, rename, tag view, schema editing, templates,
  required fields.
- **Properties**: all types, multi-value, reference values, reordering,
  the Properties anchor, definitions CRUD.
- **Search nodes**: build a query, save, reload, execute; date
  constants.
- **Calendar**: today, date picker, child-count dots, calendar tree.
- **Graph**: render, drag nodes, persist positions, clear.
- **References**: backlinks, clones, property references, unlinked
  mentions, link-a-mention.
- **Trash**: trash, restore, list, template cascade.
- **Navigation**: hoist, breadcrumbs, back/forward, pinned sidebar.
- **Workspace**: first launch, create, switch, missing-file recovery.

Each item is checked against the Tauri build first to record actual
current behaviour — including anything that is currently subtly wrong,
since parity means matching reality, not matching intent.

---

## 7. Part B — the visual overhaul

Starts only after A7 parity sign-off. The renderer is unchanged
through all of Part A, so Part B begins from a known-good base.

### 7.1 This is not a fresh start

`docs/design-system.md` and `docs/architecture-audit.md` already
contain a prioritized, reasoned backlog for exactly this work. Part B
should **execute those ledgers**, not invent a parallel effort beside
them. A redesign that ignores them recreates the drift they exist to
prevent.

Carried forward: D1 `<Chip>` (partial), D2 `<EmptyState>`, D3
`<Button>`, D4 `<TextInput>`, D5 `<Select>` from the design system; R2,
R5, R6, V8, V10 from the architecture audit.

### 7.2 B0 — Direction ✅ *(decided and shipped 2026-09-11)*

Decided without the user present, at their instruction, and recorded in
full at the top of `src/styles/tokens.css` plus the design-system ledger.
Summary: Aleph's substance is plain text in a file the user owns, so the
interface is set like a page — the user's own words carry the only real
contrast and everything else recedes until asked for.

Answers to the four questions this stage was meant to put to the user:

| Question | Answer |
|---|---|
| Identity | Deep lapis, replacing the framework indigo, which was bright enough to pull the eye off the text on every tagged row |
| Density | Held. 13px base is right for a daily outliner |
| Character | Restrained and precise. A tool, not a brochure |
| Typography | Instrument Sans, self-hosted. The single largest shift in feel |

*Superseded: the original text below asked for these as decisions.*

### 7.2b B0 — the original brief (kept for provenance)

Before any styling, settle the visual direction. This is the user's
call and is not a decision to make by default:

- **Identity**: keep the indigo accent (`#6366f1`), or re-pick?
- **Density**: current 13px base is Tana-like and dense. Hold, or open
  it up?
- **Character**: restrained and neutral (Linear, Things), or warmer and
  more expressive (Craft, Notion)?
- **Typography**: system font today. A distinctive typeface is the
  single highest-leverage change to "doesn't look templated".

Deliverable: a one-page direction doc plus one fully-styled reference
screen, approved before B1. Worth using the `frontend-design` skill
here.

### 7.3 B1 — Token layer, rebuilt ✅ *(shipped 2026-09-11)*

`tokens.css` today is 101 lines covering color, spacing, radii,
typography — and by its own admission colors are only partly extracted,
with a long tail of `#999`, `#888`, `#1a1a1a`, `#007aff` literals
still scattered.

- Complete the extraction; eliminate the long tail.
- **Restructure for theming**, which the current flat `:root` block
  cannot support.
- **Dark mode** — an explicit open backlog item
  (`docs/archive/fixes-and-improvements.md:100`) and a strong candidate for the
  headline change. It requires semantic tokens (`--surface-raised`, not
  `--color-surface-2`), so it must be designed into the token layer
  from the start rather than retrofitted.
- Add elevation/shadow and border tokens, both currently ad hoc.

### 7.4 B2 — Primitives ✅ *(shipped 2026-09-11, CSS layer)*

Build D2–D5 properly, and finish D1. Per rule §10, these are
decorations on the existing row primitive, never parallel components.
The audit's V1/V2/V10 violations get resolved by the same pass, since
consolidating the primitives is what fixes them.

### 7.5 B3 — Motion 🟡 *(partial 2026-09-11)*

Shipped: press states on every control, focus rings, popover and menu
entrances, expand/collapse, and one clock shared between CSS and the
`motion` components. The hoist morph turned out to be already implemented
via shared `layoutId`s; its timing now matches the token scale.

Not done: the remaining examples in `docs/archive/fixes-and-improvements.md:39`.
Deliberately — the interface already moves where movement explains
something, and scattering more would cost the restraint the direction is
built on.


`docs/archive/fixes-and-improvements.md:39` already specifies this, including
worked examples: hoisting animates the node from its position in the
tree to the title position while size and weight change; expand and
collapse animate content in and out of the parent.

`motion` v12 is already a dependency and `MotionConfig` is already
wired in `main.tsx` with `reducedMotion="user"` — the foundation is
there and barely used. Motion tokens exist in `global.css`
(`--motion-quick/base/flow` with a reduced-motion override).

On Chromium this becomes markedly easier and more predictable than it
would have been on WebKit, which is a concrete Part B dividend from
Part A.

### 7.6 B4 — Surface passes

One PR per surface, in order of how often the user sees it: outliner
rows → sidebar → titlebar and breadcrumbs → tag view → search setup →
properties → graph → workspace setup. Each pass uses only tokens and
primitives from B1/B2 — any new one-off is a signal to extend the
primitive instead.

### 7.7 B5 — Chromium-only affordances

Things worth using now that the engine is known: `backdrop-filter`
without prefix gymnastics, container queries, `:has()`, view
transitions, scroll-driven animations, `color-mix()` for the
`rgba()` blends the design system flagged as unextractable.

---

## 8. Risk register

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| R1 | Org port corrupts real user data | **Critical** | Two-sided differential harness (§6.1): DB-row equality on read, byte-equality on write; port bugs faithfully (D3); user's real corpus in the test set |
| R2 | Subtle behaviour drift in 6,800 lines of ported commands | High | Port all 30 module tests; manual checklist §6.3; keep SQL verbatim so only the call idiom changes |
| R3 | Parity and redesign interleave, losing the baseline | High | §3.3 split; Part B gated on A7 sign-off |
| R4 | Scope creep — "while we're in here" improvements | High | D3; each stage's exit criterion is parity, not improvement |
| R5 | `better-sqlite3` native rebuild friction | Medium | `@electron/rebuild`; `node:sqlite` verified as a working fallback |
| R6 | Chromium introduces its *own* editor quirks | Medium | Real, but documented and shared with every other editor; A8 verifies rather than assumes |
| R7 | Feature work stalls for the port's duration | Medium | Accepted and explicit: the O-queue is frozen during Part A. Surface it in `roadmap.md` |
| R8 | Background flusher semantics drift, causing data loss on quit | Medium | Port debounce + final-flush-on-close deliberately (A3); test quit-with-pending-writes explicitly |
| R9 | Bundle size disappoints | Low | Stated up front in §1.4; the user's call |
| R10 | uniorg stops being maintained, or its AST changes | Low | Confined to the read path behind Aleph's own interface; `orga` (MIT) is a probed fallback; the harness catches any behaviour change on upgrade |

---

## 9. Effort

Calibrated to Claude-Code-paced execution, not solo-human baselines.
"Session" = one focused working session.

| Stage | Sessions |
|---|---|
| A0 scaffold | 0.5 |
| **A1 org port + differential harness** | **2.5–4** *(read path shrinks on the parser library; serializer and harness unchanged)* |
| A2 database | 1 |
| A3 services | 3–4 |
| A4 IPC bridge | 1 |
| A5 shell and dialogs | 1–1.5 |
| A6 packaging | 1 |
| A7 parity and Rust removal | 1–2 |
| A8 reclaim workarounds | 1 |
| **Part A total** | **12–16** |
| B0 direction | 1 |
| B1 tokens and dark mode | 1.5–2 |
| B2 primitives | 2–3 |
| B3 motion | 2–3 |
| B4 surface passes | 3–4 |
| B5 Chromium affordances | 1 |
| **Part B total** | **10.5–14** |

A1 dominates the risk even though A3 is twice its line count. Treat any
pressure to shorten A1 as the warning sign it is.

---

## 10. What this displaces

Honest accounting of the cost to the existing program.

- **Part 3 outliner queue (O1→O8)** freezes during Part A. O1 shipped
  2026-08-28; O2 is planned at `plans/o2-popover-picker-consolidation.md`
  but not started. O2 is a popover and picker consolidation — pure
  renderer work that Part B's primitive pass would partly absorb.
  **Recommend: resume the O-queue after A7, and revisit whether O2
  should fold into B2.**
- **Part 1 tag/property stages 3–9** and **Part 2 publishing** are
  untouched by the port; `packages/api` and `packages/shared` are
  unaffected. They resume as before.
- **The design-system and audit ledgers** are not displaced. Part B
  executes them.

---

## 11. Documentation to update

Per project hygiene, in the same commits as the work:

| Doc | Change | Stage |
|---|---|---|
| `spec.md` §4 Tech Stack | Tauri → Electron in the layer table | A7 |
| `spec.md` §4.1 "Why Tauri" | Rewrite as "Why Electron", including the §1.4 trade-offs honestly | A7 |
| `spec.md` §4.2 | Org parser: JS library on the read path, hand-ported serializer (per D2) | A1 |
| `CLAUDE.md` | Repository structure; org format contract path moves from `src-tauri/src/org/mod.rs` to `packages/org` | A1, A7 |
| `roadmap.md` | Add the port as a workstream; note the Part 3 freeze | A0 |
| `LICENSE` | Create with GPL-3.0 text; set `license` in every `package.json` (per D8) | A0 |
| `architecture-audit.md` | No change from Part A. Part B marks items shipped | B2 |
| `design-system.md` | Part B marks D1–D5 as they ship | B1–B4 |
| `docs/archive/fixes-and-improvements.md` | Flip boxes for dark mode (:100), motion (:39) as Part B lands them | B1, B3 |

---

## 12. Decisions log

Recorded as answered.

| ID | Decision | Answer | Date |
|---|---|---|---|
| D1 | SQLite driver | **`better-sqlite3`** | 2026-09-11 |
| D2 | Org parser approach | **Hand-ported, both directions.** uniorg parses the real corpus correctly but diverges from Aleph's scanner on four constructs (two data-corrupting) and exposes no source positions to guard them. Retained as a test-only cross-check | 2026-09-11 |
| D3 | Fix org bugs during port | **No — port faithfully, fix after parity** | 2026-09-11 |
| D4 | Window chrome | **CSS drag regions, inert spacer divs only.** Electron has no programmatic window-drag API; verified against 44.3.0 typings | 2026-09-11 |
| D5 | Icon font | **Self-host a 21 KB local subset, generated by script, guarded by a drift test** | 2026-09-11 |
| D6 | Auto-update | **Defer entirely.** macOS auto-update is hard-gated on a $99/yr signed identity and there is no second user | 2026-09-11 |
| D7 | Parity-then-redesign split | **Yes — Part A frozen UI, then Part B** | 2026-09-11 |
| D8 | Licensing | **GPL-3.0-or-later.** Chosen twice: first because uniorg required it, then re-affirmed on the merits after uniorg became test-only and the constraint disappeared | 2026-09-11 |
