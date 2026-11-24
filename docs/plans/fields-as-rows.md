# Fields written as rows in the file (backlog, Org file & data integrity)

Planned 2026-11-24 on Opus in a cloud session (the brief named Fable at high
effort; Fable needed usage credits that day, and Miguel chose Opus). It
replaces the planner's brief of the same day and assumes
[one-field-type-for-writing.md](./one-field-type-for-writing.md) has landed.
**Four questions wait for Miguel (section 8); no code before his answers.**
Examples are invented. Paths are relative to the repo root.

## 1. The decision, and what it gives

Miguel, 2026-11-24: "what if we stopped using org-mode drawers to store
property tables, and instead reserved those for *system meta* information like
created id, dates, origin, location, etc.? properties would live on the file as
a regular node, so all its behaviours would be naturally consistent, the
adaptations and compromises we made to accommodate certain features inside
drawers wouldn't be needed anymore." Then: "let's do it now then." And: "don't
push it back because it's a lot of work. ground your feedback on what's best
for Aleph and its users."

**Outcome.** A field's values are written in the file as headings under the
node that holds them. The drawer keeps Aleph's own data (id, times, origin,
where it was made, kind, a view, the template marks). A value then has what a
row has in the file: its own drawer and times, a note, rows under it.

What the drawer costs today, from the brief, each answered by a step below:

| Today | After |
|---|---|
| A typed value is a link to a node with no heading (`:age: [[id:…][13]]`). Emacs can't follow it. | The value is a heading with that id. `C-c C-o` and org-id find it. |
| A value has no times. A stopgap dates it from its id (63e63717); an edit's time is lost at the next read. | Each value heading carries `:CREATED:` and `:UPDATED:`, kept across every read. |
| A value with rows is written twice: on the drawer line and as a `:KIND: value` heading (FD5). | Written once, its rows under it. |
| A drawer line is one line: no note, no second line. | A value is a heading: a note, rows under it. |
| Keys are slugs, with `@` and an id's start on a clash (`status@01a20b1d`), and `:key+:` lines. | The field's name as written, accents and spaces kept. |

## 2. Read and measured

All on 2026-11-24, in a Linux container, on the repo's load corpus
(`packages/desktop/electron/main/org-sync/corpus/workspace`, 67 blocks) and on
copies grown from it. **Every number here is to be measured again on Miguel's
workspace, on his Mac** (section 6, item 7): the corpus holds about one value
for every four blocks, and his proportions differ.

### 2.1 The shapes in batch Emacs

GNU Emacs 29.3, Org 9.6.15, `emacs --batch -Q`. One invented node, "A film",
with three values: a node elsewhere (director), a Date (due) and a number
(rating), and one child row. Four files: today's drawer, and the brief's three
shapes:

- **(a)** a field heading under the holder, each value a heading under it;
- **(b)** one heading per value carrying its field's name, `** due :: <2026-11-26 Thu>`;
- **(c)** a description list in the holder's body, `- due :: <2026-11-26 Thu>`.

The probe (`probe.el`, kept in the session's scratchpad) loaded each file, ran
property matches, and listed the agenda for the week of 2026-11-23 with
`org-agenda-prefix-format` showing the breadcrumbs (`%b`):

| | Today | (a) | (b) | (c) |
|---|---|---|---|---|
| Headings | 2 | 8 | 6 | 2 |
| Headings with an `:ID:` | 2 | 7 | 5 | 2 |
| The agenda's line for the Date | `A film` | `A film/due/` (the value's own title is the stamp, so it reads empty) | `A film/due ::` | `A film` |
| Match `rating>3` | A film | nothing | nothing | nothing |
| Match `director={Lena}` | A film | nothing | nothing | nothing |
| A value is a heading (times, a note, rows) | no | yes | yes | no |

What it shows: (c) keeps the agenda line and loses everything a row is, which
the decision asks for. (a) and (b) both make a value a heading; (b) uses one
heading per value where (a) uses one more per field, and (b)'s agenda line
names the field. In every shape Org's property tools stop seeing the fields,
the loss the brief names first.

### 2.2 A helper that brings back property matches and column view

