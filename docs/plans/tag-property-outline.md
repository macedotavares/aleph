# Plan: Tag & property configuration as outline

> **Recovered 2026-09-22 from the planning session of 2026-09-15/16.**
> That session ran three exploration passes and four rounds of questions,
> and ended immediately after the last answer — before the plan itself was
> written. Everything under "Decisions" below is a choice the user made in
> that session, quoted from the options they picked, not a proposal. The
> two items under "What today added" are new evidence gathered since.

---

## What the user asked for

> "My goal from the start was to have as much of Aleph's UI as an outliner
> as possible, or at least in an outline-looking shape, but Claude seemed
> to fight me at that time, maybe because of Tauri or the previous model's
> limitations. So we ended up with clunky, ad-hoc, incoherent UI for the
> configuration of tags and properties. I want to fix that now. […] My
> general goal is to have e.g. properties assigned to tags by simply
> cloning them under that tag's page. But also the configuration of tags:
> instead of dropdowns and cryptic symbols on the right of the row, I want
> the user to select those options *from within* the outline. Having a
> placeholder text in the node and opening a popover with the options on
> click is a nicer alternative than a right-aligned dropdown."

And, separately:

> "Another related thing that plagued the Tauri version was that no matter
> how much I asked Claude to reuse components, I always ended up with too
> many slightly different implementations of the same device, like
> outline-based UI looking and behaving differently depending on where it
> appeared (main section, backlinks, property values, tags page,
> properties page, etc.). I want all these to share as much as possible,
> and I'm not convinced that the current implementation does that."

This is CLAUDE.md §10 and the `everything-is-a-node` rule applied to the
last surfaces that still ignore them.

---

## Findings that shaped the decisions

From the three exploration passes on 2026-09-15:

**1. "Clone properties under the tag" is not an invention — it is what
Aleph used to do.** `ACME.org.bak.org` still holds it verbatim:

```org
*** album
**** [[id:a1000000-…-0001000000e1][artist]]
**** [[id:a1000000-…-0001000000e2][label]]
```

Stage 2 replaced it with the `:SCHEMA:` drawer key because tag children
became the *template*. The loader still accepts the old form (encoding C,
`load.ts:330`), the placement table already enforces one binding per
(tag, property), and the architecture audit already specifies the fix as
**R10**. This is a revert-plus-upgrade.

**2. The behavioural inconsistency is mostly one boolean.**
`informational` — passed by the references panels, the tag schema list
and the property table — fans out into **eight** independent suppressions
inside `OutlineItem`: no Tab/Shift-Tab, no drag, no pill mode, no
decoration chips, no row-click focus. It is not parallel components; it
is one under-specified flag. There are also **9 hand-rolled
`.outline-item` renderers** (`TagsSection`, `UsedByTagsSubsection`,
`DraftPropertyRow`, `AddBlockRow`, two skeletons, the sidebar tree),
three of which redraw the bullet SVG inline.

**3. Two things are already broken in the surface being rebuilt.**
- The tag schema panel shows **no type and no multi flag at all** —
  `informational` strips `trailingChips`, contradicting the comment above
  it that claims otherwise.
- The serializer **never recurses into a property definition's
  children**. Since Stage 3 made options *be* those children, **a
  property's options are never written to the org file** unless the
  option block happens to be placed somewhere else too. Shipped feature,
  silent data loss.

  **Confirmed and fixed 2026-09-22 — and it was worse than recorded.**
  The read path was broken to match: `loadBlockTree` set
  `skipChildrenLevel` on the Properties anchor, and `loadPropertyDefinitions`
  handles only the anchor's direct children, so a def's subtree was
  discarded on load as well as dropped on save. Fixing the writer alone
  would have written options the next launch threw away. Both halves are
  now in place, guarded by
  `org-sync/property-options-roundtrip.test.ts`. This also explains the
  aside in roadmap Part 1 Stage 3 that "no def in the workspace currently
  has children": none could survive a launch.

### What today added (2026-09-22)

