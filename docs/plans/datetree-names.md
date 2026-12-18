# Datetree names for the calendar

The last of the Emacs decisions in `docs/plans/emacs-org-file.md` (TASKS.md,
Org file & data integrity). Your answers: 2026-10-08, datetree names for the
calendar, with Aleph's own labels on screen; 2026-10-13, plan it and convert,
the app reading only the new names, and a one-off script for `evalspace.org`,
dry-run on a copy with the counts compared before the live file is touched.

**Status: built 2026-10-14**, and the live files converted the same day:
`evalspace.org` (11 months, 224 days) and `aleph-onboarding-2.org` (1 and 1),
backed up first; the new build rebuilt its index from `evalspace.org` and saved
it unchanged.

## What changes in the file

```org
** Calendar                       ** Calendar
*** 2026                          *** 2026
**** September            →       **** 2026-09 September
***** 24                  →       ***** 2026-09-24 Thursday
```

The year heading stays as it is: Org's datetree names a year by its number.
In `evalspace.org` that is 235 headings (11 months, 224 days); in
`aleph-onboarding-2.org`, 2 (one month, one day); `Aleph-Notes.org` has no
calendar days. No other line changes.

## Checked in Org 9.8.7

`org-datetree-find-date-create` under `Calendar` (what `org-capture`'s
`file+olp+datetree` target runs), in batch Emacs on a sample in the new form:
it lands on an existing day without adding a heading, puts a new day in date
order among its siblings, and makes a new month when the date needs one.

Org finds a month by `YYYY-MM` and a word, and a day by `YYYY-MM-DD` and a
word, comparing the date part alone (`org-datetree.el`). It writes the word in
Emacs's locale (`%B`, `%A`). Your Emacs writes English: `2026-09 September`,
`Thursday`.

## The design

1. **The heading's text is the block's content.** A month's content is
   `2026-09 September`, a day's `2026-09-24 Thursday`. The serializer and
   P2's writer stay as they are, and a calendar row's own text says its date.
   Considered and dropped: keeping `September` and `24` in the index and
   translating at load and save. The index's text would then differ from the
   file's for these rows alone, and the writer would need each day's month
   and year to render its one heading.
2. **Read by the date, as Org does.** One reader in `@aleph/shared`
   (`calendar-names.ts`): a month is `YYYY-MM`, a space and one word; a day is
   `YYYY-MM-DD`, a space and one word, and a real date. The word is not
   checked, so `2026-09 setembro`, which a Portuguese Emacs writes, reads as
   September, and a day typed with the wrong weekday reads by its date.
   Where a row sits (one, two or three levels under Calendar) says it is a
   year, a month or a day; its own text says which date. A day no longer
   needs the month and year above it to know its date.
3. **Aleph writes English names**, the language of its labels. A heading
   Emacs wrote in another language keeps its word: Aleph never renames it.
4. **Aleph's labels on screen, unchanged.** A year reads "2026", a month
   "September" (its page title "September 2026"), a day "Thursday,
   24 September". They come from the date, so `setembro` shows as September.
