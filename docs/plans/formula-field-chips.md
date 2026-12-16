# Formula field chips (backlog #1562)

Plan for `macedotavares/aleph-backlog#1562`: a formula shows each property reference as a chip, with no `[@`, no `]` and no `@` on the screen, and the stored text stays as it is. Planned 2026-12-11 on `main` at `593195f5`, root version 0.1.74, `LOAD_VERSION` 39. Nothing was changed while planning.

One answer is the user's: the mark that says "this node's" (ASK FIRST, section 6). Steps 1 to 6 are the same for every answer. Step 7 applies it.

---

## 1. Goal and non-goals

### Goal

In every place where a formula's text is drawn in the desktop window, a property reference reads as one chip:

| Stored text (unchanged) | On screen today | On screen after |
|---|---|---|
| `[@[[id:…][Price]]]` | `[@Price]`, Price a link | one chip: Price, marked as this node's |
| `THIS[[[id:…][Price]]]` | `THIS[Price]` | the same chip as `[@Price]` |
| `[[id:…][invoice]][[[id:…][Total]]]` | `invoice[Total]`, two links | one chip in two parts: invoice, Total |
| `CHILDREN[[[id:…][Total]]]`, `ABOVE[…]` | `CHILDREN[Total]` | one chip in two parts: CHILDREN, Total |
| `[[id:…][Rent]]` (a plain link) | Rent, a link | Rent, a link, as today |

The chip is one piece of the text. The caret steps across it, a selection takes it whole, Backspace and Delete remove it whole. Typing `[`, `[@`, `list[` and every pick work as today, and the chip forms the moment the reference is complete. A rename changes the chip's label. Copy and paste carry the text form.

The places: a formula row while it is edited, a property's own formula row (at rest too, since it shows its text), a formula in a property's value while it is edited, a formula in a sentence (open, and closed with no value painted), and a formula's page title.

### Non-goals

- No change to the stored text, the canonical form, the lexer, the parser, the evaluator, the main process, any IPC channel, any statement, any migration, `LOAD_VERSION`, the snapshot or the `.org` files.
- No change to what the picker lists or writes, to pointing, or to `formula-assist.ts`.
- No chip in plain-text labels: Search results, crumbs, tab titles, the sidebar, Graph labels, a link to an unnamed formula, the MCP's answers. They hold text, and changing them would move stored labels.
- The phone. Its title for a formula with no value is built in [snapshot.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/snapshot.ts) (`formulaTitle`) and reads `Total =[@[[Unit price]]]*…`. A later item gives the phone the same chips: it calls the scanner this plan adds to `@aleph/shared` (`formulaFieldRefs`) and draws each span as its chip. This item does not touch the snapshot.
- No version change and no tag: this is a backlog item, as #1561, #1563 and #1567 were.

---

## 2. What a person sees: mocks

`⟦ ⟧` is a chip's ground. `│` is the thin line between a chip's two parts. `●` stands for the mark, drawn here as section 6's recommended option. `▏` is the caret. The example is invented: a tag `#invoice` with Unit price, Quantity and Total; Total is set by a formula; Invoice 1 holds 12 and 4, Invoice 2 holds 10 and 2.

### At rest

```
Today   Total's formula row     =[@Unit price]*[@Quantity]
After                           =⟦● Unit price⟧*⟦● Quantity⟧

Today   a sentence, closed      Sum so far 68
After                           Sum so far 68                      (unchanged: a closed formula shows its value)

Today   a formula row at rest   Sum   68
After                           Sum   68                           (unchanged: name and value)
```

### Under the caret

```
Today   sentence, open          Sum so far {=SUM(CHILDREN[Total])▏} → 68
After                           Sum so far {=SUM(⟦CHILDREN │ Total⟧)▏} → 68

Today   sentence, open          All invoices {=SUM(invoice[Total])▏} → 68
After                           All invoices {=SUM(⟦invoice │ Total⟧)▏} → 68

Caret beside a chip             =⟦● Unit price⟧▏*⟦● Quantity⟧
→ once                          =⟦● Unit price⟧*▏⟦● Quantity⟧
→ once more                     =⟦● Unit price⟧*((⟦● Quantity⟧))   (the chip selected, the caret hidden; #1642)
→ once more                     =⟦● Unit price⟧*⟦● Quantity⟧▏      (the caret past it)
Shift+← once                    =⟦● Unit price⟧*[⟦● Quantity⟧]     (the chip takes the selection's band, whole)
Backspace after a chip          =⟦● Unit price⟧*▏                  (the whole reference goes; Cmd+Z brings the chip back)
```

At rest the chip is one piece: the caret stands beside it, never inside. An arrow against it, or a press on it, selects it as an image's chip is selected (backlog #1642, As built); it opens in place only on a double press, or Enter with it selected (backlog #1640, As built).

### While typing

```
1  type [                =[▏                     the picker lists this node's properties, as today
2  type Uni              =[Uni▏                  plain text, picker filtered, as today
3  Enter (or ] )         =⟦● Unit price⟧▏        the pick writes @, the link and ]: the chip forms in the same frame
4  type *[@Qua then ]    =⟦● Unit price⟧*⟦● Quantity⟧▏

5  type SUM(inv, Enter   =SUM(invoice▏           invoice is a link, as today
6  type [                =SUM(invoice[▏          the picker lists the tag's properties
7  Enter on Total        =SUM(⟦invoice │ Total⟧▏
8  type )                =SUM(⟦invoice │ Total⟧)▏
```

Between steps 1 and 3 the brackets are on screen, because the reference is still being typed and is plain text. A reference typed with spaces inside its brackets (`[@ Price ]`) stays text and a link, since no pick writes that form.

One more visible change comes with this plan (decision D4): a formula's text is drawn as typed. Today a formula such as `=[@a] *[@b]* [@c]` loses its two `*` on screen once the row is drawn again, and b turns bold, because Org's emphasis rule runs over formula text. After this plan the `*` stay.

---

## 3. Decisions already made

Each is settled. The executor reopens none.

**D1. The chip is a window-side drawing of unchanged text.** The file and index keep `[@[[id:…][Price]]]`. Reason: the issue's outcome, and Emacs reads the file.

**D2. The DOM: a wrapper around the ordinary link pills, with the brackets kept as hidden text.**

