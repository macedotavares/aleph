# The org file in Emacs

How the workspace file reads in Emacs Org mode 9.x (`TASKS.md`, filed 2026-09-27): per feature, what Aleph writes, how Org reads it, and whether a rough edge is forced by a product feature or open to change. Then low-risk changes and an elisp companion.

**Since 2026-09-29** every block heading carries `:ID:`, `:CREATED:` and `:UPDATED:`, in local time (`row-ids-and-times.md`). Passages below about lazy IDs, drawer-less rows and UTC predate that.

**Sources.** Claims about Aleph's output cite code or fixtures as `file:line`: `org/` is `packages/org/src/`, `main/` is `packages/desktop/electron/main/`, `shared/` is `packages/shared/src/`, `src/` is `packages/desktop/src/`, `e2e/` is `packages/desktop/e2e/`. Claims marked **(Org)** come from my knowledge of Org 9.x; no Emacs was run. "What breaks after an Emacs edit" was confirmed by running a copy of `org/parse.ts` outside the repo.

## In short

The file is valid Org. Headings, tags, TODO keywords, `CLOSED:`, drawers, `id:` links and notes use Org's own syntax; a test compares levels, titles, tags and drawer pairs with uniorg, a port of Org's parser (`org/uniorg-crosscheck.test.ts:70-141`). The Library layout, link-only headings and bare UUIDs in drawers cost readability. The `ref:` link type breaks as written. The preamble, Emacs's own drawers and planning lines, indented drawers and some tags break once Emacs edits the file and Aleph saves it again.

## Feature by feature

### Headings, empty rows, notes

- **Writes:** `*** Buy milk`; an empty row as `*** ` with a trailing space (`org/serialize.ts:133-138`). A note is body text after the drawer (`org/serialize.ts:210`). A note line that would read as structure gets a comma, `,* not a heading` (`org/note.ts:8-19`). Blank lines around a note are trimmed (`org/note.ts:31-41`).
- **Org:** standard. A heading needs a space after its stars, so stripping trailing whitespace turns `*** ` into body text **(Org)**; Aleph still reads it (`org/parse.ts:151`). Outside blocks the comma shows as text **(Org)**. Blank lines between entries disappear on the next Aleph save.
- **Verdict:** reads well. The comma is forced: Org body text has no other escape for a leading `* `.

### Tasks

- **Writes:** `*** TODO Call Ana`; `*** DONE Call Ana` with `CLOSED: [2026-09-28 Mon 10:12]` under it, in local time (`org/serialize.ts:137-142`, `org/timestamp.ts:90-96`). Only `TODO` and `DONE` are read (`org/task-keyword.ts:10-13`).
- **Org:** native. A `NEXT` from a custom `#+TODO:` stays title text and survives. Reads well.

### Inline links and label escaping

- **Writes:** `About [[id:…][Dune]] and the sea`. A label ending in `]` or holding `]]` gets a zero-width space after the `]` (`shared/org-label.ts:11-23`).
- **Org:** `id:` is built in, and inside one file it resolves through org-id's fallback to the current buffer **(Org)**. The zero-width space is `org-link-make-string`'s own convention **(Org)**. Reads well.

### Tags

- **Writes:** `*** Pancakes  :recipe_book:`, two spaces, tags sorted (`org/serialize.ts:132`, `main/org-sync/serialize-data.ts:127`). A typed name is lowercased with `_` for spaces and punctuation, and shown with spaces (`shared/tag-name.ts:12-29`). Older `-` names are renamed on load (`main/org-sync/load.ts:896`).
- **Org:** `_` is legal **(Org)**. Three gaps. Org also allows `@`, `#` and `%` **(Org)**; Aleph drops those tokens (`org/heading-tags.ts:17,26-28`), so `:work:@home:` loses `@home` on the next save. Org accepts one space before the tags, and `org-set-tags` leaves one on a long heading **(Org)**; Aleph needs two (`org/heading-tags.ts:21`) and keeps the run as title text (read after one since 2026-10-12, as Org reads it). Org tags inherit by default **(Org)**.
- **Verdict:** `@#%` is a gap to close. The one-space rule is adaptable with some risk: a title ending in ` :word:` would become a tag. Inheritance is an Emacs setting.

### Property drawers and keys

