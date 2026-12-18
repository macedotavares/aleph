# A row is a node or mentions one

**Revised 2026-11-19, afternoon** (backlog `01a1f418-0c4c`, Outliner): your
brainstorm and four answers replace last night's rule, and one more answer
settles how a load knows a row was made with @. The overnight plan is kept
below as it was. It is reversed in two places: a link with rows of its own
under it is no clone and no place, and a node whose only row was made with @
keeps its Library entry. A field that holds a node now counts as one of its
places.

**Revised 2026-11-19, evening**: a mention of a node in no other place is a
link, and stays one (decision 9). A first build that evening (5372e0dc,
34df2445) kept the row a placement of the node and dressed it as a link;
it is taken back.

## The rule

A row either is a node or mentions one.

- **A place** is a row that is the node, or a field that holds it, outside
  the Library. A row whose whole text is one link, with nothing under it,
  is a place of the node it names too (a stand-in). A pin, the Library
  entry, a tag, a mention inside a sentence and a link with rows of its own
  under it never count.
- **One place**: a round bullet. A node's only row you typed is the node:
  typing renames it, rows nested under it go into it. A link alone on a row
  to a node in no other place is a link (decision 9): a row of its own
  holding `[[id:…][name]]`, its words the link, a click opening the node.
- **Two or more places**: each row is a clone, with a diamond. On a row that
  means the pill. A word typed beside the pill, or a row nested under it by
  Tab, turns that row into a row of its own that mentions the node: a round
  bullet, it reads as a link, and it is no place. Take the word or the
  nested rows away and the row is the node again.
- **Beside a field's value** the diamond marks a node held elsewhere: two
  or more places, this value included, the Library entry and pins left out.
  A field's name keeps its type icon and never takes a diamond.
- A node made with @ + Create alone on a row, left untagged, always has a
  Library entry.

## Decisions (yours, 2026-11-19, afternoon)

1. **A link with rows of its own under it draws round, as a link, and is no
   place of its node** (Marta on 19 November with "dsfsdf" under her). It
   reverses last night's build; 14 rows in evalspace lose that diamond.
2. **A node made with @ + Create alone on a row, left untagged, always has a
   Library entry.** A row you type is its node's home; a node made with @
   has none, so the Library is its home until it's deleted. It reverses last
   night's third answer.
3. **Beside a field's value, a diamond marks a node held elsewhere**, the
   Library entry and a pin left out of the count. Antoine de Saint-Exupéry,
   O Principezinho's autor and named nowhere else, goes round; lido,
   terminado and Desktop keep theirs. Claude recommended round beside every
   value.
4. **Fields are placements, like rows** ("it's not really a different
   meaning"). A field that holds a node counts as a place for its row's
   bullet and behaviour: a node with one row that a field also holds is a
   clone on that row. Claude recommended counting rows alone.
5. **The row's line marks a row made with @** (your pick of three,
   2026-11-19). The file already writes a row made with @ as a link line,
   `[[ref:…]]`, and a row you typed as the node's heading, or `[[id:…]]`
   when the node lives in the Library. An untagged node whose only place is
   a row made with @ keeps its Library entry, as filing read it before last
   night (`library-home-clones.md`, D5, without its diamond). No format
   change. One consequence beyond your words: a node you typed, @-mentioned
   on another day, whose typed row you then delete, stays in the Library,
   since its one row was made with @. It shows only in the Library's list.
6. **A listing follows the node** (your pick, 2026-11-19, after the
   pictures). A Relations or References entry, or a search node's result,
   that lists a node through its Library entry takes the diamond while the
   node's rows are clones. The Library's own page keeps its entries round.
