# O5 — Value serialization & mixed-content values

Roadmap Part 3, Stage O5. The three items under "Next up" in `TASKS.md`.

**Status: shipped 2026-09-25.** Both decisions answered by the user on
2026-09-25: D1 (a), content on the drawer line; D2 yes.

## Where things stand

Checked on 2026-09-25 with a throwaway load → save → reload test against the
real services.

1. **One `:KEY:` line per value already ships.** `serialize-data.ts` step 6b
   writes one drawer line per value and `load.ts` merges repeated keys; the
   space-joined form is read as legacy only. "New York" and "San Francisco"
   on one multi property survive two reloads unchanged. What is missing is a
   test through SQLite: `leaf.test.ts` only unit-tests `parsePropertyValues`,
   and the Rust round-trip tests it was ported from did not come across.
2. **A label containing `]` corrupts the value, and gets worse on every
   restart.** `:note: [[id:W][Q1 [draft]]]` loads as `Q1 [draft` plus a stray
   value `]`, and each reload adds one more stray value. The parser ends a
   label at its first `]`. No workspace on this machine has such a label yet.
3. **A value holding text and a pill loses the pill on restart.** The value's
   block (W, an orphan with no placement) holds `Directed by [[id:X][Wong
   Kar-wai]]`, but the file only carries `:director: [[id:W][Directed by Wong
   Kar-wai]]`. W itself is written nowhere, and the resurrect pass rebuilds it
   from the label, as plain text.
4. **Typing beside a pill already works within a session** (2026-09-25,
   `handleReifyOnType`): the cell becomes an orphan W holding the text and the
   pill, and stays editable because W counts one rendering.
5. **That same path drops the target's references, live since 2026-09-25.**
   Before typing, Chen Ka-wing counts 2 references; after, 1. The value now
   points at W, and a link inside an unplaced block is counted nowhere: the
   mention counters join `placements`. So the film leaves Chen Ka-wing's
   "Appears as Director" list, its badge drops by one, and a search for
   "director is Chen Ka-wing" stops matching.

The roadmap's O5 text is out of date on items 1 and 3; it gets corrected with
this stage.

## Decide first

### D1. Where does a mixed value's content live in the file?

The 2026-08-27 decision was "promote mixed content only": give W a Library
placement so it is written as a heading. The 2026-09-25 finding shows the
cost: a Library placement is a second rendering, so the cell would turn back
into an atomic pill that can't be typed into.

- **(a) On the drawer line itself. Recommended.**
  `:director: Directed by [[id:X][Chen Ka-wing]]`
  Rule, mirroring headings: a line that is a single link is a reference;
  anything else is the value's own content. W keeps one rendering, so the pill
  rule and the counts stay as they are. No Library entries and no leftover
  copies when a value is removed (the O7 problem). Readable in Emacs. No
  existing file changes, since none holds mixed content today.
  Falls back to today's `[[id:W][label]]` form when W has children or tags, or
  is shared by more than one value: none of those fit on one line.
  Cost: this **replaces the 2026-08-27 decision**. Also, a value made only of
  pills separated by spaces (`@A @B`) reads the same as the pre-2026-05-11
  space-joined list; such a value falls back too.
- **(b) Keep the 2026-08-27 decision** and stop counting a value's own Library
  placement in the pill rule. Needs a stored marker on the placement (a
  migration and an org encoding for it), changes to every reader of the
  rendering count, promote/demote whenever content crosses the mixed
  boundary, and cleanup on remove and undo. The Library also fills with value
  fragments.
- **(c) A hidden heading** under a new `:KIND: values` container. Keeps
  children, tags and a stable id, but adds a kind to CLAUDE.md's drawer rules,
  a writer walk over unreachable blocks, and a skip in every listing, search,
  graph and drag path. Worth keeping in reserve if value children must
  persist (see "Not in scope").

### D2. Does a pill inside a value count as a reference to its target?

