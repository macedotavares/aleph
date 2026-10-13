# Plan: creating and configuring tags and properties

> Follow-on to the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)). That program
> built the configuration model — `Fields` / `Template` / `Options`
> containers, settings as rows — for tags and definitions that already
> existed. This one builds the way in: how a tag or a property is born,
> and how one created inline elsewhere gets configured afterwards.
>
> Researched 2026-09-24 by a multi-agent pass: four code/intent readers,
> a live reproduction in a scratch Electron workspace, three independent
> flow designs, and a critic that checked each design against the code.
> Line references below are from that pass. Re-check them before editing.

---

## What the user reported

> "it's easy enough to create a new tag, simply by adding it to the Tags
> outline. it immediately appears as a tag suggestion in the # menu.
> however, the same isn't true for adding properties to it. even if i add
> a "Fields" node, nothing in there allows me to configure its
> properties. In the case of properties it's even worse because if i add
> a new property to the properties outline, there's nothing i can do with
> it. i even noticed that as soon as i click the + there, the node bullet
> seems to indicate the existence of children but once i click it, it
> changes to a regular bullet."

---

## Root causes (verified live and by reading)

### 1. A row added under Properties is a phantom, and is lost on save

- `getBlockRole` gives `property-definition` **by position** alone
  (`src/lib/block-role.ts:75-80`: parent is `PROPERTIES_BLOCK_ID`, or
  parent kind is `fields`).
- That sets `hasSettingsRows` (`OutlineItem.tsx:285-286`), which forces
  `hasHiddenContent` (`:404`) and a `propdef:` collapse key that starts
  collapsed. The bullet draws the halo (`BlockBullet.tsx:110-118`).
- `createBlock` never inserts a `property_definitions` row
  (`blocks.ts:1184-1299`). On expand, `PropertySettingsRows` finds no
  definition and returns `null` (`PropertySettingsRows.tsx:147`). The
  halo turns into a plain dot with nothing below it. **This is the
  reported bullet flip.** Reproduced: halo 80 ms after `+`, empty on
  expand, halo again on the second click.
- The serializer writes the Properties anchor from `propDefs` only and
  ignores its real placements (`packages/org/src/serialize.ts:147-173`).
  The row is **never written to the org file**. Reproduced: every
  snapshot after the add held only the pre-existing definition, and the
  row was gone after quit and reopen.
- `get_property_definitions` never lists it, so no picker offers it.

A second bug hides behind the positional fallback. The `definitionIds`
set is missing from the `useBlockDecoration` memo deps
(`useBlockDecoration.tsx:97-107`). The provider refetches only on the
global version (`PropertyDefinitionsContext.tsx:26-40`), while
`handleAppendChild` bumps only `children:<id>` (`Outliner.tsx:357`).
Removing the fallback alone would strip every definition's role until
some other dependency changed.

### 2. Nothing in the app creates a tag's `Fields` container

- The load pass `ensureTagContainers` (`org-sync/load.ts:682-746`)
  creates `Fields` only when `tag_properties` already holds bindings
  (`:718`), and `Template` only when the tag has loose children.
- The only runtime creator is `ensureTagContainer` (`blocks.ts:333-353`),
  reached only through `addTagProperty`, which has **no UI caller**.
  `useTagProperties.addProperty` / `addPropertyByName` are unused.
- The UI never sets kind `fields` or `template`. `setBlockKind` is called
  only with `search` or `null` (`useBlockMenuActions.tsx:52-71`).
- A new tag, typed in the Tags outline or made with `#`, therefore opens
  as an empty outline with only a `+` row. Reproduced.
- A block the user types and names "Fields" has kind `NULL` (decision
  #8), so the bind-on-blur (`OutlineItem.tsx:1653`, gated on
  `parentKind === FIELDS_KIND`) never fires. On the next load it is swept
  into a new `Template` container (`load.ts:734-745`).

### 3. `#tag` copies the tag's whole subtree onto the tagged block

`addTag` seeds with `deepCopySubtree(ctx, tagBlockId, blockId, …)`
(`blocks.ts:544`). The source is the **tag block**, and `deepCopySubtree`
filters only trashed blocks and property definitions
(`blocks.ts:221-230`). The broadcast path was fixed to source from
`Template` only (`blocks.ts:292-317`); `addTag` was not, and has no test.
Reproduced twice: once with a hand-typed plain "Fields", once with a real
`:KIND: fields` container, which landed on the tagged block as a plain
child named "Fields".

