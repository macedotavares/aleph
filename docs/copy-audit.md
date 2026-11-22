# Copy audit

Every string in Aleph that speaks to the person using it, gathered on 2026-11-18 for a rewrite. Nothing in the app has changed yet. The strings are rewritten to [voice-and-words.md](./voice-and-words.md), section by section, as [plans/copy-rewrite.md](./plans/copy-rewrite.md) describes.

**In scope:** helper text and setting descriptions, placeholders, empty states, status and progress lines, toasts, dialogs, errors that reach the screen, tooltips that explain something, the first-run tips, the phone app, and the errors the local API returns to apps.

**Left out:** labels (buttons, menu items, tabs, section and field names, command palette entries), text only screen readers hear (`aria-label`, iOS accessibility hints), the phone's Diagnostics screen, log lines, and errors meant for developers. The descriptions of the MCP tools are left out too: they are written for AI apps.

**How it was gathered:** a script (`packages/desktop/scripts/copy-strings.cjs`) read every string literal, template and JSX text in `packages/desktop` and `packages/shared` (about 4,300, tests excluded), dropped code-shaped ones (keys, CSS, SQL, logs), and the remaining 2,860 were sorted by hand. The phone app's Swift files and `first-run.org` were read directly.

**Reading the table:**

- *Where in the app* names the screen, then the part of it.
- *Component · state* names the source file and the state that shows the string.
- *String* is the text as written. `{…}` marks a part filled in at run time; its name says what goes there where that's clear. A sentence the code splits across lines appears once, whole.
- *Source* links to the line where the string was on 2026-11-18, gathered at commit `8de49fb7`. Later commits move some lines: find a moved string by its text. `node scripts/copy-strings.cjs --since 8de49fb7`, run in `packages/desktop`, lists the strings added since; the tag-join dialog (`5ce31171`) is the first, added on the same day.
- *Kind*: helper, placeholder, empty state, status, toast, dialog, error, warning, notice, tooltip, prompt, heading, fallback (a name shown when there is none), onboarding, API error.

**Found along the way** (no changes made):

- Workspace errors on the Welcome screen and in the workspace menu are shown raw, so they keep the bridge's prefix: "Error invoking remote method 'aleph:…': AppError: InvalidInput: …". Places and the Map strip that prefix (`src/lib/error-words.ts`). `useWorkspaceSwitcher` passes the message on as it comes. (Read from the code. I haven't seen it on screen.)
- Two first-run tips are out of date. The Library, Tags and Properties shortcuts moved on 2026-11-18 (⌘5, ⌘6, ⌘7). The tip about files still describes one file; the workspace has been a folder of `.org` files since EA12a.
- Some strings exist twice with the same words, e.g. "Reading where you are…", "search or create a tag", "Pick a date", "This path couldn’t be kept: a stop of it is gone." A rewrite should change them together.

**Counts:** 393 strings. status 72, tooltip 55, helper 47, empty state 42, dialog 35, error 35, placeholder 35, onboarding 28, toast 14, notice 8, fallback 6, heading 5, warning 4, API error 4, prompt 3.

