# Properties written as an outline in the file (backlog, Org file & data integrity)

Planned 2026-11-24 on Opus in a cloud session (the brief named Fable at high
effort; Fable needed usage credits that day, and Miguel chose Opus). It
replaces the planner's brief of the same day and assumes
[one-field-type-for-writing.md](./one-field-type-for-writing.md) has landed.
Rewritten the same day after Miguel's correction of the shape (section 1).
**Answered 2026-11-24 (section 8): marker only, the file now and the index in a stage after, and no format gate. Ready to build.**
Examples are invented. Paths are relative to the repo root. The voice guide's
word is *property*; the code's is *field*; both name the same thing here.

## 1. The decision

Miguel, 2026-11-24: "what if we stopped using org-mode drawers to store
property tables, and instead reserved those for *system meta* information like
created id, dates, origin, location, etc.? properties would live on the file as
a regular node, so all its behaviours would be naturally consistent, the
adaptations and compromises we made to accommodate certain features inside
drawers wouldn't be needed anymore." Then: "let's do it now then." And: "don't
push it back because it's a lot of work. ground your feedback on what's best
for Aleph and its users."

The shape, in his words of the same evening, after a first draft of this plan
proposed one heading per value written `due :: <date>`: "When i said that i
wanted user-managed properties (i.e. not system ones) to be expressed as
regular outlines in the file, i meant

```
* Properties [special node]
   * Field 1
      * Vale 1
      * Value 2
   * Field 2
      * Value 3
```

[…] what's the downside to having just a special outline node that happens to
be expressed as a table?" The downsides were measured (section 2) and given to
him; he chose this shape.

**Outcome.** A node's property values are written as an outline under it: a
special node, Properties, first among its children; under it a heading per
property; under each property a heading per value. The drawer keeps Aleph's
own data (id, times, origin, where it was made, kind, a view, the template
marks). The app shows the Properties node as the table it shows today.

What the drawer costs today, each answered by a step below:

| Today | After |
|---|---|
| A typed value is a link to a node with no heading (`:age: [[id:…][13]]`). Emacs can't follow it. | The value is a heading with that id. `C-c C-o` and org-id find it. |
| A value has no times. A stopgap dates it from its id (30362b1f); an edit's time is lost at the next read. | Each value heading carries `:CREATED:` and `:UPDATED:`, kept across every read. |
| A value with rows is written twice: on the drawer line and as a `:KIND: value` heading (FD5). | Written once, its rows under it. |
| A drawer line is one line: no note, no second line. | A value is a heading: a note, rows under it. |
| Keys are slugs, with `@` and an id's start on a clash (`status@01a20b1d`), and `:key+:` lines for more values. | The property's name as written, accents and spaces kept; one heading per value. |
| A value is a special case for every list, picker and count. | In the file, a value is a row like any other (the index follows in a later stage, question 2). |

## 2. Read and measured

All on 2026-11-24, in a Linux container, on the repo's load corpus
(`packages/desktop/electron/main/org-sync/corpus/workspace`, 67 blocks) and on
copies grown from it. **Every number here is to be measured again on Miguel's
workspace, on his Mac** (section 6, Verification 7): the corpus holds about one
value for every four blocks, and his proportions differ.

### 2.1 The shapes in batch Emacs

GNU Emacs 29.3, Org 9.6.15, `emacs --batch -Q`. One invented node, "A film",
with three values (a node with its home elsewhere, a Date and a number) and
one child row, in five files: today's drawer; the brief's (a), a property
heading under the node with its values under it; (b), one heading per value,
`** due :: <2026-11-26 Thu>`; (c), a list in the node's text; and Miguel's
shape (P), below. The probe loaded each, ran property matches, and listed the
agenda for the week of 2026-11-23 with breadcrumbs (`%b`):

| | Today | (a) | (b) | (c) | (P) |
|---|---|---|---|---|---|
| Headings | 2 | 8 | 6 | 2 | 10 |
| Headings with an `:ID:` | 2 | 7 | 5 | 2 | 5 |
| The agenda's line for the Date | `A film` | `A film/due/` | `A film/due ::` | `A film` | `A film/Properties/due/` |
| Match `rating>3` | A film | nothing | nothing | nothing | nothing |
| A value is a heading (times, a note, rows) | no | yes | yes | no | yes |
| A new form of row | no | no | yes, `name :: value` | no | no |

