# Datetime: times, ranges, natural-language dates and repeaters

From the decision round of 2026-10-08 and 09 (`TASKS.md`: Properties & tags,
"Date becomes Datetime"; Calendar & dates, "Natural-language date input" and
"Recurring tasks"). Three stages, in phase 1's queue in this order: DT1
Datetime, DT2 natural-language dates, DT3 Org's repeaters.

**Status: planned 2026-10-09, overnight, from your answers. DT1, DT2 and
DT3 shipped the same night** (As built under each).

## Your answers (2026-10-08)

- A time of day is a flag on Date, "with time" on the definition. A field
  gains it without changing type, and its values stay days until a time is
  added.
- A duration is one field holding a range, picked in one picker: a start,
  then an end. A range across midnight names both days.
- Every Date value is an active Org timestamp in the file:
  `:hora: <2026-10-08 Thu 14:00-15:30>`, and `<2026-10-01 Wed>` for a day.
  The values written as day links today are rewritten once, a one-way
  transition that loses nothing. Checked in Org 9.8.7: a drawer timestamp
  shows in Emacs's agenda at its hour, and Shift+↑ moves it.
- What it costs, accepted: a day's "Appears as" comes from the index
  matching dates, no longer a link in the file; every date field shows in
  the agenda; the loader reads timestamps and ranges across days.
- Natural-language dates in the @ menu ("@next friday" offers that day
  first, Enter links it) and in Date cells ("amanhã 15h"), in English and
  Portuguese, through chrono-node (MIT).
- A tick on a repeating task moves its date on, sets it back to TODO and
  records `:LAST_REPEAT:`, as Emacs does, without Emacs's log line. Setting
  a repeater from Aleph is a later step, unscheduled.

## DT1 — Datetime

### The value

A Date value is a day, a moment, or a range between two of them. The index
keeps it in one sortable string, `bpv.value`:

| Value | `bpv.value` | In the file |
|---|---|---|
| A day | `2026-10-01` | `<2026-10-01 Wed>` |
| A moment | `2026-10-08T14:00` | `<2026-10-08 Thu 14:00>` |
| A range in one day | `2026-10-08T14:00/2026-10-08T15:30` | `<2026-10-08 Thu 14:00-15:30>` |
| A range across days | `2026-10-08T22:00/2026-10-09T01:00` | `<2026-10-08 Thu 22:00>--<2026-10-09 Fri 01:00>` |
| Days | `2026-10-08/2026-10-10` | `<2026-10-08 Thu>--<2026-10-10 Sat>` |

The day value's string is the ISO date the index holds today, so stored
values need no change in the index. The value's row keeps a value block,
as every value does (a row always has a block to render), and the block
holds the Org timestamp. The writer writes a value block whose whole text
is one active timestamp, or a range of two, as that line, bare: the same
rule `ownLine` follows for a line holding pills. A text field holding a
timestamp round-trips the same way, as text.

Reading, the loader takes a timestamp line in a Date field as a date: the
value string from it, the block holding the line as written. A day's name
in the stamp may be in any language and is not checked. A repeater or a
warning in the stamp (`+1w`, `-2d`) stays in the block's text and is
carried over when the value is picked again; the value string leaves it
out. An inactive stamp (`[2026-10-08 Thu]`) and any other text stay text,
written back as they were.

### The transition

At load, a Date field's value that is a link to a calendar day,
`:hora: [[id:<day>][2026-10-01]]`, becomes the day value: the date from the
day's place in the calendar (the label is ISO in every file Aleph wrote,
and is the fallback). The save after the load writes `<2026-10-01 Wed>`. A
link to anything else, and an empty value (`[[id:X][]]`, a value not yet
picked), stays as it is. One way: a build from before DT1 reads the
timestamp as text.

In the live workspace this is 166 values of one field, `hora`, and one
empty one.

### Days and their values

