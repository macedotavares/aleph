# The copy rewrite

Every string Aleph shows a person reads in one voice, with one set of words.
Miguel, 2026-11-18: the copy "is good enough for development, but absolutely
awful for an actual user". The work is Phase 1's polish, and it comes before
the first public release in Phase 3, where other people first read it.

## Where things are

- [`docs/copy-audit.md`](../copy-audit.md): the 393 strings that speak to a
  person, labels left out, grouped in ten sections, each with where it shows,
  its state, its kind and a link to its line. Line numbers as of 2026-11-18;
  find a moved string by its text.
- [`docs/voice-and-words.md`](../voice-and-words.md): the voice, the words,
  the mechanics and the patterns. Approved by Miguel on 2026-11-18. Read it
  before writing a string.
- The `ux-writing` skill (`~/.claude/skills/ux-writing`): patterns per kind
  of string and a usability checklist. The guide wins where they disagree.

## Decided (2026-11-18)

- Voice: calm and precise.
- Words: "node" for the thing, "place" for where it appears, "location" for
  a spot on the Map, "property" everywhere ("field" leaves the copy).
- British spelling.
- Model: Opus 5.5 at xhigh effort. The hard calls are made; what's left is
  writing within them, string by string.

## How a section goes

The audit's ten sections are the stages, one at a time.

0. **Catch up.** In `packages/desktop`, `node scripts/copy-strings.cjs --since
   <rev>` lists the strings added since `<rev>`: the audit's commit,
   `3b6b0e34`, at first, then the commit that applied the last section. Sort the new ones into the
   audit, labels left out as before.
1. **Propose.** Read the section's strings and, for any whose meaning isn't
   plain from the audit, the code that shows them. Write each string anew in
   a column of the audit, "Proposed", keeping its `{…}` parts. A string the
   guide can't settle gets a question under the section, for Miguel.
2. **Review.** Miguel reads the section in the audit and answers in it. Only
   approved strings reach the app.
   *Amended 2026-11-21, at his word: "i won't do the copy review. i'll trust
   you to improve it without my assistance, and if that goes wrong then the
   next pass will have me review."* This pass applies each section's proposals
   with no review. A string the guide can't settle is decided by the session,
   named in the section's commit as "taken as" with its reason. He judges the
   result in the app, and the next pass comes back to his review if it goes
   wrong.
3. **Apply.** One commit per section. Each string changes where it's written:
   the renderer, the main process (errors that reach the screen, the version
   summaries, the conflict lines written into the files), `@aleph/shared`,
   the phone's Swift files, `first-run.org`.
   - A sentence the code assembles from pieces (the delete dialogs' counts,
     the history bar's version lines, the view chip's tooltip) is rewritten
     as whole sentences per case where it can be. That also serves the
     translation item (73e07bc5, Phase 3): a translator needs whole sentences.
   - Tests that look for the old words change with them: about 760
     `toHaveText`, 185 `toContainText` and 25 `getByText` in `e2e/`, and unit
     tests. Grep each old string before changing it.
   - Typecheck, the touched tests, then `pnpm package` and a relaunch, per the
     project's rules. A phone string needs a phone build
     (`reference_phone_app_device` in memory).
4. **Mark.** The audit's rows for the section get a "Done" column with the
   commit, or the section a line naming it.

## Order

Highest stakes and first impressions first:

1. Workspace: welcome, opening, switching; and the first-run tips (a new
   person's first minutes). Applied 2026-11-22, with no review: the commit
   the audit's two tables name, which the next section's catch-up starts
   from.
2. Outline, rows and the editor (what a person reads most). Applied
   2026-11-22, with no review: the commit the audit's table names, which
   the next section's catch-up starts from.
3. Calendar, Library, Tags, Properties, Trash, History (the delete and empty
   dialogs: where a wrong word costs notes). Applied 2026-11-22, with no
   review: the commit the audit's table names, which the next section's
   catch-up starts from.
4. Search and the command palette.
5. Graph, Map, Trails, PDFs, web previews (the Map's strings take
   "location").
6. Settings. Applied 2026-11-25, with no review, ahead of sections 4 and
   5 at Miguel's word of the same day: the commit the audit's table names,
   which section 4's catch-up starts from.
7. The app frame.
8. AI apps and scripts (the local API's errors).
9. The phone.

## Found while auditing

Fix these in their section:

- Workspace errors on the Welcome screen and in the workspace menu are shown
  raw, with the bridge's prefix ("Error invoking remote method 'aleph:…':
  AppError: InvalidInput: …"). `useWorkspaceSwitcher` passes `e.message` on;
  `lib/error-words.ts` strips the prefix for Places and the Map. Read from the
  code. Nobody has seen it on screen yet.
- Two first-run tips are out of date: the Library, Tags and Properties
  shortcuts moved on 2026-11-18 (⌘5, ⌘6, ⌘7; commit 3b6b0e34), and the tip
  about files describes one file where the workspace has been a folder of
  `.org` files since EA12a.
- Several strings repeat word for word in different places ("Reading where
  you are…", "search or create a tag", "Pick a date", "This path couldn’t be
  kept: a stop of it is gone."). Change each set together, or share the
  string.

## After the copy: the label pass

A stage of its own once the ten sections ship, planned with Miguel:

- Labels (buttons, menu items, tabs, section and property names, palette
  entries) to the guide, in sentence case.
- The Location rename: Settings › Places to Settings › Locations, "Your
  places", "Add to my places" and "Search places" to their location forms; the
  #place tag Aleph makes first named #location in new workspaces, found by its
  role (CLAUDE.md, rule 12), with `places.test.ts` renaming it as it does
  today. The spec and the Places plan follow in the same commit.
- "Fields" in a tag's settings and "Add field" become "Properties" and "Add
  property".
- The three open words in the guide: clone, orphan, trail.
- “Delete for good” (a Trash entry's button, its menu and its dialog's
  button) becomes the glossary's “Delete permanently”, and “Empty trash”
  becomes “Empty Trash”; the dialog's title and body, which say “for good”
  to match the buttons since section 3, follow them.
- The Library's View… panel labels two rows “Show”: the All / Orphans
  choice and the properties each row shows (backlog 01a1fba0). Proposed with
  section 3: the Library's row reads “Nodes” (“Nodes · All, Orphans (3)”),
  and “Show” stays the panel's in every list.

## Open

- ~~Whether "Proposed" lives in the audit as a column, or in a file per
  section.~~ Decided 2026-11-20 (Miguel): a CSV per section, which he edits
  in Excel, Numbers or another app with a better round trip
  (`docs/copy-review/<nn>-<section>.csv`). The file is UTF-8 with a
  byte-order mark, every cell quoted, its columns: #, Where, Kind, Current,
  Proposed, Why, Decision (ok, edit, ?), Your wording, Your note. Before a
  section is applied, `node scripts/copy-review.cjs check <file>` reads it
  back, comma or semicolon, with or without the mark, and stops if any
  cell he didn't own differs from what was written (an app re-encoding the
  text, a locale changing the separator), showing each difference. The
  audit's rows get the Done column as before.
