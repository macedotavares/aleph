# T7 — Tag inheritance

`docs/roadmap.md`, phase 1, T7: "`#engineering-task` extends `#task` and
inherits its fields and template." `TASKS.md`, Next up: "A tag extends
another and inherits its fields and template; the child's field wins on a
name collision." Planned 2026-09-30.

**Status: shipped 2026-09-30.** The three questions were answered the same
day, each as recommended: a child's blocks count as the parent's everywhere a
tag stands for a set, a tag can extend several tags, and the child's page
shows the inherited fields in its `Fields`. Checked by
`services/tag-inheritance.test.ts` (20 cases) and `e2e/tag-extends.spec.ts`.
Where the build differs from the text below is under As built, at the end.

## What the code changes about the sketch

Three facts from the code reshape the stage.

1. **A name collision is one field.** Definitions are workspace-global and
   matched by name (spec §5.5). `priority` on `#task` and `priority` on
   `#engineering-task` are one definition with one type. Two tags that bind
   it differ only in the binding: its `required` flag and its place in the
   order (`tag_properties`). So "the child wins" is about the binding. A
   child that binds an inherited field again sets its Required flag and its
   position for the child's blocks.
2. **Tags are blocks with ids.** The sketch's `tags` table with an `extends`
   column predates tags as blocks under Tags. The link lives on the
   tag block's drawer, beside `:COLOR:`, and the index keys it by the tag
   block's id, as `tag_colors` does. A rename then touches nothing in the
   index.