**4. `album`'s schema has been wiped again.** `ACME.org:3698` carries
`:SCHEMA: bf3cf223-57da-4c0d-8320-129ded540092` and nothing else; that id
resolves to a property definition block with **empty content**. The
`tag_properties` table agrees — one row, one nameless property. Rating,
artist and the rest are no longer bound to the tag, which is why the
search node "My top rated albums" now refuses to switch back to
`Match all`: its guard correctly reports that a filter on Rating is
incompatible with `#album`. `docs/archive/fixes-and-improvements.md:189` records
this happening once before ("all the tags lost their schemas", marked
fixed), and `ACME.org.pre-schema-recover.bak` is the artefact of that
earlier recovery. It is a recurrence, not a first occurrence.

This is an argument *for* the shape below rather than an incidental bug.
A `:SCHEMA:` drawer holding a bare UUID list is invisible to a human
reading the org file and unverifiable by the parser: when it loses
entries, nothing looks wrong. Bindings as real child clones under a
`Fields` container fail loudly instead — a missing field is a missing
line you can see and a link you can follow.

**5. The damage is repaired, and the cause is understood.** Every one of
the 17 tags had lost its bindings; `album` only looked special because it
kept one leftover binding to a nameless property. Restored 2026-09-22
from `ACME.org.bak2.org` — 51 bindings across 16 tags, verified live in
the app's index. The restored set is a 7 May snapshot, so fields changed
between May and September need an in-app pass.

The cause was a one-way format transition. Today's loader was run over
`ACME.org.bak.org`, which carries all 18 schemas in the pre-Stage-2
child-link encoding: it converts every one to a `:SCHEMA:` drawer key and
round-trips them byte-stably across two passes. The current code is
sound, and `org-sync/tag-schema-roundtrip.test.ts` keeps it that way.

---

## Decisions (all locked 2026-09-15/16)

| # | Question | Chosen |
|---|---|---|
| 1 | Tag page shape, given that tag children are already the template | **Two named container nodes** — `Fields` and `Template` |
| 2 | How a property definition's settings are edited | **Dedicated config child nodes** (refined by #6) |
| 3 | Which configuration surfaces this program converts | **Tag + property config only** |
| 4 | Sequencing against the unfinished Rust removal | **Everything now, TypeScript only** |
| 5 | `TagView` | **Dissolve entirely** — a tag page is a hoisted block |
| 6 | How Type/Multi are stored and rendered | **Synthesised Settings rows, real Options container** |
| 7 | How `required` works, given it is per-tag | **Inline word on the binding row** |
| 8 | How system containers are identified | **Reserved `:KIND:` values** |
| 9 | Deleting a tag block | **Warn, then strip the tag everywhere** |
| 10 | How far row-primitive convergence goes | **Full convergence** |
| 11 | Undo coverage | **Yes, for everything this program touches** |
| 12 | Shape of the value-entry modes *(added 2026-09-22)* | **Two independent settings** — `freeform`/`fixed options`, plus a separate `suggest from saved values` toggle |
| 13 | When the declaration lands *(added 2026-09-22)* | **Split** — the flag now, as its own stage; the node-looking rows stay at #6 |

Decisions 12 and 13 shipped 2026-09-22,
[`property-value-modes.md`](./property-value-modes.md). They refine #6: a
definition's synthesised rows become Type / Multi / **Values** / **Suggest
saved**, and the `Options` container is created only when `Values` is
`fixed options`.

### 1 — The tag page is two containers

```
album
▾ Fields
    ◇ author
    ◇ year
    ◇ Rating
▾ Template
    • Tracklist
    • Notes
```

Each container is an ordinary outline. Explicit, self-documenting in the
org file, and both sub-outlines behave like any other outline. Costs one
level of nesting; buys an unambiguous distinction between two sets of
real user blocks.

### 5 — `TagView` is deleted

A tag page *is* the tag block, hoisted in the normal outliner. Title,
breadcrumbs, children, right-click, drag, selection and keyboard all come
from the outliner for free. "Tagged blocks" becomes the standard
references panel every block already has.