About 30 lines of elisp (the appendix): `aleph-fields-here` reads
the `name :: value` child headings of the heading at point, a link read as its
label, and advice on `org-entry-get` and `org-cached-entry-get` answers a
field's name from them. On shape (b):

```
fields of the film: (("director" . "Lena Varga") ("due" . "<2026-11-26 Thu>") ("rating" . "4"))
match rating>3: ("A film")
match director={Lena}: ("A film")
| ITEM   | director   | due              | rating |
|--------+------------+------------------+--------|
| A film | Lena Varga | <2026-11-26 Thu> |      4 |
```

The last table is Org's own `columnview` dynamic block, unchanged. So the
mitigation the brief proposes holds: the elisp companion that `ref:` links
need gains this, and column view, property matches in the agenda and sparse
trees come back for anyone who loads it. org-ql reads properties through the
same functions and was not tested. org-roam was not installed (it needs MELPA,
not tried): what it lists follows from org-id, five headings with an `:ID:`
in (b) where today has two.

### 2.3 Size and parse time

Workspaces grown from the corpus with `pnpm grow-workspace` (its copy of
`assets/` falls back to a plain copy on Linux), then converted to shape (b) by
a throwaway script in the scratchpad: every drawer value line becomes a
heading after the holder's drawer and note; a value that is one link to a node
with a heading elsewhere becomes a bare line, and any other value a heading
with `:ID:`, `:CREATED:` and `:FIELD:`. Parse is `@aleph/org`'s `parse` of the
joined folder, the median of five runs. Load is `loadFiles` into a fresh
index, one run, today's shape only (the new shape has no loader yet).

| Grown to | Values | Bare lines | Value headings | Bytes today | Bytes in (b) | Headings today | Headings in (b) | Parse today | Parse in (b) | Load today |
|---|---|---|---|---|---|---|---|---|---|---|
| 25,003 blocks | 7,284 | 3,121 | 4,163 | 5.33 MB | 5.85 MB (+9.6%) | 30,227 | 37,511 (+24%) | 187 ms | 197 ms (+5%) | 10.7 s |
| 50,011 blocks | 14,578 | 6,247 | 8,331 | 10.66 MB | 11.69 MB (+9.6%) | 60,445 | 75,023 (+24%) | 393 ms | 435 ms (+11%) | 35.0 s |

The two loads ran beside a guarded test run of the same container, so they
are slower than a quiet machine gives, and the 50k one more so; read them as
an upper bound. The number of blocks is the same in both shapes: today every
value is a block already, and (b) gives it a heading.

Extrapolated linearly, at 100,000 blocks: about 21 MB today, 23 MB in (b);
at 1,000,000: about 213 MB today, 234 MB in (b). The parse grows with the
characters and the headings, about a tenth. The load's passes run per block,
and the blocks are the same; the new reads are the value headings, which the
load reads as it reads any heading. Section 6 measures the load in the new
shape once it exists, and holds it to the budgets of
[efficiency-audit.md](../efficiency-audit.md).

## 3. Goal and non-goals

