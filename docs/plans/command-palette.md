# K1 — The command palette, and `/` in a row

From `TASKS.md`, App & settings, "A command palette and slash commands"
(filed 2026-10-07), and your answers of 2026-10-08. One stage in phase 1's
queue, before K2 (custom shortcuts), which reads the palette's list.

**Status: planned 2026-10-09, overnight, and shipped the same night** (As built, below).

## Your answers (2026-10-08)

- Cmd+K opens the palette: actions only, each with its key shown. Cmd+F
  stays the box for nodes.
- A `/` at a word's start opens the palette's actions on the row; a `/`
  inside a word, a path or a date stays text, as `#` does.

## The actions

One list, filled by the parts of the app that own each action, read when
the palette opens. An action has a stable id (K2 rebinds by it), a name, a
group, its key when it has one, and what it does.

| Group | Actions |
|---|---|
| Row (the row being edited) | the row's own menu, every entry it offers there (Add tag, Add note, Add checkbox, Move to…, Pin, Turn into…, History, Duplicate, Delete…), and the row's keys: Indent, Outdent, Move up, Move down, New child row, Open the row (Cmd+.), Expand, Collapse |
| Text (the row being edited) | Bold, Italic, Underline, Strikethrough, Inline code |
| Go to | Home, Calendar, Graph, Today, Library, Tags, Properties, Back, Forward, Up a level, Search |
| App | Settings, Show or hide the sidebar, Undo, Redo |

The row's entries are its menu's, from the one function the menu draws
from (`blockMenuEntries`), so an entry added to the menu reaches the
palette and `/`. An action with a key runs as its key does: the palette
gives the row its focus and caret back and presses the key there, so it
does what the key does, undo step and all.

## The palette

Cmd+K, anywhere. The box Cmd+F opens, the same scrim and field: "Type an
action", the actions under it, grouped while nothing is typed, the best
matches first once something is: a name that starts with the text, then a
word that does, then one that holds it. Each shows its key on the right, in
`--ink-faint`. Enter or a click runs it; Escape closes and the caret goes
back where it was.

## `/` in a row

A `/` where a word starts opens the palette's Row and Text actions under
the caret, as `#` opens the tags, filtered by what follows it. Enter or a
click takes the `/` and its text out and runs the action. The menu takes
only the keys that move in it and pick: typing goes on into the row, and
when nothing matches the menu closes and the text stays. A `/` inside a
word (`a/b`, `9/10`, a URL), or a query holding a `/` (a path), stays text.

`/italic/` still makes italic (E1): the first `/` opens the menu, "italic"
matches Italic, and the second `/` closes it, since a query holding a `/`
is a path; the closing marker then styles the word.

## Not in K1

- Actions on a selection of rows: the palette offers the row being edited.
- Rebinding, and the Portuguese layout's Cmd+[ and Cmd+]: K2.
- Random node, and the URL scheme: their own items.

## Tests

- The matching and ordering, the trigger rule for `/`.
- e2e: Cmd+K, typing, Enter running a Go to action and a row action with
  the caret back; `/` turning a row into a code block and taking its text
  out; `a/b` and a path staying text.

## As built (2026-10-09)

- **The list** is `lib/action-registry.ts`: each part of the app offers
  its actions with `useProvideActions` while it is mounted, a function read
  when the palette or `/` opens, so it costs nothing until then; one list
  per window. `lib/actions.ts` holds the action's shape, the matching and
  ordering, the keys' Mac spelling, and `pressKeys`.
- **The row's menu as data**: `blockMenuEntries` in `BlockContextMenu.tsx`
  is the one list the right-click menu draws (its markup unchanged) and
  `BlockMenu` offers while its rendering's editor holds the focus. The
  row's keys, the Text actions and the App actions are `AppShell`'s; Go to
  is `AppContent`'s, where navigation and Cmd+F live.
- **Giving the row back** (`lib/palette-focus.ts`): the palette holds the
  row as Cmd+F does (`captureInsertTarget`), so an empty row or a lone link
  isn't settled by the palette's focus; a Row or Text action, or Escape,
  gives the focus and the selection back before the action runs; a Go to
  or App action lets the row's held blur run.
- **The palette** (`CommandPalette.tsx`) is Cmd+F's box, the same classes,
  its rows `palette-item`, the key on the right.
- **`/`**: `findTriggerQuery` reads it beside `#` and `@`;
  `useBlockEditor` keeps its query and takes it out before an action
  (`removeSlashQuery`); `useMentionTagPopups` holds its results and keys;
  `ActionAutocomplete` draws them. The hoisted title has no `/` menu yet:
  it has the palette.
- Tests: `actions.test.ts`, `trigger-query.test.ts`,
  `e2e/command-palette.spec.ts`.

### Every command with keys (2026-10-17)

Your Inbox of 2026-10-17: "global expand/collapse and other commands (why
not everything that already has a shortcut?) should be added to the
command palette". The keys that had no entry now have one, in the catalog
(`lib/action-catalog.ts`, so Settings › Shortcuts lists them too) and in
the palette: Expand a level and Collapse a level (Cmd+Option+→ and ←) and
Up a level (Cmd+Shift+.), which press their keys wherever focus is while an
outline shows (`useOutlineActions`), so keys given them in Settings press
them too; Delete this row (Cmd+Shift+⌫), with the row's actions; and New
window, Select all and Paste as clones, which the app menu holds (fixed),
run as its items run (New window through `aleph:new_window`).
