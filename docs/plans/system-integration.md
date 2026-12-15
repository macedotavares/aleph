# Aleph in the system: search, actions, share and Handoff

Backlog macedotavares/aleph-backlog#129, from the brainstorm of 2026-11-26
("yes but not only for mac"): nodes show in the system's search
(Spotlight), Shortcuts gets Aleph's actions (capture, today, search), a
share action sends to Aleph from any app, and Handoff passes the open node
between the computer and the phone. Your answer: Desktop and Phone.

**Status: planned 2026-12-09** (cloud, `claude/ecstatic-hamilton-n6gj8c`).
Not built. **Parked 2026-12-15** until you ask for it again (#129). When it comes back,
every part works on the Mac, Windows, Linux and Android alike (your word,
2026-12-15: too hard before Aleph has contributors on each system), so the
parts below, written Mac first, are planned again for all four. Questions 2
and 3 still come before code.

## What exists

- **`aleph://id/<uuid>`** opens a node (`electron/main/url-scheme.ts`). The
  bundle declares the scheme; macOS hands it over as `open-url`, Windows
  and Linux as a second launch's arguments. Nothing is written.
- **Quick capture** (`capture-window.ts`): a global key opens a small
  window holding one row, a draft until Enter lands it at the end of
  today's day.
- **Rule §11**: content written by anything other than you waits for your
  approval.
- **Electron** offers `app.setUserActivity` and `continue-activity`
  (Handoff, macOS), the Dock menu (`app.dock.setMenu`), Windows' Jump List
  (`app.setUserTasks`), and Linux's desktop-file actions through
  electron-builder. It offers nothing for Spotlight's index, App Intents or
  a Share extension: each of those is a native piece.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **Actions as links**, on every system. The scheme gains three:
  - `aleph://today` opens today's day;
  - `aleph://search?q=<words>` opens Cmd+F with the words;
  - `aleph://capture?text=<text>` opens the capture window with the text
    in its draft, for you to land with Enter or put away.

  The capture link never writes by itself: any app or web page can open a
  link, and rule §11 holds that what others write waits for you. Shortcuts
  on the Mac and the phone reach all three through its Open URL action,
  with no native code. Native App Intents come later, with the phone's
  app.
- **The app's own menus**: the Dock menu, Windows' Jump List and Linux's
  desktop actions offer Today, Quick capture and Search, each one of the
  links above.
- **Handoff, the Mac's side**: the front window tells the system which node
  it shows (`app.setUserActivity('app.aleph.node', { id })`, set when its
  page changes, cleared on a page with no node such as Settings). An
  activity from the phone opens its node (`continue-activity`). The phone's
  side is built with the phone's app (phase 2), which declares the same
  activity type.
- **Spotlight** indexes pages, not every row: each node that has a page of
  its own (a Library entry, a tag, a search node, a day with content),
  with its title, its first lines and its tags, through a small native
  addon (Swift, CoreSpotlight). The addon lives in a package of its own
  (`packages/desktop-native`), as a new capability does. A result opens
  its node through `aleph://id/`. The index is fed from the change sets
  (a node made, renamed or trashed), never by a scan after the first.
- **Share**: a Share extension on the Mac (native, bundled in the app,
  signed with it) sends text, a link or a file to Aleph as a capture link.
  The capture window opens with it, for Enter. It waits for the first
  public release's signing (phase 3).
- **Windows and Linux** each take their own equivalents after the Mac:
  Windows Search through the app's protocol and a search connector, and
  GNOME's search provider over D-Bus. Each is a part of its own.

## States and motion

- **A link action** shows what it opens with that place's own motion:
  today's day as a navigation, Cmd+F's box with its pop, the capture
  window as quick capture shows it.
- **Handoff and Spotlight** draw nothing in Aleph: the system draws its own
  icon and results.
- **The share sheet's Aleph entry** opens the capture window, as above.

## Parts

1. **The three links**, in `url-scheme.ts` and `@aleph/shared`'s
   `url-scheme.ts`. Tests: the parser's unit tests (a capture link with
   no text, with text over the capture's limit, a search with no words);
   `e2e/url-actions.spec.ts` (each link, and the capture link writing
   nothing until Enter).
2. **The menus**: the Dock menu, the Jump List, the desktop actions.
3. **Handoff, the Mac's side.**
4. **Spotlight**, through the native package.
5. **Share**, with phase 3's signing.
6. **Windows' and Linux's search.**
7. **The phone's side**, with phase 2: Handoff, Shortcuts' App Intents,
   the share sheet.

## Questions before code

1. **Order**: the Mac first (parts 1 to 5), with Windows and Linux after the
   first public release? Or each system's equivalent with each part?
   **Answered 2026-12-15:** each system's equivalent with each part, Android
   included.
2. **What Spotlight lists**: pages only, as planned, or every row? Every row
   finds more, but a million rows is a large index for the system to keep.
3. **The capture link from Shortcuts**: always the capture window to land
   with Enter, as planned? Or should a capture from Shortcuts land at once,
   since a Shortcut you run is your own hand, which needs a way to tell it
   from a link a web page opened?

## Not in this plan

- An API or MCP write path (`docs/plans/mcp-and-api.md` covers it).
- Widgets.
