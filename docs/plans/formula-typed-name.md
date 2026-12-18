# A name typed before `=` makes a named formula (backlog #1511)

Planned 2026-12-16 from macedotavares/aleph-backlog#1511 and the user's request of the same day ("formulas: let's make automatically convert rows like "Isto=20" into variables, thus no longer requiring the user to start with the value and then go back to write the name"), against the code at `3c29a1d6`. The examples are invented, apart from his own `Isto=20`. Read beside `docs/plans/fx2-formula-rows.md` (2.1, 2.5, 2.7) and `docs/engine.md`, Formulas.

## 0. Goal and non-goals

**What you get, in plain words.** You type a name and then `=` on a plain line: `Isto=`, `Rent =`, `Monthly rent =`. The line becomes a formula at once, as `=` alone does today, and the bullet turns to the f(x) mark. You go on typing the value or the formula after the `=` (`Isto=20`), with the formula's picker and its faint result. At rest the row shows "Isto  20". If you meant plain text, one Cmd+Z makes the line plain again and keeps your `=`; you keep typing, and the line stays text. Backspace on that `=` also makes the line plain.

Non-goals:

- **A line typed before this change stays as it is.** No existing row is converted, and no Enter converts anything.
- **A paste stays text.** So does a `=` typed into the middle of an existing line.
- **A property's value doesn't take a name.** Typing `=` alone in a value still makes a formula there (FX4).
- **A page's title doesn't take a name.** Its editor (`useTitleEditor.ts`) has no formula gesture, and gains none.
- **The MCP, the phone and the snapshot don't change.** A formula made this way is a formula like any other.
- **The gesture walk of `outline-edit.test.ts` doesn't gain the gesture.** Formula rows are switched off in that walk until #1494 lands (2.10).
- **No new string.**

## 1. Read and measured (2026-12-16)

- **Today's gesture.**
  - `useBlockEditor.ts` checks `visible === '=' && cursorOffset === 1` (lines 1223 to 1229), clears the save timer, settles the typing at `''`, and calls `onFormulaPrefix`.
  - `useFormulaRow.ts` makes the formula at the key through `formulaEdit` (`packages/shared/src/outline-formula.ts`). When that rule returns null, it goes the main process's way through `formulaFromPrefix` (`src/services/formula-row.ts`, `kindWithText`).
  - Backspace on `=` alone calls `onUnmake` (lines 1065 and 1066).
  - Undo of "Make formula" returns the empty row today: the `=` keystroke is part of the gesture.
- **Which rows take `=` alone today:** `equalsMakesFormula` (`src/lib/formula-text.ts`). That is a plain row of the tree with no task box that isn't right under a property's definition (`canBecomeCode` in `useRowEditor.tsx`), or a plain value of a property that takes formulas.
- **The main process** (`electron/main/services/outline-edit.ts`, `applyText`) checks only the row's kind against `rowKind.before`. It never checks the text's `before`.
- **Undo can replay a step whose text is unchanged and whose kind changed.**
  - `kindAndText` in `history/apply-command.ts` writes such a step back.
  - So does `replayOps` in `history-store.ts`, line 711.
  - The window's `commandOf` (`src/services/outline-edit.ts`, line 161) maps a text op with `rowKind` to `updateBlock` with both kinds.
  - `editAtKey` takes a `caretBefore`. `historyStore.recordStep` takes one too.
- **The stored form keeps a name as typed.** `canonical.ts` rewrites only the body's tokens. Run through `formulaStoredText` at both decimal marks, `Isto=`, `Isto =`, `Monthly rent =`, `Taxa de IVA=`, `Ana's share=`, `Year-end=` and `Q1=` each come back unchanged. At the moment of conversion, then, the stored text equals the typed text. `splitFormula` gives the same name for each.
- **Emacs** (`emacs -Q --batch`, Org's own parser) reads these headings as plain text: `Isto=20`, `Isto =20`, `Monthly rent =800` and `Taxa de IVA=0.23`. It reads `tax_rate_x=1` as two subscripts, which is why a name takes no underscore (2.2).
- **His workspace** was counted by a scratch script, which printed counts only:
  - 2,887 headings in 13 files. Of these, 2,602 are plain rows (no `:KIND:`, no task keyword).
  - 44 of those plain rows hold a `=` somewhere.
  - 2 start with a name of the shape in 2.2 followed by `=`: one with a space before the `=`, one without. A name of several words adds none.
  - Of 5 formula rows, 3 are named, each with a one-word name.
- **The shape check's cost** (Node, the pattern in 2.2): 0.12 µs per check, and 0.07 ms for a 10,000-character line. The time grows in line with the length: lines built to make a pattern backtrack took 0.014 to 0.065 ms. It runs only when the key typed is `=`.
- **Tests run once, as a baseline.**
  - In `packages/shared`, `pnpm exec vitest run src/outline-edits-formula.test.ts src/formula/parse.test.ts src/formula/stored.test.ts`: 50 passed.
  - In `packages/desktop`, `pnpm test:guarded src/lib/formula-text.test.ts src/services/outline-edit.test.ts`: 17 passed.
- **File sizes against the ratchet** (`docs/quality/file-size-ceilings.json`):
  - `useBlockEditor.ts` has 1,623 lines against a ceiling of 1,625, so its net change must be 2 lines or fewer.
  - `audit/gestures.spec.ts` has 956 lines against the 1,000-line limit.
  - Every other file touched is far under its limit.
- **The budgets' last runs** (2026-12-16): `pnpm test:budgets --read` exits 1 with 158 lines of failures, all from before this item. For example, "type = on an empty line" made 4,631 renders on the small workspace, past its ceiling of 945; on the grown workspace it made 680, within the ceiling.
- **Open items that touch this:**
  - #1494, "The outline-edit gesture walk runs with formula rows on".
  - The working tree holds another session's uncommitted edits to `src/lib/formula-assist.ts` and its test.

## 2. Decisions already made

### 2.1 When it converts: as the `=` is typed

**The row becomes a formula on the keystroke that types the `=`.** This happens when the text before the caret is a name (2.2) and nothing follows the caret. It is the same moment `=` alone works today.

Reasons, the first decisive:

1. **Undo keeps the line as text for good.** Cmd+Z after a false start leaves `E=` plain; the keys after it are plain typing, and Enter is never a trigger. With conversion at Enter, the line `x=5` would convert again at every Enter after an undo. Keeping it plain would then need remembered state per row, which is a graft.
2. **The value is typed in the formula's own editor.** The picker, the function's signature, the faint `→ value`, `#` and `/` as characters, and no emphasis repair all apply. Typed into a plain row until Enter, `Total=SUM(` gets none of these.
3. **Enter stays as it is.** It is the most-used row key and must land in the first frame (the rows-feel-instant rule). Conversion at Enter would also turn an old line such as `x=5` into a formula whenever someone pressed Enter at its end to add a line. That is an effect outside the row being typed.
4. **One rule for one key.** A typed `=` makes a formula: alone on an empty row, or after a name.