```
TODAY — TagView.tsx, bespoke        AFTER — ordinary hoisted block

Tags ›                              Root › Tags ›
album      ← bespoke title          album      ← the outliner's hoist title
▾ Properties  ← bespoke toggle      ▾ Fields
    ◇ author        ! ×                 ◇ author
▾ Default content                       ◇ year
    • Tracklist                     ▾ Template
▾ Tagged blocks (12)                    • Tracklist
                                    ── References ──────────
                                    ▸ Tagged with this (12)
```

That is 702 lines with its own title editor, its own three disclosure
sections and its own Cmd+↑↓ shim, gone.

### 6 — Settings are synthesised; Options are real

The user first chose real `Settings` / `Options` containers for property
definitions, mirroring the tag. That was pushed back on and the push-back
was accepted, for three reasons that only surface on writing it to disk:

1. **The value has nowhere to live.** `Fields` and `Template` contain
   *user blocks*. `Settings` would contain `Type`, and `Type` needs the
   value **Text**. As a heading, `***** Type` cannot hold it — it needs
   either a child node or a drawer key.
2. **`:TYPE:` / `:MULTI:` already exist and are load-bearing.** The
   parser, the SQLite index, the serializer and the search SQL compiler
   all read them. Real Settings blocks mean either two sources of truth
   or deleting drawer keys the format contract is built on.
3. **`Settings` would be protected chrome** the user cannot rename or
   delete — the same "facade" objection that ruled out render-only tag
   schemas. For `Fields` / `Template` a container earns its place; for
   `Settings` it would not.

`Options`, however, is kept — and it fixes a known bug. Today options are
a def's bare children, so roadmap Stage 3 records that "any `text`
property whose def happens to gain a child silently becomes a constrained
picker, with no way to declare the opposite." An explicit `Options` node
*is* that declaration.

```
▾ ◇ status
    Type · Text            ← synthesised row, popover on click
    Multi · Multiple       ← synthesised row
    ▾ Options              ← REAL block, :KIND: options
        • Backlog
        • Todo
        • Doing
```

```org
*** status
:PROPERTIES:
:ID: a1000000-…
:TYPE: text
:MULTI: true
:END:
**** Options
***** Backlog
***** Todo
```

### 7 — `required` is a word on the row

`required` is per-tag, not per-property: `due-date` can be required on
`#task` and optional on `#project`. A clone's children are shared with
every other clone, so it cannot be a child node of the binding.

```
▾ Fields
    ◇ due-date · required     ← click the word → popover
    ◇ priority · optional
    ◇ project
```

The word is the affordance. Nothing right-aligned, nothing a glyph.

### 8 — Containers are identified by `:KIND:`

Extend the existing `:KIND:` drawer key — today it holds only `search` —
with `fields`, `template` and `options`. The parser, the `blocks.kind`
column and the serializer already round-trip it.

```org
*** album
**** Fields
:PROPERTIES:
:ID: …
:CREATED: …
:KIND: fields
:END:
***** [[ref:a1000000-…][author]]
**** Template
:PROPERTIES:
:KIND: template
:END:
***** Tracklist
```

Identity by name was rejected: a typo in Emacs would destroy a tag's
schema. Identity by position was rejected as invisible and reorder-fragile.

**Amended 2026-09-24** ([`tag-property-creation.md`](./tag-property-creation.md),
decision C3). The app acts on a typed name exactly once, at authoring
time: a row on a tag page whose text case-folds to "fields" or
"template", where the tag lacks that container, becomes it when the user
leaves the row. From then on it is identified by `:KIND:` like any other
container, and renaming it changes nothing. The loader never promotes a
heading by its text, so an Emacs typo still cannot touch a schema.

### 9 — Deleting a tag warns, then strips

Once the Tags anchor is an ordinary outline, typing a row creates a tag
and deleting a row deletes one — neither of which exists today (there is
no delete-tag operation in the codebase at all). Deleting the tag block
removes the tag from every block carrying it, after a confirmation naming
the count ("#album is on 12 blocks"). Property values those blocks hold
are kept as ad-hoc.

### 10 — Full convergence of the row primitive