7. **A field files a node that has a row elsewhere** (your words,
   2026-11-19: "if you mean a field holding a row that exists elsewhere,
   then that's a clone and thus goes in the library. if it's something
   typed ad-hoc in that field for the first time, then no"). A node with a
   row and a field is filed, tagged or not; a node only fields hold files
   nothing by them. Claude had built it as filing nothing, and asked.
   Since 2026-11-24 a node made by `New "…"` in a cell is typed ad hoc there
   too: it lives in its field (`one-field-type-for-writing.md`).
8. **A value that is its node's only place is the node** (your pick,
   2026-11-19, with "i want as much consistency as possible between outline
   rows and property fields"): round, the node's own text, typing renames
   it, as a node's only row is. Antoine de Saint-Exupéry in O Principezinho's
   autor, and a project picked into a field no row holds, read so; a value
   whose node has another place is a pill with the diamond. Claude
   recommended a round pill.
9. **A mention of a node in no other place is a link** (your words,
   2026-11-19, evening, on "uma nova pessoa e mais nada na linha": "it
   should have become a link, because i clearly wanted to make it
   different", then "i don't want it to look and behave *like* a link. i
   want it to *be* a link!"). The row made with @ stays a row of its own
   whose text is `[[id:X][name]]`: drawn as a link, a click opening the
   node, a word typed beside it making a sentence, Tab nesting a row under
   it, the node untouched. Its node keeps its Library entry (decision 2).
   It becomes a placement of the node, a clone, once the node has another
   place: a row, a field, or a second link alone on a row, which is itself
   then the clone. A node's typed row and a field's value are unchanged.
   The rows made with @ before it are turned by a one-off op of the backlog
   tool, `link-lone-mentions`: six on 2026-11-19, then six whose nodes had
   rows under them, those rows moving under the link (your pick the same
   night: the day reads as it did, and the node's page lists the link under
   References), as a Tab under a link typed today puts them.
10. **A clone made with @ that a delete leaves as its node's only place
    stays the node** (your pick, 2026-11-19, night): round, the node's own
    text, typing renames it. A delete changes only the row deleted. Such a
    row reads as the node; a mention made fresh reads as a link. Claude
    recommended it.

## Settled here

- **A stand-in** (a row whose whole text is one link, outside the Library's
  top level, no code, no tag of its own) counts as a place of its node while
  nothing is under it, as `clones-pills-links.md`'s decision 2 had it. Every
  count reads that one definition (`linkOnlyRow`, `services/clone-rule.ts`):
  the clone rule, the kept counts, the change sets and the phone's
  snapshot.
- **A field counts once per value**, on a holder out of the Trash, a field
  a removed tag left behind included: it still shows its value.
- **Filing counts a field while the node has a row** (decision 7). A node
  is filed when it is tagged, when its rows, stand-ins and, while it has a
  row, the fields that hold it are two or more, when its one row was made
  with @, or when it has no row and something links to it. An option keeps
  its home in its field's Options list and files by no field: "terminado"
  has one row there and about 800 values. Every path that writes a value
  refiles the nodes it names before and after: adding, pointing elsewhere,
  hiding, showing and removing a value, a paste, an undo that takes rows
  away and its redo, a holder trashed or restored, another device's take, a
  reload by heading, and a History restore.
- **A node whose only row becomes a link by Tab** (open question b): a
  node with one row and a field is a clone, so Tab under its row turns the
  row into a link holding the new row, which is no place. The node is filed
  if it wasn't (it has no row left to be written at, and the link names
  it), its rows stay on its page, and its field's value goes round when
  that field is its one place left.
  Undo folds the link back into the node's row, and the diamond returns.
  A node with one row and no field is the node there: Tab nests into it.
- **A wrapper folding back** (the last row under a link goes, or the words
  beside the pill are deleted) becomes a placement of its node again: one
  you typed (`[[id:…]]`) when this session made it from the node's own row
  (`ownWrappers`), else one made with @ (`[[ref:…]]`). That kind now decides
  filing at one place: a wrapper folded back in a later session keeps its
  node in the Library. It shows only in the Library's list.
- **Nodes with a home of their own** (anchors, tags, definitions, Fields
  and Template containers, options, years, months and days) keep the older
  rule for their rows: only a placement made with @ and placed twice is a
  clone (`PlaceCount.apart`). Their value cells follow decision 3:
  "terminado" under estado's Options stays a plain row, and its 800 values
  show diamonds.
- **Listing surfaces** (open question c, decision 6): a row listed at a
  place reads by the rule there; one listed through its Library entry reads
  as the node's rows do (`completeRows`). The sidebar's Recent, which reads
  its rows apart, and the phone's search results keep their own for now.
- **Shape's "in more than one place"** reads the same count (`block_places`),
  fields included, as it follows the clone rule.
- **The four nodes Library-less since last night** (open question d): Pedro
  Gonçalves's link row (`329f360c`), Alvalade (`7955e3ff`), the clipping
  "Solutions could be productised…" (`ff534c80`), and your test row
  "untagged row created by at-mentioning…" (`01a1f3c4`). Each row goes back
  to one made with @ and the node back to the Library, by a one-off op of
  the backlog tool (`pnpm backlog`, your rule: no product code for
  dev-stage files), run after your Aleph has the new build, so its reload
  keeps them. Alvalade would be filed by its field anyway.

## What changes in evalspace (measured 2026-11-19, 14:05)

- 23 nodes with one row that fields also hold become clones on that row,
  all tagged but Alvalade: Phase 1 (842 items hold it as iniciativa),
  Unscheduled (24), Phase 3 (11), Aleph (8), Design System Acme (7),
  Elsa Marchesi (5), and 17 more with one or two.
- 14 link rows with rows under them lose last night's diamond; 3 nodes go
  round with them (Paulo Carvalhal, "clone pill inconsistency", Mike).
- 77 nodes named in one field and nowhere else go round beside that value
  (Dina Dragomir, Carmen Procopio, Daniel Gouveira among them).
- Alvalade, untagged, becomes a clone on its row and is filed; 4 nodes
  come back to the Library by the script, Alvalade among them.
- Phase 1, Unscheduled and the others take the diamond in Relations and
  search results too, where their rows have it.

## States and motion

| State | Bullet | Text | Typing, Tab |
|---|---|---|---|
| A node's only place, a row you typed | round | the node's text, edited in place | typing renames the node; Tab nests into it |
| A link alone to a node in no other place | round | the link, in a plain row; a click opens the node | its own text: a word beside it makes a sentence; Tab nests under the link; it stays a link |
| A row of a node with two or more places | diamond, in the node's colour | a pill reading the node's name | a word beside it makes a row that mentions the node; Tab makes a link holding the new row; a double-click edits the name everywhere |
| A link with rows under it | round | the link, in a plain row | its own text; no place |
| A link alone to a node with another place (typed, or left so) | diamond | the virtual pill | leaving it makes it a placement, a clone |
| A sentence holding a link | round | the sentence | no place |
| A field's value, the node held elsewhere | diamond | the value's pill | as a clone row's pill |
| A field's value, its node's only place | round | the node's own text | typing renames the node, as its only row would |
| A field's name | its type icon | the name | never a diamond |
| The Library entry | never a diamond | | |
| A search result, a References entry | the listed row's own state | | |

A row moves between states when a place of its node comes or goes, a field
included: the glyph swaps at once and the pill takes the text cell, as a
clone's does today (D30 has no motion for a glyph). Tab under a pill is the
row's travel as today; typing beside it is the reify of today; a link
folding back is today's. Nothing new moves.

## Shape

- `services/clone-rule.ts`, new: `cloneRule`, `batchPlaceCounts` and
  `linkOnlyRow` in one file (`link-only.ts` goes). `linkOnlyRow` is a
  stand-in, nothing live under it; `batchPlaceCounts` adds each node's
  values, and says which nodes placed twice keep the older rule (`apart`).
- `services/placements.ts`: `finishRows` loses `cloneOf` and gives the
  row's facts their places from the same count; `linkRowCloneOf` stays for
  the virtual pill, by the same rule.
- `services/blocks.ts`: `getPlaceCount` is that count; a value's cell takes
  its diamond from it (`OutlineItem`, a row with no placement).
- `services/library-filing.ts`: `reconcileOne` counts the fields that hold
  a node with a row (`fieldsHolding`, options left out), keeps or makes the
  entry of an untagged node whose one place is a row made with @, as before
  last night, and `ownPlaceOutside` goes; `valueTargets` names the nodes a
  holder's values name, for every path that writes values to refile them.
  `LOAD_VERSION` 25.
- `services/placements.ts`'s `completeRows`: a listing's row through the
  Library entry reads as its node's rows (`isListedClonePlacement`).
- `services/kept-counts.ts`, migration v41: a value's writes log its node,
  and a holder trashed or restored its values' nodes, so `block_places`
  holds the same count.
- `change-sets.ts`: a value's node joins `places`; a parent whose rows
  changed may have become a stand-in or stopped, its node too.
- `org-sync/snapshot.ts`: the nodes values name are candidates; a link-only
  row's clone mark goes to a stand-in alone. The phone (`RowView.swift`)
  reads the snapshot's `clone` as it does.
- `OutlineItem.tsx`: the link-only clone (`linkClone`, its counts, its
  editor binding) goes; `@aleph/shared` loses `cloneOf`.
- `scripts/backlog.ts`: a one-off op makes a row one made with @ again and
  files its node.

Decision 9, the evening:

- `services/placements.ts`'s `cloneTarget`: a link to a node in no other
  place (`otherPlaces`, the node's count less this row's own) is refused,
  so the blur, the hoist, a wrapper folding back, the load's pass and the
  reload all leave the row a link. `LOAD_VERSION` 26, and the corpus gains
  such a row.
- `OutlineItem.tsx`: the virtual pill waits for `linkRowCloneOf`, so a link
  to a node in no other place draws and clicks as the link it is.
- `DataVersion.tsx`: a wrapper whose node is in no other place is read
  ahead as staying (`wrapperStays`), so the gesture that empties it lands at
  the key, the link left; `outline-edit.test.ts`'s walk reads it the same.
- `scripts/backlog.ts`: `link-lone-mentions` turns each row made with @
  whose fileable node is in no other place into a row holding the link;
  `withRows` takes the nodes with rows under them too.

At the key, 2026-11-20 (backlog, Outliner, filed 2026-11-19):

- `@aleph/shared`'s `outline-edits.ts`: Enter, a paste of lines, a
  Duplicate, a merge and Backspace that make or take away a link alone on
  a row, or write a row into one or out of one, land at the key again. The
  guards the night's build put there went with `SOLE_NODE_LINK`: a link
  alone on a row carries nothing its node's count decides since the
  afternoon took `cloneOf` off it, so the rows such a gesture makes, writes
  and takes away read back as the window makes them. The node's other rows
  take their diamond with the change set, as a wrapper's node's do (P4,
  What lands with the change set); the row made takes its pill once
  `link_row_clone_of` answers, as a link typed into a row does.
- `outline-edit.test.ts`: a case that makes and takes away links alone by
  each gesture, and the walk leaning toward rows holding a link a fifth of
  its steps (`towardLink`), seed `0x9ab3`; `outline-edits.test.ts` and
  `e2e/at-key.spec.ts` (Enter before a link, a merge, Cmd+D) say the same.

## Tests

`library-home.test.ts` (each answer: a link with rows under it is no place;
a field is a place, for the bullet and for filing; an @ + Create row keeps
its entry across a reload; a field's value counts this value and leaves the
Library and pins out), `change-sets.test.ts` (a value written or taken away
changes its node's rows and cells; the walk writes values), `kept-index.test.ts`
(a node at one row made with @ loads back filed), `kept-counts.test.ts`
(`block_places` with values), `row-facts.test.ts`, `snapshot.test.ts`,
`outline-edit.test.ts`, `load-version.test.ts`, and the clone and Library
e2e specs: Tab under a pill whose node a field holds makes a round link,
the node's rows staying on its page; a link with a row under it is round;
an @ + Create row is round and its node in the Library.

---

## Last night's plan, as built overnight

Backlog item `01a1f17a-0c3e` (Outliner), filed and answered 2026-11-19.
Built overnight the same day.

### Why

A tagged node, "A VERY LONG ROW", stood on 18 November alone: one row, and
its Library entry. It showed the diamond. The row was a link-only row that
had turned into a clone of the node at 13:45, and the node's own row on
that day was deleted at 13:56. A mention's clone kept its diamond as the
node's only place (D5 in [`library-home-clones.md`](./library-home-clones.md),
2026-09-27; decision 3 in [`clones-pills-links.md`](./clones-pills-links.md),
2026-10-06). Your words: "i want the library (and its consequences) to be as
invisible as possible", and "diamonds are for exact clones. so @mentions
only, or link-only rows (like the ones for names containing meeting notes).
nothing else warrants a diamond."

### Decisions (yours, 2026-11-19)

1. **A diamond marks a node shown as a whole row in two or more places
   outside the Library.** A row shows a node whole when it is the node's
   own row, an @-mention alone on a row, or a link-only row, with or without
   notes under it. Each of those rows takes the diamond, the original
   included. The Library entry, a tag, a field value and a mention inside a
   sentence never count. A node's only row is round, whatever made it.
   Marta's row on 10 October goes round: 22 sentences name her, and no
   other row shows her.
2. **A link-only row that becomes a clone reads its node's name.** "Aaron
   Sorel" where you typed "aaron"; your words stay in the file.
3. **An untagged node whose only row is a mention leaves the Library**, as
   a typed row's node does: its text is written at its row.

This reverses D5 and decision 3, and decision 2 of `clones-pills-links.md`,
by which a link-only row with notes under it was no place of its node and
drew as a plain row.

### Settled here

- **A link-only row** is a row whose whole text is one link to a node,
  outside the Library's top level, with no tag, field, note or task box of
  its own. Rows under it are allowed: they are its notes. A code block is
  never one. In evalspace all 23 such rows qualify.
- **A day is never a clone.** Days, definitions, tags and anchors are never
  filed, and keep the older rule: only a reference placement with another
  place is a clone. A link-only row naming one stays a row holding a link.
- **A link-only row that is a clone** draws as a clone pill: its node's name,
  the diamond in its node's tag colour, its node's tags after it. A
  double-click edits the node's name everywhere, with the "editing in N
  places" warning. `#` tags the node. Its notes stay its own: Tab, Enter and
  Shift+Enter under it work on its rows, as they did. Typing beside the pill
  writes the character into the row, which becomes a sentence holding the
  link (round, plain). Two Backspaces delete the row, with its notes, to the
  Trash, where an undo finds them. Its bullet opens the node's page, as any
  clone's does.
- **One row**: a link-only row whose node shows whole nowhere else draws as
  it did: a row holding the link, with a round bullet. A link-only row with
  no rows under it, while you type it, dresses as a pill (the virtual pill)
  and takes the diamond only when the node shows whole elsewhere, so leaving
  the row changes nothing on screen.
- **Filing**: the Library's filing loses D5's exception. A node down to one
  placement outside the Library, untagged, leaves it, and that placement
  becomes the node's own (`is_reference = 0`), which is how a load reads
  the full heading the writer then puts there. The session's memory of the
  wrappers made from a node's own place (`ownWrappers`) stays: what shows no
  longer reads it, and it keeps the line a wrapper folds back into
  `[[id:…]]`, which Emacs reads, where a mention's is `[[ref:…]]`. A load
  files differently, so `LOAD_VERSION` rises.

### States and motion

| State | Bullet | Text |
|---|---|---|
| A node's only whole row | dot | the node's text (its own row), or the link (a link-only row) |
| Two or more whole rows | diamond, each row | a pill reading the node's name |
| A link-only row typed, before leaving it | dot, or the diamond when the node shows elsewhere | the virtual pill, as now |

A row moves between them when a whole row of its node comes or goes,
anywhere: the glyph swaps at once and the pill takes the row's text cell,
as a clone's does today (D30 has no motion for a glyph). Nothing new moves.

### Shape

- `@aleph/shared`: `BlockWithPlacement.cloneOf`, the node a link-only row
  draws as a clone of.
- `services/placements.ts`: `cloneRule` (filed: two or more places);
  `batchPlaceCounts` counts link-only rows with notes; `finishRows` sets
  `cloneOf`; `linkRowCloneOf` for a row no list brought, and a link-only row
  typed (`link_row_clone_of`).
- `services/library-filing.ts`: D5's exception goes; the last placement
  outside becomes the node's own when the entry goes.
- `change-sets.ts`: a node whose places changed names its link-only rows,
  whose look follows its count.
- `org-sync/snapshot.ts` and the phone (`RowView.swift`): the phone draws
  the diamond from the snapshot's `clone` alone (it drew one for every
  reference and every sole link), and a link-only clone reads its node's
  title.
- `OutlineItem.tsx`: a link-only clone is a pill over its node's text; its
  editor is bound to the node while it is one; its blur, merges and typing
  beside it act on the row.

### Tests

`library-home.test.ts` (the rule over every kind of whole row, filing,
`cloneOf`), `change-sets.test.ts` (a link-only row's look follows its node's
count), `kept-index.test.ts` (a node leaving the Library loads back as
kept), `snapshot.test.ts`, `outline-edit.test.ts`, and the e2e specs for
clones and the Library: a link-only row with notes becomes a pill reading
the node's name when the node gets a second row, edits the name on a
double-click, keeps its notes, and turns round again when the other row
goes; a tagged node's lone mention is round.
