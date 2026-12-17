# A Date field shows its day, its time or both

Backlog #1668, from the Inbox of 2026-12-17: separate types for time and date, or
one type with a choice of which part a field shows. Your answer: "i'd be ok with
both. you decide this one."

**Status: parts 1, 2 and 4 built 2026-12-17. Part 3 (the phone) is #1674.**

## Decided (Claude's, 2026-12-17)

One Date type. Each Date field has a **Show** setting with three choices: Day,
Time, Day and time. The default is Day and time, so no existing field changes.

Why one type. A Date value already holds the day and the optional time in one
Org stamp (`<2026-10-08 Thu 14:00>`; `docs/plans/datetime.md`, DT1). A second
Time type would store the same value a second way, with a second picker and a
second filter, sort and formula behaviour for one stamp. The choice is what the
field's reader sees, so it lives on the field, beside the other field settings.

**The setting changes what shows and what the picker offers. It never changes a
stored value.** Switching a field from Day and time to Day hides the times and
keeps them; switching back shows them again. Nothing is lost by changing it.

| Show | The cell reads | The picker offers | A value picked there |
| --- | --- | --- | --- |
| Day and time | "Thursday, 8 October, 14:00–15:30" (today's label) | day and time, as today | as today |
| Day | "Thursday, 8 October" | the day only; no time row | a day, no time |
| Time | "14:00–15:30" | the time only; no calendar | today's day plus the time |

Edges, decided:

- **A Time field's day is today.** A value needs a day in its stamp. A time
  picked in a Time field takes the day it is picked on. The day stays in the
  file and in the index, and `@` links and the Calendar's References list the
  value under that day as for any Date. A tick on a repeating task moves the
  stamp's day on as today.
- **A range across midnight in a Time field** reads "22:00 – 01:00". The cell
  leaves out the days, as the setting says; opening the picker shows them.
- **A Day field holding a value with a time** shows the day and keeps the time
  (see above). Its picker opens on the day and offers no time row; Done keeps the
  time already there.
- **A bare time with no day** (a recurring alarm with no date) stays out of scope
  until asked.
- **The value's own page** reads "Thursday, 8 October" wherever the block is
  named (`dateBlockLabel`): a Date value is one node that other fields and links
  may share, so a field's display never renames the node.
- **A search's Date clause, sort and group** compare the stored value, as today.
  A Time field sorts by its stamp (day, then time). If that surprises in use, a
  later item can add a time-only comparison.
- **A formula reading a Date field** gets the stored value, as today.

## Where it lives (the setting's path, as `:FROM_PARENT:` took it)

Pattern: `docs/plans/field-from-parent.md`. A new key on the field definition,
`:DATE_SHOW:`, written only when it is not the default.

1. **`packages/shared`**: `DateShow = 'day' | 'time' | 'both'` and `dateShow` on
   `PropertyDefinition` and its patch (`types/block.ts`); a pure
   `dateValueLabel(v, show)` beside today's, so every surface labels through one
   function (`date-value.ts`).
2. **`packages/org`**: parse and serialize `:DATE_SHOW:` (`parse.ts`,
   `serialize.ts`, `types.ts`, `drawer-keys.test.ts`, `drawer-key-names.test.ts`).
   Plain Emacs reads the key as an ordinary drawer property (file rule 4).
3. **Main process**: migration v58 adds `property_definitions.date_show`
   (forward-only, after v57); `property-definitions.ts` reads, patches and
   writes it; `serialize-data.ts` carries it to the file; `LOAD_VERSION` 43
   so a load of old files rebuilds the column.
4. **Renderer**: a "Show" row in the field's settings, a segmented choice of
   three, only for a Date field (`PropertySettingsRows.tsx`, `shownSettings`);
   `PropertyField.tsx` and `DatePropertyValue.tsx` label through
   `dateValueLabel(v, show)`; `DateValuePicker.tsx` takes `show` and hides the
   time row or the calendar; `RowDetails.tsx` and `field-value-items.ts` (a
   value's filter chips) follow the field's setting where a field is known.
5. **The phone** (`packages/mobile`): moved to #1674. The phone draws a Date
   value as the text the Mac wrote, with no label at all, so the label comes
   first and the setting rides with it: `dateShow` in the snapshot's `fields`,
   its validator, and the Swift label. (Found while building part 2: this plan
   had assumed a phone label that did not exist.)
6. **Rename-proof** (rule 12): the setting is a property of the definition, found
   by its id, so it needs no role.

## Scenario in your data

A Meetings tag has a Date field "When". Today every value reads "Thursday, 8
October, 14:00". You set When to **Day**: the same values read "Thursday, 8
October". A second field, "Doors open", set to **Time**, reads "19:30" and
sorts by its stamp. You switch "When" back to Day and time: the times return.

## UI states and motion (`docs/design-system.md`)

- The Show row is the existing `SettingRow` with `choices`: the same states
  (rest, hover, focus, open) and the same motion as "Suggest saved" and "Fill
  from the parent". No new primitive.
- A cell's label changes with no animation when the setting changes. The pill's
  width follows its text, as it does today when a value gains a time.
- The picker in Day mode opens without the time row and in Time mode without the
  calendar. Neither row animates in; the picker is built once for its mode.

## Tests

- Shared unit: `dateValueLabel` for each show on a day, a moment, a same-day
  range and a cross-midnight range.
- Org round trip: `:DATE_SHOW:` written only when set, read back, absent for the
  default; the old file with no key reads as Day and time.
- Migration v58 and a load-version rebuild: a setting survives a reload of the
  files and Rebuild Index.
- E2E `date-display.spec.ts`: set a field to Day, the cell drops the time and the
  picker has no time row; set Time, the cell reads only the time and picking one
  stores today's day; set back, the times return. Geometry checks as the
  alignment rule asks (the pill's label centre against its row).
- Phone: a unit test on the Swift label for the three choices; the snapshot
  validator accepts and rejects `dateShow`.

## What it costs, and the order

Four parts, one session each at Claude Code's pace:

1. Shared label, org key, migration, definitions service, with their unit tests.
2. The settings row, the cell and the picker, with the e2e spec.
3. The phone's snapshot field and label: #1674.
4. The spec (`docs/spec.md`, field types), `docs/engine.md` and the design ledger.

New ways it can break: a surface that labels a Date without the field's setting
(caught by the one `dateValueLabel(v, show)` function and a grep test that no
caller passes a field's value without it), and an old file with the key missing
(caught by the round trip).

## From-scratch view

This is the design built from scratch: one stored value, one display choice on
the field. Two types would be the patch, since it duplicates storage the file
already holds.