3. **Field rows and template rows are materialized.** A tagged block's empty
   field rows are real `block_properties` rows, seeded when the tag is
   applied (`addTag`), when a binding is added (`seedTagBindingRows`) and at
   load (step 8 of the loader's repair passes). Template rows are real copies
   (`template_tag`, `template_source_id`). Inheritance plugs into those write
   sites. A block's own reads stay as they are.

One latent bug sits on the path. `removeTag` and `unseedTagBindingRows`
drop a block's empty row for a field even when another tag on the same block
binds it: take `#a` off a block carrying `#a` and `#b`, both binding
`priority`, and the `priority` row goes. With inheritance every block
carrying a child also answers to its parent's fields, so the case becomes
common. The stage fixes it (Seeding, below).

## Decide first

**Q1. Is a child's block one of the parent's?** Tana says yes: a search for
a tag returns every node tagged with it or with a tag that extends it. In
Aleph that reaches every place a tag stands for a set of blocks: a search
node's tag clause, and with it a Search result property scoped to `#task`,
which would offer `#engineering-task` nodes too; the tag's "Tagged with
this" in References; its count in the Tags outline; "on N #task blocks" in
the field picker; the delete warning's count. A block's chips and bullet
still show only the tags it carries. The other answer keeps inheritance to
fields and template, and a search for `#task` finds blocks tagged `#task`
alone.
Recommended: yes, everywhere a tag stands for a set. **Answered 2026-09-30:
yes.**

**Q2. One parent or several?** The roadmap says "the tag it extends", and
Tana's documentation doesn't say. With global definitions several parents
cost little. Fields are a union. A template reached along two paths is
copied once (Seeding). The drawer holds a list, `:EXTENDS: task engineering`,
since a tag's name has no spaces. The cost is in two places: the Extends row
becomes a multi-pick, and a field two parents bind with different Required
flags needs a rule (required if either requires it).
Recommended: several. **Answered 2026-09-30: several.**

**Q3. What the child's page shows of its parents.**
(a) The inherited fields at the top of the child's `Fields`, each marked
"from #task" and read-only there: the row opens the definition, the mark
opens the parent tag. (b) Only the `◦ Extends` row naming the parents; the
inherited fields show on tagged blocks alone.
(a) shows on one page what a tagged block will get. Its rows aren't
placements under `Fields`, so they are drawn through `OutlineItem` with an
`inherited` decoration (rule §10), the way a search node draws its results.
Template rows stay on the parent's page in both answers: they are content,
and a chain of them would crowd the child's page.
Recommended: (a). **Answered 2026-09-30: (a).**

Settled without a question: the roadmap asks the next schema-changing PR to
split `db/migrations.ts` into one file per migration (rule §6), or say why
not. T7 adds a table, so its first commit is that split: a move, with every
migration's text unchanged. V27 then lands as a file of its own.

## The org file

A tag block's drawer gains `:EXTENDS:`, after `:COLOR:`:

```org
*** Tags
**** engineering_task
:PROPERTIES:
:ID: 5c1e…
:CREATED: [2026-09-30 Wed 14:02]
:UPDATED: [2026-09-30 Wed 14:05]
:COLOR: indigo
:EXTENDS: task
:END:
***** Fields
```

- The parents are written by their current names at every save, in the
  order the user gave them, and resolved at load once every tag block is
  read. A rename reaches the file at the next save with no rewrite pass.
- A name that matches no tag creates the tag block, as a tag in a headline
  does (`findOrCreateTagBlock`).
- A cycle can only come from an edit outside Aleph, since the picker never
  offers one. The loader walks the tags in file order and drops the link
  that closes a cycle. The next save writes the file without it.
- Only a tag block carries the key, as with `:COLOR:`: one read on any other
  heading is never written back. `EXTENDS` joins the reserved names in
  `org/src/types.ts`.
- Org gives the key no meaning. In Emacs it reads as a plain property.

## The index

V27 adds one table:

```sql
CREATE TABLE tag_extends (
  tag_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  parent_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  PRIMARY KEY (tag_id, parent_id)
);
```

and two views, keyed by name, because `block_tags` and `tag_properties` are:

- `tag_lineage(tag, ancestor, depth)`: every live tag with itself at depth 0
  and each ancestor above it, a recursive CTE over `tag_extends` joined to
  the tag blocks' names. A trashed tag drops out, and the tags below it lose
  what came through it.
- `effective_tag_properties(tag, property_id, required, position, from_tag)`:
  a tag's own bindings and its ancestors'. On a field reached more than once
  the nearest binding decides its flag and its position; depth 0 is the
  tag's own. Two bindings at the same depth, through two parents: required
  if either is. The order runs from the farthest ancestor's fields to the
  tag's own, each in its `Fields` order.

One module, `services/tag-lineage.ts`, owns every write to `tag_extends`
(`setTagExtends`) and wraps the views for the services that need them. A
write refuses a parent that is the tag itself or any tag below it, the check
`isInsideItself` makes for moves.

## Seeding

**Fields.** Every site that seeds or unseeds a block's field rows goes
through one function, `reconcileBlockFields(db, blockIds, now)`. For each
block it compares the fields its tags bind, effective, with its rows whose
source is `'tag'`. A missing row is seeded, or revived from `'trashed'`. A
row whose field no tag of the block binds any more is dropped when empty and
kept with its value otherwise, as each caller keeps it today. The callers:
`addTag`, `removeTag`, `reconcileTagFields` (a binding added, removed or
reordered in `Fields`), `deleteTag`, `setTagExtends`, and the loader's step
8. The blocks each one passes are those carrying the tag or any tag below it
(`tag_lineage`). `seedTagBindingRows` and `unseedTagBindingRows` go. This is
also the fix for the latent bug above.

**Template.**
- A copy is marked with its source tag, the tag whose `Template` holds the
  row (`template_tag`). Today the source and the applied tag are always the
  same, so a workspace without inheritance writes the same file.
- Applying a tag seeds the templates along its lineage, the farthest
  ancestor first. The idempotency check becomes "(block, source tag) already
  seeded", so a block carrying both `#task` and `#engineering-task`, or a tag
  that reaches `#task` through two parents, gets `#task`'s rows once.
- `syncTagTemplate(tag)`, run when a row is added to a Template, reaches the
  blocks carrying the tag or any tag below it.
- Template copies float to the top of the block
  (`promoteTemplateChildrenToTop`), the farthest ancestor's rows first.
- A seeded row's bullet takes its source tag's colour (spec §5.4). On an
  `#engineering-task` block, `#task`'s rows are in `#task`'s colour and the
  child's own rows in the child's. The colour says where a row came from.

**Changing the link.** Setting Extends on a tag in use seeds the new
parents' fields and templates onto every block carrying the tag or any tag
below it, as binding a field reaches every tagged block today. Removing a
parent drops the empty field rows no remaining tag binds and leaves template
copies in place, as removing a tag does.

## Sets (Q1)

With Q1 answered yes, one change covers search. The tag clause's
`bt.tag IN (…)` and `bt.tag = ?` read through `tag_lineage`
(`search.ts:165–187`), so a `#task` clause matches the blocks of every tag
below `#task`. The Search result type's options and its "+ New" run the same
search. The other set readers take the same view: `getBlocksByTag` ("Tagged
with this"), the Tags outline's count (`placements.ts`), the field picker's
"on N #tag blocks", and `getTagUsage` (the delete warning).

Unchanged in either answer: a block's chips, its bullet blend, the graph's
tag rings, and Library filing, where any user tag files a block.

`getTagsWithProperties`, the search panel's tag suggestions under Match all,
reads effective bindings in either answer: `#engineering-task` has
`priority` through `#task`.

## The tag's page

- **`◦ Extends`**, a settings row after `◦ Colour` in `TagSettingsRows`,
  drawn under the tag's row and under its hoisted title, as Colour is. Its
  value is the parents' names, or "None". The pick is `ChipPicker` (D21),
  the tag picker the search clause uses, so the row adds no primitive. The
  tag itself and every tag below it are muted in the list (`.is-muted`) with
  "extends this" as their meta, and can't be picked.
- **Inherited fields** (Q3 (a)): at the top of `Fields`, one `OutlineItem`
  per inherited definition, with an `inherited` decoration. The field's
  glyph is dimmed, a "from #task" mark follows the name, and the row takes
  no drag, no edit and no delete; Tab and Enter do nothing there. Typing an
  inherited field's name into the child's `Fields` binds it on the child,
  and it moves into the child's own rows with the child's Required flag.
- **References.** A tag's References gain "Extended by", the tags that
  extend it, so a parent's page leads to its children.

## Rename, delete, undo

- **Rename**: nothing to do. The index holds ids, and the file takes the new
  name at the next save.
- **Delete**: deleting `#task` removes it from the Extends of every tag that
  names it. Their blocks lose `#task`'s empty field rows and keep its
  template copies, by the delete's own rule. The warning adds "N tags extend
  it". One undo restores the links with everything else.
- **Undo**: `setTagExtends` is recorded, with a receipt of the field rows
  and template copies it seeded, so one undo takes the link and what it
  made. (Choosing a tag's colour isn't recorded, per the undo item in
  `TASKS.md`. Extends writes rows onto many blocks, so it has to be.)

## Later stages

- **T9** (tag-driven tasks): a task-making tag makes the blocks of every tag
  below it tasks too, read through `tag_lineage`. T9's plan settles which
  status field wins when two tags in one lineage map the checkbox.
- **X1** (export): Markdown and OPML write the fields a block has, so
  nothing there is specific to inheritance. An org export of a tag carries
  its `:EXTENDS:`.

## Not in this stage

- Dropping an inherited field on a child ("`#someday-task` has no
  due-date"). A child can change an inherited field's Required flag. The
  field itself stays.
- Overriding an inherited template row on the child. Both tags' rows are
  copied.
- An edge between a tag and its parent in the graph.

## Tests

Org file → SQLite index sync is a critical path (CLAUDE.md), so the file
side is tested first.

- `org-sync/tag-extends.test.ts`: load → save → load is byte-stable with
  `:EXTENDS:`, one parent and several, in order; a name that matches no tag
  creates it; a hand-written cycle loads with its closing link dropped; a
  workspace with no `:EXTENDS:` saves byte for byte as before.
- `tag-lineage.test.ts`: effective bindings, own and inherited, over three
  levels; the nearest binding's flag wins; two parents give a union,
  required if either is; a trashed parent drops out; `setTagExtends`
  refuses a cycle.
- `reconcile-block-fields.test.ts`: the latent bug (`#a` and `#b` both bind
  `priority`, `#a` comes off, the row stays); applying a child seeds its
  parent's fields; setting Extends on a tag in use seeds its blocks;
  removing it drops the empty rows and keeps the valued ones; template
  copies land once per (block, source tag), a diamond included.
- `search.test.ts`, with Q1 yes: a `#task` clause finds `#engineering-task`
  blocks, and a Search result property scoped to `#task` offers them.
- `e2e/tag-extends.spec.ts`, the roadmap's verification: `#task` with
  `priority` and `due-date`, `#engineering-task` extending it and adding
  `repo`; tag a row `#engineering-task` and all three fields seed; the file
  agrees; a reopen keeps it; undo of Extends takes the seeded rows away; the
  picker offers no cycle.
- The verification template's References case: "Tagged with this" on
  `#task` (Q1 yes) and "Extended by".

## Docs

- Spec §5.4 loses "Not built: inheritance" and gains an Inheritance
  paragraph; §5.5 notes which binding decides a field's flag.
- CLAUDE.md, serialization rule 1: a tag block's drawer carries `:COLOR:`
  and `:EXTENDS:`. The key order there lists neither today; `:COLOR:` was
  left out when tag colours shipped.
- `docs/roadmap.md`: T7 marked shipped, its write-up moved to
  `docs/archive/roadmap-shipped.md`. `TASKS.md`: the T7 item checked.

## Size

M, as the roadmap has it, at its upper end with Q1 yes and Q3 (a). The
pieces: the migrations split and V27 (S); the file and the loader (S); the
lineage views and `reconcileBlockFields`, where most of the risk sits since
every seeding site moves onto it (S–M); template lineage (S); sets in
search and References (S); the Extends row and the inherited rows (M);
tests (S–M).

## As built

What differs from the plan above, and why.

- **The views are smaller.** `effective_tag_properties` holds `(tag,
  property_id, required, depth)`. The order of a tag's inherited fields and
  the tag each comes from are worked out in code (`inheritedTagFields`,
  `services/tag-lineage.ts`), where the order rule is easier to read than in
  SQL. The Required flag on a block's properties is read in code too
  (`requiredFieldIds`): the view inside the per-row `EXISTS` of
  `getBlockProperties` made the read five times slower, 62 ms against 11 over
  the 213 tagged blocks of a copy of `ACME.org`. In code it takes 15 ms, and
  39 ms with every tag of that workspace extending one parent.
- **A tag that inherits fields gets a `Fields` container**, so the inherited
  rows have somewhere to show: from the loader's pass 3b, from a change to
  Extends, and from a parent's binding change. A tag made only to extend
  another would otherwise show none of what its blocks get.
- **Taking a tag off a block** now marks a filled field no remaining tag
  binds as no longer in the tag's schema (`'trashed'`), as unbinding the
  field and deleting the tag already did. It used to leave the row looking
  bound until the next launch. One rule for every seeding site
  (`reconcileBlockFields`, `services/tag-fields.ts`).
- **The picker leaves the tag itself out**, where the plan had it muted. A
  tag below is muted with "extends this", and a pick on it does nothing.
- **The delete warning's block count stays the tag's own carriers**, the
  blocks that lose the tag. The plan listed `getTagUsage` with the set
  readers; blocks of a child tag keep their tag and lose only the inherited
  fields, which the warning says in a sentence of its own ("Those tags lose
  the fields it gave them").
- **Deleting a parent keeps its `tag_extends` rows**, as `tag_colors` keeps
  a trashed tag's colour: the trashed tag drops out of the views, the writer
  leaves it out of every `:EXTENDS:`, and restoring it brings the links back.
- **The field picker doesn't grey out an inherited field.** Binding it on
  the child is how the child sets its own Required flag.
- **An inherited row opens no settings rows** (`editors: false`). Its Type,
  Multi and the rest are configured on the definition or the parent's
  `Fields`.
- **Undo** records `setTagExtends` with the template copies it seeded
  (`recordSetTagExtends`), as `removeTag`'s undo does.
- **The migrations split** came first, as its own commit: `db/migrations/`,
  one `vNN.ts` per migration with its body unchanged, and V27 the first
  written there.

## Scale

Measured after shipping, on synthetic tagged workspaces (`taggedOrg` in
`org-sync/pipeline-perf.test.ts`: twenty tags with fields, nine blocks in ten
tagged, so the Library holds most of them side by side). Miguel asked what
happens at hundreds of thousands of blocks; 213 had proved nothing.

**What was wrong, and what was fixed the same day.**

- **The load was quadratic, before T7.** 2,500 blocks loaded in 0.9 s,
  10,000 in 12.6 s (11.4 s before T7), 20,000 in 54.5 s. Four lookups ran
  once per block and each read a share of the workspace:
  `positionAfterLast` compared every Library child's key; `isCalendarBlock`
  walked the calendar down from its root with a plan that scanned every
  placement; `standIns` and `linkedFromContent` scanned every block's text;
  the seeding pass (step 8) found a block's field row through the field's
  rows on every block. Fixed by V28's two indexes
  (`placements(parent_id, position)`, `block_properties(block_id,
  property_id)`), `isCalendarBlock` walking up from the block, and one read
  of every link for the Library's filing pass (`readLinkIndex`).
- **T7 made a properties read ten times slower with inheritance in use**
  (57 µs to 533 µs), since each read rebuilt the tag graph. The graph and the
  inherited fields worked out from it are kept until the next write
  (`cached`, `services/tag-lineage.ts`, keyed by `total_changes()`).
- **Changing Extends cost 2.5 ms a block** (3,000 blocks, 7.6 s), for the
  same reason, once per block. Now about 80 µs a block.

**After the fixes** (Apple silicon, one run each):

| | 10,000 blocks | 100,000 blocks |
|---|---|---|
| Load into a fresh index | 1.0 s | 10.6 s |
| Load, twice the size | 1.8 s | 26.7 s (200,000) |
| A properties read | 47 µs, 56 µs with every tag extending one | 64 µs, 73 µs |
| Extends over 30% of the blocks | 0.23 s | 2.5 s |

`pnpm test:perf` checks each of these by the ratio against twice the size,
so a pass that turns quadratic fails on any machine; `ALEPH_PERF_BLOCKS`
sets the size. The load's budget for 5,000 blocks was 60 s, which is how the
quadratic passed unseen; it is 10 s now.

**What is left** is linear and belongs to a stage of its own (P1 in
`docs/roadmap.md`): the index is rebuilt from the file at every launch
(10.6 s at 100,000 blocks, and into an index already full, as a real launch
is, about twice that), the whole file is written on every save, a tag
change writes a row per block it reaches, and a Template row becomes a
heading on every tagged block.


## A search on a child tag offers its inherited fields (2026-10-19)

Found with the backlog in the workspace: a search node whose tag clause
named `#backlog` offered none of the fields `#backlog` has through
`#tarefa`, so "iniciativa is Phase 1" couldn't be built, and `+ Property`
was greyed out on a tag with no fields of its own. The panel read each
tag's own bindings (`getTagSchema`); the check the other way, the tags a
field clause leaves possible, already read the effective ones. The panel
now reads `getTagFieldIds`, the tag's fields with the inherited ones
(`effective_tag_properties`); binding a field to a tag (F6) still reads
the tag's own. Tests: `tag-inheritance.test.ts`, `e2e/search-criteria.spec.ts`.
