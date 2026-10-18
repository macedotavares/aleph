# A tagged row's text built from its fields

From `TASKS.md`, Properties & tags: "Build tagged row text from fields.
Like Tana. grill me with questions and plan." (`[ASK FIRST]`, filed
2026-10-10), with your answers of 2026-10-13.

**Status: planned 2026-10-16, overnight. Moved to phase 3, the first
release, at your word (2026-10-18); three questions below (Questions)
wait until then.**

## Your answers (2026-10-13)

The example throughout: a `#meeting` tag with the fields `participantes`
(people) and `data` (a date), building "Kickoff — Irene Duarte · Friday,
16 October".

1. **Typing.** The expression can hold the row's own typed text as a token,
   `{text} — {participantes} · {data}`, so "Kickoff" is typed and the rest
   is built. With no `{text}`, the text is read-only and a click opens the
   fields.
2. **An expression set on a tag already in use** rebuilds every row it
   tags, and no row's text is lost: the text it had is kept, and can be put
   back or used as `{text}`.
3. **Two tags with expressions on one row**: the tag added first builds it;
   the other's is ignored there, and the row's tag menu says so.
4. **An empty field** drops out with its separator.
5. **In the file** the heading holds the built text, for Emacs, and the
   row's typed text (the text a rebuild replaced included) is a drawer key,
   `:TEXT:`, written only on a built row.
6. **A built heading edited in Emacs**: the edit wins at the next load and
   building stops for that row; `:TEXT:` keeps the typed part, and "Build
   text from fields" on the row's menu turns it back on.
7. **Dates** are written as the cell shows them.
8. **The building tag taken off a row**: its text goes back to `:TEXT:`,
   the key goes, one undo step with the removal.

## What the code does today

- A row's text is `blocks.content`, the heading in the file, edited in the
  row's editor (`useBlockEditor`) and saved through the data service.
- A tag's own settings are drawer keys on the tag's heading, written after
  its times in a fixed order (`packages/org/src/serialize.ts`: `:COLOR:`,
  `:EXTENDS:`, the `:TASK…:` keys, `:TRAILS:`), and edited as settings rows
  under the tag (`TagSettingsRows`: Colour, Extends, the task rows).
- A field's values are rows of `block_properties` and its values table,
  read from the block's tags (P3); a value that names a node shows the
  node's name, which follows renames (`labels.ts`).
- A Date cell shows "Friday, 16 October" (`dateValueLabel`), with the time
  and the end when it has them.
- Aleph's upkeep of your own edits is automatic (rule §11): labels follow
  renames, template copies follow their source. Building a row's text is
  upkeep of the same kind.

## The design

### On the tag: the expression

A settings row under the tag, **Text**, after Colour and Extends: the
expression as typed, `{text} — {participantes} · {data}`, its tokens drawn
as the field's chip. Typing `{` offers the tag's fields, its inherited ones
included (T7), and `text`. In the file, the tag's drawer gains `:BUILD:`
after `:EXTENDS:`, the expression with each field named as its drawer key
names it, so a field renamed rewrites it as a saved query is rewritten:

```org
** meeting
:PROPERTIES:
:ID: …
:BUILD: {text} — {participantes} · {data}
:END:
```

A token naming no field (a field taken off the tag) builds nothing, as an
empty field does, and the row shows the token struck through in red.

### On the row: the built heading and `:TEXT:`

A built row's heading is the expression's result; its drawer keeps what
was typed:

```org
*** Kickoff — Irene Duarte · Friday, 16 October :meeting:
:PROPERTIES:
:ID: …
:TEXT: Kickoff
:participantes: [[id:…][Irene Duarte]]
:data: <2026-10-16 Fri>
:END:
```

Emacs reads a meeting by its name, and Aleph reads it back the same.

**Building.** For each token in order: `{text}` is the typed text; a field
is its values as the cell shows them, several joined by ", " (a node by its
name, a date by `dateValueLabel`, a number as typed, an option by its
label). The literal text between tokens joins them. An empty token drops
out with the literal before it (the one after it, for the first token), so
`{text} — {participantes} · {data}` with no people reads "Kickoff · Friday,
16 October", and with nothing typed, "Irene Duarte · Friday, 16 October".
Links stay out of the heading: a node is written as its name, plain, so
the built heading never holds a link to keep up.