**What converting at the `=` costs.** Only the name is known at that moment, so prose whose first words end in `=` converts: `E=`, `x =`, or "The answer =". One Cmd+Z (or one Backspace) takes it back, and the line then stays text. His workspace has 2 such lines in 2,602, both shaped as named values.

**What conversion at Enter would cost to build.**
- A check of the whole line at each Enter: a pattern, then a parse when it matches.
- Remembered state for each row whose conversion was undone.
- A typing path for the body with none of the formula's editor.

It would screen out `E=mc2` (by reading `mc2` as an unknown name). That is its one gain.

### 2.2 What counts as a name

- **Pattern** (`typedFormula`, `packages/shared/src/formula/typed.ts`). Zero-width spaces are removed first. The text is then either `=` alone, or a name, any spaces, and `=` as the last character:
  - The first word starts with a letter, then letters, combining marks or digits.
  - Each later word, after one or more spaces (`\p{Zs}`, which covers the no-break space Option+Space types), starts with a letter or a digit.
  - Inside a word, an apostrophe (`'` or `’`) or a hyphen is allowed when a letter follows it.
- **Becomes a formula:** `Isto=`, `Isto =`, `Rent 2024 =`, `Monthly rent =`, `Taxa de IVA=`, `Preço=`, `Q1=`, `Ana’s share=`, `Year-end=`, `x=`, `E=`.
- **Stays text:**
  - `2+2=` and `1=`: the line starts with a digit or holds an operator.
  - `x-1=`: a digit follows the hyphen.
  - `Note: x=`, `Hello, world=`, `Total.=`: punctuation.
  - `https://example.com/?q=`, `?q=`: an address.
  - `tax_rate=`: Org reads `_` as a subscript (section 1).
  - `x^2=`, `a/b=`, `*bold*=`, `` `code`= ``, `{=1}=`, `#tag=`, `@x=`, `Isto (rent)=`, and a line holding a link: markup, chips and links.
  - `Isto==` and `a=b=`: a second `=`.
  - ` Isto=`: a leading space.
  - Any text with a character after the caret.
- **The formula part:** nothing is checked. At the key there is no body yet; what is typed after the `=` is the formula, and a half-typed one shows `→ …`, as today.
- **The name is the formula's name** exactly as `splitFormula` reads it: the text before the `=`, trimmed. The tests hold the two equal on every example that converts.
- **No word count and no length cap.** His data shows no false match from long names. Aleph's names already hold spaces (`Monthly rent`).

### 2.3 Rows that take a name

A plain row of the tree, with no task box, that isn't right under a property's definition: `nameMakesFormula`, which is `equalsMakesFormula` without its property-value case.

These never take a name:
- a row with a task box;
- a property's value or field row;
- a code block, a search node, or any row that already has a kind (formulas included);
- a tag's name and a property's name (excluded by `canBecomeCode`);
- a row right under a definition;
- a page's title;
- a row whose text holds a link, a chip or markup (checked in 2.9);
- a configuration row reached at the key, which the rule returns as null, as `formulaEdit` does.

### 2.4 The `=` is typing; one rule for both gestures