(P) as tested:

```org
* A film  :film:
:PROPERTIES:
:ID: 01a0…01
:CREATED: [2026-11-20 Fri 10:00]
:END:
** Properties
:PROPERTIES:
:KIND: properties
:END:
*** director
:PROPERTIES:
:PROPERTY: 01a0…d1
:END:
**** [[id:01a0…09][Lena Varga]]
*** due
:PROPERTIES:
:PROPERTY: 01a0…d2
:END:
**** <2026-11-26 Thu>
:PROPERTIES:
:ID: 01a0…e2
:CREATED: [2026-11-20 Fri 10:01]
:END:
*** rating
:PROPERTIES:
:PROPERTY: 01a0…d3
:END:
**** 4
:PROPERTIES:
:ID: 01a0…e3
:CREATED: [2026-11-20 Fri 10:02]
:END:
***** a row under the value
** A row of notes
```

In every shape that makes a value a heading, Org's property tools stop seeing
the values, the loss the brief names first. (P) adds two levels between a node
and its values, and its agenda line names Properties and the property, with the
value's own title read as empty (Org strips the stamp from it).

### 2.2 A helper that brings back property matches and column view

About 40 lines of elisp (the appendix): `aleph-fields-here` reads the
headings under the node's Properties child (found by `:KIND: properties`), a
link read as its label and several values joined by a comma, and advice on
`org-entry-get` and `org-cached-entry-get` answers a property's name from them.
On (P):

```
fields of the film: (("director" . "Lena Varga") ("due" . "<2026-11-26 Thu>") ("rating" . "4"))
match rating>3: ("A film")
match director={Lena}: ("A film")
| ITEM   | director   | due              | rating |
|--------+------------+------------------+--------|
| A film | Lena Varga | <2026-11-26 Thu> |      4 |
```

The last table is Org's own `columnview` dynamic block, unchanged. So the
brief's mitigation holds: the elisp companion that `ref:` links need gains
this, and column view, property matches in the agenda and sparse trees come
back for anyone who loads it. org-ql reads properties through the same
functions and was not tested. org-roam was not installed (it needs MELPA, not
tried): it lists headings with an `:ID:`, five in (P) where today has two.

### 2.3 Size and parse time

Workspaces grown from the corpus with `pnpm grow-workspace` (its copy of
`assets/` falls back to a plain copy on Linux), then converted by throwaway
scripts in the scratchpad: each node holding values gains a Properties node,
a heading per property, and a heading per value. A value that is one link to a
node with a heading elsewhere is a bare link line; any other value a heading
with `:ID:` and `:CREATED:`. Two variants of (P): **full**, the Properties node
and each property heading with an `:ID:` and `:CREATED:` of their own beside
their marker; **light**, with their marker alone (decision 3, question 1).
Parse is `@aleph/org`'s `parse` of the joined folder, the median of five runs;
load is `loadFiles` into a fresh index, one run, today's shape only (the new
shape has no loader yet).

| Grown to | Nodes holding values | Properties | Values (bare) | Bytes today | (b) | (P) light | (P) full |
|---|---|---|---|---|---|---|---|
| 25,003 blocks | 4,162 | 6,243 | 7,284 (3,121) | 5.33 MB | 5.85 MB (+9.6%) | 6.28 MB (+17.8%) | 7.06 MB (+32.4%) |
| 50,011 blocks | 8,330 | 12,495 | 14,578 (6,247) | 10.66 MB | 11.69 MB (+9.6%) | 12.56 MB (+17.8%) | 14.12 MB (+32.5%) |

| Grown to | Headings today | Headings (P) | Parse today | Parse (P) light | Load today |
|---|---|---|---|---|---|
| 25,003 blocks | 27,139 | 44,828 (+65%) | 187 ms | 218 ms (+17%) | 10.7 s |
| 50,011 blocks | 57,357 | 92,760 (+62%) | 393 ms | 498 ms (+27%) | 35.0 s |

The two loads ran beside a guarded test run in the same container; read them
as an upper bound. The blocks in the index are the same in every shape: the
light Properties node and property headings are no blocks (decision 3), and
every value is a block today already.

