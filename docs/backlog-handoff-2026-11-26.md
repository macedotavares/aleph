# Backlog hand-off, 2026-11-26

From a brainstorm in a cloud session, which can't reach the workspace. The
backlog is the only place items live (`CLAUDE.md`), so this file is a hand-off,
not a list: the Mac's session files these into the Inbox with `pnpm backlog
apply`, by `docs/backlog.md`, and deletes this file in the commit that records
the filing.

Each item was checked against `docs/spec.md`, `docs/plans/`,
`docs/roadmap.md` and git history before it was offered; the backlog itself
wasn't readable, so **check each against the backlog before filing**, and
merge an item into an existing one rather than file it twice. "Nearby" names
what already exists close to it.

Phase is Phase 1 and state `activo` unless an item says otherwise. Areas are
suggestions. `App` follows your words and the rules in `docs/backlog.md`; your
answers of 2026-11-26 settle the three that fit both apps.

Left out: 58 (a parent of tasks shows its count, your word: done) and 63 (a
template for new days, your word: calendar tags will bring this). The
ambitious round (38 to 49) is unanswered and isn't here.

## Yes

### 1. Bring a row back on a date
- **Outcome:** "Bring back on…" places a clone of the row in a later day's node, so the row shows there that day and ticking it there ticks it everywhere.
- `#improvement` · App: Desktop · Area: Outliner
- **Filed:** your word, "ok".
- **Claude, filing:** no notification, so it stays clear of the parked reminders item. Nothing like it found in the spec, plans or history.

### 3. Merge two nodes
- **Outcome:** Merging two nodes keeps one: the other's places, references, values and tags move to it, and its name becomes one of the kept node's other names.
- `#improvement` · App: Desktop · Area: Org file & data integrity
- **Filed:** your word, "yes".
- **Claude, filing:** the roadmap's phase 3 holds "the duplicates clean-up" with import (Waiting for this phase); this may be that item. Tags already have Replace; nodes don't.

### 5. Aleph in the systems it runs on
- **Outcome:** Nodes show in the system's search (Spotlight), Shortcuts gets Aleph's actions (capture, today, search), a share action sends to Aleph from any app, and Handoff passes the open node between the computer and the phone.
- `#feature` · App: Desktop, Phone · Flags: Ask first
- **Filed:** your word, "yes but not only for mac".
- **Your answer, 2026-11-26:** Desktop and Phone.
- **Claude, filing:** Electron has `app.setUserActivity` for Handoff on the Mac; Spotlight and Shortcuts need native pieces. The phone's half goes with phase 2's stages. The URL scheme (`aleph://id/…`) and quick capture are the nearby parts already built.

### 6. Writing mode
- **Outcome:** Writing mode shows one node with no chrome, typewriter scrolling, and every row but the caret's dimmed.
- `#feature` · App: Desktop · Area: Outliner · Flags: Ask first
- **Filed:** your word, "strong yes".
- **Claude, filing:** nothing like it found. Text settings (E2) and the sticky trail are the nearby parts.

### 7. Weekly review page
- **Outcome:** A weekly review page lists what you made, what you finished and what you went back to most, by tag, read from History and the activity log.
- `#feature` · App: Desktop · Flags: Ask first
- **Filed:** your word, "yes".
- **Claude, filing:** it writes nothing new. You turned down keeping it as a node you write in (37).

### 8. New rows marked in search nodes
- **Outcome:** A search node's rows that are new since you last looked are marked lightly, in place.
- `#improvement` · App: Desktop, Phone · Area: Search
- **Filed:** your word, "yes but maybe just highlight the rows".
- **Claude, filing:** kept searches (P5, EA8) already know what changed. Desktop and Phone, since it changes what a row shows (`docs/backlog.md`, The apps).

### 10. Document view
- **Outcome:** A document view reads a node's rows as continuous text, headings from depth, clones from anywhere included, and edits made in it reach the rows.
- `#feature` · App: Desktop, Phone · Flags: Ask first
- **Filed:** your word, "yes".
- **Claude, filing:** a view is a block in the file, so this reopens the views layer parked with T8 (roadmap, Parked in phase 1). Desktop and Phone, since it changes what a page shows.

### 15. A paste records where it came from
- **Outcome:** A paste records the web page or the kept page it came from, beside the `:ORIGIN: pasted` it gets today.
- `#improvement` · App: Desktop · Area: Org file & data integrity
- **Filed:** your word, "yes".
- **Claude, filing:** `:ORIGIN: pasted` exists (F6, `docs/plans/mcp-and-api.md`); the source is the new part. Whether each browser's clipboard carries the page's address on macOS is unchecked. Provenance on the wire stays phase 3's question.

### 16. Spaced repetition
- **Outcome:** A row tagged as a card, its children the answer, comes back for review in today's day node, scheduled by a standard algorithm (FSRS), its schedule kept in the drawer.
- `#feature` · App: Desktop, Phone · Flags: Ask first
- **Filed:** your word, "yes to spaced repetition".
- **Your answer, 2026-11-26:** Desktop and Phone: cards can be reviewed on the phone.
- **Claude, filing:** reviewing on the phone means the phone writes a review's result, which phase 2's Decide first (question 7, editing on the phone) has to allow.

### 19. Compare two versions side by side
- **Outcome:** Two versions of a node, chosen from History, show side by side with their changes marked.
- `#improvement` · App: Desktop · Area: History
- **Filed:** your word, "yes".
- **Claude, filing:** History already marks the rows a version added or changed and shows the ones it removed (spec §8.5); the side by side of any two is the new part. You turned down named versions (18).