- **The `=` keystroke closes the typing step** with the text as typed (`settleTextEdit(blockId, typed)`). "Make formula" is then a step of its own: the kind changes, and the text goes from the typed form to the stored form, which is the same text at that moment.
- **`=` alone follows the same rule.** Its undo now leaves a plain row holding `=`, and a second undo empties it. Today one undo empties it.
- **Reason:** one gesture with one undo model. A literal line starting with `=` becomes possible to type (undo once, keep typing). Backspace on `=` alone still empties the row in one key, as today.
- **The op's `before` is the text as typed**, so undo returns exactly what was on screen. The window's list may still hold an older text while the typing's save waits. The main process marks the row edited by its own comparison, and the change set brings that mark to the window. That gap lasts one change set, and only on a row that came from elsewhere.

### 2.5 Backspace on that `=`

- **What it does:** in a formula whose text is a name and `=`, or `=` alone, with the caret after the `=` and no selection, Backspace makes the row plain without the `=`. `Rate=` becomes `Rate`, with the caret at the end. It is one step, "Make plain text". Its undo makes the formula again, with the caret after the `=` (`caretBefore`).
- **Reason:** Backspace is the reflex after a false start. Without this, Backspace would leave a formula `Rate` showing "#ERROR! Type = before the formula."
- **Trailing space:** `Isto =` gives `Isto ` with its space, the text as it stood before the `=` was typed.
- **Under a definition**, a formula row still rings and changes nothing (`keepsKind`), as `=` alone does.

### 2.6 The stored text

- **Kept as typed.** `Isto=20` is stored as `Isto=20`, and `Isto =20` as `Isto =20`.
- **Reason:** the stored form's rule is "everything else stays as typed: links, text, spacing" (`canonical.ts`). Emacs reads both forms as text (section 1). Inserting a space under the caret while you type would move the text you are typing.
- **The name is trimmed only where it is read** (`splitFormula`, `labelOf`). Nothing is rewritten.

### 2.7 Undo and History

- **One step** for the conversion ("Make formula"), written through the same one-op path as today: at the key through `editAtKey`, or the main process's way through `kindWithText`. Undo returns the plain row, with its typed text and the caret at its end. Redo makes the formula again.
- **History** versions files, so nothing changes there.

### 2.8 Efficiency

- **Every key but `=`:** one string comparison (`data === '='`) more than today.
- **The `=` key:** the pattern above (0.12 µs) and one `serializeEditorDOM`. That serialization runs only when the pattern matches.
- **Backspace:** the check runs only in a formula row whose text ends with `=`.
- **Enter and the other keys:** unchanged.
- **The write:** the same single `apply_outline_edit` call as `=` alone. No new read path or write path, and nothing per row or per write in the main process.

### 2.9 Where the logic lives (rules 1 to 3)

- **`@aleph/shared`, pure functions:**
  - `typedFormula(text)` in `formula/typed.ts`.
  - `formulaEdit` and `unformulaEdit` in `outline-formula.ts`, which take the typed text.
- **The renderer, `src/lib/formula-text.ts`, pure functions:**
  - `nameMakesFormula(row)` decides where a name may be typed.
  - `formulaTypedBy(input, row, names)` decides when a key event made one: a typed insertion (`insertText`) of `=`, not composing, the caret at the text's end, the text with no link or markup (`canonical === visible`).
  - `unmakesFormula(canonical, visible, caret)` decides when Backspace unmakes one.
- **The hook `useBlockEditor.ts`** calls these, so its size stays within its ceiling.
- **The data service `src/services/formula-row.ts`** writes the main process's way.
- **`useFormulaRow.ts`** holds the state and chooses between the at-key path and the main process's way.
- **No component touches data.**

### 2.10 The gesture walk

- **The walk doesn't change.** `outline-edit.test.ts` runs its walk with `formulas: false` since FX2 (none of 32 seeds held the walk's counts with formula steps in). #1494 owns turning it on, and re-tuning the seed is the test audit's call.
- **The landing is held elsewhere:** the rule's landing on the lists by `outline-edits-formula.test.ts`, and its command and undo by the renderer's `outline-edit.test.ts`.
- **After the commit, the main session comments on #1494** that `formulaEdit` now takes a typed name, so the walk's formula step should sometimes type one.

### 2.11 The efficiency catalogue

- **One new gesture, one new step:** "type a name and = on an empty line" (`docs/testing.md`, The budgets: a gesture added joins the catalogue in its commit).
- **Where:** right after FX2's last step, then undone, as FX3's block undoes its rows, so the steps below write the day's file as before.
- **Its ceilings** are set with `--set --only`.
- **"type = on an empty line" changes only by a history step**, which makes no call to the main process. It should keep its counts, and the run shows whether it does.

### 2.12 Copy

- **No new string.** The undo labels "Make formula" and "Make plain text" are reused (`docs/voice-and-words.md`, already in the copy audit as F3 and its pair).
- **`docs/copy-audit.md` row F3:** its place column becomes "Undo · `=` typed on an empty line, or after a name".
- **`docs/voice-and-words.md`** stays as it is: its in-use line "Type = on an empty line to make a formula" remains true.

### 2.13 States and motion (the design system)

No new visual piece. The bullet changes as it does today.

| State | What changes | Motion |
|---|---|---|
| `=` typed after a name, or alone | the bullet, dot to f(x) | at once (typing is still) |
| Backspace on that `=` | f(x) to dot; the text loses its `=` | at once |
| Undo or redo of either | the row | D44's wash, as every undo |