**When it builds**: a field value changing on the row; the typed text
changing; a node a value names renamed (as its labels follow); the tag's
expression changing (every row it tags); the tag put on a row or taken
off. All in the main process (`services/built-text.ts`), inside the write
that caused it, so one undo step undoes the edit and its rebuild together;
the writer's triggers record the headings it touched (P2).

**Starting and stopping.** When a tag starts building a row (the tag put
on, or an expression set on a tag in use), the row's text becomes its
typed text, `:TEXT:`, so nothing is lost: with `{text}` in the expression
it stays in the heading, without it it waits in the drawer. When building
stops (the tag taken off, or the expression cleared), the heading goes
back to `:TEXT:` and the key goes.

**Two expressions.** The row's tags keep their order; the first with an
expression builds. The row's tag menu, on the other one, says "#other's
text is not built here: #meeting builds it."

### The row while you edit it

With `{text}` in the expression, the editor holds the typed text alone,
and the built parts are drawn around it, outside the editor: the part
before it at its left, the part after it at its right, in `--ink-muted`
while the row is focused and as the row's text otherwise. The caret, a
selection, a paste and every key work on the typed text and nothing else,
as a pill's caret works around it (rule §10: a decoration on the row's
editor, no second editor). Enter splits the typed text; a new row made
by the split carries no tag. Without `{text}`, the row reads as its
built text, read-only, and a click opens its fields.

Mentions of a built row show its built text and follow it as it changes,
as they follow a rename.

### Edited in Emacs

At a load, a built row whose heading is not what its fields build was
edited by hand: the heading stays as written, and building stops for that
row, `:BUILD: off` in its drawer, `:TEXT:` kept. "Build text from fields"
on the row's menu takes `:BUILD: off` away and builds again. A load can't
tell a heading edited from a field edited beside an unchanged heading,
both in Emacs: either stops building, and the menu entry turns it back
on (Questions, 2).

### The index

One migration adds two tables, as each tag setting has its own
(`tag_colors`, `tag_extends`, `tag_tasks`, `tag_trails`): `tag_builds
(tag_id, expression)` for the tag's `:BUILD:`, and `built_rows (block_id,
typed_text, off)` for a row's `:TEXT:` and `:BUILD: off`, a row there only
while a tag builds it or building stopped on it. The writer reads both, so
its triggers in `org-writer.ts` record them, and `org-writer.test.ts` and
`org-sync/kept-index.test.ts` extend to them, as CLAUDE.md asks of a new
table.

## Questions

1. **Dates.** The cell shows "Friday, 16 October"; your example read
   "16 Oct". Recommended: the cell's form, and a short form by a token's
   option, `{data|short}` → "16 Oct", for a tag that wants it.
2. **A field edited in Emacs.** Recommended as above: anything that leaves
   the heading unlike its build stops building, and the menu turns it back
   on. The other way, Aleph keeps the heading it last wrote in the index
   and stops only when the heading itself changed; that holds only while
   the index outlives the edit (P1), and a rebuild of the index forgets it.
3. **Inheritance.** A tag that extends `#meeting` (T7): recommended, it
   builds with `#meeting`'s expression unless it sets its own.

## Stages

1. **The format and the index**: `:BUILD:` on a tag, `:TEXT:` and
   `:BUILD: off` on a row, the migration, the load and the writer, and
   their round trip in batch Emacs. Nothing on screen.
2. **Building**: `services/built-text.ts` and its triggers, start and
   stop, two expressions, the Emacs edit at a load. Unit tests over a
   workspace: each trigger, the empty field and its separator, the undo
   step.
3. **The tag's Text row**: the expression editor with its `{` picker.
4. **The row**: the typed text in the editor with the built parts drawn
   around it, the read-only form, the tag menu's line, "Build text from
   fields".

## Tests

- Unit: the expression's parse and build (`lib/built-text.ts` in
  `@aleph/shared`, since the main process builds and the renderer draws the
  parts); each trigger in the service; the load of an Emacs-edited heading.
- e2e: a `#meeting` row typed "Kickoff", given people and a date, reading
  "Kickoff — Irene Duarte · Friday, 16 October" on screen and in the file,
  `:TEXT: Kickoff` in its drawer; a person renamed and the heading
  following; the tag taken off and "Kickoff" back, one undo step; an
  expression set on a tag in use rebuilding its rows with their texts kept.