- **Writes:** `:ID:` and `:CREATED:` first, then reserved keys, then one line per value (`org/serialize.ts:178-206`). User keys are lowercase slugs, `slug@1a2b3c4d` on a collision, `prop@<uuid>` in legacy files (`org/slugify.ts:40-79`). Unknown keys such as `:CUSTOM_ID:` are kept verbatim (`main/org-sync/serialize-data.ts:262-267`).
- **Org:** valid drawers that fold to one line **(Org)**. Org compares keys without case **(Org)**; Aleph's reserved list is case-sensitive (`org/types.ts:70-90`). A user property named Created, ID, Type or Kind shares a key with Aleph's own in Emacs, and Category, Visibility, Todo, Tags, Priority or Scheduled mean something there **(Org)**.
- **Verdict:** the drawer is fine; the collisions are adaptable.
- **`COLOR`, since 2026-09-30:** a tag block's colour, `:COLOR: teal`, one of twelve names, written after `:UPDATED:` (`org/serialize.ts`, `docs/plans/tag-colours.md`). The key is reserved, so a hand-written `:COLOR:` on an ordinary heading no longer round-trips as an ad-hoc property; it is read, ignored off a tag block, and dropped at the next save. That is the trade-off taken. A user property named `color` serializes as `:color:` and is safe, since the check is case-sensitive like every reserved key. A value outside the twelve reads as unset, and the next save writes the assigned name.
- **`ALIASES`, since 2026-10-06:** a node's other names (`docs/plans/other-names.md`), `:ALIASES: marta "Marta T."`, written after `:UPDATED:` when it has one, in org-roam's format for `:ROAM_ALIASES:` (names separated by spaces, a name holding whitespace, `"` or `\` in quotes with those two escaped), which `split-string-and-unquote` reads. The key is reserved, so a hand-written `:ALIASES:` becomes the node's other names; on a tag or a calendar block it is read, dropped, and left out at the next save, and a tag's and a definition's synthesised headings never write one. A user property named `aliases` serializes as `:aliases:` and is safe. In Emacs the names are readable and inert: the companion doesn't search them.

### Property values

- **Writes:** `:status: [[id:…][in progress]]` (`e2e/workspace.ts:138`); free text as typed; mixed text on the line, `:director: Directed by [[id:X][Chen Ka-wing]]` (`main/org-sync/serialize-data.ts:245-278`). A multi-value property repeats its key (`org/serialize.ts:203-205`).
- **Org:** org-element keeps a value as a plain string; the links are fontified, and `org-entry-get` returns the raw markup **(Org)**. `org-entry-get` returns the last of repeated keys, and only `:key+:` lines add to it **(Org, checked in 9.8.7 on 2026-10-08: `:cliente:` twice returned the second value alone; `:cliente+:` returned both, joined by a space)**.
- **Verdict:** readable. Writing later values as `:key+:` is adaptable. Org then joins them with spaces, which blurs values that hold a space. Written so since 2026-10-12 (`org/serialize.ts`); both forms are read.

### Lazy IDs and `:CREATED:`

- **Writes:** a plain block has no drawer and a fresh id on each load (`main/org-sync/load.ts:579`). Every drawer carries `:CREATED:` in UTC (`org/timestamp.ts:17-25`).
- **Org:** lazy IDs keep the file clean. An `:ID:` Emacs adds for a link from another file is dropped on the next save, unless the heading keeps a drawer for another reason, a property say (`org/serialize.ts:156-173`). `:CREATED:` is a common Emacs convention, written in local time **(Org)**. Aleph's UTC stamps read hours off, beside a local `CLOSED:`.
- **Verdict:** lazy IDs are a product rule (CLAUDE.md). UTC is adaptable, at the price of a whole-file diff.

### Anchors and Root

- **Writes:** one level-1 `* Root`, then `** Home`, `** Library`, `** Calendar`, `** Tags`, `** Properties` and `** Favorites` (`main/db/seed.ts:49-58`), each with a fixed ID such as `00000000-0000-0000-0000-000000000002` (`shared/constants/index.ts:1-14`).
- **Org:** readable names, one level deeper than needed. All workspaces share the seven IDs, so two in org-id's scan raise duplicate-ID warnings **(Org)**.
- **Verdict:** the fixed IDs come with the anchor design. Root as a file-level drawer, anchors at level 1, is adaptable as a one-time whole-file diff.

### Clones and link-only headings

- **Writes:** each placement past the canonical one is one line, `**** [[id:X][Alice]]`, or `[[ref:X][Alice]]` for a reference (`org/serialize.ts:122-127`). The missing drawer is what marks it a placement. A link heading with a drawer is a block of its own (`main/org-sync/load.ts:551-573`).
- **Org:** a heading named Alice; `C-c C-o` jumps to the target **(Org)**. The drawer rule is invisible in Emacs: an `:ID:` added there turns the placement into a separate block holding a link. A child added under a link-only heading in Emacs lands under the heading's parent on load (`main/org-sync/load.ts:570`).
- **Verdict:** one full copy plus link lines is forced: Org has no transclusion. Reading a link-only heading with children as a wrapper is adaptable.

### The `ref:` link type

- **Writes:** `[[ref:UUID][label]]` for reference placements and every `Fields` binding (`docs/plans/fields-template-containers.md`, decision 3).
- **Org:** no such built-in type. Org reads it as a fuzzy link to a heading named `ref:UUID`: `C-c C-o` offers to create that heading, and export stops with "Unable to resolve link" **(Org)**. The org-ref package defines its own `ref:` for LaTeX cross-references **(Org)**.
- **Verdict:** the scheme is forced; it carries `is_reference`. Emacs can learn it in a few lines of elisp (below).

### The Library layout

- **Writes:** since 2026-09-27 a filed node (tagged, in two or more places, or only linked to) is written in full under `** Library`, and each other place holds a link line (`main/org-sync/serialize-data.ts:300-335`). Erika, written under 27 September, becomes `*** Erika  :person:` with her children in the Library; the day keeps `****** [[id:…][Erika]]` (`main/services/library-home.test.ts:90-93`).
- **Org:** Home and the days read as lists of links. The content sits in one flat list, in filing order (`main/services/library-filing.ts:148`). A person's notes sit away from the meeting where they were typed.
- **Verdict:** the user's decision (D1, `docs/plans/library-home-clones.md`), reversing O7. Clones force one full copy somewhere; the Library as its place is a product choice. The alternative, the full heading at the first own (`id:`) placement outside the Library, touches canonical-placement code that has lost data twice, so it sits with the decisions below.

### Tags and Properties: definitions, Fields, Template, Options

- **Writes:** definitions under Properties with `:TYPE: text`, `:MULTI: false`, `:VALUES: fixed` (`org/serialize.ts:219-238`). Under a tag, `**** Fields` (`:KIND: fields`, `:REQUIRED: <uuid> <uuid>`) holds `ref:` bindings, and `**** Template` holds `:KIND: template` (`e2e/workspace.ts:124-177`). Template copies under each tagged node carry `:TEMPLATE_TAG:` and `:TEMPLATE_SOURCE: <uuid>` (`org/serialize.ts:188-193`).
- **Org:** readable; the keys fold away **(Org)**. Forced by the schema features. `:REQUIRED:` and `:TEMPLATE_SOURCE:` are bare UUIDs; `:REQUIRED:` could name drawer keys.

### Search nodes

- **Writes:** `:KIND: search` and `:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["project"]}]}}` on one line (`org/serialize.ts:181-186`, `e2e/search-result.spec.ts`). Relation targets inside it are bare UUIDs (`main/org-sync/serialize-data.ts:51-72`).
- **Org:** a valid value that Emacs cannot run. Forced: the query language has relations and time criteria that Org's match syntax lacks.

### Calendar

- **Writes:** `*** 2026` / `**** 2026-09 September` / `***** 2026-09-24 Thursday`, Org's datetree names, found by the date they name (✅ 2026-10-14, `docs/plans/datetree-names.md`). Empty days are not written (`org/serialize.ts`). A new day, month or year goes in date order (change 6).
- **Org:** `org-capture`'s `file+olp+datetree` target under `Root`/`Calendar` files into Aleph's days **(Org)**: checked in Org 9.8.7 on a copy of `evalspace.org`, an existing day took the entry with no heading added, and a new one went between its neighbours.
- **Before:** `**** September` / `***** 24`, where a lone "24" in agenda, refile or imenu carried no date, and Emacs could not capture into the calendar.

### What breaks after an Emacs edit

**Fixed 2026-09-28** (changes 1–3 below): the preamble, other drawers, planning lines and indented drawers now survive a save. What follows is how it read before.

- **The preamble.** Lines before the first heading are dropped (`org/parse.ts:256-258`), and the writer emits none (`org/serialize.ts:8-9`). `#+title:`, `#+startup:` and a `-*-` line vanish on the next save.
- **Other drawers.** Any `:END:` line is taken as the end of a property drawer and swallowed (`org/parse.ts:189-192`). A `:LOGBOOK:` drawer keeps its first line and clock lines as note text and loses its `:END:`, so Org reads no drawer there **(Org)**.
- **Planning lines.** Only a bare `CLOSED:` is read (`org/parse.ts:173-183`). `SCHEDULED: <…>` becomes note text. When the entry has a drawer, the writer puts it after the drawer, where Org no longer reads it as planning **(Org)**. The agenda loses the date.
- **Indented drawers.** With `org-adapt-indentation` on, Emacs indents the drawers it inserts **(Org)**. Aleph reads them as note text (`org/parse.ts:186-189`), so an ID Emacs added is invisible.