**Damage already in `ACME.org`** (from the user's attempts on
2026-09-24 at 19:24):

| Line | What |
|---|---|
| 3693 | `etiqueta` → `Template` → plain `Fields` → `[[id:…][autorzinho]]` |
| 3851 | `nova-etiqueta` → `Template` → plain `Fields` → `[[ref:…][autor]]` |
| 3268, 3281 | Template copies of a plain `Fields` on `novo node` and one other block (`:TEMPLATE_TAG:` set) |

`Sandbox.org` (the currently open workspace) has none.

### Further defects found on the way

- **"Turn into search node" is offered on `fields`, `template` and
  `options` containers** (`useBlockMenuActions.tsx:88` checks only
  non-search and non-protected). `setBlockKind` overwrites the kind
  (`search.ts:293-297`), so one click destroys a tag's schema or a
  property's options. Verified by reading.
- **Position keys collide.** `findOrCreateTagBlock`, `ensureTagContainer`,
  `addTagProperty`, `findOrCreatePropertyDefinition` and
  `ensureOptionsContainer` compute `MAX(CAST(position AS INTEGER))`, and
  `CAST('a5' AS INTEGER)` is `0`. Every new sibling after the first gets
  `a1`. Verified with sqlite3.
- **Deleting a definition probably does not survive reload.** `propDefs`
  has no trash filter (`serialize-data.ts:132-139`) and `load.ts:756`
  un-trashes any block present in the file. Inferred; S1 pins it with a
  test.
- **Reordering definitions is probably lost on reload.** The serializer
  orders them by `created_at` (`serialize-data.ts:131-139`). Inferred.
- `bindTypedFieldRow` runs before the sole-link → clone conversion
  (`OutlineItem.tsx:1653` vs `:1697`), so @-mentioning an existing
  property inside `Fields` mints a new definition named after the link
  markup. Inferred.
- `findOrCreatePropertyDefinition` has no trash filter
  (`blocks.ts:2592-2597`), so typing the name of a trashed definition
  binds the trashed one.
- `createPlacement` and `convertToClone` into `Fields` do not reconcile
  `tag_properties` (`placements.ts:316-345, 515`). Paste-as-ref leaves
  the schema stale.
- A row typed in the Tags outline is not canonicalised
  (`OutlineItem.tsx:1335` does it only for `#`). A name with a space is
  probably dropped on reload, because `parseHeadingTags` accepts only
  `[\p{Alphabetic}\p{Nd}_-]` (`packages/org/src/heading-tags.ts:13,24`).
  Renaming a tag row calls `updateBlock` only; `renameTag`
  (`blocks.ts:576`) has no renderer caller, so tagged blocks keep the old
  name.
- The loose-children sweep (`load.ts:704-707`) has no trash filter and
  treats `search` children as loose, so a search node placed on a tag
  page is swept into `Template` and seeded onto tagged blocks.

---

## Decisions (locked 2026-09-24)

| # | Question | Chosen |
|---|---|---|
| C1 | How a tag page shows where fields and template content go | **Labelled add rows.** `+ Add field` and `+ Add template content` on every tag page. The first click creates the real `:KIND:` container. |
| C2 | A plain block created directly under a tag | **Goes into `Template` at creation time**, matching what the next load already does. The load pass stays byte-identical. |
| C3 | A block typed as "Fields" / "Template" under a tag lacking that container | **Auto-convert on blur, plus a "Turn into Fields / Template" menu entry.** |
| C4 | Tag names typed in the Tags outline, and renames | **Canonicalise to lowercase-kebab on blur; renames go through `renameTag` with undo.** |

Defaults taken without a question (the user may still override):

- **C5** — An ad-hoc key promoted to a property starts as **Text**, with
  its settings rows open.
- **C6** — **S1 and S2 run now**, as integrity fixes ahead of the frozen
  O-queue. They stop live data loss and depend on none of C1–C4.

### C3 amends decision #8

Decision #8 says containers are identified by `:KIND:`, never by name,
so an Emacs typo cannot destroy a schema. C3 keeps that at load: the
loader never promotes a heading by its text. The name acts **once, at
authoring time in the app**, when the user leaves a direct child of a tag
whose text case-folds to `fields` or `template` and the tag has no live
container of that kind. After conversion, renaming the row changes
nothing. Record this under #8 in `tag-property-outline.md` when S3 ships.

