# Spaced repetition

Backlog macedotavares/aleph-backlog#135, from the brainstorm of 2026-11-26
("yes to spaced repetition"): a row tagged as a card, its children the
answer, comes back for review in today's day node, scheduled by a standard
algorithm (FSRS), its schedule kept in the drawer. Your answer the same
day: Desktop and Phone, since cards can be reviewed on the phone.

**Status: planned 2026-12-09** (cloud, `claude/ecstatic-hamilton-n6gj8c`).
Not built. Two questions come before code. The phone's half goes with M7
(editing on the phone, phase 2), since a review writes the card's
schedule.

## What it is

You tag a row #card. Its text is the question and the rows under it are the
answer. On the days FSRS schedules it, it shows under today's day, folded:
you read the question, open it (Space) to see the answer, and grade
yourself Again, Hard, Good or Easy (1 to 4). The grade writes its next
date, and it leaves today's list.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **The card tag is one of Aleph's own** (rule §12): `OWN_TAGS` gains
  `card`, found by its role (`:ALEPH_ROLE: card`), first made as #card,
  renamable. A tag that extends it makes cards too (T7).
- **The schedule is written in the card's drawer**, after the drawer's
  other keys, in a fixed order, each only once the card has been
  reviewed:
  - `:CARD_DUE:` (an Org date);
  - `:CARD_STABILITY:` and `:CARD_DIFFICULTY:` (FSRS's two numbers);
  - `:CARD_REPS:` and `:CARD_LAPSES:`;
  - `:CARD_STATE:` (`learning`, `review` or `relearning`; a new card
    writes none);
  - `:CARD_LAST:` (the last review's time).

  They join `serialize.ts`'s fixed order and the parser in `@aleph/org`, the
  format contract, and the test that reads a file in plain Org: a plain
  reader shows the card and when it is due. The index keeps them in a
  table of their own (`card_schedule`, a migration) with an index on the
  due date, which a load fills from the drawers.
- **Today's review is a section under today's day**, drawn as References
  are, from the cards due on or before today, oldest due first, with the
  new cards after them. Nothing is written to the day. It shows on today's
  day alone (its page, and the Calendar's today), headed by a count, folded
  once every card is done. Each card is the card's own row (rule §10): its
  answer folded until Space opens it, its grade on keys 1 to 4 and on four
  buttons under the row once it is open.
- **FSRS** is ts-fsrs (the open-spaced-repetition project's TypeScript
  implementation, MIT), behind `services/card-schedule.ts`. It gets a line
  in `docs/dependencies.md`. Defaults: a desired retention of 90% and 20 new
  cards a day, in Settings › Calendar, which holds the days. A grade is one
  undo step, and undo puts the drawer back as it was.
- **New cards**: a row tagged #card enters review the day it is tagged, up
  to the day's new-card count, the oldest first.
- **A card's own page** shows its schedule in its title's info (when due,
  reviews, lapses), read-only.

## States and motion

- **Today's section**: in with the day; the count changes in place; a
  graded card leaves as a row leaves (D43's leave), and the next one moves
  up with the rows' spring.
- **A card's answer** opens with the row's own unfolding.
- **The grade buttons** appear when the answer opens, with the overlays'
  pop. They are ghost buttons, each naming its key.
- **A day with nothing due** draws no section.

## Parts

1. **The tag and the schedule in the files**: the role; the drawer keys in
   `@aleph/org` (parser, serializer, the plain-Org test); the table and
   its load. Tests: a round trip of every key; the load equals the index;
   a rename keeps cards (`places.test.ts`'s renames).
2. **Today's review**: the section; Space and 1 to 4; FSRS through
   `card-schedule.ts`; undo; the efficiency step "grade a card" and "today
   with 200 due". Tests: `card-schedule.test.ts` (FSRS's next dates against
   ts-fsrs's own examples), `e2e/spaced-repetition.spec.ts`.
3. **The phone**: review on the phone, with M7.

## Questions before code

1. **Emacs**: should the drawer keys be Aleph's own (`:CARD_…:`, above), or
   those of an Emacs package (org-fc or org-drill), so the same cards can be
   reviewed in Emacs with Aleph gone? Their keys and algorithms differ from
   FSRS's, so matching one ties the schedule to its format.
2. **Where review lives**: a section drawn under today's day, which writes
   nothing to the day, as planned? Or each due card placed on the day as a
   row (as Bring back on… places one), so the day's file lists what you
   reviewed?

## Not in this plan

- Cloze cards (a blank in the row's own text).
- Decks and statistics.
- Importing from Anki.