## Low-risk changes, in order

| # | Change | Cost | What changes in the file |
|---|---|---|---|
| 1 | ✅ 2026-09-28. Keep the preamble: store the lines before `* Root` in a one-row table and write them back first. | Parser, a migration, writer. | Nothing today; `#+` lines survive. |
| 2 | ✅ 2026-09-28. `:END:` ends only the property drawer; a `SCHEDULED:` or `DEADLINE:` line under the heading is stored raw and written before the drawer. | One parser line and the `:END:` escape; a column and two writer lines. | Nothing in Aleph's own output. |
| 3 | ✅ 2026-09-28. Read an indented property drawer directly under a heading. | Parser only. | Such drawers move to column 0 on the next save. |
| 4 | ✅ 2026-09-28. Read `@`, `#` and `%` in tags (`org/heading-tags.ts:17`). | One regex and a test. | Nothing. Stops a silent loss. |
| 5 | ✅ 2026-09-28. Load a link-only heading with children as a wrapper. | A lookahead in `main/org-sync/load.ts:551-573`. | Those headings gain a drawer and keep their children. |
| 6 | ✅ 2026-09-28. Insert calendar blocks in date order, and sort existing ones in a load pass. | Small. | Days reorder once. |
| 7 | ✅ 2026-10-11 (autopilot). Give a user key that matches an Org or Aleph reserved name, ignoring case, the `slug@1a2b3c4d` form the reader already resolves (`org/slugify.ts`). The list, your answer of 2026-10-08 (the wider one), is Org 9.8.7's own: `org-special-properties`, `org-default-properties` and `org-effort-property` (`ORG_PROPERTY_KEYS`, `org/types.ts`), with Aleph's `RESERVED_KEYS`. A file from before keeps its plain key until the line is written again; both read. | Small. | Those keys' lines, once. None of `evalspace.org`'s 24 fields match. |
| 8 | ✅ 2026-09-28. Write `:REQUIRED:` as drawer keys, and read both forms. | Small. | `:REQUIRED:` lines, once. |