## Workspace: welcome, opening, switching

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Opening screen | WorkspaceOpening · progress count | status | — {progress.done} of {progress.total} | [WorkspaceOpening:13](../packages/desktop/src/components/WorkspaceOpening.tsx#L13) |  |
| 2 | Opening screen | WorkspaceOpening · heading | status | Opening {name} | [WorkspaceOpening:17](../packages/desktop/src/components/WorkspaceOpening.tsx#L17) | {name} falls back to "your workspace" (line 11) |
| 3 | Opening screen | WorkspaceOpening · reading History | status | Reading its history. | [WorkspaceOpening:31](../packages/desktop/src/components/WorkspaceOpening.tsx#L31) |  |
| 4 | Opening screen | WorkspaceOpening · first load | status | Reading your files and building the index. | [WorkspaceOpening:33](../packages/desktop/src/components/WorkspaceOpening.tsx#L33) |  |
| 5 | Opening screen | WorkspaceOpening · taking other devices' changes | status | Reading your other devices’ changes. | [WorkspaceOpening:35](../packages/desktop/src/components/WorkspaceOpening.tsx#L35) |  |
| 6 | Opening screen | WorkspaceOpening · writing files | status | Writing the files. | [WorkspaceOpening:37](../packages/desktop/src/components/WorkspaceOpening.tsx#L37) |  |
| 7 | Opening screen | WorkspaceOpening · building the index | status | Building the index. | [WorkspaceOpening:39](../packages/desktop/src/components/WorkspaceOpening.tsx#L39) |  |
| 8 | System dialog | index · Attach file… | dialog | Attach a file | [index:338](../packages/desktop/electron/main/ipc/index.ts#L338) | window title of the file chooser |
| 9 | System dialog | workspace · Open existing workspace | dialog | Open an Aleph workspace | [workspace:207](../packages/desktop/electron/main/workspace.ts#L207) | window title |
| 10 | System dialog | workspace · New workspace | dialog | Aleph will create a folder with this name, holding your notes and their attachments. | [workspace:219](../packages/desktop/electron/main/workspace.ts#L219) | message under the name field |
| 11 | Welcome screen | WorkspaceSetup · workspace not found | heading | Workspace not found | [WorkspaceSetup:27](../packages/desktop/src/components/WorkspaceSetup.tsx#L27) |  |
| 12 | Welcome screen | WorkspaceSetup · workspace open elsewhere | heading | Workspace already open | [WorkspaceSetup:29](../packages/desktop/src/components/WorkspaceSetup.tsx#L29) |  |
| 13 | Welcome screen | WorkspaceSetup · workspace unreadable | heading | Couldn’t read the workspace | [WorkspaceSetup:31](../packages/desktop/src/components/WorkspaceSetup.tsx#L31) |  |
| 14 | Welcome screen | WorkspaceSetup · first launch | heading | Welcome to Aleph | [WorkspaceSetup:32](../packages/desktop/src/components/WorkspaceSetup.tsx#L32) |  |
| 15 | Welcome screen | WorkspaceSetup · workspace not found | dialog | The workspace at {path} couldn't be found. Locate it on disk, or create a new one. | [WorkspaceSetup:37](../packages/desktop/src/components/WorkspaceSetup.tsx#L37) | JSX split over line 37 |
| 16 | Welcome screen | WorkspaceSetup · workspace open elsewhere | dialog | The workspace at {path} is open in another copy of Aleph. Close it there and try again, or open another workspace. | [WorkspaceSetup:42](../packages/desktop/src/components/WorkspaceSetup.tsx#L42) | JSX split over line 42 |
| 17 | Welcome screen | WorkspaceSetup · workspace unreadable | dialog | Aleph couldn’t read the workspace at {path}, and left its files exactly as they were. The details are in startup-error.log, in Aleph’s data folder. | [WorkspaceSetup:47](../packages/desktop/src/components/WorkspaceSetup.tsx#L47) | JSX split over lines 47–49 |
| 18 | Welcome screen | WorkspaceSetup · first launch | onboarding | Your workspace is a folder Aleph manages: your notes in .org files, Home’s and a file for each month of the Calendar and the Library, with their attachments beside them. Put it anywhere on your disk, including a synced folder like iCloud or Dropbox. | [WorkspaceSetup:53](../packages/desktop/src/components/WorkspaceSetup.tsx#L53) | JSX split over lines 53–54 |
| 19 | Welcome screen | WorkspaceSetup · workspace open elsewhere | helper | Once the other copy has closed it | [WorkspaceSetup:73](../packages/desktop/src/components/WorkspaceSetup.tsx#L73) | beside Try again |
| 20 | Welcome screen | WorkspaceSetup · first launch | helper | Choose a name and a place for its folder | [WorkspaceSetup:91](../packages/desktop/src/components/WorkspaceSetup.tsx#L91) | under New workspace |
| 21 | Welcome screen | WorkspaceSetup · opening | status | Loading workspace… | [WorkspaceSetup:122](../packages/desktop/src/components/WorkspaceSetup.tsx#L122) |  |
| 22 | Welcome screen, workspace menu | workspace-folder · the open workspace's folder vanished | error | The workspace folder is gone: {dir} | [workspace-folder:137](../packages/desktop/electron/main/workspace-folder.ts#L137) | lines 137 and 237 |
| 23 | Welcome screen, workspace menu | workspace · opening a path that's gone | error | Path does not exist: {dir} | [workspace:137](../packages/desktop/electron/main/workspace.ts#L137) | shown raw, as above |
| 24 | Welcome screen, workspace menu | workspace · opening a file in place of a folder | error | Not a folder: {dir} | [workspace:138](../packages/desktop/electron/main/workspace.ts#L138) | shown raw, as above |
| 25 | Welcome screen, workspace menu | workspace · opening a folder that isn't a workspace | error | This folder holds no {HOME_FILE}. A workspace is a folder Aleph made — use "Create new workspace" to start one. | [workspace:141](../packages/desktop/electron/main/workspace.ts#L141) | shown raw: the bridge's "Error invoking remote method…: AppError: InvalidInput:" prefix stays on (useWorkspaceSwitcher) |
| 26 | Welcome screen, workspace menu | workspace · creating a workspace in a non-folder | error | Not a directory: {parent} | [workspace:162](../packages/desktop/electron/main/workspace.ts#L162) | shown raw, as above |
| 27 | Welcome screen, workspace menu | workspace · creating a workspace with a bad name | error | Not a workspace name: {name} | [workspace:166](../packages/desktop/electron/main/workspace.ts#L166) | shown raw, as above |
| 28 | Welcome screen, workspace menu | workspace · creating a workspace that exists | error | Already exists: {target} | [workspace:170](../packages/desktop/electron/main/workspace.ts#L170) | shown raw, as above |
| 29 | Workspace menu | workspace · removing the open workspace from recents | error | The open workspace cannot be removed from the recent list | [workspace:92](../packages/desktop/electron/main/workspace.ts#L92) | shown raw, as above |
| 30 | Workspace menu | workspace · showing a non-recent workspace in Finder | error | Only a recent workspace can be shown in its folder | [workspace:106](../packages/desktop/electron/main/workspace.ts#L106) | shown raw, as above |
| 31 | Workspace switcher | RecentWorkspaceRow · a recent workspace whose folder is gone | status | · Not found | [RecentWorkspaceRow:69](../packages/desktop/src/components/RecentWorkspaceRow.tsx#L69) |  |
| 32 | Workspace switcher | WorkspaceMenu · loading | status | Loading… | [WorkspaceMenu:125](../packages/desktop/src/components/WorkspaceMenu.tsx#L125) |  |
| 33 | Workspace switcher | WorkspaceMenu · no workspace open | empty state | No workspace | [WorkspaceMenu:125](../packages/desktop/src/components/WorkspaceMenu.tsx#L125) |  |
| 394 | Welcome screen | WorkspaceSetup · workspace unreadable | helper | Open the same folder again | [WorkspaceSetup:73](../packages/desktop/src/components/WorkspaceSetup.tsx#L73) | beside Try again; there at 8de49fb7, missed by the audit, added 2026-11-20 |
| 395 | Welcome screen | WorkspaceSetup · first launch | helper | Select a workspace folder you already have | [WorkspaceSetup:99](../packages/desktop/src/components/WorkspaceSetup.tsx#L99) | under Open existing workspace; there at 8de49fb7, missed by the audit, added 2026-11-20 |
| 396 | System dialog | workspace · New workspace | dialog | Create a new Aleph workspace | [workspace:218](../packages/desktop/electron/main/workspace.ts#L218) | window title; there at 8de49fb7, missed by the audit, added 2026-11-20 |

## First-run tips

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 34 | Calendar › today (first workspace) | first-run · first-run tip | onboarding | Welcome to Aleph. The tips are in Home: press ~⌘1~, or click Home in the sidebar. | [first-run:60](../packages/desktop/electron/main/first-run.org#L60) | ⌘1 matches the current keys |
| 35 | Calendar › today (first workspace) | first-run · first-run tip | onboarding | This is today's page. What you write here belongs to the day. | [first-run:61](../packages/desktop/electron/main/first-run.org#L61) |  |
| 36 | Calendar › today (first workspace) | first-run · first-run tip | onboarding | TODO Press ~⌃⌥Space~ in another app, type a line and press ~Enter~: it lands here. | [first-run:62](../packages/desktop/electron/main/first-run.org#L62) |  |
| 37 | Home (first workspace) | first-run · first-run tip | onboarding | Every line is a node. ~Enter~ starts a new one, ~Tab~ nests it under the line above, and ~⇧Tab~ brings it back out. | [first-run:16](../packages/desktop/electron/main/first-run.org#L16) |  |
| 38 | Home (first workspace) | first-run · first-run tip | onboarding | A bullet with a ring has lines folded under it, like this one: click the bullet to unfold them. | [first-run:17](../packages/desktop/electron/main/first-run.org#L17) |  |
| 39 | Home (first workspace) | first-run · first-run tip | onboarding | Like this line. Double-click a bullet, or press ~⌘.~, to open its node on a page of its own, and ~⌘[~ to come back. | [first-run:18](../packages/desktop/electron/main/first-run.org#L18) |  |
| 40 | Home (first workspace) | first-run · first-run tip | onboarding | ~⌘⇧↑~ and ~⌘⇧↓~ move a line up and down. | [first-run:19](../packages/desktop/electron/main/first-run.org#L19) |  |
| 41 | Home (first workspace) | first-run · first-run tip | onboarding | Type ~#~ to tag a node, then pick a tag or create one. The next line is tagged ~idea~. | [first-run:20](../packages/desktop/electron/main/first-run.org#L20) |  |
| 42 | Home (first workspace) | first-run · first-run tip | onboarding | This line is tagged idea | [first-run:21](../packages/desktop/electron/main/first-run.org#L21) | example row the tips point at |
| 43 | Home (first workspace) | first-run · first-run tip | onboarding | A tag can give its nodes fields. Click Dune's bullet to see its ~author~, and open ~Tags › book~ to add another field with ~Add field~. | [first-run:22](../packages/desktop/electron/main/first-run.org#L22) |  |
| 44 | Home (first workspace) | first-run · first-run tip | onboarding | Type ~@~ and a name to link a node, as this line links to [[id:{{id:dune}}][Dune]]. A name no node has yet makes a new one. | [first-run:28](../packages/desktop/electron/main/first-run.org#L28) |  |
| 45 | Home (first workspace) | first-run · first-run tip | onboarding | Type ~@~ and a date to link a day: ~@today~, ~@tomorrow~, ~@next friday~. This one links to today, [[id:{{id:today}}][{{today}}]]. | [first-run:29](../packages/desktop/electron/main/first-run.org#L29) |  |
| 46 | Home (first workspace) | first-run · first-run tip | onboarding | Start a line with ~[]~ or ~TODO~ to make it a task, and press ~⌘Enter~ to tick it. | [first-run:30](../packages/desktop/electron/main/first-run.org#L30) |  |
| 47 | Home (first workspace) | first-run · first-run tip | onboarding | TODO Tick this one | [first-run:31](../packages/desktop/electron/main/first-run.org#L31) | example row the tips point at |
| 48 | Home (first workspace) | first-run · first-run tip | onboarding | A search node lists every node that matches its query, and keeps the list current. Type ~?~ on an empty line to make one. The next line is one: click its bullet to see what it finds. | [first-run:32](../packages/desktop/electron/main/first-run.org#L32) |  |
| 49 | Home (first workspace) | first-run · first-run tip | onboarding | Lines tagged idea | [first-run:33](../packages/desktop/electron/main/first-run.org#L33) | example row the tips point at |
| 50 | Home (first workspace) | first-run · first-run tip | onboarding | ~⌥Enter~ adds a note under a line, for detail that belongs to it without being a node of its own. | [first-run:39](../packages/desktop/electron/main/first-run.org#L39) |  |
| 51 | Home (first workspace) | first-run · first-run tip | onboarding | Like this note. ⌥Enter or Esc goes back to the line. | [first-run:40](../packages/desktop/electron/main/first-run.org#L40) | the note under line 39 |
| 52 | Home (first workspace) | first-run · first-run tip | onboarding | Every day has a page in the Calendar, and ~⌘⇧2~ opens today's. | [first-run:41](../packages/desktop/electron/main/first-run.org#L41) |  |
| 53 | Home (first workspace) | first-run · first-run tip | onboarding | Quick capture: ~⌃⌥Space~, from any app, opens a one-line box. ~Enter~ files the line on today's page. | [first-run:42](../packages/desktop/electron/main/first-run.org#L42) |  |
| 54 | Home (first workspace) | first-run · first-run tip | onboarding | ~⌘F~ searches every node, and ~⌘K~ runs any action by name. Type ~/~ in a line, or right-click it, for its actions. | [first-run:43](../packages/desktop/electron/main/first-run.org#L43) |  |
| 55 | Home (first workspace) | first-run · first-run tip | onboarding | Right-click a node and choose ~Pin to sidebar~ to keep it one click away. | [first-run:44](../packages/desktop/electron/main/first-run.org#L44) |  |
| 56 | Home (first workspace) | first-run · first-run tip | onboarding | Aleph keeps earlier versions of your notes. Right-click a node and choose ~History~ to see its own. | [first-run:45](../packages/desktop/electron/main/first-run.org#L45) |  |
| 57 | Home (first workspace) | first-run · first-run tip | onboarding | Write in Home. The Library (~⌘4~) files every tagged node by itself, wherever you wrote it. Tags (~⌘5~) holds your tags, and Properties (~⌘6~) their fields. | [first-run:46](../packages/desktop/electron/main/first-run.org#L46) | stale keys: since 2026-11-18 Library is ⌘5, Tags ⌘6, Properties ⌘7 |
| 58 | Home (first workspace) | first-run · first-run tip | onboarding | ~⌘3~ shows your nodes as a graph. | [first-run:47](../packages/desktop/electron/main/first-run.org#L47) |  |
| 59 | Home (first workspace) | first-run · first-run tip | onboarding | Your notes are one plain-text ~.org~ file in the folder you chose. Any text editor opens it, and Emacs reads it as Org. | [first-run:48](../packages/desktop/electron/main/first-run.org#L48) | stale: the workspace is a folder of .org files since EA12a |
| 60 | Home (first workspace) | first-run · first-run tip | onboarding | Done with the tips? Press ~⌘A~ twice to select every line here, then ~Delete~. Deleted lines wait in the Trash, under the arrow at the foot of the sidebar. | [first-run:49](../packages/desktop/electron/main/first-run.org#L49) |  |

## App frame

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 61 | Breadcrumbs | Crumbs · a crumb missing in a History version | tooltip | {label}: not in this version | [Crumbs:147](../packages/desktop/src/components/Crumbs.tsx#L147) |  |
| 62 | Side pane | App · Graph open on the left, side pane empty | empty state | The graph shows in the page on the left. | [App:878](../packages/desktop/src/App.tsx#L878) |  |
| 63 | Side pane | App · Map open on the left, side pane empty | empty state | The map shows in the page on the left. | [App:881](../packages/desktop/src/App.tsx#L881) |  |
| 64 | Sidebar | App · sidebar edge handle | tooltip | Drag to resize | [App:340](../packages/desktop/src/App.tsx#L340) |  |
| 65 | Toast | useWorkspaceReloadToast · the workspace's files changed outside Aleph | toast | Updated from the file: {n} headings | [useWorkspaceReloadToast:10](../packages/desktop/src/hooks/useWorkspaceReloadToast.ts#L10) | "Updated from the file" when no heading count |
| 66 | Toast | useWorkspaceReloadToast · outside change with conflicts | toast | {update line}, {n} kept beside yours | [useWorkspaceReloadToast:11](../packages/desktop/src/hooks/useWorkspaceReloadToast.ts#L11) |  |
| 67 | Toast | useWorkspaceReloadToast · files in the folder Aleph doesn't load | toast | Left out of the workspace: {named} | [useWorkspaceReloadToast:17](../packages/desktop/src/hooks/useWorkspaceReloadToast.ts#L17) | names two files, then "and {n} more" |
| 68 | Toast | expansion-guard · expanding a row that would open more than 1,000 rows | toast | {rows.toLocaleString('en')} rows would open at once, enough to slow Aleph down. | [expansion-guard:18](../packages/desktop/src/lib/expansion-guard.ts#L18) | warning, with buttons |
| 69 | Toast | stays-in-library · deleting a row whose node stays in the Library | toast | {…} stays in the Library, named by {by} | [stays-in-library:37](../packages/desktop/src/lib/stays-in-library.ts#L37) | {by} counts places, mentions, field values (lines 29–34) |
| 398 | Toast | useLongWrite · a large write of your own that takes a while: a paste of rows, a redo that makes rows | status | Adding {done} of {total} nodes… | [useLongWrite:17](../packages/desktop/src/hooks/useLongWrite.ts#L17) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 399 | Toast | useLongWrite · a large write of your own that takes a while: a selection’s Delete, an undo that takes rows away | status | Deleting {done} of {total} nodes… | [useLongWrite:18](../packages/desktop/src/hooks/useLongWrite.ts#L18) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 400 | Toast | useLongWrite · a large write of your own that takes a while: the undo of a Delete, a redo that brings rows back | status | Bringing back {done} of {total} nodes… | [useLongWrite:19](../packages/desktop/src/hooks/useLongWrite.ts#L19) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 401 | Toast | useLongWrite · a large write of your own that takes a while: a move of many rows | status | Moving {done} of {total} nodes… | [useLongWrite:20](../packages/desktop/src/hooks/useLongWrite.ts#L20) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 402 | Toast | useLongWrite · a large write of your own that takes a while: a tag deleted, or its redo | status | Removing the tag from {done} of {total} nodes… | [useLongWrite:21](../packages/desktop/src/hooks/useLongWrite.ts#L21) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 403 | Toast | useLongWrite · a large write of your own that takes a while: the undo of a tag’s delete | status | Putting the tag back on {done} of {total} nodes… | [useLongWrite:22](../packages/desktop/src/hooks/useLongWrite.ts#L22) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 404 | Toast | useLongWrite · a large write of your own that takes a while: any other large write | status | Changing {done} of {total} nodes… | [useLongWrite:23](../packages/desktop/src/hooks/useLongWrite.ts#L23) | added 2026-11-22 (EA15b part 3); counts with thousands separators; the window takes no key or click while it shows |
| 405 | Toast | useLongWrite · a change of many nodes made outside Aleph, as its reload lands | status | Reading {done} of {total} nodes changed outside Aleph… | [useLongWrite:34](../packages/desktop/src/hooks/useLongWrite.ts#L34) | added 2026-11-22 (EA15b part 4, step 7); counts with thousands separators; the window takes no key or click while it shows, and the reload’s toast (row 65) follows it |

## Outline, rows and the editor

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 70 | Code block | CodeBlockTools · after Copy code | tooltip | Copied | [CodeBlockTools:72](../packages/desktop/src/components/CodeBlockTools.tsx#L72) | feedback |
| 71 | Connect tool | ConnectTool · path kept as a trail | toast | Kept on today’s day | [ConnectTool:59](../packages/desktop/src/components/ConnectTool.tsx#L59) |  |
| 72 | Connect tool | ConnectTool · path can't be kept | toast | This path couldn’t be kept: a stop of it is gone. | [ConnectTool:62](../packages/desktop/src/components/ConnectTool.tsx#L62) | error |
| 73 | Connect tool | ConnectTool · keep path button | tooltip | Keep this path as a trail on today’s day | [ConnectTool:76](../packages/desktop/src/components/ConnectTool.tsx#L76) |  |
| 74 | Connect tool | ConnectTool · ask again button | tooltip | Ask again without this path | [ConnectTool:80](../packages/desktop/src/components/ConnectTool.tsx#L80) |  |
| 75 | Connect tool | ConnectTool · choosing the other end | tooltip | Pick the other end | [ConnectTool:93](../packages/desktop/src/components/ConnectTool.tsx#L93) | prompt while connecting |
| 76 | Connect tool | ConnectTool · a node with no text | fallback | Untitled | [ConnectTool:113](../packages/desktop/src/components/ConnectTool.tsx#L113) |  |
| 77 | Connect tool | ConnectPicker · picker field | placeholder | Connect to… | [ConnectPicker:33](../packages/desktop/src/components/picker/ConnectPicker.tsx#L33) |  |
| 78 | Connect tool | ConnectPicker · nothing connects within the hop limit | empty state | Nothing connects to it within {TRAIL_CONFIG.maxHops} hops. | [ConnectPicker:36](../packages/desktop/src/components/picker/ConnectPicker.tsx#L36) |  |
| 79 | Connect tool | ConnectPicker · no connected block matches | empty state | No connected blocks match. | [ConnectPicker:37](../packages/desktop/src/components/picker/ConnectPicker.tsx#L37) |  |
| 80 | Date picker | DateValuePicker · Today option | helper | Today, whichever day it is | [DateValuePicker:60](../packages/desktop/src/components/DateValuePicker.tsx#L60) |  |
| 81 | Date picker | DateValuePicker · Now option | helper | Now, whenever the search runs | [DateValuePicker:60](../packages/desktop/src/components/DateValuePicker.tsx#L60) |  |
| 82 | Date picker | DateValuePicker · typed repeat on a block without a task | helper | · {repeat} needs a task | [DateValuePicker:237](../packages/desktop/src/components/DateValuePicker.tsx#L237) | appended to the date the picker read |
| 83 | Date picker | DateValuePicker · text field | placeholder | Type a date | [DateValuePicker:244](../packages/desktop/src/components/DateValuePicker.tsx#L244) |  |
| 84 | Date picker | DateValuePicker · typed text reads as no date | empty state | No date in that | [DateValuePicker:260](../packages/desktop/src/components/DateValuePicker.tsx#L260) |  |
| 85 | Date picker | DateValuePicker · typed text reads as a date | status | {date}{ · repeat} | [DateValuePicker:260](../packages/desktop/src/components/DateValuePicker.tsx#L260) | the date the picker read, with its repeat |
| 86 | Date picker | DateValuePicker · no day picked | prompt | Pick a day | [DateValuePicker:377](../packages/desktop/src/components/DateValuePicker.tsx#L377) |  |
| 87 | Date picker | DateValuePicker · time field | placeholder | Time | [DateValuePicker:384](../packages/desktop/src/components/DateValuePicker.tsx#L384) |  |
| 88 | Date picker | DateValuePicker · a repeat set in Emacs | tooltip | Set in Emacs: {…} | [DateValuePicker:467](../packages/desktop/src/components/DateValuePicker.tsx#L467) |  |
| 89 | Date picker | date-value · a repeat that catches up | status | Every {n} {units}, catching up | [date-value:377](../packages/shared/src/date-value.ts#L377) | lines 376–378 build it |
| 90 | Date picker | date-value · a repeat from completion | status | Every {n} {units} from completion | [date-value:378](../packages/shared/src/date-value.ts#L378) |  |
| 91 | Editor | platform · a typed web address, hover | tooltip | ⌘-click to open | [platform:24](../packages/desktop/src/lib/platform.ts#L24) | "Ctrl-click to open" off the Mac; shown under the address in a link's tooltip (render-links.ts line 268) |
| 92 | Editor › @ / [[ popup | AutocompletePopups · no results | empty state | No results | [AutocompletePopups:440](../packages/desktop/src/components/AutocompletePopups.tsx#L440) |  |
| 93 | Editor › # tag popup | AutocompletePopups · no tags in the workspace | empty state | No tags yet | [AutocompletePopups:529](../packages/desktop/src/components/AutocompletePopups.tsx#L529) |  |
| 94 | Editor › autocomplete popup | AutocompletePopups · a suggestion with no text | fallback | (empty) | [AutocompletePopups:644](../packages/desktop/src/components/AutocompletePopups.tsx#L644) |  |
| 95 | Editor › field-name popup | AutocompletePopups · a name already used as a field | helper | already a field | [AutocompletePopups:726](../packages/desktop/src/components/AutocompletePopups.tsx#L726) | shown as the suggestion's detail |
| 96 | Editor › link label | LinkLabelEditor · typed label that would become another name | tooltip | "{typed}" becomes another name for {main}, and finds it in the @ menu | [LinkLabelEditor:120](../packages/desktop/src/components/LinkLabelEditor.tsx#L120) |  |
| 97 | Editor › link popup | AutocompletePopups · search field | placeholder | Search, or paste a web address | [AutocompletePopups:335](../packages/desktop/src/components/AutocompletePopups.tsx#L335) |  |
| 98 | Editor › link popup | AutocompletePopups · no node matches | empty state | No matching nodes | [AutocompletePopups:370](../packages/desktop/src/components/AutocompletePopups.tsx#L370) |  |
| 99 | Every picker | PickerPopover · default when nothing matches | empty state | No matches. | [PickerPopover:44](../packages/desktop/src/components/picker/PickerPopover.tsx#L44) | used where a picker gives no emptyText |
| 100 | List view | Outliner · filter matches nothing | empty state | No rows match the filter. | [Outliner:1269](../packages/desktop/src/components/Outliner.tsx#L1269) |  |
| 101 | List view chip | ViewChip · Orphans filter | tooltip | Only the nodes nothing links to, with no place outside the Library. | [ViewChip:46](../packages/desktop/src/components/ViewChip.tsx#L46) | chip's tooltip sentences are joined |
| 102 | List view chip | ViewChip · sorted | tooltip | Sorted by {by}, {…}. | [ViewChip:51](../packages/desktop/src/components/ViewChip.tsx#L51) |  |
| 103 | List view chip | ViewChip · grouped | tooltip | Grouped by {groupField}. | [ViewChip:55](../packages/desktop/src/components/ViewChip.tsx#L55) |  |
| 104 | List view chip | ViewChip · completed tasks hidden | tooltip | Completed tasks hidden. | [ViewChip:59](../packages/desktop/src/components/ViewChip.tsx#L59) |  |
| 105 | List view chip | ViewChip · filtered, counts unknown | tooltip | Only the rows the filter matches, under their parents. | [ViewChip:63](../packages/desktop/src/components/ViewChip.tsx#L63) |  |
| 106 | List view chip | ViewChip · filtered | tooltip | {counts.matched} of the {counts.total} rows under it match the filter, each shown under its parents. | [ViewChip:63](../packages/desktop/src/components/ViewChip.tsx#L63) |  |
| 107 | List view chip | ViewChip · paths shown | tooltip | Each result shows its path above it. | [ViewChip:67](../packages/desktop/src/components/ViewChip.tsx#L67) |  |
| 108 | List view chip | ViewChip · fields shown at row end | tooltip | Each row shows {…} at its end. | [ViewChip:123](../packages/desktop/src/components/ViewChip.tsx#L123) |  |
| 109 | List view panel › Show | ViewPanel · no fields shown | empty state | Nothing | [ViewPanel:221](../packages/desktop/src/components/ViewPanel.tsx#L221) |  |
| 110 | Move to picker | MoveToPicker · field | placeholder | Move to… | [MoveToPicker:61](../packages/desktop/src/components/picker/MoveToPicker.tsx#L61) |  |
| 111 | Move to picker | MoveToPicker · no block matches | empty state | No blocks match. | [MoveToPicker:62](../packages/desktop/src/components/picker/MoveToPicker.tsx#L62) |  |
| 112 | Outline | text-copy · a row changed on two devices | notice | Changed on {device} at {time}; {kept}’s edit kept above | [text-copy:24](../packages/desktop/electron/main/services/text-copy.ts#L24) | written into the workspace beside the kept copy |
| 113 | Outline | workspace-session · a heading changed both outside and inside Aleph | notice | Changed outside Aleph at {time}; Aleph’s edit kept above | [workspace-session:229](../packages/desktop/electron/main/workspace-session.ts#L229) | written into the workspace beside the kept copy |
| 114 | Outline | SortOffDialog · Turn the sort off dialog | dialog | Turn the sort off? | [SortOffDialog:11](../packages/desktop/src/components/SortOffDialog.tsx#L11) | title |
| 115 | Outline | SortOffDialog · Turn the sort off dialog | dialog | This list is sorted by {sort}, so a row moved by hand wouldn’t show where it went. Turned off, the list shows your order, with the move in it. | [SortOffDialog:14](../packages/desktop/src/components/SortOffDialog.tsx#L14) | JSX split over line 14 |
| 116 | Picker chip | ChipPicker · a chip with no text | fallback | (empty) | [ChipPicker:59](../packages/desktop/src/components/picker/ChipPicker.tsx#L59) | also line 59 |
| 117 | Quote row | QuoteBlockTools · clip-source button, no PDF above | tooltip | No PDF above this row | [QuoteBlockTools:70](../packages/desktop/src/components/QuoteBlockTools.tsx#L70) |  |
| 118 | Row | BlockReferenceBadge · references badge | tooltip | Referenced in {otherCount} other {…} | [BlockReferenceBadge:24](../packages/desktop/src/components/BlockReferenceBadge.tsx#L24) | "Hide references" while open (line 23) |
| 119 | Row | OutlineItem · orphan badge | tooltip | Nothing names this, and it has no place outside the Library. | [OutlineItem:383](../packages/desktop/src/components/OutlineItem.tsx#L383) |  |
| 120 | Row | OutlineItem · a row with no text | fallback | Untitled | [OutlineItem:2292](../packages/desktop/src/components/OutlineItem.tsx#L2292) | also line 280 |
| 121 | Row | OutlineItem · editing a clone held in several places | notice | editing in {n} places | [OutlineItem:3964](../packages/desktop/src/components/OutlineItem.tsx#L3964) |  |
| 122 | Row | OutlineItem · renaming a tag or field to a name in use | warning | name taken | [OutlineItem:4046](../packages/desktop/src/components/OutlineItem.tsx#L4046) |  |
| 123 | Row | block-times · bullet tooltip, never edited | tooltip | Created {date}, {time} | [block-times:24](../packages/desktop/src/lib/block-times.ts#L24) | built at lines 21–24 |
| 124 | Row | block-times · bullet tooltip, edited | tooltip | {created} · Edited {…}, {time(updatedAt)} | [block-times:27](../packages/desktop/src/lib/block-times.ts#L27) |  |
| 125 | Row | place-lines · bullet tooltip, made at a place | tooltip | Made in {chain[0]!.name} | [place-lines:92](../packages/desktop/src/lib/place-lines.ts#L92) | second line under the times |
| 126 | Row | origin · bullet tooltip, pasted row | tooltip | Pasted | [origin:27](../packages/shared/src/origin.ts#L27) | the origin line; joined to the "edited" lines below by ". " |
| 127 | Row | origin · bullet tooltip, captured on the phone | tooltip | Captured on the phone | [origin:27](../packages/shared/src/origin.ts#L27) |  |
| 128 | Row | origin · bullet tooltip, written by an app | tooltip | Written by {o.app} | [origin:27](../packages/shared/src/origin.ts#L27) |  |
| 129 | Row | origin · bullet tooltip, from elsewhere | tooltip | From {origin} | [origin:27](../packages/shared/src/origin.ts#L27) |  |
| 130 | Row | origin · bullet tooltip, outside row edited since | tooltip | {where}, edited by you | [origin:28](../packages/shared/src/origin.ts#L28) |  |
| 131 | Row | origin · bullet tooltip, an app changed it since | tooltip | Changed by {changedBy} since your last edit | [origin:30](../packages/shared/src/origin.ts#L30) |  |
| 132 | Row › link card | OutlineItem · label field | placeholder | Label | [OutlineItem:4243](../packages/desktop/src/components/OutlineItem.tsx#L4243) |  |
| 133 | Row › note | BlockNote · empty note | placeholder | Add a note… | [BlockNote:122](../packages/desktop/src/components/BlockNote.tsx#L122) |  |
| 134 | Row › Other names | OtherNamesEditor · new name field | placeholder | Add another name | [OtherNamesEditor:119](../packages/desktop/src/components/OtherNamesEditor.tsx#L119) |  |
| 135 | Row › Properties | AdhocKeyCell · a key no property defines | tooltip | No property defines this key. Click to turn it into one. | [AdhocKeyCell:43](../packages/desktop/src/components/AdhocKeyCell.tsx#L43) |  |
| 136 | Row › Properties | BlockPropertiesSection · a field taken off this block | tooltip | Add {formatPropertyName(f.key)} back to this block | [BlockPropertiesSection:164](../packages/desktop/src/components/BlockPropertiesSection.tsx#L164) |  |
| 137 | Row › Properties | BlockPropertiesSection · a field the block's tag offers | tooltip | Give this block a {formatPropertyName(f.key)} | [BlockPropertiesSection:165](../packages/desktop/src/components/BlockPropertiesSection.tsx#L165) |  |
| 138 | Row › Properties | BlockPropertiesSection · a field no tag gives any more | tooltip | No tag gives this field any more | [BlockPropertiesSection:292](../packages/desktop/src/components/BlockPropertiesSection.tsx#L292) |  |
| 139 | Row › Properties | PropertyField · a required field | tooltip | This property is required on one of the block's tags | [PropertyField:274](../packages/desktop/src/components/PropertyField.tsx#L274) |  |
| 140 | Row › Properties | PropertyValueOutlineItem · a value that doesn't fit its field's type | tooltip | Value doesn't match property type "{propertyType}" | [PropertyValueOutlineItem:821](../packages/desktop/src/components/PropertyValueOutlineItem.tsx#L821) |  |
| 141 | Row › Properties | PropertyValueOutlineItem · a number field holding text | error | not a number | [PropertyValueOutlineItem:939](../packages/desktop/src/components/PropertyValueOutlineItem.tsx#L939) | inline |
| 142 | Row › Properties | PropertyValueOutlineItem · a yes/no field holding text | error | not a boolean | [PropertyValueOutlineItem:941](../packages/desktop/src/components/PropertyValueOutlineItem.tsx#L941) | inline |
| 143 | Row › Properties › date field | DatePropertyValue · no date set | placeholder | Pick a date | [DatePropertyValue:117](../packages/desktop/src/components/DatePropertyValue.tsx#L117) |  |
| 144 | Row › References › Unlinked mentions | ReferencesSection · link button | tooltip | Convert this text mention into a real link | [ReferencesSection:92](../packages/desktop/src/components/ReferencesSection.tsx#L92) |  |
| 145 | Row › Related | RelatedSection · copy-link button | tooltip | Copy a link to this block, to paste where it belongs | [RelatedSection:34](../packages/desktop/src/components/RelatedSection.tsx#L34) |  |
| 146 | Row › Related | RelatedSection · after copying a link | toast | Link copied: paste it where it belongs | [RelatedSection:36](../packages/desktop/src/components/RelatedSection.tsx#L36) |  |
| 147 | Row › Related | RelatedSection · semantic index building | status | Indexing… | [RelatedSection:42](../packages/desktop/src/components/RelatedSection.tsx#L42) |  |
| 148 | Row › tag input | BlockTagInput · tagging several selected rows | placeholder | tag {targetCount} blocks… | [BlockTagInput:93](../packages/desktop/src/components/BlockTagInput.tsx#L93) |  |
| 149 | Row › tag input | BlockTagInput · tagging one row | placeholder | tag name… | [BlockTagInput:93](../packages/desktop/src/components/BlockTagInput.tsx#L93) |  |

## Search and the command palette

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 150 | Command palette | CommandPalette · search field | placeholder | Type an action | [CommandPalette:71](../packages/desktop/src/components/CommandPalette.tsx#L71) |  |
| 151 | Command palette | CommandPalette · no action matches | empty state | No actions | [CommandPalette:108](../packages/desktop/src/components/CommandPalette.tsx#L108) |  |
| 152 | Command palette, autocomplete popups | near-rows · fuzzy matches heading | helper | Close to what you typed | [near-rows:8](../packages/desktop/src/lib/near-rows.ts#L8) |  |
| 153 | Search (Cmd+F) | GlobalSearch · search field | placeholder | Search blocks… | [GlobalSearch:229](../packages/desktop/src/components/GlobalSearch.tsx#L229) |  |
| 154 | Search (Cmd+F) | GlobalSearch · semantic index still building | status | Indexing: {indexed} of {total} blocks | [GlobalSearch:248](../packages/desktop/src/components/GlobalSearch.tsx#L248) |  |
| 155 | Search (Cmd+F) | GlobalSearch · no results | empty state | No results | [GlobalSearch:251](../packages/desktop/src/components/GlobalSearch.tsx#L251) |  |
| 156 | Search node | search · a search node with no title | fallback | Untitled search | [search:361](../packages/shared/src/types/search.ts#L361) |  |
| 157 | Search node › setup | SearchSetupPanel · adding a tag clashes with a filter | error | Adding tag "{added}" would invalidate filter on "{propName}". Remove that filter first. | [SearchSetupPanel:578](../packages/desktop/src/components/SearchSetupPanel.tsx#L578) |  |
| 158 | Search node › setup | SearchSetupPanel · a change clashes with a filter | error | This would invalidate filter on "{propName}". Remove that filter first. | [SearchSetupPanel:579](../packages/desktop/src/components/SearchSetupPanel.tsx#L579) |  |
| 159 | Search node › setup | SearchSetupPanel · switching Match to all clashes with a filter | error | Cannot switch to "all": filter on "{propName}" is incompatible with the selected tags. Remove that filter first. | [SearchSetupPanel:712](../packages/desktop/src/components/SearchSetupPanel.tsx#L712) |  |
| 160 | Search node › setup | SearchSetupPanel · no clauses | empty state | No filters yet. Add one below. | [SearchSetupPanel:751](../packages/desktop/src/components/SearchSetupPanel.tsx#L751) |  |
| 161 | Search node › setup | SearchSetupPanel · + Property, disabled | tooltip | No properties shared by the selected tags | [SearchSetupPanel:795](../packages/desktop/src/components/SearchSetupPanel.tsx#L795) |  |
| 162 | Search node › setup | SearchSetupPanel · meaning search unavailable | error | Search by meaning is unavailable: | [SearchSetupPanel:882](../packages/desktop/src/components/SearchSetupPanel.tsx#L882) | followed by the reason |
| 163 | Search node › setup | SearchSetupPanel · semantic index building | status | Indexing: | [SearchSetupPanel:888](../packages/desktop/src/components/SearchSetupPanel.tsx#L888) | followed by progress |
| 164 | Search node › setup › Date clause | SearchClauseRow · no date | placeholder | Pick a date | [SearchClauseRow:1242](../packages/desktop/src/components/SearchClauseRow.tsx#L1242) |  |
| 165 | Search node › setup › Meaning clause | SearchClauseRow · meaning field | placeholder | what the blocks are about | [SearchClauseRow:615](../packages/desktop/src/components/SearchClauseRow.tsx#L615) |  |
| 166 | Search node › setup › Node clause | SearchClauseRow · the picked node was deleted | error | This node no longer exists. | [SearchClauseRow:515](../packages/desktop/src/components/SearchClauseRow.tsx#L515) |  |
| 167 | Search node › setup › Node clause | SearchClauseRow · node picker field | placeholder | search nodes | [SearchClauseRow:527](../packages/desktop/src/components/SearchClauseRow.tsx#L527) |  |
| 168 | Search node › setup › Node clause | SearchClauseRow · no node matches | empty state | No blocks match. | [SearchClauseRow:528](../packages/desktop/src/components/SearchClauseRow.tsx#L528) |  |
| 169 | Search node › setup › Property clause | SearchClauseRow · no properties in the workspace | empty state | no properties yet | [SearchClauseRow:965](../packages/desktop/src/components/SearchClauseRow.tsx#L965) |  |
| 170 | Search node › setup › Property clause | SearchClauseRow · value suggestion no block uses | tooltip | An option no block uses yet | [SearchClauseRow:1066](../packages/desktop/src/components/SearchClauseRow.tsx#L1066) |  |
| 171 | Search node › setup › Property clause | SearchClauseRow · saved value no block holds now | tooltip | No block has this value now | [SearchClauseRow:1084](../packages/desktop/src/components/SearchClauseRow.tsx#L1084) |  |
| 172 | Search node › setup › Property clause | SearchClauseRow · value field, free values | placeholder | type or pick a value | [SearchClauseRow:1093](../packages/desktop/src/components/SearchClauseRow.tsx#L1093) |  |
| 173 | Search node › setup › Property clause | SearchClauseRow · value field, a list of values | placeholder | search values | [SearchClauseRow:1093](../packages/desktop/src/components/SearchClauseRow.tsx#L1093) |  |
| 174 | Search node › setup › Property clause | SearchClauseRow · no values | empty state | No values yet. | [SearchClauseRow:1094](../packages/desktop/src/components/SearchClauseRow.tsx#L1094) |  |
| 175 | Search node › setup › Tag clause | SearchClauseRow · tag picker field | placeholder | search tags | [SearchClauseRow:368](../packages/desktop/src/components/SearchClauseRow.tsx#L368) |  |
| 176 | Search node › setup › Tag clause | SearchClauseRow · no tags | empty state | No tags. | [SearchClauseRow:369](../packages/desktop/src/components/SearchClauseRow.tsx#L369) |  |
| 177 | Search node › setup › Text clause | SearchClauseRow · phrase field | placeholder | a phrase | [SearchClauseRow:587](../packages/desktop/src/components/SearchClauseRow.tsx#L587) |  |

## Calendar, Library, Tags, Properties, Trash, History

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 178 | Calendar | DayStream · end of the loaded days | prompt | Later days: pick a date | [DayStream:600](../packages/desktop/src/components/DayStream.tsx#L600) |  |
| 179 | Calendar | day-stream · days ahead of today | status | In {days} days | [day-stream:138](../packages/desktop/src/lib/day-stream.ts#L138) | family: "Tomorrow", "In {n} days", "In a week", "In {n} weeks", "In a month", "In {n} months", "In a year", "In {n} years" (lines 138–148) |
| 180 | History bar | workspace-history · the first version | status | History starts | [workspace-history:221](../packages/desktop/electron/main/history/workspace-history.ts#L221) | version summary |
| 181 | History bar | workspace-history · a version from an edit outside Aleph | status | An edit outside Aleph: {n} {…} | [workspace-history:223](../packages/desktop/electron/main/history/workspace-history.ts#L223) |  |
| 182 | History bar | workspace-history · a version from phone captures | status | Captured on the phone: {n} {…} | [workspace-history:225](../packages/desktop/electron/main/history/workspace-history.ts#L225) |  |
| 183 | History bar | workspace-history · a version where the file changed | status | The file changed | [workspace-history:227](../packages/desktop/electron/main/history/workspace-history.ts#L227) |  |
| 184 | History bar | HistoryBar · the oldest version | status | history starts | [HistoryBar:26](../packages/desktop/src/components/HistoryBar.tsx#L26) | version description pieces, lines 26–32 |
| 185 | History bar | HistoryBar · a version that changed rows below | status | {v.changed} {…} below | [HistoryBar:27](../packages/desktop/src/components/HistoryBar.tsx#L27) |  |
| 186 | History bar | HistoryBar · a version that changed this node and rows below | status | this node, {below} | [HistoryBar:28](../packages/desktop/src/components/HistoryBar.tsx#L28) |  |
| 187 | History bar | HistoryBar · a version that changed only rows below | status | rows below | [HistoryBar:29](../packages/desktop/src/components/HistoryBar.tsx#L29) |  |
| 188 | History bar | HistoryBar · a version made outside Aleph | status | outside Aleph | [HistoryBar:32](../packages/desktop/src/components/HistoryBar.tsx#L32) | who made it: "outside Aleph", "the phone", "Aleph" |
| 189 | History bar | HistoryBar · no versions | empty state | No versions yet | [HistoryBar:68](../packages/desktop/src/components/HistoryBar.tsx#L68) |  |
| 190 | History bar | HistoryBar · the node didn't exist in this version | status | Not in this version | [HistoryBar:89](../packages/desktop/src/components/HistoryBar.tsx#L89) |  |
| 191 | History bar | HistoryBar · Restore button | tooltip | Make the page as it was here. Rows added since stay. | [HistoryBar:94](../packages/desktop/src/components/HistoryBar.tsx#L94) |  |
| 192 | Library › delete a node | useLibraryDissolve · Delete node dialog | dialog | Delete “{name}”? | [useLibraryDissolve:62](../packages/desktop/src/hooks/useLibraryDissolve.tsx#L62) | title; "Delete {n} nodes?" for several |
| 193 | Library › delete a node | useLibraryDissolve · Delete node dialog, counts | dialog | It appears in {n} places, is mentioned in {n} blocks, and is used by {n} property values. | [useLibraryDissolve:107](../packages/desktop/src/hooks/useLibraryDissolve.tsx#L107) | "Between them, they appear…" for several; a zero drops its clause |
| 194 | Library › delete a node | useLibraryDissolve · Delete node dialog, node held in places | dialog | Delete everywhere takes it out of every place, its rows with it. Keep plain copies leaves each place a plain copy of its text and rows. | [useLibraryDissolve:118](../packages/desktop/src/hooks/useLibraryDissolve.tsx#L118) |  |
| 195 | Library › delete a node | useLibraryDissolve · Delete node dialog, node mentioned | dialog | Mentions keep their label as plain text. | [useLibraryDissolve:120](../packages/desktop/src/hooks/useLibraryDissolve.tsx#L120) |  |
| 196 | Library › delete a node | useLibraryDissolve · Delete node dialog, node used as a value | dialog | Property values keep its name as plain text. | [useLibraryDissolve:121](../packages/desktop/src/hooks/useLibraryDissolve.tsx#L121) |  |
| 197 | Library › delete a node | useLibraryDissolve · Delete node dialog | dialog | It can be brought back with Undo. | [useLibraryDissolve:122](../packages/desktop/src/hooks/useLibraryDissolve.tsx#L122) | "They" for several |
| 198 | Library › Orphans filter | Outliner · none | empty state | No orphans. | [Outliner:1266](../packages/desktop/src/components/Outliner.tsx#L1266) |  |
| 199 | Properties › a field's settings | PropertySettingsRows · Default, nothing chosen | placeholder | None | [PropertySettingsRows:274](../packages/desktop/src/components/PropertySettingsRows.tsx#L274) |  |
| 200 | Properties › a field's settings | PropertySettingsRows · Default value field | placeholder | None | [PropertySettingsRows:284](../packages/desktop/src/components/PropertySettingsRows.tsx#L284) |  |
| 201 | Properties › a field's settings | PropertySettingsRows · Listed on the value as, empty | placeholder | None | [PropertySettingsRows:379](../packages/desktop/src/components/PropertySettingsRows.tsx#L379) |  |
| 202 | Properties › a field's settings | PropertySettingsRows · per-tag listing, empty | placeholder | None | [PropertySettingsRows:441](../packages/desktop/src/components/PropertySettingsRows.tsx#L441) |  |
| 203 | Properties › a field's settings | PropertySettingsRows · Fill empty fields dialog | dialog | Fill {n} empty {field} fields with {default}? | [PropertySettingsRows:582](../packages/desktop/src/components/PropertySettingsRows.tsx#L582) | JSX split over lines 582–583; dialog title "Fill empty fields" (line 579) |
| 204 | Tags › a tag's Fields | BindingRequiredWord · required field's word | tooltip | Required on #{displayTagName(tag)} — click to make it optional | [BindingRequiredWord:64](../packages/desktop/src/components/BindingRequiredWord.tsx#L64) | {tag} is the tag's name |
| 205 | Tags › a tag's Fields | BindingRequiredWord · optional field's word | tooltip | Optional on #{displayTagName(tag)} — click to make it required | [BindingRequiredWord:65](../packages/desktop/src/components/BindingRequiredWord.tsx#L65) |  |
| 206 | Tags › a tag's settings › Children | TagSettingsRows · Children row | tooltip | The tag a row made under this tag's blocks takes | [TagSettingsRows:305](../packages/desktop/src/components/TagSettingsRows.tsx#L305) |  |
| 207 | Tags › a tag's settings › Children | TagSettingsRows · tag picker field | placeholder | search or create a tag | [TagSettingsRows:317](../packages/desktop/src/components/TagSettingsRows.tsx#L317) |  |
| 208 | Tags › a tag's settings › Children | TagSettingsRows · no tags | empty state | No tags yet. Type a name to create one. | [TagSettingsRows:318](../packages/desktop/src/components/TagSettingsRows.tsx#L318) |  |
| 209 | Tags › a tag's settings › Extends | TagSettingsRows · a tag that extends this one | tooltip | {displayTagName(t)} extends {displayTagName(tag)} | [TagSettingsRows:209](../packages/desktop/src/components/TagSettingsRows.tsx#L209) |  |
| 210 | Tags › a tag's settings › Extends | TagSettingsRows · tag picker field | placeholder | search tags | [TagSettingsRows:250](../packages/desktop/src/components/TagSettingsRows.tsx#L250) |  |
| 211 | Tags › a tag's settings › Extends | TagSettingsRows · no other tags | empty state | No other tags. | [TagSettingsRows:251](../packages/desktop/src/components/TagSettingsRows.tsx#L251) |  |
| 212 | Tags › a tag's settings › Task | TagSettingsRows · task setting inherited from a parent tag | status | From {displayTagName(parent.fromTag)} · {…} | [TagSettingsRows:348](../packages/desktop/src/components/TagSettingsRows.tsx#L348) |  |
| 213 | Tags › delete a tag | useDeleteRendering · Delete tag dialog | dialog | Delete #{tag}? | [useDeleteRendering:113](../packages/desktop/src/hooks/useDeleteRendering.tsx#L113) | title |
| 214 | Tags › delete a tag | useDeleteRendering · Delete tag dialog, a replacement picked | dialog | Replace #{tag} with #{other}? | [useDeleteRendering:114](../packages/desktop/src/hooks/useDeleteRendering.tsx#L114) | title |
| 215 | Tags › delete a tag | useDeleteRendering · Replace with… picker field | placeholder | search or create a tag | [useDeleteRendering:146](../packages/desktop/src/hooks/useDeleteRendering.tsx#L146) |  |
| 216 | Tags › delete a tag | useDeleteRendering · Replace with… picker, no other tags | empty state | No other tags. Type a name to create one. | [useDeleteRendering:147](../packages/desktop/src/hooks/useDeleteRendering.tsx#L147) |  |
| 217 | Tags › delete a tag | useDeleteRendering · Replace dialog, counts | dialog | Its {n} blocks take #{other}; {n} search nodes filter on #{other} now; {n} tags extend #{other} now. | [useDeleteRendering:176](../packages/desktop/src/hooks/useDeleteRendering.tsx#L176) | clauses joined by "; "; a zero drops its clause |
| 218 | Tags › delete a tag | useDeleteRendering · Replace dialog | dialog | #{tag} is deleted. Its fields that #{other} binds keep their values; the others stay as plain fields. Its template rows go where nobody edited them. | [useDeleteRendering:213](../packages/desktop/src/hooks/useDeleteRendering.tsx#L213) |  |
| 219 | Tags › delete a tag | useDeleteRendering · Delete tag dialog, counts | dialog | It is on {n} blocks, {n} search nodes filter on it, and {n} tags extend it. | [useDeleteRendering:232](../packages/desktop/src/hooks/useDeleteRendering.tsx#L232) | clauses joined by ", and "; a zero drops its clause |
| 220 | Tags › delete a tag | useDeleteRendering · Delete tag dialog, tag unused | dialog | Nothing carries #{tag}. | [useDeleteRendering:268](../packages/desktop/src/hooks/useDeleteRendering.tsx#L268) |  |
| 221 | Tags › delete a tag | useDeleteRendering · Delete tag dialog, tag in use | dialog | The tag is removed everywhere. Property values are kept. | [useDeleteRendering:269](../packages/desktop/src/hooks/useDeleteRendering.tsx#L269) |  |
| 222 | Tags › delete a tag | useDeleteRendering · Delete tag dialog, search nodes filter on it | dialog | Those searches will stop matching until you edit them. | [useDeleteRendering:272](../packages/desktop/src/hooks/useDeleteRendering.tsx#L272) |  |
| 223 | Tags › delete a tag | useDeleteRendering · Delete tag dialog, other tags extend it | dialog | Those tags lose the fields it gave them. Their template rows stay. | [useDeleteRendering:276](../packages/desktop/src/hooks/useDeleteRendering.tsx#L276) | "That tag loses" for one |
| 224 | Tags › rename a tag | TagJoinDialog · renaming to another tag's name | dialog | Join #{from} into #{into}? | [TagJoinDialog:15](../packages/desktop/src/components/TagJoinDialog.tsx#L15) | title; added after the audit (5ce31171) |
| 225 | Tags › rename a tag | TagJoinDialog · renaming to another tag's name | dialog | #{into} is already a tag, on {n} rows. Joined, they’re one tag named #{into}, with #{from}’s colour and fields, on the rows of both. Undo splits them again. | [TagJoinDialog:20](../packages/desktop/src/components/TagJoinDialog.tsx#L20) | JSX split over lines 20–22; added after the audit (5ce31171) |
| 226 | Trash | TrashView · an entry trashed in several copies | status | {t.ids.length} copies | [TrashView:131](../packages/desktop/src/components/TrashView.tsx#L131) |  |
| 227 | Trash | TrashView · empty | empty state | The trash is empty. | [TrashView:199](../packages/desktop/src/components/TrashView.tsx#L199) |  |
| 228 | Trash | TrashView · Empty the trash dialog | dialog | Empty the trash? | [TrashView:226](../packages/desktop/src/components/TrashView.tsx#L226) | title |
| 229 | Trash | TrashView · Empty the trash dialog | dialog | Everything in the trash goes, and undo can’t bring it back. The history keeps every version of the file. | [TrashView:230](../packages/desktop/src/components/TrashView.tsx#L230) | body |
| 230 | Trash | TrashView · delete one entry for good dialog | dialog | It goes from the trash, and undo can’t bring it back. The history keeps every version of the file. | [TrashView:231](../packages/desktop/src/components/TrashView.tsx#L231) | body |

## Graph, Map, Trails, PDFs, web previews

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 231 | Graph | GraphView · graph failed to load | error | Couldn't load graph: | [GraphView:3087](../packages/desktop/src/components/GraphView.tsx#L3087) | followed by the error's own message |
| 232 | Graph | GraphView · loading | status | Loading graph… | [GraphView:3093](../packages/desktop/src/components/GraphView.tsx#L3093) |  |
| 233 | Graph | GraphView · no edges in the workspace | empty state | No connections yet — tag or link some blocks to see them here. | [GraphView:3110](../packages/desktop/src/components/GraphView.tsx#L3110) |  |
| 234 | Graph | GraphView · footer | status | {n} nodes · {m} edges | [GraphView:3120](../packages/desktop/src/components/GraphView.tsx#L3120) | whole line |
| 235 | Graph | GraphView · footer, layout running | status | · Laying out {percent}% | [GraphView:3122](../packages/desktop/src/components/GraphView.tsx#L3122) | appended to the footer while the layout runs |
| 236 | Graph | GraphView · Reset layout dialog | dialog | Reset the layout? | [GraphView:3277](../packages/desktop/src/components/GraphView.tsx#L3277) | title |
| 237 | Graph | GraphView · Reset layout dialog | dialog | Every node’s place goes, and the graph lays itself out again. Undo can’t bring the places back. | [GraphView:3278](../packages/desktop/src/components/GraphView.tsx#L3278) | body |
| 238 | Graph › Local graph | GraphView · no node in focus | helper | Click a node to focus on it | [GraphView:3170](../packages/desktop/src/components/GraphView.tsx#L3170) |  |
| 239 | Graph › Search | GraphView · find field | placeholder | Find a node… | [GraphView:3143](../packages/desktop/src/components/GraphView.tsx#L3143) |  |
| 240 | Graph › Search | GraphView · one match hidden by a switch | notice | The match is hidden: {Show tags and Show days} are off | [GraphView:3151](../packages/desktop/src/components/GraphView.tsx#L3151) | JSX split over lines 3151–3155 |
| 241 | Graph › Search | GraphView · several matches hidden | notice | {searchHidden.slots.length} matches are hidden | [GraphView:3153](../packages/desktop/src/components/GraphView.tsx#L3153) | ends like the row above: ": {switches} are off" |
| 242 | Map | MapAsk · first visit, ask before using the web | dialog | Draw streets and detail from the web? | [MapAsk:23](../packages/desktop/src/components/map/MapAsk.tsx#L23) | title |
| 243 | Map | MapAsk · first visit, ask before using the web | dialog | Each area you look at is asked of OpenFreeMap, which sees it and your internet address. Your notes and your places never go. Settings › Places changes it later. | [MapAsk:26](../packages/desktop/src/components/map/MapAsk.tsx#L26) | body |
| 244 | Map | MapCredit · credit corner, no network tiles | status | Offline | [MapCredit:33](../packages/desktop/src/components/map/MapCredit.tsx#L33) |  |
| 245 | Map | MapPins · a pin's tooltip | tooltip | {place}, {n} notes | [MapPins:23](../packages/desktop/src/components/map/MapPins.tsx#L23) | "no notes" when there are none; lines 24–33 build the pin and cluster lines |
| 246 | Map | MapPins · a cluster pin's tooltip | tooltip | {group.members.length} places, {notes} | [MapPins:25](../packages/desktop/src/components/map/MapPins.tsx#L25) |  |
| 247 | Map | MapPins · a cluster's names, cut short | tooltip | {…} and {more} more | [MapPins:33](../packages/desktop/src/components/map/MapPins.tsx#L33) |  |
| 248 | Map | MapSection · adding a place fails | toast | The place couldn’t be added. | [MapSection:373](../packages/desktop/src/components/map/MapSection.tsx#L373) | fallback when the service gives no words |
| 249 | Map | MapSection · no places yet | empty state | No places yet | [MapSection:404](../packages/desktop/src/components/map/MapSection.tsx#L404) | heading |
| 250 | Map | MapSection · no places yet | empty state | Turn on Places to record where your notes are made. Each place they’re made in shows here, with its notes. | [MapSection:405](../packages/desktop/src/components/map/MapSection.tsx#L405) | body |
| 251 | Map | WorldMark · adding a world place | status | Adding… | [WorldMark:38](../packages/desktop/src/components/map/WorldMark.tsx#L38) |  |
| 252 | Map › Search | index · world search while it's off | toast | Searching places in the world is off | [index:577](../packages/desktop/electron/main/ipc/index.ts#L577) | via errorWords |
| 253 | Map › Search | MapSearch · search field | placeholder | Search places | [MapSearch:126](../packages/desktop/src/components/map/MapSearch.tsx#L126) |  |
| 254 | Map › Search | MapSearch · none of your places match | empty state | None of your places | [MapSearch:142](../packages/desktop/src/components/map/MapSearch.tsx#L142) |  |
| 255 | Map › Search | MapSearch · before searching the world | helper | What you type goes to Photon (komoot), with the map’s area; a place you add asks OpenStreetMap for the places around it. | [MapSearch:163](../packages/desktop/src/components/map/MapSearch.tsx#L163) |  |
| 256 | Map › Search | MapSearch · searching the world | status | Searching the world… | [MapSearch:174](../packages/desktop/src/components/map/MapSearch.tsx#L174) |  |
| 257 | Map › Search | MapSearch · nothing found in the world | empty state | Nothing in the world by that name | [MapSearch:176](../packages/desktop/src/components/map/MapSearch.tsx#L176) |  |
| 258 | Map / Settings › Places | index · adding or naming a place before the location is known | toast | Aleph doesn’t know where this computer is yet. | [index:546](../packages/desktop/electron/main/ipc/index.ts#L546) | via errorWords |
| 259 | PDF viewer | PdfViewer · Clip button | tooltip | Clip as a quote under the row | [PdfViewer:661](../packages/desktop/src/components/PdfViewer.tsx#L661) |  |
| 260 | PDF viewer › Find | PdfViewer · no matches | empty state | No matches | [PdfViewer:533](../packages/desktop/src/components/PdfViewer.tsx#L533) |  |
| 261 | PDF viewer › Find | PdfViewer · matches found | status | {matches.current} of {matches.total} | [PdfViewer:536](../packages/desktop/src/components/PdfViewer.tsx#L536) | "{current} of {total}" |
| 262 | PDF viewer › Find | PdfViewer · find field | placeholder | Find in the PDF | [PdfViewer:574](../packages/desktop/src/components/PdfViewer.tsx#L574) |  |
| 263 | Trail | TrailAgainSection · path can't be kept | toast | This path couldn’t be kept: a stop of it is gone. | [TrailAgainSection:42](../packages/desktop/src/components/TrailAgainSection.tsx#L42) | error |
| 264 | Trail | TrailAnswerView · finding paths | status | Finding the paths… | [TrailAnswerView:69](../packages/desktop/src/components/TrailAnswerView.tsx#L69) |  |
| 265 | Trail | TrailAnswerView · paths couldn't be read | error | The paths couldn’t be read. | [TrailAnswerView:71](../packages/desktop/src/components/TrailAnswerView.tsx#L71) |  |
| 266 | Trail | TrailAnswerView · no path within the hop limit | empty state | Nothing joins them within {maxHops} hops. | [TrailAnswerView:73](../packages/desktop/src/components/TrailAnswerView.tsx#L73) |  |
| 267 | Trail | TrailAnswerView · no other path within the hop limit | empty state | No other path joins them within {maxHops} hops. | [TrailAnswerView:76](../packages/desktop/src/components/TrailAnswerView.tsx#L76) |  |
| 268 | Trail | TrailAnswerView · both ends are one node | empty state | They are the same node. | [TrailAnswerView:78](../packages/desktop/src/components/TrailAnswerView.tsx#L78) |  |
| 269 | Trail | TrailAnswerView · only meaning paths found | status | No explicit path joins them. The closest by meaning: | [TrailAnswerView:79](../packages/desktop/src/components/TrailAnswerView.tsx#L79) |  |
| 270 | Trail | TrailAnswerView · semantic index building | warning | Still indexing: some meaning hops may be missing. | [TrailAnswerView:80](../packages/desktop/src/components/TrailAnswerView.tsx#L80) |  |
| 271 | Trail | TrailAnswerView · a path's summary | status | {path.stops.length} stops · {byMeaning} by meaning | [TrailAnswerView:145](../packages/desktop/src/components/TrailAnswerView.tsx#L145) | line 145 drops the meaning part when there's none |
| 272 | Trail | TrailAnswerView · more paths like this one | status | and {alike.length} more like it | [TrailAnswerView:194](../packages/desktop/src/components/TrailAnswerView.tsx#L194) |  |
| 273 | Trail › Answer again | TrailAgainSection · keep path button | tooltip | Keep this path in place of the trail’s | [TrailAgainSection:54](../packages/desktop/src/components/TrailAgainSection.tsx#L54) |  |
| 274 | Trail › Answer again | TrailAgainSection · ask again button | tooltip | Ask again without this path | [TrailAgainSection:57](../packages/desktop/src/components/TrailAgainSection.tsx#L57) |  |
| 275 | Trail › Answer again | TrailAgainSection · the kept path | status | · kept | [TrailAgainSection:60](../packages/desktop/src/components/TrailAgainSection.tsx#L60) |  |
| 276 | Trail › Answer again | TrailAgainSection · kept path no longer an answer | helper | The kept path is no longer among the answers. | [TrailAgainSection:72](../packages/desktop/src/components/TrailAgainSection.tsx#L72) |  |
| 277 | Web preview › Keep page | keep-page · picture part failed | error | the page came back with no picture | [keep-page:260](../packages/desktop/electron/main/keep-page.ts#L260) | after "failed · " |
| 278 | Web preview › Keep page | keep-page · Wayback part failed | error | the Wayback Machine answered {res.status} | [keep-page:309](../packages/desktop/electron/main/keep-page.ts#L309) | after "failed · " |
| 279 | Web preview › Keep page | WebEmbed · Wayback Machine part | helper | Send to the Wayback Machine | [WebEmbed:245](../packages/desktop/src/components/WebEmbed.tsx#L245) |  |
| 280 | Web preview › Keep page | WebEmbed · article part | helper | The article, as a page of its own | [WebEmbed:245](../packages/desktop/src/components/WebEmbed.tsx#L245) |  |
| 281 | Web preview › Keep page | WebEmbed · picture part | helper | A picture of the page | [WebEmbed:245](../packages/desktop/src/components/WebEmbed.tsx#L245) |  |
| 282 | Web preview › Keep page | WebEmbed · local copy part | helper | A local copy of the page | [WebEmbed:245](../packages/desktop/src/components/WebEmbed.tsx#L245) |  |
| 283 | Web preview › Keep page | WebEmbed · reading the page | status | Reading the page… | [WebEmbed:249](../packages/desktop/src/components/WebEmbed.tsx#L249) |  |
| 284 | Web preview › Keep page | WebEmbed · article estimate | status | {estimate.words} words · ≈ {sizeOf(estimate.bytes)} | [WebEmbed:249](../packages/desktop/src/components/WebEmbed.tsx#L249) |  |
| 285 | Web preview › Keep page | WebEmbed · Wayback Machine confirm | dialog | Send this address to the Wayback Machine? | [WebEmbed:253](../packages/desktop/src/components/WebEmbed.tsx#L253) | inline question with Send / Don’t send |
| 286 | Web preview › Keep page | WebEmbed · a part running | status | running… | [WebEmbed:280](../packages/desktop/src/components/WebEmbed.tsx#L280) |  |
| 287 | Web preview › Keep page | WebEmbed · a part done | status | done · {detail ?? ''} | [WebEmbed:290](../packages/desktop/src/components/WebEmbed.tsx#L290) |  |
| 288 | Web preview › Keep page | WebEmbed · a part failed | error | failed · {detail ?? 'no reason given'} | [WebEmbed:292](../packages/desktop/src/components/WebEmbed.tsx#L292) |  |
| 289 | Web preview › Keep page | WebEmbed · Page line, waiting | status | made when the parts are done | [WebEmbed:303](../packages/desktop/src/components/WebEmbed.tsx#L303) |  |
| 290 | Web preview › Keep page | WebEmbed · Page line, done | status | done · kept in the Library | [WebEmbed:303](../packages/desktop/src/components/WebEmbed.tsx#L303) |  |
| 291 | Web preview › Keep page | WebEmbed · Page line, failed | error | failed · nothing was kept | [WebEmbed:303](../packages/desktop/src/components/WebEmbed.tsx#L303) |  |

## Settings

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 292 | Settings › About | app-version · version line | status | Phase {m[1]} of 5, stage {m[2]}, before the first public release (1.0). | [app-version:26](../packages/desktop/src/lib/app-version.ts#L26) |  |
| 293 | Settings › Appearance | AppearanceSection · Text group | helper | The face of what you write: rows, titles and notes. | [AppearanceSection:94](../packages/desktop/src/components/settings/AppearanceSection.tsx#L94) |  |
| 294 | Settings › Appearance | AppearanceSection · Spell check row | helper | Marks misspelled words in what you write. The system's text replacements apply either way. | [AppearanceSection:122](../packages/desktop/src/components/settings/AppearanceSection.tsx#L122) |  |
| 295 | Settings › Appearance | AppearanceSection · Colours group | helper | The tint and the accent apply as you pick them; Revert takes them back to how they were when Settings opened. | [AppearanceSection:130](../packages/desktop/src/components/settings/AppearanceSection.tsx#L130) |  |
| 296 | Settings › Appearance | AppearanceSection · Chrome depth row | helper | How far the chrome steps from white, or how deep its greys go in the dark. | [AppearanceSection:168](../packages/desktop/src/components/settings/AppearanceSection.tsx#L168) |  |
| 297 | Settings › Calendar | CalendarSettingsSection · Calendar page row | helper | Every day in one page, newest first, opening on today: the days before it below, a week ahead above. Every way to a day, a link or a crumb, opens it here. | [CalendarSettingsSection:17](../packages/desktop/src/components/settings/CalendarSettingsSection.tsx#L17) |  |
| 298 | Settings › Connections | ConnectionsSection · after a Copy button | toast | {what} copied | [ConnectionsSection:15](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L15) | {what} is "The lines", "The address" or "The token" |
| 299 | Settings › Connections | ConnectionsSection · page lead | helper | Apps and scripts you allow read this workspace and change it directly. Each change is a step you can undo, and History keeps every version. | [ConnectionsSection:29](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L29) |  |
| 300 | Settings › Connections | ConnectionsSection · AI apps (MCP) group | helper | An app writes as itself. A node it makes names the app in its bullet’s tooltip, and a search by Origin finds every node an app wrote. | [ConnectionsSection:30](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L30) |  |
| 301 | Settings › Connections | ConnectionsSection · Let AI apps connect row | helper | Claude and other apps that speak MCP, set up with the lines below. | [ConnectionsSection:31](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L31) |  |
| 302 | Settings › Connections | ConnectionsSection · Set up an app row | helper | Paste these lines into the app's MCP settings (in Claude: Settings › Developer › Edit Config), then restart it. | [ConnectionsSection:35](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L35) |  |
| 303 | Settings › Connections | ConnectionsSection · Scripts (local API) group | helper | Only this Mac reaches it. | [ConnectionsSection:45](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L45) |  |
| 304 | Settings › Connections | ConnectionsSection · Let scripts connect row | helper | Over HTTP on localhost, with the token as a bearer. | [ConnectionsSection:46](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L46) |  |
| 305 | Settings › Connections | ConnectionsSection · Address row | helper | GET {state.apiUrl}/tools lists what it does; POST {state.apiUrl}/tools/&lt;name> does it. | [ConnectionsSection:50](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L50) | holds the live API URL twice |
| 306 | Settings › Connections | ConnectionsSection · Token row | helper | Every app and script shows it to be let in. A new one shuts out every app set up with this one. | [ConnectionsSection:59](../packages/desktop/src/components/settings/ConnectionsSection.tsx#L59) |  |
| 307 | Settings › PDFs | DefaultTagRow · Clippings tag picker, search field | placeholder | search or create a tag | [DefaultTagRow:97](../packages/desktop/src/components/settings/DefaultTagRow.tsx#L97) |  |
| 308 | Settings › PDFs | DefaultTagRow · Clippings tag picker, no tags | empty state | No tags yet. Type a name to create one. | [DefaultTagRow:98](../packages/desktop/src/components/settings/DefaultTagRow.tsx#L98) |  |
| 309 | Settings › PDFs | PdfsSection · Clippings tag row | helper | Every clipping you make from a PDF takes this tag. The clippings you have keep their tags. | [PdfsSection:21](../packages/desktop/src/components/settings/PdfsSection.tsx#L21) |  |
| 310 | Settings › Places | PlacesSection · Where you are row, location known | status | Aleph knows where you are, to within about {…} metres. | [PlacesSection:38](../packages/desktop/src/components/settings/PlacesSection.tsx#L38) |  |
| 311 | Settings › Places | PlacesSection · Where you are row, location refused | error | {SYSTEM_NAME} doesn’t let Aleph read your location. Allow Aleph {where}. | [PlacesSection:40](../packages/desktop/src/components/settings/PlacesSection.tsx#L40) | {where} is "in your system’s location settings" or "under {LOCATION_SETTINGS}" (lines 35) |
| 312 | Settings › Places | PlacesSection · Where you are row, location unknown | error | {SYSTEM_NAME} couldn’t tell where you are. Check that location services are on {where}. | [PlacesSection:42](../packages/desktop/src/components/settings/PlacesSection.tsx#L42) | same {where} as above |
| 313 | Settings › Places | PlacesSection · Where you are row, reading | status | Reading where you are… | [PlacesSection:44](../packages/desktop/src/components/settings/PlacesSection.tsx#L44) |  |
| 314 | Settings › Places | PlacesSection · naming a place fails | toast | The place couldn’t be named. | [PlacesSection:79](../packages/desktop/src/components/settings/PlacesSection.tsx#L79) | fallback when the service gives no words |
| 315 | Settings › Places | PlacesSection · Record where notes are made group | helper | Only where a note was made, never where it's edited. Turned on, your location goes to OpenStreetMap to name the place, and {SYSTEM_NAME} asks once whether Aleph may read it. | [PlacesSection:87](../packages/desktop/src/components/settings/PlacesSection.tsx#L87) |  |
| 316 | Settings › Places | PlacesSection · Record where notes are made row | helper | Each new row links to the place it was made in, shown on its page and in its bullet's tooltip. | [PlacesSection:88](../packages/desktop/src/components/settings/PlacesSection.tsx#L88) |  |
| 317 | Settings › Places | PlacesSection · How finely row | helper | Neighbourhood is about a kilometre; address about fifty metres; city about ten. | [PlacesSection:101](../packages/desktop/src/components/settings/PlacesSection.tsx#L101) |  |
| 318 | Settings › Places | PlacesSection · Your places group | helper | A note made inside one of your places links to it ahead of the neighbourhood, or records nothing. | [PlacesSection:109](../packages/desktop/src/components/settings/PlacesSection.tsx#L109) |  |
| 319 | Settings › Places | PlacesSection · naming a place, name field | placeholder | Home | [PlacesSection:117](../packages/desktop/src/components/settings/PlacesSection.tsx#L117) |  |
| 320 | Settings › Places | PlacesSection · naming a place, location loading | status | Reading where you are… | [PlacesSection:119](../packages/desktop/src/components/settings/PlacesSection.tsx#L119) |  |
| 321 | Settings › Places | PlacesSection · Your places, none | empty state | None yet. | [PlacesSection:128](../packages/desktop/src/components/settings/PlacesSection.tsx#L128) |  |
| 322 | Settings › Places | PlacesSection · a place's row, switch off | helper | Notes made here record nothing. | [PlacesSection:130](../packages/desktop/src/components/settings/PlacesSection.tsx#L130) |  |
| 323 | Settings › Places | PlacesSection · a place's row, switch on | helper | Notes made here link to it. | [PlacesSection:130](../packages/desktop/src/components/settings/PlacesSection.tsx#L130) |  |
| 324 | Settings › Places | PlacesSection · Map tiles kept, none | empty state | Nothing yet. An area the map draws from the web is kept here, and draws again with no network. | [PlacesSection:147](../packages/desktop/src/components/settings/PlacesSection.tsx#L147) |  |
| 325 | Settings › Places | PlacesSection · Map tiles kept, some | status | {kept.pieces} {…}, {size}. An area seen once draws again with no network. | [PlacesSection:150](../packages/desktop/src/components/settings/PlacesSection.tsx#L150) |  |
| 326 | Settings › Places | PlacesSection · Map group | helper | The world's countries, coasts and big cities are built into Aleph and draw with no network. | [PlacesSection:161](../packages/desktop/src/components/settings/PlacesSection.tsx#L161) |  |
| 327 | Settings › Places | PlacesSection · Draw streets and detail row | helper | Each area you look at is asked of OpenFreeMap, which sees it and your internet address. Your notes and your places never go. | [PlacesSection:162](../packages/desktop/src/components/settings/PlacesSection.tsx#L162) |  |
| 328 | Settings › Places | PlacesSection · Search places in the world row | helper | What you type in the map’s search goes to Photon (komoot), with the map’s area to about a kilometre; a place you add asks OpenStreetMap for the places around it. | [PlacesSection:165](../packages/desktop/src/components/settings/PlacesSection.tsx#L165) |  |
| 329 | Settings › Places | PlacesSection · clear the map's tiles button | tooltip | Clear what the map keeps: it asks the web again as you look | [PlacesSection:170](../packages/desktop/src/components/settings/PlacesSection.tsx#L170) |  |
| 330 | Settings › Previews | PreviewsSection · page lead | helper | A web link can show a player or a preview card under its row. Show or remove one from the link's toolbar; what you've shown stays, whatever is set here. | [PreviewsSection:19](../packages/desktop/src/components/settings/PreviewsSection.tsx#L19) |  |
| 331 | Settings › Previews | PreviewsSection · automatic previews row | helper | A link you paste or type gets its preview by itself, and its site's icon, read from the link's page. Off, Aleph reads a page only when you show its preview. | [PreviewsSection:24](../packages/desktop/src/components/settings/PreviewsSection.tsx#L24) |  |
| 332 | Settings › Previews | PreviewsSection · Sites, none | empty state | No sites yet: each joins with its first preview. | [PreviewsSection:32](../packages/desktop/src/components/settings/PreviewsSection.tsx#L32) |  |
| 333 | Settings › Previews | PreviewsSection · a site's forget button | tooltip | Forget {site}: it joins again, on, with its next preview | [PreviewsSection:45](../packages/desktop/src/components/settings/PreviewsSection.tsx#L45) |  |
| 334 | Settings › Shortcuts | ShortcutsSection · keys without a modifier on a global action | notice | {nameOf(id)} works in every app: its keys need Cmd, Ctrl or Option. | [ShortcutsSection:75](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L75) |  |
| 335 | Settings › Shortcuts | ShortcutsSection · keys held by a global action | notice | {formatKeys(keys)} is {nameOf(holder)}'s, which works in every app: {nameOf(id)} keeps its keys. | [ShortcutsSection:80](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L80) |  |
| 336 | Settings › Shortcuts | ShortcutsSection · keys taken from another action | notice | {formatKeys(keys)} was {nameOf(took)}'s: it has no keys now. | [ShortcutsSection:84](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L84) |  |
| 337 | Settings › Shortcuts | ShortcutsSection · page lead | helper | Click an action’s keys, then type new ones. Backspace leaves it with none; Escape keeps what it had. | [ShortcutsSection:100](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L100) |  |
| 338 | Settings › Shortcuts | ShortcutsSection · keys taken by macOS or another app | warning | macOS or another app has these keys: give it others. | [ShortcutsSection:129](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L129) |  |
| 339 | Settings › Shortcuts | ShortcutsSection · keys taken by a named app | warning | has these keys on this Mac: give it others. | [ShortcutsSection:131](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L131) | follows the app's name |
| 340 | Settings › Shortcuts | ShortcutsSection · a key set by the app menu | tooltip | Set by the app menu | [ShortcutsSection:146](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L146) |  |
| 341 | Settings › Shortcuts | ShortcutsSection · recording keys | prompt | Type the keys | [ShortcutsSection:149](../packages/desktop/src/components/settings/ShortcutsSection.tsx#L149) |  |
| 342 | Settings › Sidebar | SidebarSettingsSection · Recent count row | helper | How many of the nodes you opened last Recent lists, the page in view included. | [SidebarSettingsSection:41](../packages/desktop/src/components/settings/SidebarSettingsSection.tsx#L41) |  |
| 343 | Settings › Storage | StorageSection · clean-up partly refused | error | {SYSTEM_NAME} kept Aleph from moving {…}; {FILE_MANAGER} can. | [StorageSection:102](../packages/desktop/src/components/settings/StorageSection.tsx#L102) | uses lines 41–45 for the counts |
| 344 | Settings › Storage | StorageSection · clean-up done, some refused | status | {…} moved to the Trash. | [StorageSection:106](../packages/desktop/src/components/settings/StorageSection.tsx#L106) |  |
| 345 | Settings › Storage | StorageSection · clean-up done | status | {files(cleaned.moved)} moved to the Trash. | [StorageSection:107](../packages/desktop/src/components/settings/StorageSection.tsx#L107) | {files} is "1 file" or "{n} files" |
| 346 | Settings › Storage | StorageSection · Unused row, moving | status | Moving {files(moving)} to the Trash… | [StorageSection:114](../packages/desktop/src/components/settings/StorageSection.tsx#L114) |  |
| 347 | Settings › Storage | StorageSection · Unused row, counting | status | Counting… | [StorageSection:116](../packages/desktop/src/components/settings/StorageSection.tsx#L116) |  |
| 348 | Settings › Storage | StorageSection · Unused row, none | status | Every file is named by a block. | [StorageSection:120](../packages/desktop/src/components/settings/StorageSection.tsx#L120) |  |
| 349 | Settings › Storage | StorageSection · Unused row, one file | status | 1 file ({formatBytes(unusedBytes)}) is named by no block. | [StorageSection:123](../packages/desktop/src/components/settings/StorageSection.tsx#L123) |  |
| 350 | Settings › Storage | StorageSection · Unused row, several files | status | {stats.unused.length} files ({formatBytes(unusedBytes)}) are named by no block. | [StorageSection:124](../packages/desktop/src/components/settings/StorageSection.tsx#L124) |  |
| 351 | Settings › Storage | StorageSection · Activity group | helper | Aleph keeps where you go and what you do there for 14 days, on this computer only, and Recent reads it. Nothing reaches the workspace file. | [StorageSection:157](../packages/desktop/src/components/settings/StorageSection.tsx#L157) |  |
| 352 | Settings › Storage | StorageSection · Clean up unused attachments dialog | dialog | Move {n files} ({size}) to the Trash? No block names them, and they stay recoverable there. | [StorageSection:170](../packages/desktop/src/components/settings/StorageSection.tsx#L170) | JSX split over lines 170–171 |
| 353 | Settings › Workspace | semantic-search · Search by meaning, indexer crashed | error | The semantic index stopped (exit {code}) | [semantic-search:157](../packages/desktop/electron/main/services/semantic-search.ts#L157) | shown after "Stopped: " in Settings › Workspace |
| 354 | Settings › Workspace | WorkspaceSettingsSection · Search by meaning, no model | status | No model in this build. | [WorkspaceSettingsSection:39](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L39) |  |
| 355 | Settings › Workspace | WorkspaceSettingsSection · Search by meaning, stopped | error | Stopped: {status.error} | [WorkspaceSettingsSection:41](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L41) | {status.error} is the indexer's own message |
| 356 | Settings › Workspace | WorkspaceSettingsSection · Search by meaning, indexing | status | {n(status.pass.done)} of {n(status.pass.of)} blocks indexed{…}. It works on the efficiency cores, faster while the Mac is on power and you're away. | [WorkspaceSettingsSection:43](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L43) | time left from lines 23–25 ("about a minute left") |
| 357 | Settings › Workspace | WorkspaceSettingsSection · Search by meaning, checking | status | Checking {n(status.pass.done)} of {n(status.pass.of)} blocks. | [WorkspaceSettingsSection:45](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L45) |  |
| 358 | Settings › Workspace | WorkspaceSettingsSection · Search by meaning, done | status | {n(status.indexed)} blocks indexed. | [WorkspaceSettingsSection:46](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L46) |  |
| 359 | Settings › Workspace | WorkspaceSettingsSection · Devices group | helper | The computers and phones that share this workspace through its folder. | [WorkspaceSettingsSection:64](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L64) |  |
| 360 | Settings › Workspace | WorkspaceSettingsSection · Name and emoji group | helper | The emoji and the name show in the switcher and the recent workspaces, the name in the window's title. Its folder keeps its own. | [WorkspaceSettingsSection:110](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L110) |  |
| 361 | Settings › Workspace › Devices | platform · a computer with no name | fallback | This computer | [platform:57](../packages/desktop/electron/main/platform.ts#L57) |  |
| 362 | Settings › Workspace › Devices | device-line · this device | status | Open now | [device-line:17](../packages/desktop/src/lib/device-line.ts#L17) |  |
| 363 | Settings › Workspace › Devices | device-line · a device never heard from | status | Not heard from yet | [device-line:18](../packages/desktop/src/lib/device-line.ts#L18) |  |
| 364 | Settings › Workspace › Devices | device-line · a device silent for days | status | Not heard from since {…} | [device-line:22](../packages/desktop/src/lib/device-line.ts#L22) |  |
| 365 | Settings › Workspace › Devices | device-line · a device heard today or yesterday | status | Last heard from {…} {clock.format(at)} | [device-line:24](../packages/desktop/src/lib/device-line.ts#L24) |  |
| 366 | Settings › Workspace › Devices | device-line · a phone | status | A phone. {…} | [device-line:29](../packages/desktop/src/lib/device-line.ts#L29) |  |
| 367 | Settings › Workspace › Devices | device-line · the device that writes the files | status | Writes the files | [device-line:30](../packages/desktop/src/lib/device-line.ts#L30) |  |
| 368 | Settings › Workspace › Name and emoji | EmojiPanel · emoji panel search field | placeholder | Search emoji | [EmojiPanel:179](../packages/desktop/src/components/settings/EmojiPanel.tsx#L179) |  |
| 369 | Settings › Workspace › Name and emoji | EmojiPanel · emoji panel, no match | empty state | No emoji for “{query}” | [EmojiPanel:219](../packages/desktop/src/components/settings/EmojiPanel.tsx#L219) |  |
| 370 | Settings › Workspace › Name and emoji | EmojiPanel · emoji panel footer, nothing hovered | helper | Pick an emoji | [EmojiPanel:226](../packages/desktop/src/components/settings/EmojiPanel.tsx#L226) |  |
| 371 | Settings › Workspace › Name and emoji | EmojiPanel · emoji panel footer, searching | status | {data.emojis.length} found | [EmojiPanel:226](../packages/desktop/src/components/settings/EmojiPanel.tsx#L226) |  |
| 372 | Settings › Workspace › Name and emoji | EmojiPanel · skin tone button | tooltip | {name}: click for the next | [EmojiPanel:244](../packages/desktop/src/components/settings/EmojiPanel.tsx#L244) | {name} is the tone's name, e.g. "Default skin tone" |
| 397 | Settings › Workspace › Time zone | WorkspaceSettingsSection · Zone of the files row | helper | Every time in this workspace’s files is written in this zone, wherever your Mac is. | [WorkspaceSettingsSection:167](../packages/desktop/src/components/settings/WorkspaceSettingsSection.tsx#L167) | the zone's own name (e.g. Europe/Lisbon) shows at the right; read only |

## AI apps and scripts

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 373 | AI apps and scripts (Connections) | connections · a call with a wrong token | API error | The token isn't Aleph's: copy it again from Settings › Connections. | [connections:144](../packages/desktop/electron/main/connections.ts#L144) | returned to the calling app, which may show it |
| 374 | AI apps and scripts (Connections) | connections · a call while no workspace is open | API error | No workspace is open in Aleph. | [connections:162](../packages/desktop/electron/main/connections.ts#L162) |  |
| 375 | AI apps and scripts (Connections) | connections · a call with no token | API error | A bearer token from Settings › Connections is needed. | [connections:178](../packages/desktop/electron/main/connections.ts#L178) |  |
| 376 | AI apps and scripts (Connections) | connections · a call whose body isn't JSON | API error | The body is no JSON. | [connections:192](../packages/desktop/electron/main/connections.ts#L192) |  |

## Phone

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 377 | Phone › a node's page | NodePage · node gone from the snapshot | empty state | Not in the graph any more — It was trashed on the Mac, or moved out of reach. | [NodePage:19](../packages/mobile/Aleph/NodePage.swift#L19) | title, then description |
| 378 | Phone › Capture sheet | CaptureSheet · line field | placeholder | Capture | [CaptureSheet:72](../packages/mobile/Aleph/CaptureSheet.swift#L72) |  |
| 379 | Phone › Capture sheet | CaptureSheet · note field | placeholder | Note | [CaptureSheet:85](../packages/mobile/Aleph/CaptureSheet.swift#L85) |  |
| 380 | Phone › Capture sheet | CaptureSheet · footer | helper | Lands under today on the Mac. #words become tags. | [CaptureSheet:94](../packages/mobile/Aleph/CaptureSheet.swift#L94) |  |
| 381 | Phone › Capture sheet | CaptureSheet · saving fails | error | Not saved: {error} | [CaptureSheet:122](../packages/mobile/Aleph/CaptureSheet.swift#L122) | {error} is the system's error |
| 382 | Phone › Capture sheet | Graph · capturing with no folder chosen | error | No workspace folder. | [Graph:131](../packages/mobile/Aleph/Graph.swift#L131) |  |
| 383 | Phone › sidebar footer | RootView · snapshot date | status | As of {date} | [RootView:161](../packages/mobile/Aleph/RootView.swift#L161) | a failed read appends ". The last read failed: {why}" (line 162) |
| 384 | Phone › start screen | RootView · no folder chosen | helper | Choose the workspace folder in iCloud Drive. | [RootView:72](../packages/mobile/Aleph/RootView.swift#L72) | under the "No workspace" heading; replaced by the folder's failure line when there is one |
| 385 | Phone › start screen | RootView · snapshot unreadable | heading | Can't read the workspace | [RootView:81](../packages/mobile/Aleph/RootView.swift#L81) |  |
| 386 | Phone › start screen | RootView · loading | status | Snapshot {status} | [RootView:89](../packages/mobile/Aleph/RootView.swift#L89) | {status}: "current", "downloaded, older than iCloud's", "not downloaded" (SnapshotReader.swift:37–39) |
| 387 | Phone › start screen | SnapshotReader · folder has no snapshot | error | The folder has no snapshot. Open it in Aleph on the Mac first. | [SnapshotReader:20](../packages/mobile/Aleph/SnapshotReader.swift#L20) |  |
| 388 | Phone › start screen | SnapshotReader · snapshot unreadable | error | The snapshot can't be read: {why} | [SnapshotReader:21](../packages/mobile/Aleph/SnapshotReader.swift#L21) | same words at line 22 for a decode failure |
| 389 | Phone › start screen | WorkspaceFolder · picked folder can't be opened | error | Aleph can't open {folder}. | [WorkspaceFolder:31](../packages/mobile/Aleph/WorkspaceFolder.swift#L31) |  |
| 390 | Phone › start screen | WorkspaceFolder · folder access can't be kept | error | Aleph will ask for {folder} again next time: {error} | [WorkspaceFolder:39](../packages/mobile/Aleph/WorkspaceFolder.swift#L39) |  |
| 391 | Phone › start screen | WorkspaceFolder · saved folder can't be opened | error | Aleph can't open {folder}. Choose it again. | [WorkspaceFolder:50](../packages/mobile/Aleph/WorkspaceFolder.swift#L50) |  |
| 392 | Phone › start screen | WorkspaceFolder · saved folder gone | error | The workspace folder is gone. Choose it again. | [WorkspaceFolder:59](../packages/mobile/Aleph/WorkspaceFolder.swift#L59) |  |
| 393 | Phone › Today | NodePage · no rows today | empty state | Nothing yet today. | [NodePage:108](../packages/mobile/Aleph/NodePage.swift#L108) |  |
