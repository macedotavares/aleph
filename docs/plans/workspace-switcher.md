# Workspace switcher

Source: `docs/archive/fixes-and-improvements.md:123` ("Workspace picker: allow
Load / Create"), listed out of scope for Part 3 in `roadmap.md` [122].
Lands on `claude/electron-port` alongside the other Part B work.

## Today

- The sidebar trigger (`WorkspaceHeader`, `src/App.tsx:185`) calls
  `workspaceService.pickExisting()`, which opens the native file dialog
  straight away. No menu, no history, no way to create a file from here.
- Creating a workspace exists only on the first-run / missing screen
  (`WorkspaceSetup.tsx`): pick a folder, and the app writes `workspace.org`
  inside it. The user never picks the name.
- `config.json` in the app data dir holds one field, `workspacePath`.
- Every switch saves the config, wipes the SQLite index and relaunches
  (`electron/main/workspace.ts`). The next launch rebuilds from the org file.

## Target

Clicking the trigger opens a menu anchored under it:

```
┌──────────────────────────────────────────┐
│ Workspaces                               │
│ ✓ ACME.org                               │
│   ~/Documents/claude/aleph               │
│   workspace.org                        × │
│   ~/Documents/claude/aleph               │
│   notes.org · Not found                × │
│   ~/Dropbox/org                          │
│ ──────────────────────────────────────── │
│ ＋ New workspace…                        │
│ 📂 Open…                                 │
└──────────────────────────────────────────┘
```

- **Recents**, most recent first, capped at 5. Each row shows the file
  name and, below it, the parent folder with `~` for home. The folder is
  there because two workspaces can share a name.
- **Current workspace** sits first with a check. It has no × and does
  nothing on click.
- **× per row** removes that entry from the list. It never touches the
  file. It appears on hover and on keyboard focus; Delete/Backspace on a
  focused row does the same.
- **Missing files** stay in the list, dimmed, marked "Not found" and not
  clickable, so the user can see what moved and clear it.
- **New workspace…** opens the native Save dialog (`.org` filter, default
  name `workspace.org`). The user picks folder and name in one step. The
  file is created empty, and startup seeds the anchors, as today.
- **Open…** is the current file dialog.
- Choosing any workspace keeps today's switch path: save config, wipe the
  index, relaunch.

## Data (main process)

`config.json` grows one optional field:

```json
{ "workspacePath": "/…/ACME.org", "recentWorkspaces": ["/…/ACME.org", "/…/workspace.org"] }
```

- `loadConfig` accepts a config without the field (every existing install)
  and a Tauri-era `workspace_path`, as it does now.
- A path enters the list, at the front, on `setWorkspacePath`,
  `createWorkspace`, and at startup when the workspace resolves `ready`.
  The startup case back-fills the current workspace for existing installs
  so the list is never empty on first open.
- Paths are deduplicated after `realpathSync.native` when the file exists,
  so a symlink or a different letter case (APFS is case-insensitive) can't
  produce two rows for one file.

## Types and IPC (rule §3: types first)

`packages/shared`:

```ts
export interface RecentWorkspace {
  path: string
  name: string        // basename
  displayDir: string  // parent folder, home abbreviated to ~
  exists: boolean
  current: boolean
}
```

New app-level channels, next to the existing workspace ones in
`electron/main/ipc/index.ts` and the preload:

| Channel | Does |
|---|---|
| `aleph:list_recent_workspaces` | returns `RecentWorkspace[]`, checking `exists` at call time |
| `aleph:forget_recent_workspace(path)` | removes one entry; refuses the current workspace |
| `aleph:pick_new_workspace_file` | native Save dialog; returns a path or null |

`createWorkspace(dir, filename)` stays as is. The Save dialog's result is
split into dir and name before calling it, so its checks (`.org` suffix,
refuse to overwrite) cover both entry points. The macOS Save dialog asks
"Replace?" on an existing name; confirming still fails with "File already
exists", which is the right outcome for a notes file.

`WorkspaceService` gains `listRecent()`, `forgetRecent(path)`,
`pickNewFile()`. A `useRecentWorkspaces` hook loads the list when the
menu opens.

## UI

`WorkspaceMenu` replaces `WorkspaceHeader`. It follows `ProfileMenu`:
`ContextMenu` for portal/clamp/dismiss, `.app-menu` for the surface
(design-system D9), same trigger-toggle fix, same focus-in / focus-back,
same roving arrow keys. No new popup primitive.

CSS additions, all scoped to the menu:

- `.app-menu--wide` modifier (the 188px default is too narrow for paths),
  left transform origin since it opens under a left-side trigger.
- A two-line item variant (name + dir) and the hover × button. Both get a
  line in `docs/design-system.md`.

New icon names (`add`, `folder_open`, `close`, `check`) go through
`scripts/build-icon-font.mjs`; its drift test fails the build if the
subset isn't rebuilt.

`WorkspaceSetup`'s "Create new workspace" moves to the same Save dialog, so
there is one create flow. The folder picker (`pick_workspace_folder`) then
has no caller and is removed with its channel, preload entry and service
method.

## Tests

- `config.ts`: loads with and without `recentWorkspaces`; old
  `workspace_path` still works.
- Recents logic (pure functions): push-to-front, dedupe, cap at 5,
  forget, forget-current refused.
- `WorkspaceMenu.test.tsx`, modelled on `ProfileMenu.test.tsx`: renders
  current / other / missing rows, × calls forget and keeps the menu open,
  missing row is inert, keyboard focus and Delete.
- Manual in the packaged app: switch, create, clear, reopen after relaunch.
  The relaunch itself is outside what the e2e harness can drive.

## Out of scope (flagging)

- **Every switch rebuilds the whole index.** One SQLite file serves
  whichever workspace is open, so switching back and forth reindexes each
  time. A per-workspace index (DB file keyed by a hash of the path) would
  make returning to a workspace instant, and would also remove the
  relaunch. It touches startup and the DB lifecycle, so it belongs in its
  own stage.
- Reveal in Finder, renaming, pinning recents.

## Decisions (2026-09-24)

1. The "Workspace not found" screen shows the recents too, minus the missing
   workspace it already names. Same `RecentWorkspaceRow`, same hook.
2. The list keeps 5.
3. The per-workspace index is filed in `docs/archive/fixes-and-improvements.md`
   under "Per-workspace index".

## Shipped 2026-09-24

As planned, with one change: `createWorkspace` takes the full file path from
the Save dialog. It used to take a folder and a name, and the folder picker
that fed it is gone.