## 3. Ordered steps

All in one commit at the end: the commit that adds a gesture carries its catalogue step and ceilings. Each step's check runs before the next step starts. Unit tests run through the guard in `packages/desktop` (`pnpm test:guarded <files>`) and through `pnpm exec vitest run <files>` in `packages/shared`.

**0. Before starting.**
- Read the session board's notes and `git status`.
- Post a `working` note naming the files of steps 1 to 7, unless the main session already holds #1511's note (#1645).
- Don't touch `src/lib/formula-assist.ts` or its test, which another session is editing.

**1. The shape** (`packages/shared`).
- New file `src/formula/typed.ts`:

  ```ts
  // What a `=` typed at the end of a plain row's text makes a formula of
  // (docs/plans/fx2-formula-rows.md 2.5; docs/plans/formula-typed-name.md):
  // the `=` alone, or a name right before it, as in `Rent=` or `Monthly rent =`.
  // A name is words of letters and digits, the first starting with a letter, a
  // space between two, an apostrophe or a hyphen inside one. Any other character
  // before the `=` leaves the line text: `2+2=`, `Note: x=`, `tax_rate=`, a link.
  import { ZWSP_RE } from '../org-code.js'
  import { present } from '../present'

  const FIRST = String.raw`\p{L}[\p{L}\p{M}\p{N}]*(?:['’-]\p{L}[\p{L}\p{M}\p{N}]*)*`
  const LATER = String.raw`[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’-]\p{L}[\p{L}\p{M}\p{N}]*)*`
  const NAMED = new RegExp(String.raw`^(${FIRST}(?:\p{Zs}+${LATER})*)\p{Zs}*=$`, 'u')

  /** The formula a row's text makes as its last character, `=`, is typed: `{ name: null }` for `=` alone, the name before it, or null when the text stays text. */
  export function typedFormula(text: string): { readonly name: string | null } | null {
    const t = text.replace(ZWSP_RE, '')
    if (t === '=') return { name: null }
    const m = NAMED.exec(t)
    return m === null ? null : { name: present(m[1]) }
  }
  ```

- Export it from `src/formula/index.ts`. Add `typedFormula` to the Exports line of `src/formula/README.md`.
- New test `src/formula/typed.test.ts`:
  - each example under "becomes a formula" in 2.2 gives its name, and `=` alone gives `{ name: null }`;
  - each example under "stays text" gives null;
  - for every example that converts, the name equals `splitFormula(text).name`;
  - a zero-width space before the name, and a no-break space between words, still convert;
  - a 10,000-character line made to backtrack (`'a '.repeat(5000) + '!='`) returns null within 50 ms.
- Check: `pnpm exec vitest run src/formula/typed.test.ts` passes. It fails before the file exists.

**2. The two rules** (`packages/shared/src/outline-formula.ts`).
- Replace `formulaEdit(row, at, place?)` with:

  ```ts
  formulaEdit(row: BlockWithPlacement, typed: string, options: FormulaOptions, at: number, place?: ConfigPlace): KeyEdit | null
  ```

  - It returns null when `typedFormula(typed)` is null, or the row has a kind, a task, no facts, a view, or a configuration place.
  - Otherwise it returns one op: `{ kind: 'text', blockId, content: formulaStoredText(typed, options), before: typed, at, rowKind: { before: null, after: FORMULA_KIND } }`.
  - The check `emptyRowText(row.block.content)` goes: the typed text is the truth (2.4).
- Replace `unformulaEdit(row, at)` with:

  ```ts
  unformulaEdit(row: BlockWithPlacement, shown: string, options: FormulaOptions, at: number): KeyEdit | null
  ```

  - It returns null unless the row's kind is `formula`, it has facts, and `typedFormula(shown)` isn't null.
  - The op: `{ kind: 'text', blockId, content: shown.replace(ZWSP_RE, '').slice(0, -1), before: formulaStoredText(shown, options), at, rowKind: { before: FORMULA_KIND, after: null } }`.
- Update both doc comments to the words of 2.4 and 2.5. Import `typedFormula` from `./formula/typed.js` and `formulaStoredText` from `./formula/stored.js`.
- Update `src/outline-edits-formula.test.ts`:
  - the existing cases take the new arguments (`FILE_FORMULA_OPTIONS`), and the `=`-alone op's `before` becomes `'='`;
  - new cases: `Rent=` gives one op with `before` and `content` both `'Rent='` and the kind, and lands on the lists as a formula holding `Rent=`;
  - `Monthly rent =` works the same way;
  - `2+2=` and `Rent=800` give null;
  - a task, a kind, no facts, a view or a configuration place give null;
  - `unformulaEdit` on `Rent=` gives plain `Rent` with `before` `'Rent='`, and on `=` gives `''`;
  - `unformulaEdit` gives null for `=1`, for `Rent=8`, and for a plain row.
- Check: `pnpm exec vitest run src/formula/typed.test.ts src/outline-edits-formula.test.ts` passes, and `pnpm typecheck` in `packages/shared` is clean.

**3. The renderer's pure checks** (`packages/desktop/src/lib/formula-text.ts`).
- Add `nameMakesFormula(row: { plainTreeRow: boolean; underDefinition: boolean; isTask: boolean }): boolean`, which is `!isTask && plainTreeRow && !underDefinition`.
- Add `formulaTypedBy(input: { inputType: string; data: string | null; isComposing: boolean }, row: { visible: string; caret: number; canonical: () => string }, names: boolean): string | null`. It returns `row.visible` when all of these hold:
  - `inputType === 'insertText'`, `data === '='` and `!isComposing`;
  - `caret === visible.length`;
  - `typedFormula(visible)` isn't null, and its name is null or `names` is true;
  - `canonical() === visible`.

  Otherwise it returns null.
- Add `unmakesFormula(canonical: string, visible: string, caret: number): boolean`, which is `canonical === visible && caret === canonical.length && typedFormula(canonical) !== null`.
- Extend `src/lib/formula-text.test.ts`:
  - `nameMakesFormula`: a plain tree row yes; a task, a row under a definition, and a property's value no;
  - `formulaTypedBy`: `Isto=` at the end yes; a paste (`insertFromPaste`) no; composing no; the caret mid-text no; a name with `names` false no; `=` alone with `names` false yes; a canonical text holding a link no;
  - `unmakesFormula`: `=` and `Rate=` yes; `Rate=8`, the caret mid-text, and a canonical text that differs no.
- Check: `pnpm test:guarded src/lib/formula-text.test.ts` passes.

**4. The main process's way** (`src/services/formula-row.ts`).
- `kindWithText` gains an optional `caretBefore?: number`, passed to `historyStore.recordStep(label, commands, blockId, caretBefore)`.
- `formulaFromPrefix(blockId)` becomes `formulaFromTyped(blockId, typed, stored)`: `kindWithText(MAKE_FORMULA, blockId, { before: typed, after: stored }, { before: null, after: FORMULA_KIND })`.
- `unmakeFormula(blockId)` becomes `unmakeFormula(blockId, text: { before: string; after: string }, caretBefore: number)`.
- Update the comments.
- Check: `pnpm typecheck` in `packages/desktop` shows errors only at the callers that step 5 changes.

**5. The row's formula hook** (`src/hooks/useFormulaRow.ts`).
- The input gains `canName: boolean`, documented as "and a name typed before `=` too (#1511): a row of the tree, never a property's value".
- The `gesture` helper gains `caretBefore?: number` and passes it to `editAtKey` (`caretBefore`) and, through the main-way closure, to `unmakeFormula`.
- It returns `formulaTyped: canBecome ? { names: canName, make } : undefined` in place of `onFormulaPrefix`. `make(typed)` runs `gesture(MAKE_FORMULA, (row) => formulaEdit(row, typed, workspaceFormulaOptions(), Date.now()), () => formulaFromTyped(item.block.id, typed, keptFormula(typed)))`.
- `formula.onUnmake` takes `shown: string`:
  - when `keepsKind`, it rings and returns, as today;
  - otherwise `plain = shown.slice(0, -1)`; it calls `setEditorContent(el, plain)` and `setCursorAt(el, plain.length)`;
  - then `gesture(MAKE_PLAIN_TEXT, (row) => unformulaEdit(row, shown, workspaceFormulaOptions(), Date.now()), () => unmakeFormula(item.block.id, { before: keptFormula(shown), after: plain }, shown.length), shown.length)`.
- Update the file's header comment.
- Check: the typecheck errors that remain are only in `useBlockEditor.ts` and `useRowEditor.tsx`.

**6. The editor's keys** (`src/hooks/useBlockEditor.ts`; net change of 2 lines or fewer).
- Option: `onFormulaPrefix?: (() => void) | undefined` becomes `formulaTyped?: { names: boolean; make: (typed: string) => void } | undefined`. Its comment reads "`=` typed at the end of a plain row (FX2; #1511): alone, or after a name where `names`; it becomes a formula, the `=` typed". The `formula` option's `onUnmake` becomes `(shown: string) => void`.
- Input (lines 1223 to 1229), replaced in the same number of lines:

  ```ts
  // `=` typed alone, or after a name at the end of a plain row, makes it a formula at the key (FX2; #1511): the `=` stays, typed.
  const typedFormula = formulaTyped ? formulaTypedBy(e.nativeEvent as InputEvent, { visible, caret: cursorOffset, canonical: () => serializeEditorDOM(el) }, formulaTyped.names) : null
  if (formulaTyped && typedFormula !== null) {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    settleTextEdit(blockId, typedFormula)
    formulaTyped.make(typedFormula)
    return
  }
  ```

- Backspace (lines 1065 and 1066): `const unmake = formulaRef.current !== undefined && unmakesFormula(canonical, el.textContent, getCursorOffset(el)) ? () => formulaRef.current?.onUnmake(canonical) : undefined`. Its comment reads "So is the `=` that made a formula, alone or after its name, the caret after it: the row is plain again (FX2; #1511)."
- Replace `onFormulaPrefix` with `formulaTyped` in the destructuring (line 194) and the dependency list (line 1298). Add `formulaTypedBy, unmakesFormula` to the existing import from `../lib/formula-text.js`.
- Check: `wc -l` is 1,625 or fewer. Run `pnpm check:ratchet --only packages/desktop/src/hooks/useBlockEditor.ts` from the root.

**7. The row's editor** (`src/components/outline-item/useRowEditor.tsx`).
- Pass `canName: nameMakesFormula({ plainTreeRow: canBecomeCode, underDefinition, isTask: taskState !== null })` to `useFormulaRow`.
- Take `formulaTyped` from it and pass `formulaTyped` to `useBlockEditor` where `onFormulaPrefix` is today.
- Update the comment above `useFormulaRow` to name the name gesture.
- Check: `pnpm typecheck` in `packages/desktop` is clean.

**8. The renderer's undo test** (`src/services/outline-edit.test.ts`, the FX2 case at line 165).
- The `=` op becomes `before: '='`, `content: '='`. The recorded command becomes `before: '='`, `after: '='` with both kinds. The undo sends `content: '='`, `before: '='`, `rowKind: { before: 'formula', after: null }`.
- Add a case for `Rent=`: one recorded `updateBlock` with `before` and `after` both `'Rent='`; undo sends the text op back with the kinds swapped; no plain `updateBlock` call.
- Check: `pnpm test:guarded src/lib/formula-text.test.ts src/services/outline-edit.test.ts src/services/history/history-store.test.ts src/hooks/useTitleEditor.formula.test.tsx` passes.

**9. The e2e cases** (`e2e/formula-rows.spec.ts`).
- Add two sentences to the header comment: a name and `=` make a named formula at the key; undo keeps the text plain with its `=`, and Backspace on that `=` makes the row plain.
- Add three tests, each in `withTree`:
  1. **"a name and = typed at the end of a plain line make it a named formula at the key, its name and value at rest".**
     - Click `after the total`, press ⌘→ then Enter, and type `Monthly rent `.
     - Poll until the file matches `/\*\*\* Monthly rent ?\n/`.
     - `tapInvokes(ws.app, 'named', { record: ['apply_outline_edit', 'set_block_kind', 'update_block'] })`, then type `=`.
     - The calls are exactly `['apply_outline_edit']`. The focused text is `Monthly rent =`. The focused row's glyph is `formula`. The file holds `*** Monthly rent =\n:KIND: formula\n`.
     - Type `800` and press Escape. `.formula-rest` with "Monthly rent" contains `800`, and the file holds `*** Monthly rent =800\n:KIND: formula\n`.
     - Click that rest view, press ⌘→ then Enter (a plain row below), type `Isto=20`, press Escape. The rest view shows `Isto` and `20`, and the file holds `*** Isto=20\n:KIND: formula\n`.
  2. **"undo keeps a typed name and = as plain text; Backspace on that = makes the line plain, and undo makes the formula again".**
     - On a new row after `after the total`, type `E=`; the glyph is `formula`.
     - Press ⌘Z: the glyph is `dot` and the focused text is `E=`. Type `mc2`: the focused text is `E=mc2` (this proves the caret came back at the end), and the file holds `*** E=mc2\n` with `:KIND: formula` counted once (the Total's).
     - Press Enter and type `Rate=`; the glyph is `formula`. Press Backspace: the focused text is `Rate`, the glyph is `dot`, and the file holds `*** Rate\n` with `:KIND: formula` once.
     - Press ⌘Z: the file holds `*** Rate=\n:KIND: formula\n`.
  3. **"a line stays text when what comes before its = is no name, when it is pasted, when the = is typed inside it, or on a task".**
     - On new rows in turn, type `2+2=4`, `Note: x=5`, `tax_rate=1`, `see example.com/?q=1`. Each row's glyph stays `dot`.
     - On a new row, put `Rent=800` on the clipboard (`ws.app.evaluate(({ clipboard }, t) => clipboard.writeText(t), 'Rent=800')`) and press ⌘V: glyph `dot`.
     - Click `after the total`, press ⌘← then ArrowRight five times, type `=`: the text is `after= the total`, glyph `dot`.
     - On a new row, type `[] ` then `Fee=`: the focused row has no `[data-glyph="formula"]`.
     - At the end, the file counts `:KIND: formula` once.
- Check:
  - Build to the scratchpad and run, `--workers=1`: `formula-rows.spec.ts`, `formula-fields.spec.ts`, `formula-in-a-sentence.spec.ts`, `formula-picker.spec.ts`, `open-editors.spec.ts`. All pass, in about 1 minute of build and about 10 minutes of specs.
  - The three new tests fail on a build from before step 1.

**10. The catalogue step and its ceilings** (`audit/gestures.spec.ts`, `audit/budgets.json`, `docs/efficiency-audit.md`).
- Right after the step "a number a formula over a thousand rows reads, typed" and before FX3's comment, add:

  ```ts
  // A name and = typed on an empty line (backlog #1511), on the day below FX2's last
  // formula; undone after, so the steps below write the day's file as they did before.
  const named = 'Audit rent'
  await step('type a name and = on an empty line', () => s.page.keyboard.type('='), {
    prepare: async () => {
      await s.page.locator('.app-main .formula-rest').last().click()
      await s.page.keyboard.press('Meta+ArrowRight')
      await s.page.keyboard.press('Enter')
      await caretIn('')
      await s.page.keyboard.type(named)
      await caretIn(named)
      await s.quiet()
    },
  })
  if (ONLY === null || ONLY.has('type a name and = on an empty line')) {
    await s.page.keyboard.press('Escape')
    const left = s.page.locator('.app-main .outline-item-row[data-placement-id]', { hasText: named })
    for (let i = 0; i < 10 && (await left.count()) > 0; i++) {
      await s.page.keyboard.press('Meta+z')
      await pause(s.page, 200)
    }
    await s.quiet()
  }
  ```

- Save the failures from before: `pnpm test:budgets --read > $SCRATCH/budgets-before.txt` in `packages/desktop`.
- Make the scratch build per `docs/testing.md`, The budgets: build to `$SCRATCH/release` and move `Contents/Resources/models` out of the bundle.
- Run `env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm test:budgets`. It takes about 55 minutes. Exit 1 is expected from the older failures.
- Then run `pnpm test:budgets --read --set --only "type a name and = on an empty line" --only "type a name and = on an empty line, after"`. Drop the second `--only` if the runner says no run measured it.
- Add a line for the new step to `docs/efficiency-audit.md`, Formulas (FX2), measured, with its calls, statements and answer time at both sizes.
- Check:
  - `pnpm test:budgets --read` no longer lists the two new entries.
  - Its list of failures equals `budgets-before.txt`'s, apart from lines whose numbers moved within a ceiling that was already failing.
  - The new step makes one call to the main process for the gesture (`apply_outline_edit`), as "type = on an empty line" does in the same run.

**11. Docs and the commit.**
- `docs/spec.md` §6.8: replace the paragraph "**Making one.**" with:

  > **Making one.** `=` typed at the end of a plain row's text makes it a formula, at the key, as one undo step ("Make formula"): alone on an empty row, or right after a name, as in `Rent=` or `Monthly rent =` (backlog #1511), the name then being the formula's. A name is one or more words of letters and digits, the first word starting with a letter, with an apostrophe or a hyphen allowed inside a word. Any other character before the `=` keeps the line as text (`2+2=4`, `Note: x=5`, `tax_rate=1`, a link or a web address), and so do a paste and a `=` typed inside a line. The `=` is typing: undo makes the row plain and keeps its `=`, so a line such as `E=mc2` stays text after one undo. Backspace on that `=`, nothing after it, makes the row plain again ("Make plain text"). A name and `=` work on a row of the tree; `=` alone works in an empty property value too (below, Properties). A page's title keeps `=` as text, and so does a row with a task box or a row directly under a property's definition. The row's bullet becomes Fluent's f(x) mark. A formula row can't be made a task.

  Keep the paragraph's sentences that follow, starting with "Enter anywhere in a formula". The old sentence "The row's bullet becomes an `=` mark" is out of date and goes with this replacement.
- `docs/engine.md`, Formulas:
  - At the end of "The stored form", add: "A name stays as typed: `Isto=20` and `Isto =20` are each stored as typed, and Emacs reads both as text."
  - In the rules list, replace "**The gesture is one write**" with: "**Typing makes a formula by one rule** (`typedFormula`, `formula/typed.ts`; backlog #1511): a typed `=` at the end of a plain row's text, alone or after a name, makes the row a formula through `formulaEdit`, its kind and its stored text one write. The `=` is typing, so undo leaves the text plain with it, and Backspace on that `=` is `unformulaEdit`. A paste, a `=` typed inside a line, and a name in a property's value stay text. The shape is read only on a typed `=` (`typed.test.ts`'s list of examples; `outline-edits-formula.test.ts`; the renderer's `outline-edit` and history-store tests; `e2e/formula-rows.spec.ts`)."
- `docs/copy-audit.md` row F3: its place reads "Undo · `=` typed on an empty line, or after a name".
- This plan, saved as `docs/plans/formula-typed-name.md` (if the main session hasn't committed it already), gains "As built" with what differed.
- Read `git diff` and stage only this item's files (never `src/lib/formula-assist.ts` or its test). Commit as `feat(formula): a name typed before = makes the row a named formula at the key, as = alone does (backlog #1511)`. The body names the new ceilings. It ends with `Closes macedotavares/aleph-backlog#1511` and the attribution line.
- The push, the `Status:` comment, and the comment on #1494 (2.10) are the main session's, per `docs/backlog.md`.
- Check: the commit hook passes (lint, typecheck, knip, depcruise, jscpd, ratchet). The repo map refreshes itself.

## 4. Verification

**Tests written with the change.** Each fails before its step:
- `packages/shared/src/formula/typed.test.ts` (new);
- `packages/shared/src/outline-edits-formula.test.ts` (new cases, and the old cases on the new arguments);
- `packages/desktop/src/lib/formula-text.test.ts` (three new describes);
- `packages/desktop/src/services/outline-edit.test.ts` (the FX2 case updated, and the name case added);
- three cases in `packages/desktop/e2e/formula-rows.spec.ts`;
- the catalogue step "type a name and = on an empty line".

**Commands, the project's way, with the result to expect:**
- `packages/shared`: `pnpm exec vitest run src/formula src/outline-edits-formula.test.ts` all pass (seconds); `pnpm typecheck` clean.
- `packages/desktop`: `pnpm test:guarded src/lib/formula-text.test.ts src/services/outline-edit.test.ts src/services/history/history-store.test.ts src/hooks/useTitleEditor.formula.test.tsx` all pass (seconds); `pnpm typecheck` clean.
- Root: `pnpm check:ratchet --only packages/desktop/src/hooks/useBlockEditor.ts packages/desktop/audit/gestures.spec.ts` shows no rise; `pnpm check:readmes` passes.
- E2E against the scratch build (`docs/testing.md`, The user's Aleph; `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/formula-rows.spec.ts e2e/formula-fields.spec.ts e2e/formula-in-a-sentence.spec.ts e2e/formula-picker.spec.ts e2e/open-editors.spec.ts --workers=1`): all pass.
- Budgets, step 10: the new entries are set, and no failure is added to the list from before.
- No full unit suite: this is an item, not a stage.

## 5. Risks and stop conditions

Stop and report what was seen when:

- `useBlockEditor.ts` can't take the change within 1,625 lines. Move code out of it in the same commit (a split lowers its count). Never raise the ceiling: a raise is a `ratchet:` commit, which is the user's call.
- A typed `=` lands in the main process with more than one call, or the formula shows later than the first frames in the e2e case (the rows-feel-instant rule).
- After ⌘Z the caret isn't at the end (`mc2` lands elsewhere). That would mean `caretBefore` is lost; report before changing history's caret rules.
- An existing spec that types `=` fails: `formula-fields`, `formula-in-a-sentence`, `formula-picker`, `formula-pointing`. Above all, check that `{=` still makes a chip and that a value's lone `=` still makes a formula there.
- The budget run adds a failure outside the two new entries. A "type = on an empty line" count rising past a ceiling it was under on 2026-12-16 (grown workspace: 680 renders within 945) also counts as one.
- A second fix attempt at any failing check fails: ask for ground truth (the global rule).
- Another session's board note names a file of steps 1 to 10.

## 6. Decide first

None. Every choice above is the from-scratch design, and none trades away something the user asked for. The two visible changes compared with the issue's text are named in 2.1 and 2.4.

## 7. Try it

These steps are for the user's Aleph once it is rebuilt. The main session walks them on a build first.

1. **A named value.** On today's page, press Enter for a new line, type `Isto=20` and press Esc. As you type the `=`, the bullet turns to the f(x) mark. At rest the row reads "Isto" then "20".
2. **A name of several words, with a space before the `=`.** New line, type `Monthly rent =800`, press Esc. The row reads "Monthly rent" then "800".
3. **Linking the name.** New line, type `Double=`, then `@Isto`, pick it, type `*2` and press Esc. The row reads "Double" then "40".
4. **Taking it back with undo.** New line, type `E=`: the bullet turns to f(x). Press ⌘Z once. The bullet is a dot again, and `E=` is still there. Type `mc2`: the line stays plain text.
5. **Taking it back with Backspace.** New line, type `Rate=` and press Backspace. The line is plain `Rate`, with the caret at its end.
6. **Lines that stay text.** Type `2+2=4`, `Note: x=5` and `tax_rate=1` on new lines. Each keeps its dot.
7. **What changed for `=` alone.** On an empty line, type `=` and press ⌘Z. A plain line holding `=` remains. Press ⌘Z again and the line is empty.

## As built (2026-12-16)

Built as planned, steps 1 to 11, in one commit. What differed:

- **`formula/README.md`'s Exports line** would have passed the 240 characters `pnpm check:readmes` allows with `typedFormula` added. `escapeInlineFormulas` left the line to make room: the line names a selection of the folder's exports, and `index.ts` lists them all.
- **The third e2e case** ("a line stays text when…") passes on a build from before step 1 too. It holds what must stay as it was, so it can't fail there. The first two failed on that build, as the plan expects.
- **`useBlockEditor.ts`** ends at 1,624 lines, one more than before: the plan's snippet for the input is eight lines where the old code was seven. Within the ceiling of 1,625.
- **The renderer's undo test** also mocks `updateBlock` on the local data service, so the name case can check that no plain `updateBlock` call is made.
- **`formula-pointing.spec.ts`** ran with the other formula specs, as section 5 names it.

- **The budget run stopped the executor (2026-12-16).** The full run took 2 h 20 min and listed failures outside the two new entries (renders of "type a word in a formula" and "type {= in a sentence", and entries for the Calendar, tabs, values and selections). The scratch build held the main session's uncommitted edit that opens the picker right after `=`, the likeliest cause of the two formula rises. The two new entries' ceilings were set from that run; the other failures are checked separately.

- **A `=` typed into a line that already holds its value converts (2026-12-16, the user's word: going back to add the `=` to a row typed without it was cumbersome).** The plan's non-goal "a `=` typed into the middle of an existing line stays text" is reversed: the first `=` typed, with `=` alone or a name before it, makes the row a formula whatever follows the caret (`formulaTypedBy`, `formulaEdit` read what stands before the first `=`). A second `=`, a paste and a text with markup stay text. Backspace on such a `=` unmakes it only when nothing follows it. `e2e/formula-rows.spec.ts` holds it (`Isto 20` with a `=` after `Isto `; `5*2` with a `=` at its start).