## Decisions for the user

These change the file broadly or touch fragile code:

- The Library layout.
- `:CREATED:` in local time: a whole-file diff, and a stamp then depends on the machine's time zone.
- ✅ Datetree names (2026-10-14, `docs/plans/datetree-names.md`); Root as a file-level drawer.
- Sticky IDs: keep any `:ID:` read from the file. Serves links from other files; conflicts with CLAUDE.md's lazy-ID rule.
- `:key+:` for later values; Org's one-space tag rule.
- A scheme of Aleph's own for `ref:`, if org-ref is in use. Each reference line changes once.

## Emacs companion

```elisp
(defvar aleph-workspace-files '("~/path/to/workspace.org"))

;; Follow Aleph's reference placements like id: links; export the label.
(with-eval-after-load 'ol
  (org-link-set-parameters
   "ref"
   :follow (lambda (id &rest _) (org-id-goto id))
   :export (lambda (_path desc &rest _) desc)))

;; Resolve id: links into the workspace from other files.
(with-eval-after-load 'org-id
  (setq org-id-extra-files aleph-workspace-files))

;; Aleph's tags do not inherit. Match that in the workspace buffer.
(add-hook 'org-mode-hook
          (lambda ()
            (when (and buffer-file-name
                       (member (expand-file-name buffer-file-name)
                               (mapcar #'expand-file-name aleph-workspace-files)))
              (setq-local org-use-tag-inheritance nil))))

;; A node's values are its Properties outline (docs/plans/fields-as-rows.md):
;; a child heading with :KIND: properties, a heading per property under it,
;; each value a heading under its property. These answer `org-entry-get' for
;; the node, so property matches, column view and sparse trees read them, a
;; link as its label and several values joined by a comma.
(require 'org)
(defun aleph--label (s)
  (if (string-match "\\`\\[\\[[^]]+\\]\\[\\(.*\\)\\]\\]\\'" s) (match-string 1 s) s))
(defun aleph-fields-here ()
  "The fields of the heading at point, as (NAME . VALUES joined by a comma)."
  (save-excursion
    (when (ignore-errors (org-back-to-heading t) t)
      (let ((level (org-current-level)) (end (save-excursion (org-end-of-subtree t t))) out)
        (outline-next-heading)
        (while (and (< (point) end) (> (org-current-level) level))
          (if (and (= (org-current-level) (1+ level))
                   (equal (org-entry-get nil "KIND") "properties"))
              (let ((pend (save-excursion (org-end-of-subtree t t))))
                (outline-next-heading)
                (while (< (point) pend)
                  (let ((name (aleph--label (org-get-heading t t t t))) (flevel (org-current-level))
                        (fend (save-excursion (org-end-of-subtree t t))) vals)
                    (outline-next-heading)
                    (while (< (point) fend)
                      (when (= (org-current-level) (1+ flevel)) (push (aleph--label (org-get-heading t t t t)) vals))
                      (outline-next-heading))
                    (push (cons name (string-join (nreverse vals) ", ")) out)))
                (goto-char end))
            (outline-next-heading)))
        (nreverse out)))))
(defun aleph--get (orig pom prop &rest args)
  (or (apply orig pom prop args)
      (and (stringp prop) (not (member prop org-special-properties)) (not (equal prop "KIND"))
           (org-with-point-at pom (cdr (assoc-string prop (aleph-fields-here) t))))))
(advice-add 'org-entry-get :around #'aleph--get)
(advice-add 'org-cached-entry-get :around #'aleph--get)

;; A Date value's agenda line names its node and its field (backlog #93):
;; the value's heading is the stamp alone, which the agenda strips, so its
;; line held a time and no words. The names follow the line's own text, and
;; your `org-agenda-prefix-format' stays as you set it.
(defun aleph--value-of (pom)
  "\"Node › field\" when POM is a value in a node's Properties outline, else nil."
  (org-with-point-at pom
    (save-excursion
      (when (and (ignore-errors (org-back-to-heading t) t) (org-up-heading-safe))
        (let ((field (org-link-display-format (org-get-heading t t t t))))
          (when (and (org-up-heading-safe)
                     (equal (org-entry-get nil "KIND") "properties")
                     (org-up-heading-safe))
            (format "%s › %s" (org-link-display-format (org-get-heading t t t t)) field)))))))
(defun aleph-agenda-name-values ()
  "Put each Date value's node and field on its agenda line."
  (let ((inhibit-read-only t))
    (save-excursion
      (goto-char (point-min))
      (while (not (eobp))
        (let* ((m (or (get-text-property (point) 'org-hd-marker) (get-text-property (point) 'org-marker)))
               (names (and (markerp m) (marker-buffer m) (aleph--value-of m))))
          (when names
            (end-of-line)
            (insert-and-inherit (if (memq (char-before) '(?\s ?\t)) "" " ") names)))
        (forward-line 1)))))
(add-hook 'org-agenda-finalize-hook #'aleph-agenda-name-values)
```

The last part is the helper of `docs/plans/fields-as-rows.md`, section 2.2, the
probe left out, and `org-cached-entry-get` advised as `org-entry-get` is: the
appendix's closure there called itself in a file loaded without
`lexical-binding`, as an `init.el` usually is. With it, `#+COLUMNS:
%25ITEM %director %rating` and Org's own `columnview` block list a node's
properties, and `rating>3` matches in the agenda and sparse trees. Without it
the file reads as plain Org: the Properties heading and its property headings
fold under the node, a value is a heading or a link line, and the agenda lists
a Date value from its stamp.

The agenda part (backlog #93, 2026-12-10) runs as the agenda finishes. A
line whose entry is a value heading under a node's Properties outline gets
the node's title and the field's name after its own text, "A film ›
screening", where it read "20:30......" alone, and a prefix with
breadcrumbs (`%b`) keeps them. The line keeps its marker, so Enter and Tab
still go to the value. Checked in `emacs --batch -Q`, Emacs 29.3 and its Org,
on an invented node with a Date value, with Org's own prefix and with one of
your own (`docs/cloud-runs.md`, 2026-12-10).

The `setq` replaces org-id's default, a pointer to `org-agenda-text-search-extra-files` **(Org)**. Once the preamble survives, a `#+TODO: TODO | DONE` line can pin Aleph's two keywords.