### Lazy-ID rule gains a fifth condition

A `:KIND:` container needs a stable `:ID:`. CLAUDE.md's serialization
rules list four conditions. S3 adds "it has a reserved `:KIND:`"
(`fields`, `template`, `options`, `search`) as the fifth, in the same
commit.

---

## The flows

### F1 — Create a tag in the Tags outline and give it fields

1. Schema › Tags: `+`, type `Recipe`, leave the row. It becomes `recipe`
   (C4) and is in the `#` menu at once (works today).
2. Click the row's bullet, or any `#recipe` pill. The tag page opens.
3. Below the children: `+ Add field` and `+ Add template content` (C1),
   replacing today's bare `+` (`Outliner.tsx:382`).
4. `+ Add field` creates the real `Fields` container with one focused
   empty child. Type `servings`, press Enter. The row binds
   (`bindTypedFieldRow`, works today); Enter again gives the next field.
5. A freshly minted definition opens its settings rows once
   (Type · Text, Multi · Multiple).
6. `+ Add field` stays below, so a tag whose fields were all deleted
   still shows the next step.

```
recipe
  ▾ Fields
      ◇ servings · optional
  + Add field
  + Add template content
── References ──
▸ Tagged with this (3)
```

Org file: `*** recipe` stays bare until step 4. Then
`**** Fields` (`:ID:` / `:CREATED:` / `:KIND: fields`) holding
`***** [[ref:<id>][servings]]`, and `*** servings` under Properties with
`:TYPE: text` / `:MULTI: true`. No `Template` heading until template
content exists. `tag-containers.test.ts:178` ("a bare tag has no
containers") still holds.

### F2 — Create a property in the Properties outline and configure it

1. Schema › Properties: `+`. The row is a **real definition from
   creation**, with placeholder `Property name`, and its Type / Multi /
   Values / Suggest rows open below it. The halo is truthful.
2. Type `cuisine`, leave the row.
3. Click `Text` to pick a type; click `Multiple` to pick Single.
4. Values · Fixed options creates the real `Options` row
   (`ensureOptionsContainer`, works today). Type `italian`, `thai` as its
   children. For options drawn from a query, turn a **child** of Options
   into a search node (case A in `tag-property-outline.md` §10a).
5. A name already taken shows an inline error; the text stays, and the
   row is not auto-trashed.
6. Leaving the row empty auto-trashes it, as today
   (`OutlineItem.tsx:1672-1695`). An empty-named definition is never
   written.

Org file: `*** cuisine` with `:ID:` / `:CREATED:` / `:TYPE: text` /
`:MULTI: false` / `:VALUES: fixed`, then `**** Options` (`:KIND: options`)
with `***** italian` / `***** thai`. A trashed definition is not written.
Order follows the outline (a one-time reorder diff on first save).

### F3 — Add a field to a tag: pick an existing property, or create one

1. `+ Add field`, or Enter after the last field.
2. Type `sta`. A picker lists matching definitions with their type,
   greys out ones already bound to this tag, and ranks first the keys
   already used on blocks carrying this tag. Last entry:
   `Create property "sta"`.
3. Enter on `status` binds it. Enter on Create, or leaving the row,
   mints a new one (settings open once).
4. Click `optional` to toggle required (works today).

Every one of these gives the same binding:
- @-mention or `[[link]]` the definition as the row's sole content.
- Paste it as a reference.
- Drag it from the Properties outline into `Fields`. The definition stays
  in Properties; the drop becomes a reference.

A sole link to something that is not a definition mints nothing. It
falls through to the ordinary sole-link → clone behaviour and shows a
muted `not a property` word.

After binding, every block already tagged shows the new empty property
row at once, with no wait for the load pass (`load.ts:906-921`).

### F4 — Configure a tag created inline with `#`

Click the `#book` pill, or the `book` row in Schema › Tags. The same page
as F1 opens, with the labelled add rows. Inline and manual tags are the
same bare block (`findOrCreateTagBlock`), so nothing else is needed.
Optional: the pill's context menu gets `Configure #book`.

Tagging a block with `#book` later copies **only `Template` content**.
`Fields` is never copied.

### F5 — Configure a property created inline

- **It has a definition** — expand its name pill in a block's Properties
  pane, or click to hoist, and set Type / Multi / Values there. Works
  today (`BlockPropertiesSection.tsx:124-136`).
- **It is an ad-hoc drawer key** (no definition, `property_id NULL`) —
  today an inert span (`BlockPropertiesSection.tsx:137-139`). It becomes
  a muted row with an `ad hoc` word; right-click → `Turn into property`.
  A definition named after the key is created (C5: Text), every
  NULL-linked row with that key is linked to it, and its settings open
  once. One undo step.

A key that is not slug-shaped (e.g. `:Mood:`) is rewritten to its slug on
the next save. The round-trip test pins that one-time diff.

### F6 — Promote a property on tagged blocks into the tag's Fields

On a `#recipe` block, right-click `cuisine` in the Properties pane →
`Add to #recipe fields` (one entry per tag on the block that does not
bind it). An ad-hoc key runs F5 first, in the same undo step. Values are
kept. The same result is reachable from the tag side: the F3 picker ranks
`cuisine` first. `addTagProperty` already implements the whole behaviour
(`blocks.ts:1774-1862`) with undo (`history-store.ts:283-320`); this gives
it its first UI caller.

### F7 — A block typed "Fields" or "Template" under a tag, or any other loose child

**Revised 2026-10-13** (Miguel's answer): a tag has its Fields from the
start, and a row typed "Fields" goes into Template like any other row.
Only "Template" still makes its container by name; "Turn into Fields" on
the row's menu stays for a tag made before then.


1. On a tag with no `Fields`, typing `Fields` in a direct child and
   leaving the row converts it into the real container (C3). Its children
   bind one by one. Children that are not definition-shaped (they have
   children, or link to a non-definition) stay, with a muted `not a field`
   word.
2. Right-click any direct child of a tag lacking that container:
   `Turn into Fields` / `Turn into Template`.
3. Any other plain child created directly under a tag — by Enter, paste
   or drag — lands inside `Template` at creation (C2), with focus and
   caret kept.

A heading typed in Emacs as "Fields" without `:KIND:` is never promoted at
load.

---

## Stages (one PR each)

### S1 — Properties integrity and the bullet flip (✅ shipped 2026-09-24)

**As built.** Where it differs from the list below, this paragraph wins.

- **Leaving Properties is refused, always** (decided 2026-09-24, after a
  first cut that let an unused definition on its defaults turn back into
  a plain block). The only ways out on that screen are Tab and a drag onto
  another property, and both are almost always accidents. The one
  exception is undo of a move that brought a plain block in (Shift+Tab out
  of a definition's subtree): history replay passes `undoingPromotion`,
  and the block goes back to being plain. Moving in is refused for a block a definition
  cannot hold: one placed elsewhere too, tagged, carrying values, or of a
  reserved kind. A new placement under Properties is refused except to put
  back the row of a definition that lost it (the undo of removing it).
  All in `electron/main/services/properties-anchor.ts`.
- **Deleted definitions came back on reload.** The plan called this
  inferred; a test against the old code confirmed it.
- **Every definition's canonical home is Properties** in the serializer's
  clone map, so a definition whose Properties row was removed is written
  once, with its other placements as links. Before, it could be written in
  full twice under the same `:ID:`.
- **A nameless definition is dropped only when nothing uses it.** A first
  cut dropped every nameless one and broke `ACME.org`: `album` binds one
  (the schema-loss leftover), and the binding dangled.
- **Position keys** for the two creators that write under Properties
  (`findOrCreatePropertyDefinition`, `createPropertyDefinition`) moved into
  S1. The serializer now follows outline order, and those two gave every
  new definition the same key. The other three creators stay in S2.
- **Undo of creation** needed nothing new: the recorded `createBlock`
  inverts to a trash, and a trashed definition is not written.
- **Gating `hasSettingsRows`** needed no separate change: the role itself
  is now gated on the definition set.
- **Settings open while the definition has no name**, from `OutlineItem`,
  which covers `+`, Enter and paste alike.
- **Name taken** is shown as a `chip--warning` word on the row
  (`useBlockEditor` keeps the refusal as state); the text stays in the
  editor.
- Verified: 19 cases in `org-sync/properties-anchor.test.ts` (13 fail on
  the old code), 3 in `e2e/properties-anchor.spec.ts`, full suites green.
  Copies of `ACME.org` and `Sandbox.org` serialize byte-identically to the
  old code and stay byte-stable across a second pass, 55 bindings before
  and after.

**Planned:**


Depends on no decision. Stops live data loss.

- `ensureDefinitionRow(ctx, blockId)` in `blocks.ts`, inserting
  `property_definitions` with the defaults `findOrCreatePropertyDefinition`
  uses. Called from `createBlock` and from `movePlacement` /
  `createPlacement` when the destination parent is `PROPERTIES_BLOCK_ID`.
  Reuse or delete the orphaned `usePropertyDefinitions.create` /
  `createPropertyDefinition` IPC.
- Define leaving Properties: a definition dragged out becomes a
  reference, and its home placement stays.
- `serialize-data.ts:132-139`: skip trashed and empty-named definitions;
  order by the anchor's placement position.
- `serialize.ts:147-173` safety net: a real Properties placement with no
  definition is written as a plain heading, which the loader promotes
  (`load.ts:217-279`). No path can lose a row.
- Bullet flip, **one commit**, because each piece alone regresses
  something:
  1. `block-role.ts:75-80`: positional checks only when
     `isPropertyDefinition` is `undefined`.
  2. `useBlockDecoration.tsx:97-107`: add `definitionIds` to the memo
     deps.
  3. `PropertyDefinitionsContext.tsx:26-40`: also refetch on a
     `property-definitions` topic, bumped by every definition-creating
     call.
  4. `OutlineItem.tsx:285-286`: gate `hasSettingsRows` on the id being in
     the definition set.
- Settings rows open on birth (`Outliner.tsx:349-359`).
- Inline collision error on blur; the text stays.
- Undo: the `createBlock` receipt removes the definition row too
  (`undo-coverage.md:37` lists this gesture as owed).
- Tests: create under Properties → set type → serialize → reload → same
  type; trash → reload → stays gone; reorder → reload → same order.
  e2e: `+` under Properties shows a halo that expands to settings; a row
  typed in `Fields` shows a plain dot until bound.

### S2 — Tag and binding integrity (✅ shipped 2026-09-24)

**As built.** Where it differs from the list below, this paragraph wins.

- **Dropped: "a definition dropped into Fields from Properties becomes a
  reference".** Moving a definition out of Properties is refused since S1,
  and no screen shows Properties and a tag's Fields side by side to drag
  between. Pasting a definition into Fields as a reference binds it.
- **Seeding goes both ways.** `reconcileTagFields` diffs the bindings it
  replaces: a new binding seeds its row on every tagged block, a removed
  one unseeds it (empty rows go, rows with values are kept as
  `trashed`). `restoreBlock` reconciles too, so restoring a trashed
  definition binds it again.
- **Also guarded:** `convertToClone` under Properties (it would trash a
  definition), and "Turn into search node" on a definition (the
  synthesised heading has no room for `:KIND:`). `setBlockKind` refuses
  both server-side.
- **Loader sweep** takes only plain, live children (kind NULL, not
  trashed), and numbers them after what `Template` already holds. Copies
  of `ACME.org` and `Sandbox.org` still serialize byte-identically to the
  pre-S1 code.
- **`ACME.org` repair**, backup at
  `ACME.org.pre-template-copy-cleanup-20260924.bak`: the two
  `:TEMPLATE_TAG:` copies on `novo node` and `isto` are removed. The two
  hand-typed plain `Fields` blocks inside the `etiqueta` and
  `nova-etiqueta` Templates are left for the user; S3's
  `Turn into Fields` converts them.
- Verified: 15 cases in `org-sync/tag-integrity.test.ts` (12 fail on the
  old code), a menu case in `e2e/tag-page.spec.ts`, full suites green.

**Planned:**


Depends on no decision.

- `addTag` (`blocks.ts:544`) sources `deepCopySubtree` from
  `getTagContainer(tagBlockId, TEMPLATE_KIND)` and returns when it is
  null, mirroring `syncTagTemplate`. First `addTag` test, with a fixture
  that has both containers.
- Position keys via `generateKeyBetween` over the text `MAX(position)`
  in `findOrCreateTagBlock`, `ensureTagContainer`, `addTagProperty`,
  `findOrCreatePropertyDefinition`, `ensureOptionsContainer`.
- `reconcileTagFields` from `createPlacement` and `convertToClone` when
  the parent has kind `fields`.
- Extract `seedTagBindingRows(tag, defId)` from `addTagProperty`
  (`blocks.ts:1826-1851`) and call it from `reconcileTagFields`, so
  tagged blocks show a new field at once.
- `bindTypedFieldRow`: resolve a sole link first; bind by id when it
  names a definition.
- `findOrCreatePropertyDefinition` excludes trashed definitions.
- A definition dropped into `Fields` from Properties becomes a reference.
- Guard: no `Turn into search node` on `fields` / `template` / `options`
  containers.
- The loose-children sweep skips trashed and `search` children.
- One-off repair of `ACME.org`, with a backup first: remove the two
  `:TEMPLATE_TAG:` copies at 3268 / 3281, and hand the two plain `Fields`
  blocks inside `etiqueta` / `nova-etiqueta` templates to the user for a
  decision (S3's `Turn into Fields` would convert them).

### S3 — Tag slots: F1, F4, F7 (✅ shipped 2026-09-24)

**As built.** Where it differs from the list below, this paragraph wins.

- **C2 and C3 meet at the row's name, so routing waits for it.** An EMPTY
  row created directly on a tag stays there while the user types; when
  they leave it, `settleTagChild` makes it the container its name asks for
  or moves it into Template. A NAMED row (paste, Enter mid-text), a drag
  onto the tag, and a paste-as-reference go into Template at once
  (`routeUnderTag`). Routing at creation alone would have put every typed
  "Fields" inside Template before its name was known.
- **Two moves onto a tag are refused, not relocated:** Shift+Tab out of
  the tag's own Template (routing would only put it back at the end), and
  a bound field out of Fields.
- **`Turn into Fields` also works from inside Template**, which is where
  the load pass had already put a hand-typed "Fields" — the ACME.org case.
  It lifts the block up beside Template, removes its copies from tagged
  blocks, and binds its rows. A row with its own subtree is left unbound.
- **Undo** follows the `bindTypedFieldRow` pattern: a receipt naming every
  id, `unsettleTagChild` to reverse it, redo re-runs and keeps the fresh
  receipt. The two add rows push one batch (the row, and the container
  when it was made). Verified in the packaged app: four undos go back past
  the tag's creation, four redos rebuild it with the bound field.
- **Tag renames.** `renameTag` now also renames the tag row when it still
  holds the old name (undo's direction) and moves template copies'
  `template_tag`. A tag row cannot take another tag's name: `updateBlock`
  refuses, the row shows "name taken", and a refused rename puts the old
  name back on blur. `canonicalTagName` is one function in shared,
  replacing three copies.
- The lazy-ID fifth condition is in CLAUDE.md and decision #8 carries the
  C3 amendment.
- Verified: 15 cases in `org-sync/tag-authoring.test.ts`, 3 in
  `e2e/tag-authoring.spec.ts`, full suites green (418 unit, 40 e2e). The
  real workspaces still serialize byte-identically.

**Planned:**


- Shared type `AddTagSlotRow { tagBlockId, kind: 'fields' | 'template' }`
  → `{ containerId, block }`.
- `addTagSlotRow` service: `ensureTagContainer` + `createBlock` under it,
  one transaction; IPC, `LocalDataService`, recorded data service; an
  id-stable undo receipt that trashes the row, and the container when
  this call created it.
- `AddBlockRow` gains an optional `label` prop (visible text and
  aria-label). On a hoisted tag page (`hoistParentId === TAGS_BLOCK_ID`)
  the Outliner renders the two labelled rows (C1).
- Runtime routing (C2): `createBlock` / `movePlacement` /
  `createPlacement` with a tag block as parent and a kind-NULL block land
  in `ensureTagContainer(TEMPLATE)`. The loader is untouched.
- `promoteToTagContainer(blockId, kind)`: parent is a direct child of
  `TAGS_BLOCK_ID`, no live container of that kind exists; `setBlockKind`
  then bind each child (fields) or `syncTagTemplate` (template), one
  undo receipt. Wired to the blur hook beside `OutlineItem.tsx:1653` (C3)
  and to menu entries in `useBlockMenuActions`.
- Tags outline: canonicalise names on blur; renames of tag rows go
  through `renameTag` with undo (C4, `undo-coverage.md:24`). Round-trip
  test first confirms the reload break for names with spaces.
- CLAUDE.md lazy-ID rule: fifth condition. `tag-property-outline.md`
  decision #8: the C3 amendment.
- `row-consistency.spec.ts` cases for the labelled rows and a newly
  bound field.

### S4 — Property picker in Fields: F3 (✅ shipped 2026-09-24)

**Planned in [`fields-property-picker.md`](./fields-property-picker.md)** (2026-09-24).

Touches the pill/caret surface, which carries a standing "plan before
code" note, so it gets its own plan file before coding.

- `searchPropertyDefinitions(query, tag)` IPC, trash-excluded, ranked by
  usage on blocks carrying the tag.
- A property-name mode through `rowGestures.onEditorKeyDown`, active only
  when `parentKind === FIELDS_KIND`, following `useMentionTagPopups`'
  tags → mentions → surface order.
- `bindFieldRowTo(blockId, defId)`, sharing `bindTypedFieldRow`'s
  replacement body and receipt.
- Delete `useTagSchema` and `useTagProperties.addPropertyByName`, or
  route through them.

### S5 — Ad-hoc promotion and usage-site entries: F5, F6 (✅ shipped 2026-09-24)

**As built.** Where it differs from the list below, this paragraph wins.

- **`BlockProperty.propertyId` is `string | null` in the shared type.** It
  had always been null at runtime for an ad-hoc key while the type said
  string; the contract now says what the data does.
- **Merging.** A block that already has a row for the definition keeps it;
  the ad-hoc row's values move into it (after its own, positions being
  unique per row) and the emptied ad-hoc row writes nothing. Undo moves
  them back to their original positions.
- **"Add to #tag fields"** is one undo step through `recordAddToTagFields`
  (promote first for an ad-hoc key). On a definition's key it reaches the
  row's menu through a new `menuExtras` prop on `OutlineItem`, passed to
  `BlockContextMenu` — a context decoration on the one row primitive.
- **The ad-hoc key cell** (`AdhocKeyCell`) is the documented §10
  exception: no block to render. Its "ad hoc" word is the
  `binding-required-word` primitive and opens the same menu.
- **Ad-hoc keys joined the Fields picker** ("Create property from …", with
  its count), ranked after the used definitions and capped at three.
- **"Configure #tag" on tag pills was not built.** Clicking a pill already
  opens the tag's page, which is where configuring happens; a menu entry
  would duplicate it.
- Deleted: the `setBlockProperty` chain and its history command — no UI
  caller since the value cells stopped using it.
- `spec.md` §5.4/§5.5 describe the creation flows.
- Verified: 7 unit cases (`org-sync/adhoc-properties.test.ts`, including
  the slug round-trip and byte-stability), 4 e2e
  (`e2e/adhoc-properties.spec.ts`), full suites green.

**The stage breakdown is complete: S1–S5 shipped 2026-09-24.**

**Planned:**


- `promoteAdhocKey(key)`: `findOrCreatePropertyDefinition(key)`, relink
  every `block_properties` row with that key and `property_id IS NULL`,
  sync. Undo receipt holds the definition id and the relinked rows.
- The ad-hoc key row with `Turn into property`. An ad-hoc key has no
  block, so this is a documented §10 exception in the commit message.
- `Add to #tag fields` on property pills, calling
  `useTagProperties(tag).addProperty`.
- Optional `Configure #tag` on tag pills.
- Slug round-trip test for promoted keys.
- Delete `useBlockProperties.setProperty` and its IPC if nothing uses
  them.
- `spec.md` (tag and property sections) gains the creation flows.

---

## Open questions (unscheduled)

- **Deleting a definition**: what happens to its bindings (trash
  reconciles `Fields` at runtime), to values on blocks, and whether a
  confirm lists usage as tag deletion does (`tag-deletion.md:78-85`).
- **Renaming a definition** re-slugs every drawer key on the next save
  (`serialize-data.ts:175-178`): correct, a large diff, no test.
  Renaming a binding clone inside `Fields` renames the global definition.
- **One definition in two tags' Fields**: a Type change from either tag
  changes it everywhere, and nothing warns "used by N tags" while editing
  settings (audit V7, `UsedByTagsSubsection`).
- **Emptied containers**: trash a `Fields` / `Template` when its last
  child goes, or keep it. With `+ Add field` always present, trashing is
  safe.
- **Switching Fixed back to Freeform** keeps the `Options` container
  (`property-value-modes.md:187-196`); whether it should then look inert
  is unspecified.