Extrapolated linearly from 50k: at 100,000 blocks, about 21 MB today and 25 MB
in (P) light; at 1,000,000, about 213 MB and 251 MB. The parse grows by a
fifth to a quarter; the load's passes run per block, and the blocks are the
same, so its growth is the reading of about 60% more headings. Section 6
measures the load in (P) once it exists, against the budgets of
[efficiency-audit.md](../efficiency-audit.md) (every gesture a quarter second
or less at a million blocks).

## 3. Goal and non-goals

**Goal.** The org files write a node's property values as the outline of
section 2.1, (P), and every read of the files (a load, a reload, a take from
another device, the backlog's script) reads it back to the same index. The
drawer keeps Aleph's own keys.

**Non-goals.**
- The index keeps its tables in this stage: a value stays a
  `block_property_values` row naming its node, and a property a
  `block_properties` row (question 2 asks whether a value becomes a placement
  now or in a stage after).
- Nothing changes on screen: the Properties table, its cells and its pickers
  stay as they are.
- The phone: it reads the snapshot, which the desktop builds from the index,
  and the snapshot's format does not change.
- A reader for a drawer value line goes on existing (decision 10). It serves
  Org's own way of adding a property and History's older versions.

**States and motion** (CLAUDE.md, Before Writing Any Code, step 6). Nothing new
is drawn. What the user can notice:

| Where | Today | After | Motion |
|---|---|---|---|
| Recent and the lists of nodes edited last | A value's time is its id's, back after each read | A value's time is its last edit's | None |
| The file in Emacs | Values on the drawer's lines | A Properties outline first under each node that holds values | None |
| The agenda in Emacs | A Date value's line is its node | `node/Properties/property/` | None |

## 4. Decisions already made

1. **The shape is (P)** (Miguel, 2026-11-24). A node holding values has one
   child heading titled `Properties`, `:KIND: properties` in its drawer; under
   it a heading per property, titled with the property's name, `:PROPERTY:`
   and the definition's id in its drawer; under each property a heading per
   value.
2. **A value is written as a row is.** A value that is its node's home (a typed
   value, a node made in a Nodes cell, a Date) is a heading with the node's
   `:ID:`, its times, its note and its rows. A value whose node has its home
   elsewhere (a picked node, an option, a page) is a bare link line
   `[[id:…][Lena Varga]]`, the placement line every clone writes (rule 2).
   Reason: no new form of row; CLAUDE.md rule 3, one heading per `:ID:`.