**Recommended: yes.** "Directed by @Chen Ka-wing" on the film counts as a
mention of Chen Ka-wing by the film, lists the film under "Appears as
Director", and matches "director is Chen Ka-wing". That restores what the user
saw before typing beside the pill. The rendering count stays as it is: a
mention is not a rendering, so the cell is not a clone pill.

## Design

### A. Labels that survive `]`

Drawer-value labels are written the way Org itself writes a link label
(`org-link-make-string`): a zero-width space breaks each `]]` inside the label
and follows a trailing `]`. `escapeOrgLabel` / `unescapeOrgLabel` in
`packages/org/src/links.ts`. The value readers (`parsePropertyValues`,
`extractInlineLinks`) end a label at its closing `]]`, drop those characters,
and read a run of further `]` as part of the label, so the unescaped form an
older build wrote still loads as one value.

Narrowed while building: every inline link has the same fault, read from the
code (`walkLink` ends a label at its first `]]`, and the editor's link pattern
admits no `]` in a label at all), so a mention of a block titled `Q1 [draft]`
should break too. Fixing that touches 71 places that build link syntax and the
editor's pattern. Filed as its own bug. Drawer values were the case that grew
on every restart.

### B. Mixed content on the drawer line

- **Write** (`serialize-data.ts` step 6b): inline W's content when W has no
  placement, no children, no tags, one value pointing at it, and content that
  holds a link but is not a single link.
- **Parse** (`packages/org/src/property-values.ts`): a line that is not only
  links and spaces is one value, whole.
- **Load** (`load.ts`, the value insert): the backing block's content is the
  raw line and the label is its plain text. **No Library placement**, for this
  and for plain free text: placing on read is the side effect the roadmap
  warns about, and it is what makes a hand-written free-text value a pill.

### C. Counting mentions made from values

- `countBlockMentions` / `batchCountBlockMentions`: also count an unplaced
  block that a value points at and whose content links to the target,
  attributed to the value's holder.
- "Appears as <Prop>" (`getBlockReferences`): list those holders under the
  property, as a direct reference would be.
- Search `references` and value clauses: match through the same link.
- `propertyValueSuggestions`: leave out other holders' mixed values, which
  today appear with raw `[[id:` markup; `VALUE_TEXT_SQL` returns their plain
  text.

### D. Picking a suggestion still rebinds

Unchanged, as O1 decided: a pick replaces the cell, a `fixed` property must
bind to an Option, and mixed content already arrives through @-mention and
typing beside a pill.

### Not in scope

- **Children under a value** (Shift+Enter) are never written: W is unreachable
  from Root. A data loss today, separate from mixed content; filed as its own
  bug. D1 (c) is the shape that would fix it.
- **Stale value labels** after a pill target is renamed: the rename rewrites
  W's content but not `bpv.value`. B removes the case for mixed values, since
  the label is derived from the content on write.

## Verification

Unit, `org-sync/property-values-roundtrip.test.ts` (new):

1. Two values with spaces and one Library-backed value: three `:city:` lines
   in order; reload gives the same values; a second save is byte-identical.
2. The legacy space-joined line still reads as separate values.
3. A label `Q1 [draft]` survives three reloads as one value.
4. A mixed value is written on its line, reloads with its pill, and creates no
   placement.
5. Chen Ka-wing's reference count and "Appears as Director" are the same
   before and after typing beside the pill, and after a reload.

`leaf.test.ts`: the label helper both ways, and the parse rule for mixed
lines. E2E `property-value-pills.spec.ts`: type beside a pill, `ws.reopen()`,
the pill is still in the cell and still editable. Then `pnpm -r typecheck`,
`vitest`, the full e2e suite.

Done 2026-09-25: the new round-trip tests fail on the code before O5 and pass
after; 500 desktop unit tests, 110 e2e. `ACME.org` and `evalspace.org` save
byte-identically before and after the change.
