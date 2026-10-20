# K2 — Custom shortcuts, and the Portuguese layout's Cmd+[ and Cmd+]

From `TASKS.md`, App & settings: "Custom keyboard shortcuts" (filed
2026-10-07) and "Back and Forward from the keyboard (Cmd+[ and Cmd+])
probably never fire on a Portuguese layout" (confirmed by you 2026-10-09).
After K1, whose list of actions it reads.

**Status: planned and shipped 2026-10-09, overnight** (As built, below).

## Your answers

- 2026-10-08: a section in Settings that lists every action with its keys,
  each one rebindable, read from the palette's list of actions. The plan
  settles conflicts and a reset.
- 2026-10-09: the bracket fix reads the character the layout produces
  (Cmd+Opt+8 gives `[`), and custom shortcuts let you pick other keys.

## The design

- **What is listed**: every action the palette can offer, by group, from
  one catalog of ids, names and default keys (`lib/action-catalog.ts`),
  whatever is on screen. The palette's providers offer by the same ids.
- **Recording**: a press on an action's keys records the next chord that
  holds Cmd, Ctrl or Option (or is a key like Tab, an arrow or Enter): a
  bare letter is typing, and is refused. Backspace leaves the action with
  no keys; Escape keeps what it had.
- **Conflicts**: keys another action has move to the one being set; the
  other has none until reset, and a line under the section's title says
  so ("⌘B was Bold's: it has no keys now").
- **Reset**: per action, beside its keys once they're changed, and Reset
  all.
- **Running**: a listener ahead of every other (the window, in its
  capture) runs an action whose keys were changed when they're pressed,
  and makes the old keys of an action given others do nothing. An action
  with a key runs as its default key does (`pressKeys`), so the handlers
  that own the keys stay as they are; the listener lets those presses
  through.
- **Settings' own key** (Cmd+,) belongs to the app menu, which takes it
  before the window. The list shows it, its button disabled.
- **Where they live**: app data (`app-preferences.json`, `keymap`), the
  person's keys wherever they work, read by every window, and by quick
  capture's global key (W2) later. Since V2 (2026-10-20,
  `docs/plans/v2-self-contained-workspace.md`) the keymap is the
  workspace's, in `.aleph/settings.json`, and only the global keys stay in
  app data.
- **The brackets**: a key named by a symbol (`[`, `.`) matches the
  character the layout types, with or without Option, which is how a
  Portuguese layout types `[` (Option+8). Back and Forward's own handler
  reads them so, rebound or not.

## As built (2026-10-09)

- `lib/keymap.ts`: the store (read once at start, written through
  `aleph:set_keymap`), `effectiveKeys`, `bindKeys` (taking keys from
  another action), `resetKeymap`, `eventMatches` (a letter by the layout or
  its place, a digit by its place, a symbol by its character, Option or
  not) and `keysOf` (recording; a symbol Option made is kept as the
  symbol, without Option).
- `electron/main/preferences.ts` gained `keymap`; one store is shared by
  the session and the IPC now, since each keeps the file in memory and a
  second would write back what it read before the other's change.
- The palette and `/` show each action's keys as they are now.
- `components/settings/ShortcutsSection.tsx`, Fluent's `keyboard` icon in
  the pane's list.
- Not verified on a Portuguese layout: Playwright types on the machine's
  own. The matching is tested with the presses that layout makes.
- Tests: `keymap.test.ts`, `e2e/custom-shortcuts.spec.ts`.