```html
<span class="formula-field" contenteditable="false" data-field-of="list"><span class="formula-field-of"><span class="inline-link" contenteditable="false" data-link-id="…">invoice</span></span><span class="formula-field-mark">[</span><span class="inline-link" contenteditable="false" data-link-id="…">Total</span><span class="formula-field-mark">]</span></span>
```

- `data-field-of` is `this`, `children`, `above` or `list`.
- `.formula-field-of` holds the owner: the list's own pill, or the word as typed (`CHILDREN`). A `this` reference has no `.formula-field-of`: its first mark holds `[@`, or `THIS[` when typed that way.
- The pills are built by the code that builds every link pill (`linkHtml`, `buildPill`). There is no `PillLink` component; the pill is `span.inline-link`.
- Reason: with the bracket characters still in the DOM, `textContent`, every visible offset, `FormulaAssist`, `splitAtCursor`, `serializeEditorDOM`, rename following (`useAutoRenamePills` finds `.inline-link[data-link-id]` at any depth), link tints and click-to-open all work unchanged. This is FX5's own technique for `{=` and `}`. It is rule 10's decoration: a wrapper around the one pill primitive.
- Rejected: brackets absent from the DOM (every offset path would change); marks as loose siblings of the pill (the caret could stand between them; FX5 saw keys land in mark text); marks inside the pill (the pill's text is read as its label).

**D3. Chips come from the text's spelling, through one scanner in `@aleph/shared` built on the lexer's `tokenAt`.** Reason: a formula under the caret rarely parses, so chips drawn from the parsed tree would flicker back to brackets at each key. A unit test holds the scanner and the parser to the same spans for every sample that parses. Rules: the three or four tokens touch exactly (the form the picks write); the owner is an `id:` link, or the whole word THIS, CHILDREN or ABOVE in any case; `[` + link + `]` with no owner is no reference; a reference spelled inside a quoted string is no reference (the lexer reads the string as one token); where the lexer reads no token the scanner skips one character.

**D4. A formula's text is drawn as typed everywhere: text, whole links and field chips. No emphasis, no inline code, no auto-linked address.** Reason: FX5 already draws a sentence formula's body this way; formula rows still run Org's emphasis rule and hide the `*` of a multiplication. One function for rows, titles and bodies also makes the chip a direct child of its scope in every case, which the key handling and the repair rely on.

**D5. Hidden marks use `font-size: 0`.** Reason: the characters stay in the accessibility tree, so a screen reader hears the reference as the stored text spells it, as today. No `aria-label` is added, so no label goes stale when a property is renamed, and no new string exists.

**D6. Backspace after a chip and Delete before it remove the whole reference in one press**, through the editor's own insert path (`insertInto`), so it saves and undoes as typing. Reason: a link pill goes whole today (`deleteLinkBeforeCaret`, and the browser mid-sentence), and FX5's `removeChip` uses this path. Turning the chip back into `[@Price]` text would put back on screen what the item removes. This is not an open question. *Note (backlog #1640, 2026-12-16):* Backspace still takes a chip whole and never turns it back to text. A chip now opens in place on a deliberate gesture of its own, a double press or Enter with it selected, as its text with the picker on it, so one reference can be swapped or edited; see As built, #1640.

**D7. Plain ← and → beside a chip are handled in code (`chipBesideCursor` + `setCursorBesideChip`).** Reason: deterministic at every position, as file chips and FX5's chips are. Shift, Option and Cmd arrows, ↑ and ↓ stay the browser's. *Revised (backlog #1642, 2026-12-16):* the first arrow selects the chip, as an image's chip is selected, and a further arrow moves the caret past it; see As built, #1642.

**D8. The chip is kept right by a repair that redraws the scope from its own text.** After each input and each insert in a formula scope, the scanner's references are compared with the wrappers in the DOM; when they differ, the scope is drawn again from its text as typed and the caret is put back. Reason: `redrawMentionsOf` already redraws an editor being typed in this way; a draw from text is the one rule, so first paint, undo, paste and typing can never disagree.

**D9. A list reference is one chip in two parts, owner first, split by a 1 px line.** Two chips side by side were rejected: the caret could stand between them, and Backspace would take half a reference and leave text that does not parse.

**D10. Chip look.** Ground `--accent-wash` (the tag chip's ground), corners `--radius-xs`, 4 px (`--space-2`) of room at each side, `box-decoration-break: clone`, no vertical padding or margin, so a line keeps its height (inline code, D46, is the precedent). The pills inside keep their ink; their hairline is transparent at rest and shows on hover. The owner word is in `--ink-muted`. No new token.

**D11. No pill inside a field chip shows a faint value.** Reason: FX4 2.15's rule, now keyed on the wrapper.

**D12. No new user-facing string.** Reason: D5. `docs/copy-audit.md` gains no row.

**D13. No new gesture in the efficiency catalogue, and no budget change.** Reason: the change adds no IPC call, no statement and no React render; the catalogue's step "type a formula in a value" waits on the editor's `textContent`, which still holds the brackets.

**D14. Out of scope surfaces that draw through `renderLinksHTML`** (a group's head in [GroupHead.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/GroupHead.tsx), a row drawn as a pill in [PillWidget.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PillWidget.tsx)). Reason: they draw labels; step 8's walk records what they show for a formula, and a follow-up is filed if one shows brackets.

---

## 4. Ordered steps

Work on `main`. Commit once, at step 8, with the hooks. Before writing each helper run `pnpm find-similar <words>` from the repo root; planning found only these to reuse: `inFieldBrackets` ([formula-link-values.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-link-values.ts)), `writtenText` and `formulaBodyPieces` ([inline-formula-dom.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/inline-formula-dom.ts)), `chipBesideCursor`, `setCursorBesideChip`, `setCursorAt`, `getCursorOffset` ([editor-dom.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/editor-dom.ts)), `removeChip` ([inline-formula-edit.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/inline-formula-edit.ts)). No field-reference scanner exists.

File-size room, measured: `editor-dom.ts` 1,934 of 1,972 lines (38 free); `useBlockEditor.ts` 1,614 of 1,625 (11 free); `useRowContent.tsx` 967 of 1,000 (untouched by this plan). Every other touched file is under 530 lines.

### Step 1. The scanner, in shared

Files: new [field-refs.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/field-refs.ts) and `field-refs.test.ts` beside it; one export line in [formula/index.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/index.ts); the Exports line of [formula/README.md](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/README.md).

```ts
export type FieldRefOwner = 'this' | 'children' | 'above' | 'list'
export interface FieldRef {
  readonly from: number                              // the owner's first character, or the `[` of `[@`
  readonly to: number                                // just past the `]`
  readonly of: FieldRefOwner
  readonly owner: readonly [number, number] | null   // the list's link or the word; null for `[@`
  readonly open: readonly [number, number]           // `[@` or `[`
  readonly field: readonly [number, number]          // the property's link
}
export function formulaFieldRefs(text: string, from: number, options: FormulaOptions): FieldRef[]
```

Walk with `tokenAt(text, i, options)` from [lex.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/lex.ts). A token's kind is its `t`: `'[@'`, `'['`, `']'`, `'link'`, `'ident'`. Keep the previous token only when it ends where the current one starts. A reference is: `[@` + `link` + `]`; or previous `link` + `[` + `link` + `]`; or previous `ident` whose `name.toUpperCase()` is in `FORMULA_WORDS` + `[` + `link` + `]`. Each next token must start exactly where the one before ends. `THIS` gives `of: 'this'` with its word as `owner`. On `null` from `tokenAt`, advance one character and forget the previous token. Stop at the `end` token.

Tests (written first; the file fails to import before the code exists):
- `=[@L]*[@L]` gives two `this` references with the right spans (L stands for a full `[[id:a][Unit price]]`).
- `=SUM(L[L])` gives one `list`; `=SUM(CHILDREN[L])`, `children[L]`, `ABOVE[L]`, `THIS[L]` give `children`, `children`, `above`, `this`.
- No reference for: `=[L]`; `="[@L]"`; `=[@ L]`; `=[@L ]`; `=xCHILDREN[L]`; `=SUM(L [L])`; `=[@Unit price]` (a name with no link); `=[@L` (unclosed).
- A text that does not parse still gives its complete references: `=[@L]*(`.
- Agreement: for every sample above that `parseFormula` reads with no error, the spans of the tree's `field` nodes equal the scanner's spans (walk the tree; read the result type in [parse.ts](/Users/migueltavares/Documents/claude/aleph/packages/shared/src/formula/parse.ts)). The spaced forms are the stated exception: the parser has a field node, the scanner has none.

Check: `cd packages/shared && pnpm exec vitest run src/formula` passes: 19 files, 630 tests plus the new ones (baseline measured today: 18 files, 630 tests).

### Step 2. The chip's shape, in the window

Files: new [formula-field-dom.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-field-dom.ts) and `formula-field-dom.test.ts`; [inline-formula-dom.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/inline-formula-dom.ts); the Exports line of `packages/desktop/src/lib/README.md`.

`formula-field-dom.ts` imports from `@aleph/shared` and `./formula-text.js` only. It must import neither `editor-dom.ts`, `render-links.ts` nor `inline-formula-dom.ts`. It holds:

- `FIELD_CHIP_CLASS = 'formula-field'`, `FORMULA_TEXT_ATTR = 'data-formula-text'`.
- `BodyPiece` (the type) and `writtenText(node)`, both moved here from `inline-formula-dom.ts`, which imports them back and keeps exporting `BodyPiece`. Move, do not copy.
- `interface FieldPart { kind: 'field'; of: FieldRefOwner; owner: Extract<BodyPiece, { kind: 'link' }> | string | null; lead: string; field: Extract<BodyPiece, { kind: 'link' }> }`. `owner` is the list's link piece, or the word as typed for `children` and `above`, or null for `this`. `lead` is the hidden text before the property: `[` for a list or a word, and `[@` or `THIS[` as typed for `this`.
- `formulaTextParts(shown: string, from: number): Array<BodyPiece | FieldPart>`: the references `formulaFieldRefs(shown, from, workspaceFormulaOptions())` finds become `FieldPart`s; everything else goes through the loop now in `formulaBodyPieces` (text as typed, each link one whole piece), which moves here. Each link piece comes from `linkPieces(slice, { formulas: false })[0]`, as that loop does today; a reference whose property or list piece is not of kind `link` stays text and pieces.
- `fieldPartText(part)`: owner label or word, then `lead`, then the property's label, then `]`.
- `fieldChipHtml(part, pieceHtml)` and `appendFieldChip(parent, part, appendPiece)`: the DOM of D2, the callbacks drawing the link pieces, as `formulaChipHtml` and `appendFormulaChip` take theirs. No whitespace between the children.
- `isFieldChip(node)`, and `holdsFormulaText(el)`: `el.closest('.is-formula') !== null || el.hasAttribute(FORMULA_TEXT_ATTR)`.
- `fieldChipSignatures(scope)`: `writtenText` of each `:scope > .formula-field`, in order.

In `inline-formula-dom.ts`: `formulaChipText`, `formulaChipHtml` and `appendFormulaChip` build from `formulaTextParts(shownInlineBody(stored), 0)`; a `FieldPart` draws through `fieldChipHtml` / `appendFieldChip` and counts through `fieldPartText`; `edges` treats it as a non-text piece (lead and trail zero-width space). Export a new `appendBodyText(body, shown, appendPiece)` that fills a body from shown text with those edges; `appendFormulaChip` calls it.

Tests (fail first): parts for the three example formulas; `fieldChipHtml` and `appendFieldChip` give the same `outerHTML`; the chip's `textContent` equals `fieldPartText`; `writtenText` of a built chip equals the reference's text; `formulaChipText(stored)` equals the built chip's `textContent` for a body that starts and ends with a reference; in [inline-formula-dom.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/inline-formula-dom.test.ts), `readFormulaChip` of a chip holding `SUM(CHILDREN[L])` returns the same stored body.

Check: `cd packages/desktop && pnpm test:guarded src/lib/formula-field-dom.test.ts src/lib/inline-formula-dom.test.ts src/lib/inline-formula-edit.test.ts src/lib/inline-formula-live.test.ts` passes.

### Step 3. Draw it in every formula scope

Files: [editor-dom.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/editor-dom.ts) (at most 30 added lines), [editor-dom.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/editor-dom.test.ts), [useTitleEditor.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useTitleEditor.ts), [outliner.css](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/styles/outliner.css).

In `editor-dom.ts`:
1. A private `appendFormulaText(host, content, from)`: for each part of `formulaTextParts(content, from)`, a text piece appends one text node, a link piece goes through `appendPieces(host, [piece])`, a `FieldPart` through `appendFieldChip(host, part, appendBodyPiece)`.
2. `setEditorContent`: when `holdsFormulaText(el)`, call `appendFormulaText(el, content, splitFormula(content)?.bodyFrom ?? content.length)` in place of the `appendPieces` line. `ensureTrailingTextNode` still runs.
3. `renderEditorHtml`: when `opts.formulas === false` (only a formula row passes it, from [useRowContent.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowContent.tsx) line 818), return the same structure as a string: text escaped, a link through `piecesHtml([piece])`, a `FieldPart` through `fieldChipHtml`, and one trailing zero-width space when the last part is a link or a field. Update the option's comment.
4. `insertContentAtCursor`: when `holdsFormulaText(el)`, fill the fragment with `appendFormulaText(fragment, content, 0)`.
5. `readEditor`'s `walk`: a branch before the emphasis branch: `isFieldChip(child)` reads as one island, `island(child, { kind: 'field', text: writtenText(child), label: child.textContent ?? '', node: child, em }, label)`. Add that member to `ReadPiece`; `toInlinePiece` returns `{ kind: 'raw', text: p.text, em: p.em }` for it; `isAtom` includes it. `visibleLength`, `pieceText` and `rebuildEditor` then work through `label` and `node` as they do for a link.
6. Islands: add `.formula-field` to `ATOMIC_ISLANDS`, and make `atomicIslandAround` return the outermost island under `root` (walk up while the island's parent has a closer island inside `root`). Extend `CLOSED_CHIP` to `` `.${FORMULA_CHIP_CLASS}:not(.is-open), .${FIELD_CHIP_CLASS}` `` so `locateVisibleOffset` counts a field chip once, whole.

In `useTitleEditor.ts`: the effect at lines 92 to 96 also sets `FORMULA_TEXT_ATTR` on the title when `isFormula`, and removes it otherwise, before the first paint reads it.

In `outliner.css`, after the sentence formula's rules (about line 650), the base rules of D10 and D5:

```css
.formula-field {
  background: var(--accent-wash);
  border-radius: var(--radius-xs);
  padding-inline: var(--space-2);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  cursor: text;
  user-select: none;
}
.formula-field-mark { font-size: 0; }
.formula-field .inline-link { border-bottom-color: transparent; }
.formula-field .inline-link:hover { border-bottom-color: var(--link-tint, var(--accent)); }
.formula-field-of {
  color: var(--ink-muted);
  border-inline-end: 1px solid var(--accent-edge);
  padding-inline-end: var(--space-2);
  margin-inline-end: var(--space-2);
}
```

Tests (fail first, in `editor-dom.test.ts`, with the host inside a `.is-formula` element):
- `setEditorContent` of `Total =[@L]*[@L]` gives two `:scope > .formula-field[data-field-of="this"]`, and `serializeEditorDOM` returns the same text.
- `renderEditorHtml(x, { formulas: false })` set as `innerHTML` equals what `setEditorContent` builds, for the three examples and for a formula ending in a reference.
- `textContent` equals `contentToVisibleText(x)`.
- `setCursorAt` at an offset inside a chip's text lands beside the chip, and `getCursorOffset` after a chip counts its whole text.
- `=2 *3* 4` builds no `.em` element and its text holds both `*`.
- A host outside a formula (`=[@L]` in a plain row) builds no `.formula-field`.

Check: `pnpm test:guarded src/lib/editor-dom.test.ts src/lib/render-links.test.ts src/lib/formula-assist.test.ts src/lib/formula-field-dom.test.ts` passes; `wc -l src/lib/editor-dom.ts` is 1,972 or less.

### Step 4. Keep it right while typing and picking

Files: new [formula-field-edit.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-field-edit.ts) and `formula-field-edit.test.ts`; [useBlockEditor.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/hooks/useBlockEditor.ts) (3 lines); `useTitleEditor.ts` (3 lines); [formula-link-values.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/formula-link-values.ts).

`formula-field-edit.ts` may import `editor-dom.ts`, `inline-formula-dom.ts`, `formula-field-dom.ts` and `insert-link.ts`. None of those imports it back.

`repairFieldChips(el: HTMLElement): void`:
1. Scopes: `[el]` when `holdsFormulaText(el)`; otherwise each `.inline-formula.is-open > .formula-body` in `el`.
2. For a scope, `text = serializeEditorDOM(scope)`; `from` is `splitFormula(text)?.bodyFrom ?? text.length` for a row or title scope and `0` for a body.
3. Wanted: `formulaFieldRefs(text, from, workspaceFormulaOptions()).map((r) => text.slice(r.from, r.to))`. Held: `fieldChipSignatures(scope)`. Equal arrays: leave the scope alone.
4. Otherwise redraw. Before: when the caret is inside the scope, count the scope's characters before it with zero-width spaces left out (a range from the scope's start to the caret, `toString()`, strip `\u200B`); and keep each pill's `data-formula-value` by its `data-link-id`. Draw: a row or title scope through `setEditorContent(scope, text)`; a body through `body.replaceChildren()` then `appendBodyText(body, text, appendBodyPiece)`. After: put each kept `data-formula-value` back on the pills outside field chips; put the caret after the same count of characters, zero-width spaces left out, taking any zero-width space that stands right there, through `setCursorAt(el, offsetOfScopeIn(el) + index)`.

Wire it:
- `useBlockEditor.ts`, input path (line 1191 area): `if (formulaRef.current !== undefined || inFormula) repairFieldChips(el)`, skipped while `e.nativeEvent.isComposing`. A plain row pays nothing.
- `useBlockEditor.ts`, the `takeInserts` callback (line 627): `repairFieldChips(el)` as its first line, before `serializeEditorDOM`.
- `useTitleEditor.ts`: the same two calls, in `handleInput` (`if (formulaRef.current || inFormula)`) and in its `takeInserts` callback (line 149).

`formula-link-values.ts`: `inFieldBrackets` also returns true when `link.closest('.formula-field') !== null`.

Tests (fail first): `[@`, a pill and `]` as loose nodes in a `.is-formula` host become one chip after `repairFieldChips`, with the caret right after it; a pick's shape (text `=[`, then inserted `@`, pill, `]`) the same; `invoice` pill, `[`, pill, `]` become one `list` chip; a letter typed before `CHILDREN` in a chip's text (build the DOM that leaves) dissolves the chip to text and pills; a scope whose chips match is left with the same node objects; an open sentence body is repaired and the row around it is untouched; a pill outside a chip keeps its `data-formula-value` across a redraw and a pill inside a chip has none.

Check: `pnpm test:guarded src/lib/formula-field-edit.test.ts src/lib/editor-dom.test.ts src/lib/formula-assist.test.ts` passes; `wc -l src/hooks/useBlockEditor.ts` is 1,625 or less.

### Step 5. Keys and selection

Files: `formula-field-edit.ts` and its test; [useRowEditor.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outline-item/useRowEditor.tsx) line 431; [HoistTitle.tsx](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/outliner/HoistTitle.tsx) line 298; [selection-atoms.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/selection-atoms.ts) and its test; `outliner.css`.

First, a scratch probe (a throwaway spec in the scratchpad with a name of its own, against the step 8 scratch build recipe, per `docs/testing.md`): in a formula row holding one chip, record what ←, →, Backspace, Delete and a typed letter do at each side of the chip with no key handler added, and what a letter typed between two chips with nothing between them does. Write the results into the plan's "As built". They change no decision; a typed letter landing inside a chip is a stop condition.

`fieldChipKeyDown(el: HTMLElement, e: { key; shiftKey; altKey; metaKey; ctrlKey; preventDefault(): void; nativeEvent?: { isComposing: boolean } }): boolean`:
- False unless the key is ArrowLeft, ArrowRight, Backspace or Delete with no modifier, no composition, and a collapsed caret.
- The scope is `el` when `holdsFormulaText(el)`, otherwise the `.formula-body` of the open sentence chip holding the caret; none: false.
- `side` is `right` for ArrowRight and Delete, `left` for ArrowLeft and Backspace. `chip = chipBesideCursor(scope, side, isFieldChip)`; none: false.
- An arrow: `setCursorBesideChip(chip, side)` (after the chip for →, before it for ←).
- Backspace or Delete: `setCursorBesideChip(chip, 'left')`, `from = getCursorOffset(el)`, `insertInto(el, { content: '', from, to: from + chip.textContent.length })`, as `removeChip` does.
- `e.preventDefault()`, return true.

Wire it: `useRowEditor.tsx` line 431 becomes `if (onFormulaKeyDown(e) || onInlineFormulaKeyDown(e) || (divRef.current !== null && fieldChipKeyDown(divRef.current, e))) return`. `HoistTitle.tsx` line 298 becomes `if (!onInlineFormulaKeyDown(e) && !fieldChipKeyDown(e.currentTarget, e)) handleKeyDown(e)`. The picker's keys and the sentence chip's keys keep their turn first.

`selection-atoms.ts`: add `.formula-field` to `ATOMS`, and `atomsInRange` skips an atom whose `parentElement.closest('.formula-field')` is not null, so the band is drawn once. `outliner.css`: add `.formula-field[data-in-selection]` to the rule lists at lines 2500 to 2506 where `.inline-formula[data-in-selection]:not(.is-open)` stands.

Tests (fail first): each of the four keys at each side; no action with Shift held, with a selection, or with text between caret and chip; Backspace sends one insert covering the chip's whole text; in an open sentence body the key acts on the body's chip; `atomsInRange` returns the wrapper once and no pill inside it.

Check: `pnpm test:guarded src/lib/formula-field-edit.test.ts src/lib/selection-atoms.test.ts src/lib/inline-formula-edit.test.ts` passes.

### Step 6. The e2e spec and the pixels

Files: new `packages/desktop/e2e/formula-field-chips.spec.ts`; new `packages/desktop/e2e/formula-sales.ts`, which takes the `SALES` fixture, its constants and the locators the new spec needs out of [formula-fields.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/formula-fields.spec.ts) (move, do not copy: jscpd counts copies); `formula-fields.spec.ts` imports them.

Tests, each failing on a build without steps 1 to 5:
1. A property's formula at rest shows two `.formula-field[data-field-of="this"]`; every `.formula-field-mark` has a client width of 0; the file's text is the same before and after the page opens, and holds `[@[[id:`.
2. `[`, Enter on a property: the chip forms, the caret is after it (a typed `*` lands after it), `*[@` + a name + `]` makes the second, and the value works out.
3. In a sentence: `{=SUM(` + the tag picked + `[` + Total picked gives `.formula-field[data-field-of="list"]`; Enter shows the sum. `CHILDREN[` + pick gives `data-field-of="children"`.
4. ← crosses a chip in one press; Backspace after a chip removes the whole reference and the file holds no `[@` for it; Cmd+Z brings the chip back; Delete before a chip removes it.
5. Shift+→ over a chip: the wrapper has `data-in-selection`, the pill inside has none. Copy with the formula selected puts `[@[[id:` in the clipboard's text; pasted into another formula it draws chips.
6. Rename the property on its own page: the chip's label follows, and the file holds the new label inside `[@[[id:…][…]]]`.
7. `=[@a] *[@b]* [@c]` typed, the row left and opened again: both `*` are in the editor's text and the editor holds no `.em`.
8. A formula's page title shows chips.
9. Pixels, in both themes (`e2e/ink.ts`; name the fixture's property with capitals and digits, such as `X10`): the chip label's digits stand on the baseline of digits outside the chip within 0.75 px (`textInk`, `centreBelow`); the row's height equals the height of the same row drawn with the reference as plain text within 0.5 px; the chip ground's colour (`mainColour` in its 4 px side room) resolves to `--accent-wash`. Print the ground's `colourDistance` from the row's ground in each theme for the record.

Check: the step 8 e2e command passes for this spec and for `formula-fields.spec.ts`.

### Step 7. The mark (needs the answer to section 6)

File: `outliner.css`, after step 3's rules. Exactly one of:

- **A, the dot (recommended):**
  ```css
  .formula-field[data-field-of='this']::before {
    content: '';
    display: inline-block;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--ink-muted);
    margin-inline-end: var(--space-2);
    vertical-align: calc(0.5cap - 2.5px);
  }
  ```
  The `vertical-align` puts the dot's centre at half the capitals' height, from the face's own metrics. Add to spec test 9: the dot's ink centre (`elementInk` clipped to the 5 px before the label) is within 0.75 px of the label's capitals' centre, in both themes.
- **B, the word:** `.formula-field[data-field-of='this']::before { content: 'THIS'; color: var(--ink-muted); border-inline-end: 1px solid var(--accent-edge); padding-inline-end: var(--space-2); margin-inline-end: var(--space-2); }`. No extra pixel test.
- **C, no mark:** no rule.

Check: spec test 9 passes in both themes.

### Step 8. Docs, the whole item, the walk, the commit

Docs, in the same commit:
- [design-system.md](/Users/migueltavares/Documents/claude/aleph/docs/design-system.md): a row **D154** after D153 (line 1088), in D153's form: no new primitive and no new token; the wrapper, the hidden marks, the ground, the two parts, the mark chosen; the states and motion of section 5; the measures of spec test 9.
- [engine.md](/Users/migueltavares/Documents/claude/aleph/docs/engine.md), Formulas, after "Picking and pointing": one paragraph: a reference is drawn as a chip by the window from `formulaFieldRefs`, nothing of it is written or kept, a formula's text is drawn as typed, and the tests that hold it.
- [spec.md](/Users/migueltavares/Documents/claude/aleph/docs/spec.md): grep it for `[@`, and bring any sentence that says how a formula's reference looks on screen to the chip.
- The plan file gains "As built" with the probe's results and anything that differed.

Then section 7's commands, the Try it walk of section 8 on the scratch build by an agent, and one commit: `feat(formula): a property reference in a formula shows as a chip, its brackets off the screen (backlog #1562)`, body ending `Closes macedotavares/aleph-backlog#1562` and `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. The main session pushes, posts the `Status:` comment, and rebuilds the user's Aleph; the executor does none of those.

---

## 5. States and motion (for D154)

| State | What shows | Motion |
|---|---|---|
| A reference being typed | Plain text and a link, brackets visible | None: typing is still (Motion rule 1) |
| The chip forms (a pick, a typed `]`, a paste, undo) | Ground, parts and mark at once | Instant, in the frame of the key (rules 1 and 6) |
| At rest | D10's look | None |
| Pointer on a part's link | The link's hairline shows | As every link's hover today |
| Covered by a selection | D56's band, whole | Instant, as every atom |
| Removed (Backspace, Delete, a cut) | Gone, the text closes up | Instant |
| A reference that stops being one | Back to text and links | Instant |
| Reduced motion | The same | Nothing moves in any state |

---

## 6. ASK FIRST: the mark for "this node's"

**What is being decided, and why now.** With `[@ ]` gone from the screen, the chip needs a way to say that a property is read from the node the formula sits on. The answer is needed before step 7; everything else is built the same way for every answer.

**What you see today, and what each option changes.**

| | Total's formula | A list's property |
|---|---|---|
| Today | `=[@Unit price]*[@Quantity]` | `SUM(invoice[Total])` |
| A, a dot | `=⟦● Unit price⟧*⟦● Quantity⟧` | `SUM(⟦invoice │ Total⟧)` |
| B, the word THIS | `=⟦THIS │ Unit price⟧*⟦THIS │ Quantity⟧` | `SUM(⟦invoice │ Total⟧)` |
| C, no mark | `=⟦Unit price⟧*⟦Quantity⟧` | `SUM(⟦invoice │ Total⟧)` |

The list form is the same in all three: one chip, the list first, then its property.

**A scenario.** On the page of the property Total you read its formula to check it. Each invoice works out its own Total from its own Unit price and Quantity. Further down, a sentence sums Total across every invoice. The mark is what tells the first kind of reference from the second, and from a plain link to a node that happens to be called Quantity.

**Each option.**

| | For you | To build | Can break, and what catches it | Later |
|---|---|---|---|---|
| **A, a dot** | The commonest reference stays the shortest: the dot adds about 9 px, one letter's width at the 15 px body size. The dot is the row's bullet in small, so it reads as "this row's". It is a symbol to learn once. | One CSS rule of 8 lines and one pixel test. | The dot sitting off the text's centre; the pixel test holds it within 0.75 px in both themes. | A change of shape or size is that one rule. |
| **B, the word THIS** | Nothing to learn: every chip reads owner, then property, and THIS is the language's own word (`THIS[Price]` is valid if typed). Each reference grows by about 45 px, five letters' width; the example formula grows by about 90 px, so long formulas wrap sooner. | One CSS rule, no pixel test. | Nothing new. | The same one rule. |
| **C, no mark** | The shortest. A chip `Quantity` and a plain link to a node called Quantity then differ only by the chip's ground, which by the tokens stands about 0.04 from the page in the light theme; a colour reads on its own from about 0.07. | Nothing. | The ground being too faint to tell the two apart; step 6 prints the measured distance. | Adding a mark later is one rule. |

**Recommendation: A.** The reference a formula uses most stays compact, and it still carries a mark that a plain link lacks.

**The from-scratch view.** All three are the from-scratch design: one chip structure, with the mark drawn by one CSS rule over it. None is a patch, and moving from one to another later costs that one rule.

Picker labels: "A dot" (short and marked; one symbol to learn), "The word THIS" (nothing to learn; five letters wider each), "No mark" (shortest; told apart by the ground alone).

---

## 7. Verification

Unit tests are listed in each step; each is written before its code and fails without it. Commands, run the project's way:

| Command | Where | Expect |
|---|---|---|
| `pnpm exec vitest run src/formula` | `packages/shared` | 19 files pass; 630 tests plus step 1's (today: 18 files, 630 tests, under 1 s) |
| `pnpm test:guarded src/lib/formula-field-dom.test.ts src/lib/formula-field-edit.test.ts src/lib/editor-dom.test.ts src/lib/inline-formula-dom.test.ts src/lib/inline-formula-edit.test.ts src/lib/inline-formula-live.test.ts src/lib/formula-assist.test.ts src/lib/render-links.test.ts src/lib/selection-atoms.test.ts` | `packages/desktop` | 9 files pass; 177 tests plus the new ones (today: 7 files, 177 tests, about 2 s). Never plain `pnpm test`. |
| `pnpm typecheck` | repo root | no error |
| `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js <each touched file>` | repo root | no new finding, no `eslint-disable` added |
| `pnpm check:ratchet` and `pnpm check:readmes` | repo root | pass; no counter above its ceiling; `editor-dom.ts` ≤ 1,972 lines, `useBlockEditor.ts` ≤ 1,625 |
| Scratch build: `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release` | `packages/desktop` | a build in the scratchpad, about 1 min. Never into `release/`. |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/formula-field-chips.spec.ts e2e/formula-rows.spec.ts e2e/formula-fields.spec.ts e2e/formula-picker.spec.ts e2e/formula-pointing.spec.ts e2e/formula-in-a-sentence.spec.ts e2e/pill-backspace.spec.ts e2e/selection.spec.ts --workers=1` | `packages/desktop` | all pass, about 4 min. Stop a test's app by its pid. |
| `git diff --stat` | repo root | no file under `packages/desktop/electron/`, `packages/org/` or `packages/api/`; no `.org` fixture changed |

The full unit suite and the full e2e suite are not run. The budgets are not run (D13); the main session decides if it wants the two formula typing steps measured.

---

## 8. Try it (an agent walks these on the scratch build first, corrects any step's wording to what the build does, then they go to the user)

1. On today's page type `Invoice 1 #invoice`, and give the tag three number properties: Unit price, Quantity, Total. Set Unit price 12 and Quantity 4.
2. Open Total's page, choose Set by · Formula, and after the `=` type `[`. The picker lists Unit price and Quantity. Press Enter on Unit price. Expect: one chip reading Unit price with its mark, no bracket and no `@`, the caret after it.
3. Type `*[@Qua` then `]`. Expect: a second chip, Quantity.
4. Press ← twice. Expect: the caret crosses the chip in one press and stands before the `*`.
5. Press → then Backspace. Expect: the whole Quantity chip goes. Press Cmd+Z. Expect: it is back, as a chip.
6. Go back to Invoice 1. Expect: Total shows 48.
7. Add `Invoice 2 #invoice` with 10 and 2. On a new row type `All invoices {=SUM(inv`, Enter on the tag, `[`, Enter on Total, `)`, Enter. Expect: while open, one chip in two parts, invoice and Total; closed, the row reads `All invoices 68`.
8. Rename Quantity to Qty on its page, then open Total's page. Expect: the chip reads Qty.
9. Open the workspace's file for Total in a text editor. Expect: `=[@[[id:…][Unit price]]]*[@[[id:…][Qty]]]`.

---

## 9. Risks and stop conditions

Stop and report, with what was seen, when:

1. Step 5's probe shows a typed letter landing inside a chip, or the caret unable to stand beside a chip at a row's start or end after `ensureTrailingTextNode`.
2. `editor-dom.ts` or `useBlockEditor.ts` would pass its ceiling, or any ratchet counter would rise. No `ratchet:` commit, no `--no-verify`, no new suppression.
3. An existing unit test or e2e spec fails for a reason other than the two intended changes (a `.formula-field` wrapper around a reference's nodes; no emphasis, code or auto-link in a formula's text). An assertion may be updated only for those two.
4. `host.textContent` no longer equals `contentToVisibleText(content)` for any formula sample, or the picker opens at a wrong offset in `formula-picker.spec.ts`.
5. The scanner and the parser disagree on a sample that parses, outside the spaced forms.
6. Spec test 9 fails after the CSS of D10 and step 7 as written. Do not tune by eye.
7. A caret lands at a wrong place after a redraw in a case the count of step 4 does not cover.
8. The change turns out to need a file under `electron/`, an IPC channel, or a change to `formula-assist.ts` beyond none.

Known limits, accepted: two chips with nothing between them share today's limit of two adjacent pills (the probe records what typing there does); the repair compares references in order by their text, so a broken chip and a new identical unwrapped one appearing in a single input would go unnoticed until the next draw.

---

## 10. What reading could not settle

- How Chromium moves the caret and places typed text beside the nested wrapper. Step 5's probe records it.
- That the `*` of a multiplication vanish on a build today. It is read from the pieces `linkPieces` returns for the shown text; spec test 7 shows it failing before the change.
- What a screen reader says for `font-size: 0` marks inside a contenteditable. Worth one VoiceOver pass by the main session.
- What `renderLinksHTML`'s two surfaces show for a formula node (D14).
- Which existing e2e assertions depend on the old DOM. The run in section 7 tells.
- The chip ground's measured distance from the page; the 0.04 is computed from the tokens with `--light-drop` unknown.
- Whether ESLint's complexity count for `readEditor` reads the new branch as a new finding. The lint command tells; stop condition 2 applies.
- That `0.5cap` centres the dot within 0.75 px in the bundled faces. The pixel test decides.

Found while planning, outside this item, for the main session to file: the phone's snapshot title for a formula ([snapshot.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/snapshot.ts), `formulaTitle`) also reads the text through `linkPieces` with emphasis, so `=2 *3* 4` reaches the phone as `=2 3 4`.

---

## 11. Open questions

1. The mark for "this node's": A (a dot), B (the word THIS) or C (no mark). Section 6 holds the brief; the recommendation is A.

---

## As built (2026-12-16)

Built on `main` after `3e30c27b`, in the eight steps, with the answer B (THIS).

**Step 5's probe** (a throwaway spec in the executor's scratchpad, on the scratch build, the app's key handlers held off by a capture listener on the window, then on):

| Where the caret stood | ← | → | Backspace | Delete | a letter |
|---|---|---|---|---|---|
| before a chip mid-formula (`=1+⟦…⟧*2`) | one character left | crosses the chip | the `+` before it | the whole chip | lands before the chip, outside it |
| after it | crosses the chip | one character right | the whole chip | the `*` after it | lands after the chip, outside it |
| a chip ending the formula, after it | crosses it | onto the trailing space | the whole chip | nothing | lands after it, outside it |
| between two chips with nothing between | | | | | lands between them, as text |

Chromium alone already crossed and removed the chip whole; the handler of D6 and D7 does the same with the caret placed on the node, and its Backspace and Delete go through the insert path, so they save and undo as typing. No typed letter landed inside a chip, and the caret stood beside a chip at a formula's start (after `=`) and end (on the trailing space): no stop condition fired.

**What differs from the plan**

- The design-system row is **D159**: D158 went to the settings window on 2026-12-15.
- A chip in a range selection takes its band as a file chip does (`background-image` over its ground), not from the link's `::before`: under answer B that pseudo-element draws THIS.
- `formulaBodyPieces` already read through `typedPieces` (backlog #1569), so the text between references goes through `typedPieces`.
- The first paint's HTML is `formulaTextHtml` in `render-links.ts`, beside the other HTML builders; `renderEditorHtml` calls it for `formulas: false`.
- The repair compares the chips with `fieldRefTexts` (the references the draw can make a chip of), so a reference whose link reads as no node's link never redraws its scope at every key. It draws from the scope's text with zero-width spaces left out: the writer escapes a star pair with one, and the shown form holds none.
- The scanner also leaves out a space between an owner and its `[` (`L [L]`), which the parser reads: a spaced form, as the plan's own list has it.
- Spec test 3 reads CHILDREN's chip from a sentence the file holds: the picker lists no property after `CHILDREN[` on a row with no tagged children. Spec test 8 opens a formula row's page from Home. A `]` picks a property only on its whole name (`[@quantity]`).
- Not changed: a typed web address in a formula row is still linked as it is typed (`linkifyAfterInput`), and drawn as text at the next draw.

### #1640: a chip opens in place (2026-12-16)

The user, after trying #1562: "if i want to swap 'Unit price' for something else, i have to start the formula from scratch? ... chips must allow the user to edit the formula inside of them", then "make these chips behave as much as possible as other chips. maybe edit by double-clicking, like renaming an image or editing a clone's text", and "field names inside formula reference chips do not need to be clickable".

- **The gesture is the one an image's chip and a clone share to edit in place: a double press** anywhere on the chip (the owner, the line, the property). The keyboard's is a clone's: **Enter with the chip selected**, a Shift+arrow selection holding the chip alone. *Revised by #1642:* a reference chip now has a selected state of its own, and Enter on it opens it too. An image's chip takes Enter as its click; the clone's rule was taken, as the user named both and only the clone's opens an edit. Plain Enter beside a chip is the row's, as beside any other chip.
- **The chip is one target.** Its pills take no pointer (`pointer-events: none`), show no hairline on hover and open no node; a single press puts the caret beside the chip, as on any atom of the text. *Revised by #1642:* a single press selects the chip. Their `data-link-id` stays, so a rename still follows into the label.
- **Open**: the chip keeps its ground and its place; it loses `contenteditable="false"` and takes `is-open`; its marks show (`[@`, `PARENT[@`, `invoice[`, `]`) in `--ink-faint`, THIS and the thin line go, the owner reads in the text's ink. The caret stands after the opening bracket and `FIELD_OPEN_EVENT` asks the formula's picker to read as a typed `[` does, so it lists the owner's properties.
- **A pick** replaces the property the brackets hold after the caret (`fieldOpen` in `formula-assist.ts` now spans that link, and the pick's range counts it by its label). It goes in through the editor's insert, one undo step; the repair (`settleOpenFieldChip`, then `repairFieldChips`) closes the changed chip, draws it from its text and puts the caret after it. The stored text keeps its form: `[@[[id:…][Name]]]`.
- **Closing** as an image's rename closes: Enter (with the picker shut) and Esc keep the chip as it stands, the caret after it; the caret stepping onto its edge or out of it, and the editor's blur, close it where the caret is. Esc is asked before the picker's, so one press closes both. Opening and closing change no text, so nothing is saved for them.
- **A key typed in it** changes the reference: the repair draws the text as typed (a reference again as a chip, anything else as text and links), the caret where it was typed.
- **Where**: a formula's row, a property's own formula, a formula in a value (all `useRowEditor`), a sentence's open formula (the chip's parent is the open body) and a formula's page title (`useTitleEditor`, `HoistTitle`). A chip in a sentence's closed formula does not open: the press opens the sentence first (FX5). A page's title has no picker (FX5 step 11), so a chip opened there shows its text for editing and Esc or Enter closes it.
- **Code**: `lib/formula-field-open.ts` (open, close, settle, follow the selection, the keys, the double press), `hooks/useFieldChipOpening.ts` (its listeners in one editor); `editor-dom.ts` counts an open chip's characters one by one (`ATOMIC_ISLANDS` and `CLOSED_CHIP` leave it out), and `selection-atoms.ts` lets its pills take their own band.
- **Tests**: `lib/formula-field-open.test.ts`, a case in `lib/formula-assist.test.ts`, and five tests in `e2e/formula-field-chips.spec.ts` (a double press and a pick with undo and redo and the value; Esc, Enter on a selected chip and a single press; a sentence's list chip; a page's title; the open chip's pixels).

### #1642: a chip is selected as the caret moves onto it (2026-12-16)

The user, after trying #1640: "i'd rather have the chip inside the formula become selected as the caret moves through it, like image pills do. it'd be simple for the user to simply press enter then to edit."

- **The image chip's model** (`useChipSelection`), matched key by key: ← or → against a chip selects it and leaves the caret parked where it stood, hidden (`:focus:has([data-selected='true']) ~ .drawn-caret`); a further ← or → puts the caret beside it on the arrow's side; Enter is the chip's own action, which for a reference is to open in place as #1640's double press does; Backspace or Delete removes it whole through the editor's insert, one undo step; Esc puts the caret after it; any other key steps out and means what it says at the parked caret (a letter goes in beside the chip, as beside a selected image chip). A key that only modifies (Shift, Cmd) leaves it selected.
- **A single press selects it**, the editor focused and the caret parked after it, as a press on an image's chip does; a double press opens it. The press is taken in code (`fieldChipPresses`), which focuses the editor itself. The miss #1640's runs showed about one time in six was the spec's: its forced press skipped Playwright's stable check and, read while the settings were still laid out, landed on the editor's start beside the chip (an event log on the scratch build: the press's target was the editor, the caret at offset 0). The spec now waits for the chip to settle, and passed 24 runs in 24.
- **What clears it**: any press in the editor, the caret moving off the chip's side (`followSelectedFieldChip` at each change of the selection), the blur, and a draw of the editor, which drops the attribute.
- **Unchanged**: Backspace after an unselected chip and Delete before one still take it whole in one press (D6). A Shift+arrow selection holding the chip alone still opens on Enter.
- **The look**: the image chip's selected ring (D40), a 2px `--accent` outline a hairline off the chip, at once (motion rule 6).
- **Where**: every place a chip draws and the keys reach: a formula row, a property's formula, a value, a sentence's open formula and a formula's page title. A chip in a sentence's closed formula is not selected: the arrows and the press reach the sentence's formula first (FX5).
- **Code**: `lib/formula-field-select.ts` (the state, its keys, the follow); `fieldChipOpenKeyDown` asks it first, `fieldChipKeyDown` selects on an arrow, `fieldChipPresses` selects on a press, and `useFieldChipOpening` clears on the selection's change and the blur. The removal both D6 and the selected chip use is `removeFieldChip`.
- **Tests**: `lib/formula-field-select.test.ts`, cases in `formula-field-edit.test.ts` and `formula-field-open.test.ts`, and in `e2e/formula-field-chips.spec.ts` the arrows (select, pass, Backspace in one undo step), a selected chip's Enter, Esc, a letter and the presses, a sentence's open formula, a page's title, and the ring's pixels.
