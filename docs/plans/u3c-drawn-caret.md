# U3c — The drawn caret

Phase 1's next stage (`docs/roadmap.md`, U — Interaction polish): the
polish plan's question 5, option B (`plans/ui-polish.md` §3), and the
Styling item "Style the caret" in `TASKS.md`. Size M. No schema change, no
IPC change, renderer only.

**Status: shipped 2026-10-05.** What was built, where it differs from the
design, is under "As built".

Two questions came first and were answered on 2026-10-05:

1. **Where it goes:** every text caret. Rows, titles, pills, the + row,
   notes, and every text field (the search box, pickers, the tag input, the
   link label, search clauses, graph search). Number fields keep the native
   caret: Chromium gives no caret offset for them.
2. **How it moves:** it jumps, as the Mac's does. The caret is where the
   next letter goes in the same frame. A glide inside a row can come later
   without changing the design.

## What the app does today

- **Text** (rows, titles, notes, fields): the native caret, 1px wide, the
  line's glyph box tall, in the accent (`--caret-color`). It breathes with
  `caret-animation: manual` and a keyframe on `caret-color`, on the focused
  element only (`global.css`, design-system D24). `useCaretHold` marks the
  focused element `data-caret-hold` for 600 ms after each selection change
  or input, which holds the loop solid.
- **Pills and the + row**: a drawn caret, `.pill-caret`, an inline
  2px × 1.1em bar that `PillWidget` (and `AddBlockRow`) renders at the
  active slot. It breathes on opacity with the same tokens.

The two differ in width, height and how they breathe, and arrowing down a
column shows both.

## Measured: where Chromium puts the caret at a soft wrap