5. **Finding a day by its date.** Opening a date (Today, the date picker, a
   date link, the @ menu's date row) finds the sibling whose text reads as
   that date, where it matched the exact text before. A day Emacs made in
   another language, or with a wrong weekday, is found, never doubled.
6. **Date order** (`calendarOrder`, change 6 of the Emacs plan) sorts by the
   date in the text.

## What goes

- The calendar context the outline threads from row to row (`CalendarMeta`,
  `childCalendarMeta`, `calendarContext`, `useCalendarContext`,
  `dayContextFromAncestors`): a day's label comes from its own text once its
  role (`getBlockRole`) says it is a calendar day.
- `MONTH_NAMES.indexOf(content)` and the `/^\d+$/` day reads, in their
  places: `calendar-blocks.ts`, `blocks.ts` (today, a date, the calendar
  tree, a month's day counts), `load.ts` (a row's date for a missing
  `:CREATED:`), `clone-repairs.ts`, `first-run.ts` and `first-run.org`, and in
  the renderer `lib/calendar.ts`, `useBlockDecoration`, `OutlineItem`,
  `Outliner` (the title, a day page's date), `useViewTitle`, `BreadcrumbBar`
  and `mention-rows.ts`.

## Converting the files

A one-off script in the scratchpad, never shipped. It renames the month and
day headings under `** Calendar` and touches nothing else: the line count,
every `:ID:`, every drawer and every row under a day stay as they are.

1. **Dry run on a copy** of each file: the renames by level, a diff that
   touches only those lines, then the copy opened by the new build in a
   hidden window, its calendar's dates (`listCalendarDays`) compared with the
   dates the script computed, one by one.
2. **The live file**, with your go-ahead: quit Aleph, back up `evalspace.org`,
   convert, open the new build. It asks about the edit made outside it:
   Load the File. History records the change as one version.

## Decide first

1. The @ menu, the node picker and a value's suggestions match a block by its
   text, and so far list calendar rows too ("@24" offers every 24th,
   "@sept" the month). With the new names, "@mon" also lists Mondays, about
   20 of them interleaved by when each was last edited. The @ menu's date
   row already offers the coming Monday first.
   **Your answer, 2026-10-14:** leave the calendar's years, months and days
   out of those matches, as search nodes do since 2026-09-25. A date comes in
   through the date row, which finds the existing day.
   **Your look, 2026-10-15:** "@mon" and "@12" still listed
   `<2026-09-21 Mon>` rows: a Date field's value is a block with no place
   of its own (171 in `evalspace.org`), matched by its weekday and digits, as
   before this stage. Your answer: leave the Date and Number fields' values
   out too; a Text field's value stays findable.
   **Your look, 2026-10-15, again:** "@13" listed three "13"s, a Text
   field `idade` on three people, with nothing to tell them apart. Your
   answer: paths. A field's value with no place of its own carries
   `heldIn` (its node's path, the node, the field's name), and the pickers
   draw it as its path: "13 · Ximena › idade".

## Tests

- `calendar-names.test.ts`: the names written; reading a month and a day,
  another language's word, a wrong weekday, an impossible date, a bare
  number.
- `calendar-order.test.ts`, `calendar-today.test.ts`, `date-links.test.ts`
  and the other main-process tests whose files hold a calendar, in the new
  form; a load test of a calendar Org's datetree wrote in Portuguese
  (`2026-09 setembro`, `2026-09-24 quinta`), with each day's date right.
- e2e: the fixtures in the new form (`natural-dates`, `day-year`,
  `date-value-link`, `undo-only-row`); opening Today writes
  `***** 2026-10-14 Wednesday` and the title reads "Today, Wednesday,
  14 October".
- Org: batch Emacs on the converted copy of `evalspace.org` files a date that
  has a day into that day, adding no heading.

## As built

- **The reader** is `@aleph/shared`'s `calendar-names.ts`: `monthHeading`,
  `dayHeading`, `readYearHeading`, `readMonthHeading`, `readDayHeading` and
  `calendarLabel`. A date that is none (`2026-02-30`, month 13) is a typed
  error where the main process makes a day.
- **Labels from the heading everywhere a day was named from its month and
  year**: the outline's rows, the page title, the breadcrumbs (the open rows'
  crumbs included), a tab's name, the sidebar's pins, the graph's nodes, the
  meaning index's paths, a copied day's link, the day clones the load turns
  into links. `CalendarMeta` and the `calendarMeta` prop are gone from
  `OutlineItem` and its 15 callers.
- **Gone with it**: `getCalendarTree` (its channel, the data service's method
  and the `CalendarYear`/`CalendarMonth` types), which nothing called; and the
  @ menu's move of a found day to the top, which can't happen once the
  calendar is out of its matches.
- **The calendar's ids for both searches** are one subquery,
  `CALENDAR_BLOCK_IDS_SQL` in `calendar-blocks.ts`. Since P5 a kept
  search's re-test of a few rows asks each row's own places
  (`calendarBlockSql`) instead of building that list.
- **Dry run, 2026-10-14**, on copies: `evalspace.org` 11 months and 224 days
  renamed (235 of 21,187 lines, every `:ID:` the same);
  `aleph-onboarding-2.org` 1 and 1; `Aleph-Notes.org` none. The new build,
  hidden, read all 224 days of the converted `evalspace.org` with the dates the
  script computed, opened today as the one new (empty) day, and wrote
  nothing. Org's datetree, on the converted copy, filed 13 October into its
  day with no heading added, and put a new 14 October between the 13th and
  the 15th. The onboarding copy is rewritten on open, for its old `Schema`
  heading over Tags and Properties, which has nothing to do with the
  calendar.

## Out of scope

A capture template in your Emacs config. The config opens the workspace
read-only (`~/.emacs.d/init.el`), and a capture made while Aleph runs goes
through the outside-edit question. Its own item, if you want to capture
from Emacs.