**Goal.** The org files write each field value as a heading under its holder,
in shape (b) (question 1), and every read of the files (a load, a reload, a
take from another device, the backlog's script) reads it back to the same
index. The drawer keeps Aleph's own keys.

**Non-goals.**
- The index keeps its tables in this stage: a value stays a
  `block_property_values` row naming its node (question 3 asks whether a value
  becomes a placement now or in a stage after).
- Nothing changes on screen: a field's table, its cells and its pickers stay
  as they are.
- The phone: it reads the snapshot, which the desktop builds from the index,
  and the snapshot's format does not change.
- A reader for a drawer value line goes on existing (section 4, decision 6).
  It serves Org's own tools and History's older versions.

**States and motion** (CLAUDE.md, Before Writing Any Code, step 6). Nothing new
is drawn. Two things the user can notice:

| Where | Today | After | Motion |
|---|---|---|---|
| Recent and the lists of nodes edited last | A value's time is its id's, back after each read | A value's time is its last edit's | None |
| The file in Emacs | Values on the drawer's lines | Values as headings first under their node | None |

## 4. Decisions already made

1. **A value is a heading under its holder**, in the shape question 1 settles.
   The plan's text uses (b), its recommendation:
   ```org
   * A film  :film:
   :PROPERTIES:
   :ID: 01a0…01
   :CREATED: [2026-11-20 Fri 10:00]
   :END:
   A note on the film.
   ** director :: [[id:01a0…09][Lena Varga]]
   ** due :: <2026-11-26 Thu>
   :PROPERTIES:
   :ID: 01a0…e2
   :CREATED: [2026-11-20 Fri 10:01]
   :FIELD: 01a0…d2
   :END:
   ** rating :: 4
   :PROPERTIES:
   :ID: 01a0…e3
   :CREATED: [2026-11-20 Fri 10:02]
   :FIELD: 01a0…d3
   :END:
   *** a row under the value
   ** A row of notes
   ```
   Reason: one heading per value keeps the blocks as many as today; the
   agenda's line names the field under its node; a value's rows hang under it.
2. **A value whose node has a heading elsewhere is a bare line**,
   `** director :: [[id:…][Lena Varga]]`, as a clone's placement line is (rule
   2, extended to this form). A value that is its node's home (a typed value,
   a node made in a Nodes cell, a Date) is a heading with its drawer, whose
   `:ID:` is the node's. Reason: CLAUDE.md rule 3, one heading per `:ID:`
   across the folder.
