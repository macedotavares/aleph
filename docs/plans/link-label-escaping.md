# Link labels that hold a `]`

The `TASKS.md` bug (found 2026-09-25, reproduced 2026-09-27): a mention of a
block titled "Q1 [draft]" draws a pill reading "Q1 [draft", with the last
`]` outside it as text. A label holding `]]` is cut the same way, and Emacs
reads both links wrong.

**Status: built 2026-09-28.**

## Cause

`[[id:W][Q1 [draft]]]` ends at its first `]]`, in every scanner here and in
Org. O5 fixed drawer values with Org's own convention (`escapeOrgLabel`,
`org-link-make-string`): a zero-width space breaks every `]]` inside a
label and follows a trailing `]`. Nothing else uses it: every other place
that builds a link writes the label raw, and the editor's link pattern
admits no `]` in a label at all.

## The change

One rule: **content holds the escaped label; every reader unescapes it.**

- **Builders escape.** `serializeEditorDOM` (pills → content), the wrapper
  content in `placements.ts`, `canonical.ts`, "link this" in `blocks.ts`,
  the rename patterns in `blocks.ts` (old and new label, escaped, so a
  rename finds the link it wrote), the value link in
  `PropertyValueOutlineItem`, and the heading-level placement link in
  `packages/org/src/serialize.ts`. The drawer-value writer already does.
- **Readers unescape.** The editor's link pattern accepts a `]` followed by
  the zero-width space inside a label, and `renderEditorHtml` /
  `setEditorContent` show the label unescaped. `tokenize` in
  `render-links.ts` (behind `contentToPlainText`, `blockTitleText`,
  `parseSoleLink`) unescapes the label it returns. `parseOrgLink` and
  `parseSolePlacementHeading` unescape through `flattenOrgLabel`, which
  unescapes its output. The drawer-value reader already does.
- **The round trip.** Content `[[id:W][Q1 [draft]​]]` renders a pill reading
  "Q1 [draft]"; the pill serializes back to the same string.
- **Legacy labels** written raw before this can't be told apart from a link
  followed by text, and stay as they read today. Nothing was lost: the
  stored text round-tripped even while it displayed wrong.

## Tests

- `packages/org`: a heading-level placement link with a bracketed label
  writes the escaped form and reads back the plain label.
- `editor-dom`: content → HTML → content is the identity for a bracketed
  label, and the pill shows it whole.
- `render-links`: `contentToPlainText` shows the plain label.
- e2e: mentioning a block titled "Q1 [draft]" shows the whole title in the
  pill, and the org file holds the escaped link.