A wrapped line's end and the next line's start are one offset. The DOM
selection has no affinity, so nothing says which line the caret is on. A
probe against the packaged app (build of 495467a's parent, 2026-10-05)
painted the native caret red and found it in screenshots after each
gesture. At a wrap offset:

| Gesture | Native caret |
|---|---|
| A click right of the upper line's end | end of the upper line |
| Cmd+→ | end of the upper line |
| ↓ or ↑ landing past the end of a shorter line | end of that line |
| A programmatic collapse (focus, undo, our own ↑/↓ between rows) | start of the next line |
| → from before the hanging space | start of the next line |
| ← or → from the upper line's end | moves one character (88 or 90) |
| Cmd+←, Opt+←, typing, Backspace, collapsing a selection | start of the next line |

Composition (a dead key's ´ through CDP's `Input.imeSetComposition`) moves
the DOM selection with the marked text and fires `selectionchange`, and the
native caret sits where the selection says. A collapsed range's
`getClientRects()` at a wrap returns both boxes, so it can't tell either.

So the caret is at the upper line's end after a click on that line, after
Cmd+→, and after a vertical arrow that lands on that line; at the next
line's start after anything else. The drawn caret keeps that rule.

## The design

**One element, drawn by one controller.** `useDrawnCaret` (mounted once in
`App`, replacing `useCaretHold`) keeps a single `<span class="drawn-caret">`
and places it for whatever has focus:

- a contentEditable editor (rows, the hoisted title, a tag's name), from
  the DOM selection;
- a `<textarea>` or a text `<input>` (text, search, or no type), from
  `selectionStart`/`selectionEnd`, measured in a hidden mirror that copies
  the field's text, font, width and wrapping;
- a pill widget or a typable + row, from a marker span (`data-caret-slot`)
  each renders at the active slot, where `.pill-caret` is now.

The focused element gets `data-caret-drawn`, which makes its native caret
transparent. An element the controller can't measure (a number or password
field) keeps the native caret with today's breath.

**Where the element lives.** Inside the focused element's parent, as its
last child, `position: absolute`, placed by `translate`. It moves with
whatever moves its text: a row's spring, the hoist morph's scale, a
popover's entrance, scroll. It is placed by subtracting its containing
block's origin, read from its own box, so it needs no positioned host, and
a scale in progress is divided out. `:focus ~ .drawn-caret` shows it, so a
copy of a row or an overlay taken as it leaves (U3b, D29) never shows a
caret.

**When it moves.** On `selectionchange` (captured, so a field's own event
counts), `input`, focus, composition updates, a `ResizeObserver` and a
`MutationObserver` on the focused element, scroll, window resize and font
loads. Each schedules one measure in the next animation frame, before that
frame paints, so the caret and the text change land together.

**The wrap rule.** At an offset where the box by the character before and
the box by the character after sit on different lines, the controller
chooses:

- after a pointer down: the line under the pointer;
- after Cmd+→: the upper line;
- after ↑ or ↓: the line one step from where the caret was, in that
  direction;
- otherwise: the next line.

The choice is kept while the caret stays at that offset (a scroll, a resize
or a re-measure keeps it), and forgotten when it moves. `lib/caret-lines.ts`
already measures by the character after (it agrees with the default), and
gains the two-sided measure the controller uses.

**The shape.** `--caret-width: calc(3px * var(--type-scale))`, so a larger
text size takes the caret along; fully rounded ends; the glyph box's height,
as the native caret has; centred on the boundary between characters and
snapped to device pixels. It breathes on opacity over `--caret-breath`
(compositor-run, where today's `caret-color` loop runs on the main thread),
and `data-caret-hold` on the focused element holds it solid
(`[data-caret-hold] ~ .drawn-caret`). Under reduced motion it blinks as the
system does.

**When it hides.** A text selection (the Mac shows no caret then), a
selected pill or chip (the CSS that hides the native caret there gains the
drawn one), a read-only pill, and the window in the background
(`document.hasFocus()`), as the native caret does.

**What doesn't change.** The selection, IME, line-wrap movement, vertical
movement and bidi stay the browser's. Only the paint moves. The IME's
candidate window keeps following the native caret's position, which is the
same point.

## The rules

- **§10, one primitive.** One caret element and one rule set for every
  surface. `.pill-caret` goes; the pill and the + row render a slot marker.
- **The design system.** D24's open item closes; the drawn caret is D47.
- **Motion.** The caret stays the one loop (motion rule 2). It doesn't
  travel (the answer to question 2).

## Tests

- `e2e/drawn-caret.spec.ts`: the native caret painted red, the drawn
  caret's box against its pixels, within a pixel and a half, after each
  gesture in the table above, beside a pill on both sides, in an empty row,
  the hoisted title, a note, the search box and a picker field, and during a
  composition. A text selection and a selected pill hide it. It rides a row
  through Tab's slide (sampled each frame) and through a scroll.
- `e2e/caret-look.spec.ts`: the look (3px, rounded, the accent), the
  breath, the hold, and the blink under reduced motion, read from the drawn
  caret.
- The specs that looked for `.pill-caret` (`focus-ring`,
  `property-value-pills`) and the chip spec's caret check (`attachments`)
  read the drawn caret.
- A unit test for the wrap rule (`caret-lines.test.ts` or the controller's
  own), over boxes given by hand.

## As built

As designed, with these details the build found.

- **A gesture decides the line once.** The first build kept the line while
  the caret stayed on its offset, which missed two things the parity spec
  caught: a click past a line's end can land on the offset the caret already
  had (only its line changes), and Chromium follows a keyboard move with a
  second `selectionchange` that moves nothing, which reset the line Cmd+→
  had chosen. Now a key or a click marks the next measure fresh, that
  measure applies the gesture's rule, and every later measure at the same
  offset keeps the line. A modifier pressed alone (Shift before a selection)
  leaves the line as it is.
- **A pending measure goes first.** A click and an arrow inside one frame
  shared a measure, so ↓ counted lines from where the caret was before the
  click. A key or a click now takes any measure still waiting (a frame
  asked for, or a gesture not yet measured, since the click's
  `selectionchange` may not have fired) before it records itself. A gesture
  asks for no frame of its own; the selection change it causes does.
- **A frame asked for after the change.** Miguel's recording, the same
  evening: on ↑/↓ the caret showed at the start of the row it moved to for
  one frame, then at its column. `focusTarget` focuses the row (the
  selection goes to its start) and places the caret in its next frame; the
  controller had asked for that frame during the focus, so it measured
  first. It now asks once the code that caused the change has run (a
  microtask), and the landing measures before it. Measured after each paint
  over twelve arrow presses: 7 frames at a row's start before, none after;
  `drawn-caret.spec.ts` holds it at none.
- **One race moved.** The full suite failed `title-enter.spec.ts` on every
  run: a key typed 12 ms after Enter on a title went into the title, where
  the baseline's new row already had focus. A trace showed the main thread
  idle until the frame in which the app renders the new row; the caret's
  repaint after Cmd+→ puts that render a frame later (the new row takes
  focus 18 to 26 ms after Enter, against 8 to 12 before). Rows don't have
  the gap since U3a, which sends text typed in the wait to the new row; the
  title's Enter has no such hand-off. The spec now waits for the new row's
  focus before typing, and the gap is filed in `TASKS.md` (Outliner).
- **A pill's box is its text's.** Beside a pill a collapsed range has no box,
  so the pill's own box is measured, with its border and padding taken off,
  and the caret is as tall beside a pill as beside a letter.
  `caret-lines.ts`'s measure gained the same rule, which keeps its ↑/↓ on the
  same lines.
- **The slot marker** is an empty inline span with `padding-left:
  var(--caret-width)`: inline and empty, its box is the line's glyph box,
  and the caret is centred on it. It reserves the caret's width as
  `.pill-caret` did (1px more), so a pill's text moves as it did when
  focused, and the caret stands 2.25px clear of the pill's outline on either
  side. A read-only pill renders no marker.
- **The native fallback** is left on `<input>` only, since every
  contentEditable and textarea is drawn; the rules that hid the native caret
  beside a selected pill or chip went, replaced by one rule on the drawn
  caret (`:focus:has([data-selected='true']) ~ .drawn-caret`).

Measured in the packaged app: every gesture in the table, both sides of an
inline pill, an empty row, a note, the hoisted title, the search box, the
tag input and a picker's field within a pixel of the native caret, except a
title's very end, 1.5px right at the title's 26px. Through Tab's slide and a
scroll the caret stays within 0.13px of its text in every frame; under the
rows that close a leaving row's space it rides them. Screenshots in both
themes show the 3px bar and its rounded ends, clear of a focused pill's
outline.

Tests: `e2e/drawn-caret.spec.ts` (five tests: the wrap, gesture by gesture,
with a composition and a selection; the surfaces; the pill's slots; no
frame at a row's start on ↑/↓; motion and scroll), `e2e/caret-look.spec.ts` (rewritten for the drawn caret), the
caret checks in `focus-ring`, `property-value-pills` (the + row's caret over
its slot) and `attachments`, and `lib/drawn-caret.test.ts` for the wrap
rule.
