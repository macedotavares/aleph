# Repeat the last action

Backlog macedotavares/aleph-backlog#144, from the brainstorm of 2026-11-26
and your "yes": "One key repeats the last action (the same tag, the same
move, the same field) on the row or the selection." The filing left the set
of actions and the key to the plan.

**Status: part 1 built 2026-12-12** (backlog #144). Part 2 (fields) built
the same day with the rows toolbar's property set (#112, part 3): a
`LastAction` of kind `field`, remembered by the toolbar's set, and one more
case in `repeatOn`, through `setFieldOnBlocks` (`hooks/useSetField.ts`), the
toolbar's own path. A value typed into a row's own property cell is not
remembered.

**Answers of 2026-12-12:** the key is Cmd+Shift+Y and Cmd+Y stays redo;
typing does not make Aleph forget the last action; a repeated field-set
skips a row that lacks the field and says how many rows changed.

## What it is

You tag a row #reading, go to another row (or select five), press one key,
and they get #reading too. The same for Move to… a node, Bring back on… a
day, a tag taken off, and a field set to a value. Every repeat is one undo
step.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **What it repeats**: the gestures that take something you picked, a tag,
  a node, a day or a value, so the key spares you the picker:
  - **Add tag**: by typing `#` in a row, or through Add tag (Cmd+Shift+T or
    the row menu). It lands on the row with the caret, or on every
    selected block, as Add tag to N blocks does (`selected-tag-targets`).
  - **Remove a tag**: a tag chip's ×. It comes off the row, or off every
    selected block that has it (`remove_tag_from_blocks`).
  - **Move to…**: the row or the selection goes to the end of the same
    node's children (`useMoveTo`, `moveSelectedTo`).
  - **Bring back on…**: the row is placed on the same day
    (`useBringBackOn`). A selection is each of its blocks placed there.
  - **A field set to a value** (part 2): the same field, the same value.
- **What it doesn't repeat**: a gesture that already has one key (Tab,
  Shift+Tab, Cmd+Enter, Cmd+D, Delete, Cmd+↑/↓), since its key does the
  same thing again. Typing, formatting, a paste and an undo don't count
  either. None of these makes Aleph forget the last action, so you can
  type in a row, then repeat the tag on it.
- **Where it acts**: on the selection if two or more rows are selected,
  otherwise on the row with the caret. With no row and no selection, or
  with nothing remembered, it does nothing and the bell rings
  (`ringRowBell`), as a refused key does.
- **A repeat that changes nothing** (the row already has the tag, already
  stands under that node, already on that day): nothing is written, and
  the bell rings on the row. With a selection, the rows it can act on take
  the action and the others stay as they are. The bell rings only when
  none of them changed.
- **What remembers it**: the window, in memory (`lib/last-action.ts`, a
  small store, one per renderer). It is never written to the files or the
  settings, as a view's transient state isn't. A relaunch forgets it, and
  each window remembers its own. A tag or a node deleted since then makes
  the next repeat ring the bell and forget it.
- **The palette**: one action, "Repeat" followed by what it repeats, e.g.
  Repeat: Add tag #reading, Repeat: Move to Reading list. Only shown while
  something is remembered. Its words go to the copy pass, since the cloud
  writes no new strings.
- **Settings › Shortcuts**: it joins the action catalogue
  (`lib/action-catalog.ts`, `row.repeat`), so its key can be changed.

## States and motion

Nothing new appears. The rows change as the gesture would change them, with
the gesture's own motion (a chip's arrival, a row leaving for Move to…). A
refused repeat rings the bell. The palette's entry is an ordinary entry.

## Parts

1. **The memory, the key, and the tag, Move to… and Bring back on…
   gestures.**
   - `lib/last-action.ts`: the store, a discriminated union
     (`{ kind: 'tag', tag }`, `{ kind: 'untag', tag }`,
     `{ kind: 'move-to', destinationId, label }`,
     `{ kind: 'bring-back', year, month, day }`), set by the gesture sites
     named above once their write resolves, and cleared by a repeat that
     finds its tag or node gone.
   - `hooks/useRepeatLast.ts`: the write, one `historyStore.batch` named
     `repeat-<kind>`, on the targets, read from the rows model as
     `toggleSelectedTasks` reads them.
   - The key handler: in `useOutlinerShortcuts`, matched by `eventMatches`.
   - Tests: `lib/last-action.test.ts` for the store;
     `e2e/repeat-last-action.spec.ts` (tag a row, repeat on a second row
     and on a selection, one Cmd+Z each; Move to… repeated; nothing
     remembered rings and writes nothing).
   - The efficiency catalogue gains "Repeat last action, a tag".
2. **Fields.** Set the same field to the same value, on the row or every
   selected block, in LONG steps past `LONG_ROWS`, as #112's part 3 will
   do. It records from the value pickers (`services/property-picks.ts`)
   and the `field::` line. It waits on question 3.

## Questions

1. **The key.** Cmd+Y is redo today, Windows' way, next to Cmd+Shift+Z
   (`App.tsx`'s undo handler). Should Cmd+Y repeat, as it does in Word and
   Excel on the Mac, with redo keeping Cmd+Shift+Z? Or should repeat get a
   key of its own, such as Cmd+Shift+Y, and Cmd+Y stay redo?
2. **Typing.** Should typing in a row make Aleph forget the last action
   (Word's way, where typing is itself an action that Cmd+Y types again)?
   The plan says no: only the gestures listed above count.
3. **A field on a row that doesn't have it.** Does the repeat give the row
   the field, as typing `field::` on it would, or leave that row out? This
   is #112's question 4, and one answer covers both.

## Not in this plan

- The phone, which has no selection and no keys.
- Repeating on another day or in another window: the memory is the
  window's.
- A list of past actions to pick from, beyond the last one.