- **Appears as.** A day's References lists every Date value the day falls
  in: a moment on that day, a range covering it (a range of three days
  lists on each, as Emacs's agenda shows it). Matched in the index by the
  day's date, worked out from its place under Calendar.
- **The graph** draws the same edge from the value's holder to each day
  that exists, matched the same way.
- **The pill** opens the value's first day, made if it doesn't exist yet,
  as navigating to a date does.
- A day node made only for a date value, by a pick before DT1, has nothing
  in it after the transition and is not written, as an empty day isn't.

### The flag

Gone on 2026-10-11 (the fourth look, at the end). As DT1 built it:
`:WITH_TIME: true` on the definition's drawer, written only when set, a
reserved key, and a "Time" row in Settings › the field, "Day only" or
"With time". The third look left it one job, whether a day's click closes
the picker at once, and the fourth took that job away. The key is no
longer read or written; no file of Miguel's carried it, so nothing
transitions.

### The picker

The month grid stays. Under it, for a Date value (the Outliner's jump to a
day keeps the bare grid):

- **Start**: the picked day, and a time field beside it (`14:00`, `14`,
  `1430`, `2pm`, `14h30`).
- **End**: "+ End" makes the value a range; the end gets its own day and
  time. A click on the grid sets whichever of the two is active. An end
  before the start swaps them. × on the end drops it.
- The picker holds a draft (since the fourth look, 2026-10-11; before it, a
  day-only field's click picked and closed at once). A day's click puts the
  caret in that end's time field. Done, Enter anywhere, and a press outside
  write the draft as one undo step. Escape closes without writing.
- The cell's label names both days when a range crosses midnight:
  "Thursday, 8 October, 22:00 – Friday, 9 October, 01:00"; in one day,
  "Thursday, 8 October, 14:00–15:30".

A pick is one undo step (today's pick records none).

### Search

The Date criterion compares a value's days: "is" matches a value the day
falls in; "before" one that starts before it; "after" one that ends after
it. Today a date clause compares the day block's text (`"24"`) with the
clause's date. The value string fixes it.

### Tests

- `packages/shared`: the value string, the Org form both ways (every row of
  the table, a range across days, a repeater kept, a localised day name,
  bad input), the labels.
- `org-sync/datetime.test.ts`: a link-form file loads as days and saves as
  timestamps; a timestamp file round-trips unchanged; a text field with a
  timestamp stays text; the `:TIME:` flag round-trips; an empty value stays
  a link; a day's References list a value whose range covers it; the search
  criterion. The kept-index test with a Date value.
- e2e: `date-value-link.spec.ts` rewritten for the new form; a pick with a
  time and an end, the file line, the label.

### DT1 as built (2026-10-09)

As planned, with these specifics:

- `packages/shared/src/date-value.ts` holds the value string, the Org form
  both ways, the labels and a typed time (`14`, `1430`, `15h30`, `2pm`).
- The load pass is `org-sync/date-stamps.ts`, step 14a, after the empty
  labels are filled. A day's date comes from Calendar › year › month › day
  (`calendarDayDates`, `calendarDayDate` in `services/calendar-blocks.ts`).
- The writer's `ownLine` writes a value block whose text is one stamp,
  bare, by its text alone: a definition retyped later needs no rewrite of
  its holders. A rebuild gives such a block a new id, as it gives a line
  holding pills one; `kept-index.test.ts` reads both as "a stamp".
- `setDatePropertyValue` (`services/date-values.ts`) writes the stamp into
  the value's own block, or a new one when the value still pointed at a
  node of its own. One undo step, `setDateValue`.
- The picker is `DateValuePicker`, a footer on `CalendarDatePicker`, which
  gained a marked range (`is-in-range`, the accent wash). Its rows are a
  grid, so the two times line up. The value row's bullet, double-pressed,
  opens the first day, as hoisting a row does; a single press does nothing,
  as before.
- References and the graph match a day by date (`DATE_COVERS_DAY_SQL`,
  `dateValueDayList`).
- Tests: `date-value.test.ts` (shared), `org-sync/datetime.test.ts`, a case
  in `kept-index.test.ts`, `e2e/date-value-link.spec.ts` rewritten.

## DT2 — Natural-language dates

chrono-node parses English and Portuguese (`chrono.en`, `chrono.pt`). Two
places:

- **The @ menu.** A query that parses as a date ("next friday", "amanhã",
  "25 dez") puts that day first, labelled as a date mention is; Enter links
  it, made if it doesn't exist. Other matches follow.
- **Date cells.** The picker gets a text field at its top: typing "amanhã
  15h" previews the value under it, and Enter writes it. A time in the text
  on a field without time still writes it (the value keeps its time, as a
  flag turned off does). A range ("sexta 14h-15h30") fills the end.

The week starts on Monday for "next week", and "next friday" is the coming
Friday, as both languages say it.

### DT2 as built (2026-10-09)

- `src/lib/natural-dates.ts`: chrono-node 2.10 (MIT), `en.GB` (3/11 is 3
  November) and `pt.casual`, each with parsers chrono lacks: an hour as
  `15h` or `15h30`, a span (`14h-15h30`) and an "às"; and in Portuguese
  "depois de amanhã" (chrono read it as tomorrow), "próxima sexta" and
  "sexta que vem" (the coming one, never today), "daqui a 3 dias", "em 2
  semanas", "semana que vem". The text must be one date and nothing else; a
  bare number is no date.
- The @ menu's rows (`lib/mention-rows.ts`) put the day first; a day the
  search found moves there, and one that doesn't exist yet is a row with no
  result, its day made by `getOrCreateDate` when picked
  (`useMentionTagPopups`' `pickMention`). A time in the query is left out:
  a mention links a day.
- The picker's field sits above the month, takes the focus when the picker
  opens, shows what it reads (or "No date in that") under it, sets the draft
  as it reads, and Enter writes it.
- Tests: `src/lib/natural-dates.test.ts`, `e2e/natural-dates.spec.ts`.

## DT3 — Org's repeaters

A task's planning line (`SCHEDULED:`, `DEADLINE:`) is kept in the index as
written (`blocks.planning`). A tick that marks a task done reads it: a stamp
with a repeater (`+1w`, `++1w`, `.+1w`) is moved on, as Emacs moves it, and
the task goes back to TODO, with no `CLOSED:`:

- `+N`: N units on from the stamp's date, once.
- `++N`: N units at a time until the date is in the future.
- `.+N`: N units on from today.

Units: `h`, `d`, `w`, `m`, `y`. A stamp's time and its end move with it.
The drawer gains `:LAST_REPEAT: [2026-10-09 Fri 14:32]`, the time of the
tick, and Emacs's log line is not written. A task with several stamps moves
each one with a repeater. Undo puts the planning line, the state and the
drawer back as one step.

### DT3 as built (2026-10-09)

Checked against Emacs first: Org 9.8.7 in batch, `org-todo 'done` on five
repeating tasks. Emacs moves every repeating stamp in the entry, the
planning line, a drawer value (`:hora: <… +1w>`) and a stamp in the body
alike, so this plan's first draft (planning lines only) was wrong, and
Aleph moves all three: the planning line, the task's Date values (and a
text value holding only a stamp), and its note. A stamp in the heading's
own text is left alone.

- `repeatOrgDates` (`packages/shared/src/date-value.ts`) moves each active
  stamp that carries a repeater; its tests are Emacs's answers: `+1w` from 2
  October is 9 October, `++1w` from 1 September is 13 October, `.+3d` is
  three days from today and keeps 08:00-09:00, `+1m` from 31 January is 3
  March (Emacs's month arithmetic, which rolls over), `++2h` from 00:30 at
  01:14 is 02:30. A range keeps its length; Emacs moves only a range's
  first stamp, which would break it.
- `repeatTask` (`services/task-repeat.ts`) runs inside `setTaskState` for a
  tick from to do to done; with no repeating stamp the tick is an ordinary
  one. `:LAST_REPEAT:` is a reserved key now, `blocks.last_repeat` (V40),
  written last in the drawer as Emacs appends it; a file with one used to
  load it as an ad-hoc field.
- Undo is one step: the tick's command carries a receipt, `undoRepeat`
  puts back the planning line, the note, the values and the time.
- The date a repeat moves to shows nowhere unless it is a Date value: the
  planning line is kept and nothing shows it. The row takes the undo mark (D44) so
  the box that stays empty reads as a tick.
- Tests: `date-value.test.ts`, `org-sync/task-repeat.test.ts` (Emacs's
  output, line for line), `e2e/task-repeat.spec.ts`.

## DT4 — Setting a repeat in Aleph

From `TASKS.md` (Calendar & dates, DT3's entry: "there's no point in
serving emacs users better than Aleph's"), with your answers of
2026-10-09: (4) only where a tick can happen, a task's Date values;
(1) both a "+ Repeat" row in the picker and words in "Type a date";
(2) every N unit, Org's `+` sense alone, a `++` or `.+` written in Emacs
kept as read and shown as it is; (3) a repeat icon beside the pill, the
words in its tooltip, the pill the date alone.

**Status: ✅ shipped 2026-10-14** (your go-ahead of 2026-10-13: build as planned, both choices as written). As built, below.

### What the code does today

- A Date value is two things: its value string in `bpv.value` (the days
  and times, no cookies), and its own value block holding the Org stamp
  the file keeps, cookies included (`<2026-10-15 Thu 09:00 +1w>`).
  `setDatePropertyValue` (`services/date-values.ts`) carries the old
  stamp's cookies onto a new pick, so a repeater written in Emacs survives
  the picker; nothing in Aleph sets one or shows one.
- A tick on a task moves every repeating stamp in its entry, its Date
  values included (DT3, `repeatTask`, `repeatOrgDates`), and the value's
  label follows since the value string is rewritten with the stamp.
- A row is a task where its tree row allows it (`taskable` in
  `OutlineItem`: `decoration.task`, a plain kind, no tag) and it has a
  checkbox or a tag with a task setting (T9; the main process's
  `canBeTask` in `services/tag-tasks.ts` is that rule).

### The design

1. **Where it is offered.** The picker's footer gains "+ Repeat" under
   Start and End, in "+ End"'s dress, on a task's Date value alone. The
   value's row learns it from its holder: `BlockPropertiesSection` knows
   the holder (`blockId`) and asks once whether it can be a task
   (`canBeTask`, over a small IPC, `can_be_task`), handing `repeatable`
   down through `PropertyField`, `PropertyValueOutlineItem` and
   `DatePropertyValue` as `withTime` travels today. A search node's
   results and a trail's rows show the same picker, through the same
   props. A value whose holder stops being a task keeps its repeater
   (the file keeps it; a tick can't happen until it is one again) and
   keeps showing it, so nothing is lost.
2. **The row.** "+ Repeat" becomes a row: the label "Repeat" in the
   label's dress, then "every", a number (1 to 99, a `.input`, 44px) and a
   `Select` of day, week, month and year, and the end's ✕ to drop it.
   The draft gains `repeat: Repeater | null` (the shared type, exported
   from `date-value.ts` with `repeaterOf`), read as the picker opens
   from the value block's stamp (`parseOrgDate(content).cookies`). A
   `++` or `.+` repeater read from the file shows in the row as its Org
   form (`++1w`, in the day's dress, tooltip "Set in Emacs: every week,
   catching up") with the ✕ alone; dropping it and adding one again
   writes `+`. Hours (`h`) are not offered: a task every N hours is a
   timer, and one read from the file shows as its Org form too.
3. **The write.** `set_date_property_value` gains `repeat` (`'+2w'`,
   `''` to drop, left out to keep); `setDatePropertyValue` rewrites the
   stamp's cookies with that repeater in place of the old one, a warning
   delay (`-2d`) kept. The value string stays as it is, so search,
   sorting and the label don't change. One undo step: the recorded
   command carries the old value string and the old repeater, and undo
   puts both back (`before` becomes `{ value, repeat }`).
4. **The words.** "Type a date" reads a repeat in the phrase, in English
   and Portuguese: "every day / week / month / year", "every 2 weeks",
   "todos os dias / todas as semanas / todos os meses / anos", "de 2 em
   2 semanas", "a cada 3 dias". `parseNaturalRepeat` (new, beside
   `parseNaturalDate` in `lib/natural-dates.ts`) takes the phrase out
   and returns `{ rest, repeat }`; the date is read from the rest, today
   when nothing is left ("every week" alone is a weekly task from
   today). The guess line under the field says "Thursday, 15 October ·
   every 2 weeks". Where no repeat is offered (not a task), the words
   are read, the date kept, and the guess says "every 2 weeks needs a
   task", so the phrase isn't lost in silence; nothing is written for
   it.
5. **In the cell.** After the pill, Fluent's `arrow_repeat_all` (16,
   regular, added to `icons.manifest.json`, `pnpm icons`) in
   `--ink-faint`, `--ink` on hover, with the words in its tooltip:
   "Every week (+1w)", "Every 2 weeks (+2w)", "Every week, catching up
   (++1w)", "Every week from completion (.+1w)". A click on it opens the
   picker on the Repeat row, as the pill's trigger opens it. The pill
   stays the date alone. Design-system entry D76: the row and the icon.
6. **A tick** is DT3's: the stamp moves, the repeater stays, the icon
   stays. Nothing new in the file: the stamp is the one Emacs writes.

### Not in DT4

- A repeat on a planning line (`SCHEDULED:`, `DEADLINE:`): the picker
  edits values, and planning lines have no picker in Aleph yet, a stage
  of its own. Typed in Emacs still, and honoured on a tick (DT3).
- The `++` and `.+` senses set from Aleph, and hours.

### Tests

- `date-value.test.ts`: cookies with the repeater set, replaced and
  dropped, a warning kept; the Org form read back.
- `natural-dates.test.ts`: the phrases in both languages, with and
  without a date, and the rest read as before.
- `date-values.test.ts` (main): the write keeps the value string and
  rewrites the stamp; the undo receipt.
- `e2e/repeat-picker.spec.ts`: a task's Date value gets "+ Repeat",
  every 2 weeks, the file shows `+2w` and the icon its tooltip; a tick
  moves the date on (DT3) and the icon stays; undo; a value on a
  non-task shows no "+ Repeat"; "every week" typed fills the row; a
  `++1w` from the file shows as it is and survives a new pick.

Effort, Claude-Code-paced: one session.

### DT4 as built (2026-10-14)

As designed, with four differences:

- **Where a tick can happen** is asked of `can_tick` (`canTick`,
  `services/tag-tasks.ts`): a block with a place (`canBeTask`, which is
  that rule alone and would have offered a repeat on every row) that has its
  checkbox, or a tag that makes it a task. `useCanTick` asks it once per
  Properties section and again when the block or its tags change, so a
  checkbox given to the row offers "+ Repeat" at once.
- **The repeater reaches the cell on the value**: `PropertyValue.repeat`
  (`+1w`), read off the value block's stamp by `getBlockProperties`, so
  the icon needs no fetch of its own.
- **The icon** takes the calendar trigger's dress beside it (`.date-property-trigger`,
  the accent on hover) in place of ink on hover, so the two icons beside
  the pill read as a pair. It follows the calendar icon, which stays
  attached to the pill (the fifth look).
- **The design-system entry** is D91; D76 went to another entry since.

A pick that changes only the repeater writes it, the value string kept;
the undo step carries the repeater both ways (`setDateValue`'s `repeat`).
`date-value.test.ts`, `natural-dates.test.ts`, `org-sync/datetime.test.ts`
(the write, each save equal to a full render, `canTick`),
`e2e/repeat-picker.spec.ts`.

## Review fixes (2026-10-09)

- DT2, a month written first: "october 12 13:00" found no date, and
  "october 12" read as 1 October (chrono's `en.GB`, which reads the day
  first as Portugal writes it, leaves its month-first parser out and takes
  the 12 for a year). chrono's own English reads last now, after the
  day-first readings, and a result with a year and no day is no date. A
  typed time counts in a day-only field too, as DT1 built it: the flag
  decides what the picker offers, and a value keeps the time it has.

- An empty Date field showed a bare "+" row until a click made its value,
  and only then the trigger's "Pick a date". The field's add-row now reads
  "Pick a date" from the start (the definition's note still wins when it
  has one), and the click that makes the value opens the picker on it
  (`openPickerOnMount` down to `DatePropertyValue`), so one click does
  what the words say.

- Your third look (2026-10-09), the time field: "+ Time" (your second
  look) is gone; the time field sits beside Start and End always, empty
  for a day with no time, and the definition's flag keeps one job, whether
  a day's click closes the picker at once. The field is masked as it is
  typed (`maskTimeOfDay`, shared): digits, the colon placed as the hour
  completes (`13` → `13:`, typed forward only, so a backspace takes it
  away; `1330` → `13:30`, `930` → `9:30`), `h` and `.` read as the colon,
  am/pm kept, anything else dropped. On leaving it, `readTypedTime` takes
  `13:` as 13:00 and `13:3` as 13:30, then reads as before (`2pm`,
  `14h30`); what it can't read goes back to the time the value had. The
  native `<input type="time">` was the other reading of "a proper time
  input": left aside for its own look and the locale's format, which the
  picker's dress and the file's `HH:MM` don't share. `date-value.test.ts`
  holds the mask both ways; `e2e/date-value-link.spec.ts` types it.

## The fourth look (2026-10-11)

Miguel: "in datetime value fields, once I open the date picker and click a
day, it immediately commits, thus not giving the user a chance to see the
Time input field... it forces the user to open the picker twice in order to
add a time. Maybe we need to add a button that commits the user's choice."

The day-only path, the default. Since the third look the time field sat
beside Start on every field, and the flag's one job left was closing the
picker on a day's click, so the field offered a time and the click took
the picker away before it showed. The picker is a form on every field now:

- A day's click sets the active end, keeps the picker open, and puts the
  caret in that end's time field, its text selected, so a time is the next
  thing typed; "+ End" does the same for the end. Enter in a field writes.
- A Done button, `.btn--primary`, at the right of a last row, "+ End" at
  its left while there is no end. A press outside writes as before, and so
  does Enter with the focus on nothing, heard on the document as Escape is,
  before the page's own key handlers. Escape discards. One undo step.
- The "with time" setting went with its last job: the Time row in
  Settings, `withTime` on the shared definition and its patch,
  `propertyWithTime` on a value row, `:WITH_TIME:` in the parser, the
  serializer and the reserved keys, and V46 drops V39's column. Miguel's
  file never carried the key, so the code keeps no transition.
- Live writes (each click written at once, the cell behind updating, no
  commit) were weighed and left: they cost the one undo step and Escape
  discarding, and make every click a write to the file.

Tests: `e2e/date-value-link.spec.ts` holds the click, the caret, Enter and
Done; `datetime.test.ts` lost the flag's case.

## The fifth look (2026-10-11)

Miguel: "clicking an empty area of a datetime field that already contains a
date should place a cursor there, allowing the user to backspace-delete that
value. currently, the only way to empty the field is by right-clicking and
choosing Delete Block", then "or maybe datetime values should be pills...
just like what happens with regular nodes. users would still be able to
click the diamond."

The cell had no focusable element: a link, a trigger, and the row's hidden
editor, so no caret could land and no key reached it. Weighed: a link with a
drawn caret after it (a third caret model beside text's and the pill's), and
the pill widget, which has the caret slots, the selection and the removal
already. Chosen: the pill, which takes back decision 6 of
`clones-pills-links.md` for value cells. A row that is one node is a pill; a
node mentioned in text is a link; a cell that is one date is a pill, and a
date in a row's text stays a link.

Your answers, 2026-10-11: (1) value cells only, a stamp typed into text stays
text, for now; (2) a press on the pill selects it, so it can be selected and
removed, and the calendar icon opens the picker; (3) typing beside the pill
does nothing.

As built:

- `DatePropertyValue` draws `PillWidget` for a value with text, labelled
  with `dateValueLabel` (text that isn't a date shows as written). Typing is
  inert: the widget takes a handler that does nothing, since a widget with
  none has no caret slots.
- The widget gained an `after` slot (`.pill-widget-after`), a control
  inside it after the pill that keeps its own press: the calendar trigger.
  The widget fills the row, so a press anywhere right of the date places
  the caret after the pill.
- Backspace from the caret selects the pill and a second removes the value
  through the row's own removal (`removeValue`): the caret goes to the
  value before it, else after, else the field's + row. One undo step.
- Enter on the pill, from either side, or a double press, opens the picker;
  closed with nothing else focused, it hands the caret back to the pill.
  Shift+Enter rings the bell (a Date value keeps no children);
  Cmd+Shift+↑/↓ move it among the field's values; ← from its left and
  Shift+Tab go to the field's name.
- The row's bullet is the diamond, through a decoration (`cloneGlyph`),
  for a value that reads as a date; a double press on it opens the day, as
  before.
- The outline's marquee leaves a press on any pill widget to the widget.
  Only rows in pill mode had that, so the date pill never took focus.
- An empty value keeps the trigger alone with "Pick a date".

Tests: `e2e/date-value-link.spec.ts` (the diamond, a press selects, the
caret beside the date, inert typing, Enter and Escape, two Backspaces and
the undo), the label checks moved to the pill in `natural-dates` and
`undo-only-row`.

Your look, the same night: the calendar icon stays out of the pill, attached
to it with no room between, so the caret can't land there. The caret slot
right of the pill now follows the control (`PillWidget`'s `after`), and the
icon sits flush against the pill's edge.

## The clause's picker (2026-10-12)

Your look: a search clause's date opened the calendar's month grid alone,
where a Date value opens this plan's picker; and the "today" pill beside it
was one more control for a day the grid preselects. Your go-ahead, the same
day, on the proposal below.

- A clause's date opens `DateValuePicker` in a clause's mode: one point
  (`single`, no "+ End", the row labelled "Date"), the time beside the day
  where the clause compares with a moment (`withTime`), and the live
  values it can take (`live`) as buttons beside Done: Today and Now on a
  Date field's clause, Today on Created, Edited and Done with "on", none
  with before and after. The bare words typed ("today", "hoje", "now",
  "agora") give the live value too, the guess line saying so ("Today,
  whichever day it is"); anything else typed reads as before, to a fixed
  date. A day picked on the grid stays put. The quick picks beside the chip
  are gone.
- A clause's `raw` is a Date value's point, `YYYY-MM-DD` or
  `YYYY-MM-DDTHH:MM`, and a time clause's `date` the same. "On" keeps the
  day alone: switching to it drops a time.
- The queries compare moments as text. A Date value's start moment is its
  first point's time, or its day's `T00:00`; its end its last point's time,
  or `T24:00`, which sorts after every time of the day
  (`DATE_START_MOMENT_SQL`, `DATE_END_MOMENT_SQL`). Against a moment, "is"
  matches a value that covers it, "<" one that starts before it, ">" one
  that ends after it; Now is the search's moment, where it was read as
  today's date. Created, Edited and Done compare their timestamps with the
  moment, to the minute; "on" stays the whole day.

Tests: `datetime.test.ts` (a value against a moment; Now as a moment),
`search-criteria.test.ts` (before and after a moment), and
`e2e/search-clause-dates.spec.ts` (the time written, Now, "hoje", a day
picked; "on" drops the time and offers no time field, Today alone).