Fold `PropertyValueOutlineItem` (1,226 lines, nine "same as OutlineItem"
comments) into `OutlineItem` as a decoration. Replace `informational`
with independent capability fields — `draggable` / `structural` /
`pillable` / `chips` / `slots` — so each surface states what it does
rather than inheriting eight suppressions from one boolean.

Note the deliberate asymmetry with decision #3: the *surfaces* converted
to outline shape this round are tag and property config only. The *row
primitive* convergence is full, because leaving it partial is what
produced the drift in the first place.

### 10a — Parity, stated as two checkable cases *(added 2026-09-22)*

Decision #10 says "full convergence" but names no test for it. The user
supplied two, and both are about a **search node**, which is the sharpest
probe available: it is a block kind with its own behaviour, so a surface
that cannot host one is a surface that has quietly diverged.

> "I want to be able to give a property a list of accepted [values] by
> assigning them a search query, typed under its respective configuration
> node. similarly, I should be able to create search nodes as values in
> property fields, just like i can in a regular outline. AGAIN, that
> feature parity between regular outline mode and all the outline-looking
> UI that's been elluding us forever."

**Case A — a search query supplies a property's options.**
Status: **works** (verified 2026-09-22). Every layer was exercised with
the production calls:

- `org-sync/options-from-search.test.ts` drives the sequence through the
  same service functions the context menu invokes — `setBlockKind` +
  `setSearchQuery` — and resolves the option set to the query's results.
  It also pins the two properties that make a query worth more than a
  list: a newly tagged block joins the options with nothing edited, and
  the whole arrangement survives a write-and-reload of the org file.
- `onTurnIntoSearch` is offered by `OutlineItem` for any block that is
  not already a search node and not protected, and `getBlockRole` maps
  `kind: 'options'` to `regular`, so a row inside the `Options` container
  gets the entry like any other.
- All six calls `resolveOptions` makes — `getOptionsContainer`,
  `getChildren`, `getSearchQuery`, `executeSearchQuery` and the two
  writers — exist on the renderer's `LocalDataService`.

A scratch instance (`--user-data-dir`, its own workspace, so the real one
is untouched) loads the arrangement and its index agrees: the definition
is `fixed`, the container holds a `search` child, the query is intact.

So case A is not a gap. The parity problem is case B alone.

**Case B — a search node as a property value.** Status: **fixed
2026-09-23.** `useBlockMenuActions` derives the menu from the block, and
all three surfaces that render one use it, so a value cell offers
"Turn into search node", pin and "Show in graph" without naming them.
Pinned by `e2e/tag-page.spec.ts`. Original diagnosis follows.

Was: not wired.
`PropertyValueOutlineItem` builds its `BlockContextMenu` with
`onAddTag`, `canDelete` and `onDelete` only; `onTurnIntoSearch`,
`onTurnIntoPlain`, `onPin` and `onShowInGraph` are simply not passed.
The same menu component, a subset of its entries, chosen by the calling
surface rather than by the block.

That is the whole complaint in miniature, and it is why the
capability-field refactor is the fix rather than "add the missing prop":
adding one prop here repairs one surface, and the next surface starts the
argument again. What the menu offers has to come from the block and its
kind, with a surface able to state a capability it lacks — never from
which component happened to construct it.

**Case B remains the acceptance criterion for the convergence stages**,
to be re-run after the `PropertyValueOutlineItem` fold. Case A stays
written down as the control: it is what a surface looks like when it has
*not* diverged, and it works precisely because the `Options` container is
rendered by the ordinary outliner rather than by a bespoke panel.

### 4 — Sequencing: TypeScript only, now

Do the full program, including the data model change, in the Electron
backend. **Executed 2026-09-22**: `src-tauri` is deleted along with
`run-oracle.sh`, the fixtures and all four oracle-dependent tests
(`roundtrip`, `load-differential`, `serialize-differential`,
`schema-equivalence`). `package.json` and `turbo.json` no longer mention
Tauri. A7 is closed in the roadmap and A8 is ungated.