### 24. The document view exported as typeset prose
- **Outcome:** The document view exports as a typeset PDF, Markdown or Word, and prints.
- `#feature` · App: Desktop · Flags: Ask first
- **Filed:** your word, "yes".
- **Claude, filing:** X1, export (phase 3, Waiting for this phase), plans org, Markdown, OPML and HTML for any subtree. This is the document view's own export, so it waits for item 10, and goes with X1 if X1 comes first.

### 27. Encrypted nodes
- **Outcome:** A node can be encrypted: in the file in Org's org-crypt format, so Emacs can still open it, and end to end on a server, which routes and checks it but never reads it.
- `#feature` · App: Desktop, Server, Phone · Flags: Ask first · Phase: 4
- **Filed:** your word, "yes to encryption, especially when server is involved".
- **Your answer, 2026-11-26:** Desktop, Server and Phone: the phone reads encrypted nodes, so it holds the key too.
- **Claude, filing:** phase 4's planning lists whether the server can read the content as an open question; this answers it. The local half could come earlier. Encrypted content is out of the semantic index and search words unless they read it decrypted, which the plan decides.

### 33. Widgets
- **Outcome:** A widget shows today's day node, or a pinned node, on the phone's and the computer's home screen.
- `#feature` · App: Desktop, Phone · Flags: Ask first
- **Filed:** your word, "yes".
- **Claude, filing:** each system needs a native extension; how an Electron app ships one on the Mac is the plan's first question.

### 34. Rows dragged between tabs, then out of Aleph
- **Outcome:** Rows drag onto another tab to land in its page, and later out to any app as Markdown or plain text.
- `#improvement` · App: Desktop · Area: Outliner
- **Filed:** your word, "yes first internally across tabs".
- **Claude, filing:** dragging between the page and the side pane works (W3, spec §11.9); between tabs, nothing found.

### 50. Tabs reopen, and come back at launch
- **Outcome:** Cmd+Shift+T reopens the last tab closed, and the tabs and the side pane come back at launch.
- `#improvement` · App: Desktop · Area: App & settings
- **Filed:** your word, "yes".
- **Claude, filing:** "tabs last the session" was a choice made overnight in W1, marked yours to change (`docs/plans/tabs-and-windows.md`); this changes it, and the spec's §13.1 with it.

### 51. Option-drag makes a clone
- **Outcome:** A row dragged with Option held places a clone where it drops, and the row stays where it was.
- `#improvement` · App: Desktop · Area: Outliner
- **Filed:** your word, "yes".
- **Claude, filing:** as Option-drag copies in the Finder. Paste as Clones is the nearby gesture.

### 55. Group the selection under a new row
- **Outcome:** One gesture puts the selected rows under a new row in their place, the caret in the new row.
- `#improvement` · App: Desktop · Area: Outliner
- **Filed:** your word, "yes".
- **Claude, filing:** nothing like it found in the keyboard model (spec §11.4).

### 59. Repeat the last action
- **Outcome:** One key repeats the last action (the same tag, the same move, the same field) on the row or the selection.
- `#improvement` · App: Desktop · Area: Outliner
- **Filed:** your word, "yes".
- **Claude, filing:** which actions it repeats, and its key, are the plan's.

### 62. Numbered rows
- **Outcome:** A view option numbers a node's rows (1, 2, 3, and 1.1 under them).
- `#improvement` · App: Desktop, Phone · Area: Outliner
- **Filed:** your word, "yes".
- **Claude, filing:** a view you configure is a block in the file (CLAUDE.md, Views). Desktop and Phone, since it changes what a page shows.

### 65. Space opens a selected image or file
- **Outcome:** Space on a selected image or file opens it large, as Quick Look does in the Finder, and Space again closes it.
- `#improvement` · App: Desktop · Area: Outliner
- **Filed:** your word, "yes".
- **Claude, filing:** the lightbox exists (`AttachmentLightbox.tsx`); the key is the new part.

## Maybe

Each waits on you, so each carries Ask first.

### 14. Links you haven't made
- **Outcome:** Now and then, pairs of nodes close in meaning with no path between them are offered as a possible link.
- `#feature` · App: Desktop · Area: Graph · Flags: Ask first
- **Filed:** your word, "maybe. 'Connect to' is the intentional version of this".
- **Claude, filing:** not the parked blocks between X and Y (TQ4), which looked for middles between two given ends; the same weakness of the model applies (2 in 8 useful there).

### 30. Cloze cards
- **Outcome:** Part of a row can be hidden for review, beside question-and-answer cards.
- `#feature` · App: Desktop, Phone · Flags: Ask first
- **Filed:** your word, "maybe".
- **Your answer, 2026-11-26:** Desktop and Phone, as item 16.
- **Claude, filing:** goes with item 16.

### 52. Collapse the others
- **Outcome:** One key folds everything on the page but the branch the caret is in.
- `#improvement` · App: Desktop · Area: Outliner · Flags: Ask first
- **Filed:** your word, "maybe".
- **Claude, filing:** Cmd+↑/↓ and Cmd+Opt+←/→ fold by row and by level today (spec §11.4); nothing folds the rest.

### 54. Unwrap a row
- **Outcome:** Unwrapping a row removes it and lifts its children into its place.
- `#improvement` · App: Desktop · Area: Outliner · Flags: Ask first
- **Filed:** your word, "maybe".
- **Claude, filing:** Backspace on an empty row with children keeps the row today (spec §11.4).

### 61. Cmd+Home and Cmd+End
- **Outcome:** Cmd+Home and Cmd+End go to the page's first and last row.
- `#improvement` · App: Desktop · Area: Outliner · Flags: Ask first
- **Filed:** your word, "maybe".
- **Claude, filing:** the spec lists both as not built (§11.4, Custom shortcuts), so an item may exist.