3. **A value heading is told from a row by its form and its field.** The form
   is `<stars> <name> :: <value>`. A heading with a drawer is a value when its
   drawer holds `:FIELD:` (the definition's id). A bare line is a value when
   `<name>` is a field's name or one of its other names. Anything else is an
   ordinary row, `::` in its text included. Reason: robust to `::` typed in
   text, and to a hand-typed line naming no field.
4. **Fields first.** A holder writes its values after its drawer and note,
   before its children, in the order of its Properties table. A file edited by
   hand with value headings after children loads the same values; the next
   save writes them first. Reason: the brief's mitigation, and a field is
   found where it is expected.
5. **Shared values**: written in full under the first holder in the file's
   order (the writer's `setCanonical`), bare lines under the others, as FD5
   writes a value heading today.
6. **What the drawer keeps**: every key Aleph writes today but the value
   lines (`docs/engine.md`, Times, ids and the drawer). A key Aleph doesn't own
   (lower case, as `C-c C-x p` writes it, `:key+:` included) loads as a
   field's value, as today, and is written back as a value heading at the next
   save. Reason: the brief's rule; Org's own way of adding a property keeps
   working.
7. **The field's name on a value heading is a label**, kept by the rename's
   catch-up as a link's label is (`labels.ts`, EA15b part 2): a rename writes
   the definition at once and the holders' headings by steps. Until they
   catch up, the old name resolves through the field's other names (rule 12,
   `relabelRename` keeps the old name).
8. **Date values**: the stamp is the heading's text, `** due :: <2026-11-26 Thu>`,
   the timestamps chosen on 2026-10-08 kept. A range and a time of day are
   written as today.
9. **A value with words around a mention** (O5) is a value heading whose text
   holds the mention, `** director :: Directed by [[id:…][Wong]]`, with its
   drawer.
10. **Pictures and files** in a value are links in its heading's text, as in a
    row's; a second picture can go in the value's note or a row under it.
11. **Fixed options**: an option has its home under the field's Options, so a
    picked option is a bare line.
12. **What goes from the code**: the writer's drawer value lines, `+` lines and
    slug keys (`property-values.ts`, `slugify.ts`'s use for keys), FD5's
    `:KIND: value` heading on write, `org-sync/unheaded-time.ts` and the
    document reader's `headless` rule. The loader keeps reading drawer value
    lines (decision 6) and `:KIND: value` headings (History's older versions,
    section 5.4).
13. **`:HIDDEN:` and a view's keys** name fields by their drawer keys today.
    They stay as they are in this stage: Aleph's own drawer keys, resolved by
    `resolveDrawerKey`.
14. **`LOAD_VERSION` rises by one**, and the corpus gains each value shape:
    a bare line, a value heading, a Date, a value with a row under it, a
    shared value, a hand-typed drawer line, and a value heading after a child.

## 5. What each area does

### 5.1 The writer (`packages/org/src/serialize.ts`, `org-sync/org-writer.ts`)

The holder's drawer loses its value lines. After its note, one heading per
value, in the table's order: a bare line for a node with its home elsewhere,
a heading with `:ID:`, `:CREATED:`, `:UPDATED:` when it differs, and `:FIELD:`
for a value that is its node's home, the node's note and rows under it.
`touchedFiles` gains: a value's edit touches its holder's file, as a drawer
line's did, and a shared value's first holder's file.
`org-writer.test.ts` holds every file to a full render after each save of its
walks; its cases gain the shapes of decision 14.

### 5.2 The load (`packages/org/src/parse.ts`, `org-sync/load.ts`)

The parser reads a heading's `name :: value` form into the block's fields
(`OrgBlock` gains `fieldOf: { name, defId } | null`). The load's tree pass
writes a value heading as the value of its parent's field: the node (the
heading's id, its times, its note, its children) and the
`block_property_values` row, at the table's position. A bare line resolves
its field by name. A drawer value line loads as today. A heading that names
no field is a row.

### 5.3 The reload, the kept index and the document

`reload.ts` compares headings; a value heading is one more heading whose
`ownOf` includes its field. Its walk (`reload.test.ts`) gains edits that
retype a value heading, move it after a child, and turn it into a drawer line.
`kept-index.test.ts` holds the kept index equal to a rebuild after a value's
edit. `document/reader.ts` reads a value's times from the index (the
`headless` rule goes); `document.test.ts` holds it.

### 5.4 History

Versions from before the conversion hold drawer lines and FD5's value
headings. Both still load (decision 12), so a version restored from before
loads, and the save after it writes the new shape.

### 5.5 The index and what reads it

No table changes in this stage (question 3). The lists of nodes edited last,
References, Cloned in, the Library's filing, orphans, trails and the Graph's
edges by field read values from `block_property_values` as today.
`unheaded-time.ts` goes: each value's times come from its heading.

### 5.6 The conversion

A one-off script in the scratchpad, never committed, on the pattern of
`one-field-type-for-writing.md`'s step 16: read the folder, load it with the
build before this stage into a throwaway index, check its render is the files,
render with the new writer, load the render with the new loader, render again,
and compare. Dry run first on Miguel's Mac; the real run with him.

### 5.7 An old build on converted files

An old build reads `** due :: <…>` as a row named "due :: <…>" under the film,
and the values as gone from the drawer: it would save the film with no fields
and keep the values as rows. Question 4 asks how to stop it.

## 6. Ordered steps

Parts, each leaving the app whole. The step list is written at the level of
files and checks; its executor reads sections 4 and 5 for the what.

**Part 0, the format gate** (if question 4 is A). `.aleph/settings.json` gains
`filesFormat: 2`, written by the build that writes the new shape. A build that
reads a `filesFormat` above its own opens the workspace read-only, saying so.
Ships in its own release before Part 1, so every computer holds a build that
stops before the change. Check: a unit test opens a folder whose settings say
`filesFormat: 3` and writes nothing; an e2e spec shows the read-only line.

**Part 1, the reader.** Step 1, shared types (`OrgBlock.fieldOf`). Step 2, the
parser reads the form. Step 3, the load writes value headings as values. Step
4, the corpus gains decision 14's shapes, read by both shapes. Check:
`load-version.test.ts`, `reload.test.ts`, `kept-index.test.ts`,
`org-writer.test.ts` (no write change yet). A build of Part 1 reads both
shapes and writes today's.

**Part 2, the writer.** Step 5, the serializer writes value headings (section
5.1). Step 6, `touchedFiles` and the save job. Step 7, the rename's catch-up
reaches value headings' names (decision 7; `labels-catch-up.test.ts`,
`labels-steps.test.ts`). Step 8, `unheaded-time.ts` and the reader's
`headless` rule go; FD5's write goes. Step 9, `LOAD_VERSION`. Step 10, the
documents: `docs/engine.md` (The folder and its files; Times, ids and the
drawer), CLAUDE.md's serialization rules 2 and 3, spec §5.5's "Values are
nodes" and "A value keeps children", and the elisp companion gains
`helper.el`'s functions. Check: the held walks of CLAUDE.md (writer, change
sets, document, save job, reload, kept index, labels), three files a run.