**The standard that replaced differential parity.** Byte-comparing
against the Rust is gone, so the bar is now explicit: **no production
path loses data**. Prior versions of the org file carry no weight — a
one-way format transition that drops something is acceptable. A path
that can drop something during normal use is not, and each one found
gets a test. `org-sync/tag-schema-roundtrip.test.ts` is the pattern:
loader restores, serializer writes back, a second pass holds, and a
dangling reference is discarded without collateral damage. Every stage
of this program that touches storage owes the same.

---

## Consequences to work through before coding

These were not settled in the recovered session:

- **The migration.** Existing `:SCHEMA:` drawer values and
  `tag_properties` rows become `Fields` containers holding `[[ref:…]]`
  clones. Forward-only (rule §6). Needs to run against a workspace whose
  schemas are already damaged — see finding #5.
- **Recovering `album` (and checking the other 16 tags)** before the
  migration carries the damage forward.
- ~~**The serializer's missing recursion** into property-definition
  children (finding #3) has to be fixed for `Options` to persist at all.
  It is a prerequisite, not a nice-to-have.~~ **Shipped 2026-09-22**,
  together with the matching hole in the loader. A def's subtree now
  round-trips as ordinary content, so decision #6's `Options` container
  has somewhere to live. Note what this does *not* settle: an option block
  with no link, tag or property still earns no `:ID:` under the lazy-ID
  rule, so it is identified by content and position across a reload. The
  `Options` container itself will carry `:KIND: options`, which is the
  fifth-condition amendment below.
- **Lazy IDs.** A `Fields` container needs a stable `:ID:`, which
  CLAUDE.md's serialization rules grant only to anchors, link targets,
  tagged blocks and blocks with properties. A `:KIND:` value is arguably
  a fifth condition; that rule needs an explicit amendment rather than a
  quiet exception.
- **Undo (#11)** spans the history layer, which has no schema operations
  today. Scope per operation: bind/unbind a field, reorder, retype,
  toggle required, rename, add/remove an option.
- **Stage breakdown.** The roadmap's convention is one stage per PR. This
  program is at least: ~~serializer recursion fix~~ (✅ shipped
  2026-09-22) → ~~value-mode declaration~~ (✅ shipped 2026-09-22,
  [`property-value-modes.md`](./property-value-modes.md)) →
  ~~capability-field refactor~~ (✅ shipped 2026-09-22,
  [`row-capability-fields.md`](./row-capability-fields.md)) →
  ~~`Fields`/`Template` containers + migration~~ (✅ shipped 2026-09-22,
  [`fields-template-containers.md`](./fields-template-containers.md)) →
  ~~synthesised Settings rows + popovers~~ (✅ shipped 2026-09-23,
  [`settings-as-rows.md`](./settings-as-rows.md)) →
  ~~`TagView` dissolution~~ (✅ shipped 2026-09-23) →
  ~~`PropertyValueOutlineItem` fold~~ (✅ shipped 2026-09-24,
  [`property-value-fold.md`](./property-value-fold.md) — 1,220 lines to a
  582-line wrapper; nine characterisation cases written first and green
  throughout) → ~~tag deletion~~ (✅ shipped 2026-09-24,
  [`tag-deletion.md`](./tag-deletion.md))
  → ~~undo coverage~~ (✅ shipped 2026-09-24,
  [`undo-coverage.md`](./undo-coverage.md)).

  **The program is complete.** Every stage shipped between 2026-09-15 and
  2026-09-24.

  The `Options` container is gone from this list — it landed inside the
  value-mode declaration, where it belonged: an option set is only
  meaningful once a property has declared that it has one.

---

## Where this sits

- Supersedes architecture-audit **R10** (schema-as-children), and
  absorbs **R0/R1**'s decoration contract where it is still unshipped.
- Roadmap **Part 1** (Tag & Property Layer) stages 3, 4 and 6 all touch
  the surfaces this rebuilds; check each against the new shape before
  scheduling.
- Roadmap **Part 0** Part B is the visual overhaul this rides on.
- `docs/archive/fixes-and-improvements.md:193` (search-clause tag selector) is
  explicitly *out* of scope per decision #3, but wants the same popover
  component.