3. **The Properties node and a property heading are no blocks** (question 1
   asks to confirm). Their drawer holds their marker alone: no `:ID:`, no
   times. The index already names a node's property by the node and the
   definition (`fieldRowId`), and the Properties node by its node. Reason: a
   sixth of today's bytes less than with ids (section 2.3), and nothing in
   Aleph links to either. Rule 1 ("every block heading carries a property
   drawer with its `:ID:`") holds: they carry a drawer, and they are no
   blocks.
4. **Told apart by their markers.** A heading is the Properties node when its
   drawer says `:KIND: properties` and holds no `:ID:` (a heading with an id is
   a row, whatever its drawer says; found by the part walk, 2026-11-24); a heading under it is a property, named by
   `:PROPERTY:`, or by its title when the line has none (one typed by hand). A
   heading under a property is a value. Reason: robust to any text in a title,
   and to a hand-typed property.
5. **First among the node's children**, after its drawer and note. A
   Properties node found elsewhere among the children loads the same; the next
   save writes it first. Two Properties nodes under one node load as one, in
   file order. Reason: the brief's mitigation; the table is found where it is
   expected.
6. **Its title is Aleph's word**, `Properties`, written at every save. A title
   changed by hand reads the same (the marker decides) and is written back.
   Reason: the node is no block, so it keeps no title of its own. Rule 12
   names tags, fields and values; this node is Aleph's frame for them.
7. **The property heading's title is a label**, kept by the rename's catch-up
   as a link's label is (`labels.ts`, EA15b part 2): a rename writes the
   definition at once and the holders' property headings by steps. The
   `:PROPERTY:` id resolves throughout, so no old name needs keeping.
8. **Shared values**: written in full under the first holder in the file's
   order (the writer's `setCanonical`), bare link lines under the others, as
   FD5 writes a value heading today.
9. **Date values**: the stamp is the value heading's title,
   `**** <2026-11-26 Thu>`, the timestamps chosen on 2026-10-08 kept, the
   agenda listing them. A range and a time of day are written as today. A value
   with words around a mention (O5) is a value heading whose title holds the
   mention, with its drawer. Pictures and files are links in a value's title,
   as in a row's.
10. **What the drawer keeps**: every key Aleph writes today but the value
    lines (`docs/engine.md`, Times, ids and the drawer). A key Aleph doesn't own
    (lower case, as `C-c C-x p` writes it, `:key+:` included) loads as a
    property value, as today, and is written into the Properties outline at the
    next save. The loader also keeps reading FD5's `:KIND: value` headings
    (History's older versions, section 5.4).
11. **What goes from the code**: the writer's drawer value lines, `+` lines and
    slug keys for values, FD5's `:KIND: value` heading on write,
    `org-sync/unheaded-time.ts` and the document reader's `headless` rule.
12. **`:HIDDEN:` and a view's keys** name properties by their drawer keys
    today. They stay as they are in this stage, resolved by `resolveDrawerKey`.
13. **`LOAD_VERSION` rises by one**, and the corpus gains each shape: a
    Properties node with a bare line, a value heading, a Date, a value with a
    row under it, a shared value, a hand-typed drawer line, a hand-typed
    property heading with no `:PROPERTY:`, and a Properties node after a child.

## 5. What each area does

### 5.1 The writer (`packages/org/src/serialize.ts`, `org-sync/org-writer.ts`)

The holder's drawer loses its value lines. After its note, the Properties
node; under it, in the table's order, each property with values, and under
each its values in order (decision 2). A property with no value is not
written, as today. `touchedFiles` gains: a value's edit touches its holder's
file, and a shared value's first holder's. `org-writer.test.ts` holds every
file to a full render after each save of its walks; its cases gain the shapes
of decision 13.

### 5.2 The load (`packages/org/src/parse.ts`, `org-sync/load.ts`)

The parser reads `:KIND: properties` and `:PROPERTY:` like any drawer key. The
load's tree pass, at a Properties node, writes no block: each property heading
becomes its node's property (resolved by `:PROPERTY:`, else by its title), and
each value under it the property's value at its position, the value heading
being the node (its id, times, note and children) and a bare line naming its
node. A drawer value line loads as today.

### 5.3 The reload, the kept index and the document

`reload.ts` compares headings; a Properties node and its property headings are
read as part of their node's own rows (`ownOf`), and a value heading as any
heading. The reload's walk (`reload.test.ts`) gains edits that retype a value,
add one, move the Properties node after a child, and type a drawer line.
`kept-index.test.ts` holds the kept index equal to a rebuild after a value's
edit. `document/reader.ts` reads a value's times from the index (the
`headless` rule goes); `document.test.ts` holds it.

### 5.4 History

Versions from before the conversion hold drawer lines and FD5's value
headings. Both still load (decision 10), so a version restored from before
loads, and the save after it writes the new shape.

### 5.5 The index and what reads it

No table changes in this stage (question 2). The lists of nodes edited last,
References, Cloned in, the Library's filing, orphans, trails and the Graph's
edges by property read values from `block_property_values` as today.
`unheaded-time.ts` goes: each value's times come from its heading.

### 5.6 The conversion

A one-off script in the scratchpad, never committed, on the pattern of
`one-field-type-for-writing.md`'s step 16: read the folder, load it with the
build before this stage into a throwaway index, check its render is the files,
render with the new writer, load the render with the new loader, render again,
and compare. Dry run first on Miguel's Mac; the real run with him.

### 5.7 An old build on converted files

An old build reads the Properties node as a row named "Properties" under the
film, its property and value headings as rows under it, and the drawer as
holding no values: it would save the film with no properties and keep the
outline as rows. Question 3: no computer runs an old build on the workspace.

## 6. Ordered steps

Parts, each leaving the app whole.

No Part 0: one Mac holds the workspace (question 3), so the conversion runs
with Aleph quit and the new build opened next, as `one-field-type-for-writing.md`'s
does.

**Part 1, the reader.** Step 1, shared types (`OrgBlock` gains the two
markers). Step 2, the parser reads them. Step 3, the load writes a Properties
outline as properties and values (section 5.2). Step 4, the corpus gains
decision 13's shapes. Check: `load-version.test.ts`, `reload.test.ts`,
`kept-index.test.ts`, `org-writer.test.ts` (no write change yet). A build of
Part 1 reads both shapes and writes today's.

**Part 2, the writer.** Step 5, the serializer writes the outline (section
5.1). Step 6, `touchedFiles` and the save job. Step 7, the rename's catch-up
reaches property headings' titles (decision 7; `labels-catch-up.test.ts`,
`labels-steps.test.ts`). Step 8, `unheaded-time.ts` and the reader's
`headless` rule go; FD5's write goes. Step 9, `LOAD_VERSION`. Step 10, the
documents: `docs/engine.md` (The folder and its files; Times, ids and the
drawer), CLAUDE.md's serialization rules 1 to 3, spec §5.5's "Values are
nodes" and "A value keeps children", and the elisp companion gains the
appendix's functions. Check: CLAUDE.md's held walks (writer, change sets,
document, save job, reload, kept index, labels), three files a run.

**Part 3, the conversion, with Miguel** (section 5.6).

**Verification**, on the Mac:
1. Typechecks, the touched unit files, the held walks.
2. E2E: a value typed, edited and reopened keeps its time across a relaunch;
   a value heading typed in the file by hand while Aleph runs is read as the
   property's value (`live-reload.spec.ts`); a property renamed, its holders'
   files catching up.
3. Emacs: the files of a grown copy open in `emacs -Q`; the agenda lists a
   Date value; with the companion loaded, column view lists the properties.
4. `pnpm efficiency` at 28k, 56k and 100k: the load, a save of a value, the
   rename's catch-up, against the budgets.
5. The conversion's dry run on Miguel's workspace, its counts read with him.
6. The phone, unchanged: its tests run on the new build's snapshot.
7. Bytes, parse and load of section 2.3, on grown copies of Miguel's workspace.

## 7. Risks and stop conditions

- A load that reads a value as a row, or a row as a value: the corpus's shapes
  and the reload's walk catch it. Stop and report the shape.
- The rename's catch-up leaving a property heading's title behind: the id
  still resolves it; `labels-catch-up.test.ts` with a property heading holds
  the title. Stop if it fails.
- The load in (P) past the budgets at 100k: report the profile. The heading
  count grows by about 60% at the corpus's density.
- An old build saving converted files: one Mac holds the workspace (question
  3). The order at the end is strict: quit Aleph, convert, open the new build.
  A second computer on the workspace later needs the new build before it opens
  it.

## 8. Questions for you

Each goes to Miguel through the picker, with this brief. Answers recorded
here after.

### Q1. Do the Properties node and the property headings carry an id?

**What and why now.** It sets the file's size and rule 1's reading. **Today**
neither exists. **Scenario**: the film of section 2.1, and its file at 25,000
blocks.

| | A: their marker alone | B: an `:ID:` and `:CREATED:` too |
|---|---|---|
| Bytes at 25k | 6.28 MB (+17.8%) | 7.06 MB (+32.4%) |
| Linkable with org-id | no | yes, though nothing in Aleph links to them |
| Their times | none; a value has its own | when the property was first given a value |
| Work | the index derives them, as it does today | a new id kept per property row, and its times |

**Recommendation: A.** Nothing reads their ids, and they cost a sixth of today's
bytes. *Your answer, 2026-11-24:* A, marker only.

### Q2. Does a value become a place in the index now?

**What and why now.** It sets this stage's size. **Today** a value is a
`block_property_values` row; lists, pickers and counts each have a rule for it
(5dfa9925 was one). **Scenario**: the lists of nodes edited last, References'
Cloned in, the Library's filing of a node a property holds.

| | A: the file now, the index in a stage after | B: both in this stage |
|---|---|---|
| What you get now | exact times, values as rows in the file, Emacs | the same, and every list reads values as places |
| Work | Parts 1 to 3 here | about twice: every read of placements, the Graph, filing, orphans, trails |
| What can break | the load and the writer, held by the walks | also every list and count, held by the kept tests |

**Recommendation: A.** The file and the index change apart, each held by its
own tests, and the second plan starts from a file already in its new shape.
*Your answer, 2026-11-24:* A, the file now and the index in a stage after.

### Q3. An old build opening converted files

**What and why now.** A gate would be a part of its own before Part 1. **Today** no build
checks the files' format. **Scenario**: a second Mac with last week's build
opens the workspace after the conversion.

| | A: a format gate shipped first | B: the order alone, as one-field-type does |
|---|---|---|
| The second Mac | opens read-only, saying why | reads the outline as rows and saves the nodes without their properties |
| Work | a small part and a release before Part 1 | none |
| What catches a mistake | the gate | History's versions and the conversion's backup |

**Recommendation: A.** One release ahead protects every later change of the
files' format too. *Your answer, 2026-11-24:* "there's no second mac yet. it's
just us on this one." No gate; the order at the end is strict (section 7).

## 9. Claude's calls, to overturn

- A roadmap stage of phase 1, "FR, properties as an outline", with Parts 1 to
  3, raising the version at its first part. The brief left stage or item open.
- The Properties node first among a node's children (decision 5), titled with
  Aleph's word whatever a hand edit wrote (decision 6).
- `:HIDDEN:` and views keep drawer keys (decision 12).
- The loader keeps reading drawer value lines and FD5 headings (decision 10).
- The drawer key is `:PROPERTY:`, the voice guide's word.

## 10. For docs/engine.md and CLAUDE.md

At Part 2: engine.md's "Times, ids and the drawer" loses the paragraph on a
value's times and gains one on the Properties outline; "The folder and its
files" names the shape. CLAUDE.md's rule 1 names the two headings that are no
blocks; rule 2 the bare value line; rule 3 the value heading under its first
holder.

## As built

**Part 1, the reader** (2026-11-24, on Opus in a cloud session, branch
`claude/properties-outline` from the merge's branch):

- `@aleph/org`: `properties-outline.ts` folds each outline into its holder's
  drawer values at the end of `parse`, a value heading becoming FD5's value
  heading (`:KIND: value`), so the load, the reload and the backlog's script
  read it with no change of their own. A value's own outline is folded by a
  second pass. `OrgBlock.propertyOf` reads `:PROPERTY:`, which joins
  `RESERVED_KEYS`; `PROPERTIES_KIND` is exported.
- `part.ts`: an outline leaves the cut's headings, its lines its holder's own
  wherever they stand, and a heading's subtree ends where the file's headings
  end it. Without it, a part that leaves a node's alike children out left an
  outline written after a child out too.
- The corpus gains two screenings in `library/2026-10.org` (decision 13's
  shapes); `LOAD_VERSION` is 29.
- When this meets EA15b part 4b's step 7b (`claude/ea15b-4b-run5`):
  `parseInChunks` parses its pieces with `parseLines` and folds once at its
  end, since an outline may straddle two pieces.
- Checks run in the cloud: the org package's suite (270), the new unit tests,
  `load-version`, `reload` (77 of 78), `kept-index`, `org-writer`,
  `document`, `live-reload`, `found-reload`, `long-reload`,
  `property-values-roundtrip`, `open-workspace` (its known root-only
  failure). The one reload failure, "by file, after one edit: retitle",
  seed 6, fails on main too once the corpus holds the merge's `crew` field:
  an older fault in reloading a fixed option renamed outside Aleph, filed
  apart (the test's, Part 2 found: below).

**Part 2, the writer** (2026-11-24, on Opus in a cloud session, the same
branch after main's merge):

- Step 5, `@aleph/org`: the holder's drawer loses its value lines; its
  `PropertyValues` (`propertyValues`) are written as its outline, first among
  its children (`writeOutline`). A value whose node has no place of its own
  is written in full under its first live holder by id (`valueHeadings`),
  rows or none; every other holder writes its link line. FD5's `:KIND: value`
  heading is no longer written. The trash writes an entry's outline as the
  file does; rows copied to the clipboard write every value as its line
  (`outlineAsLines`). The fold escapes a value title's brackets in its label
  (`Q1 [draft]`).
- The save's cut (`scanHeadings`) keys nothing in an outline but a value
  written in full, and the trace names the outline's own headings with no
  id: a link line there is no placement. Keyed, a node's edit dropped every
  holder's line naming it, and a word typed in a node 10,000 values name
  rendered every holder.
- Step 6: the file scope and `touchedFiles` give every placeless value its
  heading in its first holder's file, with no condition on its rows. The
  Date settle reads a stamp block with a place of its own as the date too
  (`date-stamps.ts`; the reload walk's seed 13).
- Step 7: a definition's rename catches up its holders' property headings:
  v44 lists it, `gatherHolders` reads its property rows after its values'
  holders (`Catching.fields`), and the writer's triggers skip a holder's
  `block_properties.key` that moves with its live definition's name
  (`whenChanged`). A definition into or out of the trash renders its
  holders at once (`touchedFiles`): the file names one it leaves out by its
  key alone.
- Step 8: the document reader's `headless` rule and the applier's dating of
  a value from its holders go. `unheaded-time.ts` goes too, its one rule
  kept in the load as `namedTime` (below).
- Step 9: `LOAD_VERSION` 30. The corpus's first screening gains a property
  heading typed with no `:PROPERTY:` ("Energy level") and a value title with
  brackets ("working title"): Part 1's load gives the corpus 55940e056bbe641b,
  Part 2's ac210d5e67fe2dcf.
- Step 10: `docs/engine.md` (The folder and its files; Times, ids and the
  drawer; A rename's catch-up), CLAUDE.md's rules 1 to 3, spec §5.5 and the
  other places it wrote a drawer value line, and the Emacs companion
  (`docs/plans/emacs-org-file.md`), with `org-cached-entry-get` advised as
  `org-entry-get` is: the appendix's closure called itself in a file loaded
  without `lexical-binding`.

Claude's calls in Part 2, to overturn:

- A property heading typed with no `:PROPERTY:` is keyed by its title,
  verbatim, as an ad-hoc key is written back; Part 1 made a slug of it.
- `namedTime`: the plan has `unheaded-time.ts` go whole. Its rule stays in
  the load for a block an older file's drawer line names with no heading:
  without it, two loads of one older file (a History version restored, a
  line typed by hand) gave such a value two times, the fault EA13d found
  (`document.test.ts`, "loaded a day apart"). The conversion loads with
  Part 1's build, so the converted files hold no such line.
- A definition's rename still moves `block_properties.key` on every holder
  row of the index at once, as before Part 2; only the files catch up by
  steps. At 100,000 holders that update is the gesture's own cost, for
  Verification 4 to measure.

Found on the way, for the backlog:

- A bare placement line naming a value's node (`*** [[id:…]]` under a row,
  which only a hand edit writes) loads as a new row holding the link, and
  files the value in the Library; Part 1 reads it the same. It should load
  as a place of the node.
- The agenda lists a Date value at its time with no words: the value
  heading's title is the stamp alone, which the agenda strips. With
  breadcrumbs on (`%b` in `org-agenda-prefix-format`) it names the holder.
- The reload failure Part 1 filed apart ("by file, after one edit:
  retitle", and the deeper walk's seed 290) was the test's: its walk by
  file loaded its fresh copy without the note of renames behind. Main's
  1c1e13a fixes it; merged here, `reload.test.ts` passes whole.

Checks, in `docs/cloud-runs.md`, 2026-11-24, fields-as-rows Part 2.

**Checked on the Mac** (2026-11-25, main merged at d8441fc3):

- Unit: the files each part touched and the held walks, 377 tests, one
  failing: main's newer walk of the role's catch-up read drawer lines
  (dbf6456f). The org package, 279.
- E2E, the whole suite on a scratch build: 988 passed, 16 failed. Eleven
  were the build's (the meaning model and the Map's world are files git
  doesn't track, missing in a new worktree); two were specs that found a
  definition's heading by a plain match a node's own outline now also
  holds (eb38404e); two were main's, the tag chip's specs after a0561bce
  (d8441fc3); one waits for a decision on main (a field's count under
  Properties after 858ae4c9). Each failed file again: 47 passed.
- The conversion's dry run on the workspace (Verification 5) compares the
  index loaded from the converted files with the one from the files
  before, table by table. It found the fold reading a value heading's
  title as its words alone: seven file-link values lost their address
  (abecf58b). After the fix every table matches: 11 of 27 files change and
  the trash; 3.26 to 3.69 MB (+13%); 10,084 to 19,753 headings (+96%).
- Bytes, parse and load (Verification 7), on copies grown from the
  workspace, the old format with main's code and the new with this
  branch's, parse the median of five, load of three:

  | Grown to | Bytes | Headings | Parse | Load |
  |---|---|---|---|---|
  | 25,000 blocks | 12.7 to 14.3 MB | 38,137 to 76,813 | 112 to 145 ms | 4.00 to 3.99 s |
  | 56,000 | 25.4 to 28.5 MB | 75,541 to 152,893 | 211 to 292 ms | 8.74 to 8.75 s |
  | 100,000 | 41.2 to 46.3 MB | 122,296 to 247,993 | 340 to 480 ms | 15.8 to 16.3 s |

- The rename probe (Verification 4), on the option the most values name
  (4,048, 8,096 and 13,156 holders): typing held the main process 56, 82
  and 195 ms at 28k, 56k and 100k; the edit's end and the catch-up 110,
  41 and 47 ms; every step 33 ms or less on the main process but one of
  96 ms at 28k, its first. At 100k against main on the old format, the
  same day: the first open 18.5 s against 17.8; typing 195 ms against 163;
  the catch-up 118 steps against 103, 6.5 s against 5.7 from the edit's
  end, 114 MB written against 84. Every run's idle check found the files
  as a full render writes them.
- Emacs 31.1 (Verification 3), `emacs --batch -Q`: every file of the
  converted workspace parses (19,753 headings, 1.3 s) and of the grown
  25k copy (76,813, 3.3 s); the agenda lists a Date value on its day under
  its node; with the companion a property match finds 960 holders (1.3 s,
  5.3 s at 25k) and column view reads the properties.
- The phone (Verification 6): this branch changes nothing it reads.

## Appendix: the helper of section 2.2, as run

The last form is the probe that printed section 2.2's output, run as
`emacs --batch -Q -l helper.el shape-p.org`.

```elisp
;;; -*- lexical-binding: t -*-
;; aleph-fields: a node's Properties child (:KIND: properties) holds a heading
;; per field, each value a heading under it; they answer org-entry-get for the
;; node, so property matches and column view read them.
(require 'org) (require 'org-colview)
(defun aleph--label (s) (if (string-match "\\`\\[\\[[^]]+\\]\\[\\(.*\\)\\]\\]\\'" s) (match-string 1 s) s))
(defun aleph-fields-here ()
  "The fields of the heading at point, as (NAME . VALUES joined by a comma)."
  (save-excursion
    (when (ignore-errors (org-back-to-heading t) t)
      (let ((level (org-current-level)) (end (save-excursion (org-end-of-subtree t t))) out)
        (outline-next-heading)
        (while (and (< (point) end) (> (org-current-level) level))
          (if (and (= (org-current-level) (1+ level))
                   (equal (org-entry-get nil "KIND") "properties"))
              (let ((pend (save-excursion (org-end-of-subtree t t))))
                (outline-next-heading)
                (while (< (point) pend)
                  (let ((name (org-get-heading t t t t)) (flevel (org-current-level)) (fend (save-excursion (org-end-of-subtree t t))) vals)
                    (outline-next-heading)
                    (while (< (point) fend)
                      (when (= (org-current-level) (1+ flevel)) (push (aleph--label (org-get-heading t t t t)) vals))
                      (outline-next-heading))
                    (push (cons name (string-join (nreverse vals) ", ")) out)))
                (goto-char end))
            (outline-next-heading)))
        (nreverse out)))))
(defun aleph--get (orig pom prop &rest args)
  (or (apply orig pom prop args)
      (and (stringp prop) (not (member prop org-special-properties)) (not (equal prop "KIND"))
           (org-with-point-at pom (cdr (assoc-string prop (aleph-fields-here) t))))))
(advice-add 'org-entry-get :around #'aleph--get)
(advice-add 'org-cached-entry-get :around (lambda (orig pom prop) (aleph--get (lambda (p q) (funcall orig p q)) pom prop)))
(with-current-buffer (find-file-noselect (expand-file-name (car command-line-args-left)))
  (org-mode)
  (princ (format "fields of the film: %S\n" (progn (goto-char (point-min)) (aleph-fields-here))))
  (princ (format "match rating>3: %S\n" (org-map-entries (lambda () (org-get-heading t t t t)) "rating>3")))
  (princ (format "match director={Lena}: %S\n" (org-map-entries (lambda () (org-get-heading t t t t)) "director={Lena}")))
  (goto-char (point-min))
  (insert "#+COLUMNS: %25ITEM %director %due %rating\n#+BEGIN: columnview :id global :maxlevel 1\n#+END:\n")
  (goto-char (point-min)) (search-forward "#+BEGIN") (beginning-of-line) (org-update-dblock)
  (princ (format "%s\n" (buffer-substring-no-properties (point-min) (save-excursion (search-forward "#+END:") (point))))))
```