**Part 3, the conversion, with Miguel** (section 5.6).

**Verification**, on the Mac:
1. Typechecks, the touched unit files, the held walks.
2. E2E: a value typed, edited and reopened keeps its time across a relaunch;
   a value heading typed in the file by hand while Aleph runs is read as the
   field's value (`live-reload.spec.ts`); a field renamed, its holders' files
   catching up.
3. Emacs: the files of a grown copy open in `emacs -Q`; the agenda lists a
   Date value as `<node>/<field> ::`; with the companion loaded, column view
   lists the fields.
4. `pnpm efficiency` at 28k, 56k and 100k: the load, a save of a value, the
   rename's catch-up, against the budgets.
5. The conversion's dry run on Miguel's workspace, its counts read with him.
6. The phone, unchanged: its tests run on the new build's snapshot.
7. Bytes, parse and load of section 2.3, on grown copies of Miguel's workspace.

## 7. Risks and stop conditions

- A load that reads a value heading as a row, or a row as a value: the
  corpus's shapes and the reload's walk catch it. Stop and report the shape.
- The rename's catch-up leaving a value heading's name behind with no other
  name resolving it: `labels-catch-up.test.ts` with a value heading. Stop.
- The load in the new shape past the budgets at 100k: report the profile.
- An old build saving converted files (question 4).

## 8. Questions for you

Each goes to Miguel through the picker, with this brief. Answers recorded
here after.

### Q1. The shape of a value in the file

**What and why now.** Every step after depends on it. **Today** a value is a
line in its node's drawer. **Scenario**: a film with a director, a due date and
a rating, read in Emacs and in the agenda.

| | (a) a field heading, values under it | (b) one heading per value, `due :: <date>` | (c) a list in the node's text |
|---|---|---|---|
| A value is a row (times, a note, rows under it) | yes | yes | no |
| Headings for the film's three values | 6 | 3 | 0 |
| The agenda's line for the due date | `A film/due/` | `A film/due ::` | `A film` |
| Work | most: a field row the index lacks | the plan as written | least, and misses the decision |

**Recommendation: (b).** It keeps the blocks as many as today and makes each
value a row, the decision's aim.

### Q2. The field's name on a value heading

**What and why now.** The parser's rule depends on it. **Today** the drawer's
key is a slug. **Scenario**: a field "Due date" renamed "Deadline".

| | A: the name as written, `due date :: …`, the field's id in the value's drawer | B: a link to the field, `[[ref:…][due date]] :: …` |
|---|---|---|
| Emacs and any editor | reads as text | Emacs shows the label; another editor shows the link |
| A bare line's field | found by name | found by id |
| A rename | the names catch up by steps, the old name resolving meanwhile | the labels catch up; the id resolves throughout |
| Typing a value by hand in Emacs | `** due :: <…>` works | needs the link, or Aleph rewrites a plain name at its next save |

**Recommendation: A.** The brief's aim is a field that reads as text; the
catch-up already keeps labels, and the old name resolves while it runs.

### Q3. Does a value become a place in the index now?

**What and why now.** It sets this stage's size. **Today** a value is a
`block_property_values` row; lists, pickers and counts each have a rule for it
(79514871 was one). **Scenario**: the lists of nodes edited last, References'
Cloned in, the Library's filing of a node held by a field.

| | A: the file now, the index in a stage after | B: both in this stage |
|---|---|---|
| What you get now | exact times, values as rows in the file, Emacs | the same, and every list reads values as places |
| Work | Parts 0 to 3 here | about twice: every read of placements, the Graph, filing, orphans, trails |
| What can break | the load and the writer, held by the walks | also every list and count, held by the kept tests |

