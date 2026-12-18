# Every row keeps its ID and its times

A critical item from the spec audit (2026-09-29), in `TASKS.md` under Next
up. The author decided the shape the same day: every row keeps its times in
the file, and gets a permanent `:ID:` too. This reverses the lazy-ID rule in
`CLAUDE.md` (serialization rules 1 and 2).

**Status: built 2026-09-29.** The five questions below were answered the same day, each as recommended. What was built is at the end.

## The problem

- **Created time.** A block keeps `created_at` only through `:CREATED:`,
  which only blocks with a drawer carry. A plain block gets the load time at
  every launch (`org-sync/load.ts`, `block.createdAt ?? now`).
- **Edited time.** `updated_at` is never written to the file, so every block
  gets the load time at every launch.
- **What breaks.** After a relaunch, the Created and Edited search criteria
  match nearly everything, and every list sorted by last edit (search
  results, the @ menu, global search) comes out in load order.
- **What lazy IDs break besides.** A plain block gets a fresh UUID at every
  load, so graph positions of plain blocks are lost at a reload, the phone
  can't remember a row (roadmap, phase 2 notes), semantic search has to key
  vectors by a hash of the text (roadmap, S), and publishing would need a new
  drawer condition (spec §9.2).

## The decision

Every block written as a heading carries a drawer with `:ID:`, `:CREATED:`
and its edited time. Placement lines stay bare: a heading with no drawer
whose text is one link is how the file marks a placement (the node's own
elsewhere, a clone, a `Fields` binding, a pin), and that stays the rule.

```org
*** Plans for May
:PROPERTIES:
:ID: 3b1f…
:CREATED: [2026-05-02 Sat 09:14]
:UPDATED: [2026-09-28 Mon 22:40]
:END:
**** [[id:5b0c…][Mercury]]
```

Which headings get one: every block. Content rows, calendar years, months
and days, tag blocks, containers, definitions and anchors (the last two
already do). Not placement lines. Value blocks have no heading and stay as
they are.

## Decide first

1. **The edited time's key.** Org has no standard one. Recommended
   `:UPDATED:`: short, and it reads as what it is. `:LAST_MODIFIED:` is the
   other common choice. *Answered 2026-09-29: `:UPDATED:`.*
2. **Local time or UTC.** `:CREATED:` is written in UTC today, and `CLOSED:`
   in local time, as Emacs writes both. Every row is rewritten by this change
   anyway, so it is the one moment to switch without a second whole-file
   diff (the open Emacs question in `TASKS.md`). Recommended: local time,
   for both, matching `CLOSED:` and Emacs. *Answered: local time.* A
   `:CREATED:` written in UTC before this reads as local once, a shift of
   the UTC offset (an hour in Lisbon's summer). *Refined 2026-11-04
   ([home-time-zone.md](home-time-zone.md)): local time at home, the
   workspace's home zone abroad, which its settings record.*
3. **Existing rows' created time**, which nothing recorded. Recommended: the
   date of the nearest calendar day above the row, where there is one, and
   the time of the upgrade otherwise; the edited time starts equal to it.
   Rows already carrying `:CREATED:` keep theirs. *Answered: as
   recommended.*
4. **A duplicate `:ID:`**, which only an edit outside Aleph can make
   (copying a subtree in Emacs). Today the second heading silently becomes a
   second place of the first block, and its text overwrites the first's.
   With an ID on every row this becomes the ordinary result of a copy.
   Recommended: the later heading is a copy, a new block with a fresh ID.
   *Answered: a copy.*
5. **Tag blocks.** Their identity stays their name. Recommended: they get a
   drawer like every row, so a link to a tag survives a reload. *Answered:
   yes.*

## What counts as an edit

What the index already counts: text, note, task state, tags and property
values each bump `updated_at` (about forty call sites, most in
`services/blocks.ts`). A move doesn't. This change persists those semantics
and leaves them alone.

Times are written to the minute, Org's own precision. Two edits in one
minute tie after a reload, and file order breaks the tie.

## The code

- **`packages/org/src/serialize.ts`**: the drawer is unconditional for a
  written block heading; the edited time joins the fixed key order after
  `:CREATED:`. The fifteen-way `needsDrawer` disjunction goes, and so does
  any data it alone used (`linkedIds`, `isSecondRendering` and the rest, each
  checked for other callers first: "No Orphaned Code").
- **`packages/org/src/parse.ts`, `types.ts`**: read the edited time; add its
  key to the reserved keys.
- **`org-sync/load.ts`**: take `updated_at` from the file; the created-time
  default of decision 3; a duplicate `:ID:` handled per decision 4.
- **`org-sync/serialize-data.ts`**: pass `updated_at` through.
- **Docs**: `CLAUDE.md` serialization rules 1 and 2, spec §3.2, §5.1 and
  §18.1, the roadmap's notes (S's content-hash keys, phase 2's plain-block
  note), and `docs/plans/emacs-org-file.md`.

## Risks

- **Size.** A plain row grows from one line to five. Emacs folds drawers by
  default, so the outline reads as before there; raw text and `git diff` show
  them, and every edit changes its row's `:UPDATED:` line.
- **A one-way transition.** The first save after the upgrade rewrites every
  row. The standing rule allows it; the migration is verified on copies of
  the real workspaces first.
- **Load and save time** grow with the file. `pipeline-perf.test.ts` measures
  it, against `ACME.org`.

## Verification

- Unit: every block heading written with a drawer and placement lines
  without; times survive a save and a load; an edit changes the edited time
  and a move doesn't; a duplicate `:ID:` loads as a copy; the created-time
  default on a file written before this.
- E2E: Created and Edited search nodes, and the @ menu's order, after a
  relaunch.
- The real workspaces: the upgrade run on copies of `evalspace.org` and
  `ACME.org`, the diff read, the sizes recorded, the uniorg cross-check run.

Size: M–L.

## Built (2026-09-29)

- The drawer is unconditional in `serialize.ts` for block headings, tag
  blocks and definitions; `isSecondRendering`, `isDateLink` and
  `isTemplateSource` (in the writer's data) went with the old condition.
  `linkedIds` stays: it still decides which calendar days survive.
- `:UPDATED:` is read, written and reserved. Timestamps are local; the
  separate `CLOSED:` formatter merged into `formatOrgTimestamp`.
- The loader takes `updated_at` from the file, dates a bare row by the
  calendar day above it or the load, and loads a repeated `:ID:` as a copy.
  A definition's edited time is the later of its block's and its settings'.
- Tests: `org-sync/row-ids-and-times.test.ts` (seven cases). Nineteen older
  tests asserted drawer-less output; they now compare the outline's shape
  with the property drawers taken out (`org-sync/test-support.ts`), and the
  byte-for-byte ones check that a file in the new format goes through a load
  and a save unchanged.
- The real workspaces, on copies: `evalspace.org` 606 → 1264 lines (17 → 35
  KB), `ACME.org` 4283 → 9401 lines (159 → 292 KB), load and save 0.4 s. A
  second pass is identical. Every existing `:ID:` and `:CREATED:` survives.
  With the drawers taken out, the output equals the old writer's on the same
  input, so the drawers are the only change.
