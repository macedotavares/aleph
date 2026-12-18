# Workspace settings

TASKS.md, App & settings: settings kept in the workspace folder and carried
with it, as Obsidian keeps `.obsidian/`, and Settings gaining the
workspace's own options, an emoji and a name. And Sidebar: the workspace
picker shows the workspace's emoji (its size is done, 2026-10-16).

Your answers: a hidden `.aleph/` folder; the workspace's name stands apart
from its folder's, the folder and its sync staying put; the colours, the
text settings, Calendar and Previews, and the shortcuts belong to the
workspace, and the theme stays this Mac's (2026-10-16). It joins phase 1,
planned first, and the Sidebar page's settings move into `.aleph/` with it
(2026-10-18).

Planned 2026-10-18 by the autopilot; questions at the end, answered.
**Status: the first slice built 2026-10-20 by the autopilot** (As built,
below): the file, the name and the emoji. **The second slice built the
same day with V2** (`docs/plans/v2-self-contained-workspace.md`), the
settings that move into it, spellcheck among them; today's settings
reached evalspace by a one-off script, and a workspace with no settings
starts from the open one's (As built, the second slice).

## What lives where today

| Setting | Kept in | Goes to |
| --- | --- | --- |
| Theme (Settings › Appearance) | `localStorage` `aleph.theme` | stays this Mac's |
| Colours: the chrome and the accent (Appearance) | `localStorage` `aleph.appearance` | `.aleph/` |
| Text: face, size, width (Appearance › Text, E2) | `localStorage` `aleph.textSettings` | `.aleph/` |
| Calendar: continuous scrolling (VZ2) | `localStorage` `aleph.calendarContinuous` | `.aleph/` |
| Previews: each site's answer, read ahead (MD3) | `app-preferences.json` | `.aleph/` |
| Shortcuts (K2) | `app-preferences.json` `keymap` | `.aleph/`, but see question 1 |
| Record activity (Storage) | `app-preferences.json` | see question 2 |
| Sidebar: Recent's count, the lists (2026-10-18) | `sidebar.json` beside the index | `.aleph/` |
| The clippings tag | the tag's drawer in the file | stays in the file |
| The workspace's name and emoji | none: the name is the folder's | `.aleph/` (new) |

The tags' marks stay in the org file, where Emacs and the phone read them.

## The shape

- **`.aleph/settings.json`** in the workspace folder, one file:
  `{ name, emoji, appearance, text, calendar, previews, shortcuts,
  sidebar }`, each key written only when it differs from the default, as
  the drawer keys are. One file keeps a sync's conflicts to one place; a
  write goes to a temporary file renamed over it, so a sync never reads
  half of one.
- **The main process owns it** (`electron/main/workspace-settings.ts`):
  read as the workspace opens, written on a change, sent to every window
  with the workspace's status, and to all of them on a change, as the
  theme crosses windows today (`settings-across-windows`). The renderer's
  hooks (`useAppearance`, `useTextSettings`, `useCalendarView`, the
  previews' and the keymap's) read it from there in place of
  `localStorage` and `app-preferences.json`; the colours and the text
  apply before the outline paints, since the window waits for the
  workspace already.
- **The folder stays the user's**: `.aleph/` holds no database and no lock
  (`docs/plans/workspace-vault.md`). The history repo leaves it out of
  every version (its `info/exclude`), since settings are no part of what
  you wrote; the Emacs test is untouched, Emacs never opens it.