**Recommendation: A.** The file and the index change apart, each held by its
own tests, and the second plan starts from a file already in its new shape.

### Q4. An old build opening converted files

**What and why now.** Part 0 exists only if you choose A. **Today** no build
checks the files' format. **Scenario**: a second Mac with last week's build
opens the workspace after the conversion.

| | A: a format gate shipped first | B: the order alone, as one-field-type does |
|---|---|---|
| The second Mac | opens read-only, saying why | reads values as rows and saves the nodes without their fields |
| Work | a small part and a release before Part 1 | none |
| What catches a mistake | the gate | History's versions and the conversion's backup |

**Recommendation: A.** One release ahead protects every later change of the
files' format too.

## 9. Claude's calls, to overturn

- A roadmap stage of phase 1, "FR, fields as rows", with Parts 0 to 3, raising
  the version at its first part. The brief left stage or item open.
- Fields first among a node's children (decision 4).
- `:HIDDEN:` and views keep drawer keys (decision 13).
- The loader keeps reading drawer value lines and FD5 headings (decision 12).

## 10. For docs/engine.md and CLAUDE.md

At Part 2: engine.md's "Times, ids and the drawer" loses the paragraph on a
value's times and gains one on value headings; "The folder and its files"
names the form. CLAUDE.md's rule 2 names the bare value line; rule 3 the value
heading under its first holder.

## Appendix: the helper of section 2.2, as run

The last form is the probe that printed section 2.2's output, run as
`emacs --batch -Q -l helper.el shape-b.org`.

```elisp
;; aleph-fields: a field heading "** name :: value" under a holder answers
;; org-entry-get for the holder, so property matches and column view read it.
(require 'org) (require 'org-colview)
(defconst aleph-field-re "^\\(\\*+\\) \\(.+?\\) :: \\(.*?\\)\\(?:[ \t]+:[[:alnum:]_@#%:]+:\\)?[ \t]*$")
(defun aleph-fields-here ()
  "The fields of the heading at point: (NAME . VALUE) from its child headings of the form name :: value."
  (save-excursion
   (if (not (ignore-errors (org-back-to-heading t) t)) nil
    (let ((level (org-current-level)) (end (save-excursion (org-end-of-subtree t t))) out)
      (while (re-search-forward aleph-field-re end t)
        (when (= (length (match-string 1)) (1+ level))
          (let ((name (match-string-no-properties 2)) (value (match-string-no-properties 3)))
            (when (string-match "\\`\\[\\[[^]]+\\]\\[\\(.*\\)\\]\\]\\'" value) (setq value (match-string 1 value)))
            (push (cons name value) out))))
      (nreverse out)))))
(defun aleph--entry-get (orig pom property &rest args)
  (or (apply orig pom property args)
      (and (stringp property) (not (member property org-special-properties))
           (org-with-point-at pom (cdr (assoc-string property (aleph-fields-here) t))))))
(advice-add (quote org-entry-get) :around (function aleph--entry-get))
(advice-add (quote org-cached-entry-get) :around (lambda (orig pom prop) (or (funcall orig pom prop) (and (not (member prop org-special-properties)) (org-with-point-at pom (cdr (assoc-string prop (aleph-fields-here) t)))))))
(with-current-buffer (find-file-noselect (expand-file-name (car command-line-args-left)))
  (org-mode)
  (princ (format "fields of the film: %S\n" (progn (goto-char (point-min)) (aleph-fields-here))))
  (princ (format "match rating>3: %S\n" (org-map-entries (lambda () (org-get-heading t t t t)) "rating>3")))
  (princ (format "match director={Lena}: %S\n" (org-map-entries (lambda () (org-get-heading t t t t)) "director={Lena}")))
  (goto-char (point-min))
  (insert "#+COLUMNS: %25ITEM %director %due %rating\n#+BEGIN: columnview :id global :maxlevel 1\n#+END:\n")
  (goto-char (point-min)) (search-forward "#+BEGIN") (beginning-of-line) (org-update-dblock)
  (princ (format "%s\n" (buffer-substring-no-properties (point-min) (save-excursion (search-forward "#+END:") (point))))))
```