- **The name and the emoji**: Settings gains a Workspace page first in the
  rail: Name (a text field, the folder's name as its placeholder) and Emoji
  (macOS's character picker on a button, or none). The switcher shows the
  emoji and the name; the recent workspaces' menu reads each one's
  `.aleph/settings.json` for theirs; the window's title takes the name.
  Renaming never touches the folder.
- **A file changed by a sync** while Aleph runs is read again on the
  window's next focus, as the activity log's attention reads focus, and the
  windows take it.

## Motion

None new: a setting applies as it does now (the colours and the text at
once, the theme's cross-fade unchanged). The Workspace page is built from
SettingsLayout's rows (D92).

## Questions before code

1. **The shortcuts' global keys.** Quick capture's key works in every app,
   with or without a workspace window in front. Recommended: global keys
   stay this Mac's, the rest of the keymap is the workspace's.
2. **Record activity** (Record walks until TQ0, 2026-10-19). Not among
   the settings you listed; the log itself stays in app data, per
   workspace. Recommended: the Mac's, a privacy choice about this computer.
3. **A workspace with no `.aleph/` yet** (every one today, and a folder
   made elsewhere): it starts from this Mac's settings as they stand when
   it first opens (recommended, so nothing changes on screen the day this
   ships), or from the defaults.
4. **Where the name shows**: the switcher, the recent workspaces' menu and
   the window's title (recommended), or the switcher alone.

**Your answers, 2026-10-18**: (1) global keys stay this Mac's, and the rest
of the keymap is the workspace's; (2) Record walks stays this Mac's;
(3) a workspace with no `.aleph/` starts from this Mac's settings as they
stand when it first opens; (4) the name shows in the switcher, the recent
workspaces' menu and the window's title.

## As built, the first slice (2026-10-20)

- `.aleph/settings.json` holds `{ name, emoji }`, each written only when
  set (`electron/main/workspace-settings.ts`), through a temporary file
  renamed over it; read from the file at each ask, so a window's focus
  reads a sync's change. A broken or foreign file reads as the defaults.
- History needs no exclude: a version is built from the org file alone
  (`hash-object` and `mktree`), so `.aleph/` is in none.
- Settings › Workspace, first in the rail (its icon Fluent's `notebook`):
  Name, a field with the folder's name as its placeholder, saved on Enter
  or leaving it, Escape putting it back; Emoji, a button that opens
  macOS's character picker into a field kept out of sight, its first
  character taken, and a remove button beside it. Settings still opens on
  Appearance.
- The switcher shows the emoji and the name; each recent workspace its
  own, read from its folder; the window's title is the name.
- Left for the second slice: the colours, the text, Calendar, Previews,
  the shortcuts but the global keys, and the Sidebar page's settings moving
  in, each starting from this Mac's settings as they stand (answer 3).

## As built, the second slice (2026-10-20, with V2)

- `.aleph/settings.json` holds `{ name, emoji, appearance, text, calendar,
  spellcheck, previews, shortcuts, sidebar }`, the types and their readers
  in `packages/shared` (`types/workspace.ts`). Each section is read on its
  own, a bad one as its default; a section equal to its default, by a deep
  compare (`settingsEqual`), isn't written; the text is sorted and stable,
  and a write that changes nothing is skipped. Main keeps a cache per
  folder, read again at a window's focus.
- A window reads them as it boots, synchronously
  (`aleph:workspace-settings-sync`, the second synchronous channel beside
  the copy of rows), so the colours and the text apply before its first
  paint; the setup screens paint the defaults. One store per window
  (`src/lib/workspace-settings.ts`) then takes every change, made in any
  window or brought by a sync, and the storage listeners are gone.
- The keymap splits by the shared list of global actions (`GLOBAL_ACTIONS`,
  quick capture's): its keys stay in `app-preferences.json`, the rest is the
  workspace's. A workspace action can't take a key a global action holds:
  Settings › Shortcuts names the holder in its notice line, and a row whose
  keys a global action holds on this Mac says so. Reset all clears the
  workspace's keys alone.
- Previews and their read-ahead switch, written to the workspace's
  settings, reach every window; link checks read main's cache.
- The Sidebar page lost its own channel and `sidebar.json`.
- New workspace… and a folder opened with no settings file take the open
  workspace's sections, never its name or emoji; at its defaults that is
  `{}`, so the folder has settings of its own from then on.
- Answer 3 became the script of V2's answer 1: no path in the app reads the
  old stores, and `preferences.ts` drops the keys that moved at its next
  write.

## Tests

- `workspace-settings.test.ts`: read with defaults, a write read back, a
  half-written or foreign file read as defaults, the temporary file's
  rename, a key at its default not written.
- `e2e/workspace-settings.spec.ts`: a colour set in one workspace and not
  in another after a switch; the name and the emoji in the switcher and
  the title; a second window taking a change; the settings surviving a
  relaunch, and a copy of the folder carrying them to a new key.
- The history's spec: `.aleph/` in no version.
