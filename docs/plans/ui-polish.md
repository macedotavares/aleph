# U1 — Interaction polish: the plan

Roadmap Part 5, stage U1, from the author's design brief (2026-09-27).

**Status: written 2026-09-28, overnight. U2 shipped 2026-09-29 (§5, "U2,
as built"); the motion language now lives in `design-system.md` (Token
layers, Motion).** At the time of writing, no
implementation code changed. The questions at the end come before U2.

The brief asks for eight things; each has a section below, in its order.
Where a claim rests on a measurement, it says so.

## How this was measured

- **Code.** Three read-only passes over the renderer: structural edits,
  view-level transitions, and ambient state with overlays and the caret.
- **The running app.** Throwaway Playwright probes drove the packaged app
  (Electron 44.3, Chromium 152) in a hidden window against scratch
  workspaces. A recorder sampled the DOM on every animation frame while each
  gesture ran: positions, opacity, transforms, running animations, focus.
  The probes live in the session scratchpad; none were added to the repo.
- **Screenshots of the caret** need Playwright's `caret: 'initial'`. Its
  default hides the caret, which reads as "no caret painted".

---

## 1. Inventory

What each interaction does today, and where it feels mechanical. "Slides"
means the row's `motion.div layout="position"` in `BlockRowShell`, a 180 ms
tween on the `ease-out` curve. Measured timings are from the probes.

### Structural edits

| Interaction | Today | Where it feels abrupt |
|---|---|---|
| **Enter at the end** | The new row mounts at full size in one frame, about 35 ms after the key (one IPC write and a refetch). Rows below slide down 28 px over ~220 ms. The caret lands through `setTimeout(0)`, so at least one frame shows the new row without it. | The new row is drawn at its final place from the first frame, under the row still sliding away from it. |
| **Enter mid-text (split)** | The head stays; the tail leaves the row at once and comes back in a new row after the IPC round trips. The caret landed at the end of the new row (measured: "Delta four" split after "Del" put it after "ta four"), so typing went after the moved text; fixed 2026-09-28, it lands at the start. | The tail vanishes and reappears. |
| **Backspace at the start (merge)** | The previous row's text is rewritten at once. The doomed row keeps showing the same text until the refetch removes it, then vanishes; rows below slide up. Moved children re-render in a separate commit. | The merged text shows twice for a moment. A child list landing a commit late can show a frame with children missing or doubled. |
| **Delete an empty row** | The row vanishes; rows below slide up; the row above takes the caret in a rAF. | Vanishes with no exit. |
| **Delete a selection** | Rows vanish together; the rest slide up. Focus comes back through the 60 ms focus keeper. | Same. |
| **Tab / Shift+Tab** | The row remounts under its new parent (its editor element is replaced) and slides on the `row:<placementId>` layout morph: measured 24 px over ~270 ms. Focus is back on the row in every sampled frame. The caret jumped to the end of the row (measured: offset 3 → 11); fixed 2026-09-28, it stays where it was. | The slide reads well. Selection indent refetches each list on its own, so two commits can briefly show a row in both places. |
| **Cmd+Shift+↑/↓** | The row keeps its identity; rows that re-render slide. Caret kept (measured). | Reads well. Held down, each press restarts a tween from wherever the last one was. |
| **Multi-line paste** | All new rows pop in together; siblings slide down by N rows. | No entrance. |
| **Undo / redo** | No animation of its own; rows slide passively after a global refetch. A restored placement gets a fresh id, so it has no morph. Focus lands in a rAF, often before the restored row exists, and the keeper catches it; the caret goes where the text changed, as in a Mac text field (since the undo fixes; it used to go to the end). | Nothing shows what the undo changed. |
| **Task checkbox** | The box's border and fill fade over 120 ms. The check glyph, the strike-through and the muted colour switch instantly. Two IPC round trips before anything changes. | The tick is the one moment that could feel satisfying, and it snaps. |

### View-level transitions

| Interaction | Today | Where it feels abrupt |
|---|---|---|
| **Collapse / expand** | Outline rows have no chevron. A single click on the bullet waits **250 ms** after mouse-up for a possible second click (double-click hoists), so the toggle starts ~350 ms after the click (measured). Then height and opacity tween over 180 ms, and rows below slide in step. Keys: Cmd+↓/↑ for one row, Cmd+Opt+→/← progressively. Every toggle re-renders and measures every row (the collapse context hands out a fresh value each render). | The wait: at 350 ms a click stops feeling like a direct touch. A child's own children and properties load after motion has measured the container, so they pop in at the end, clipped by its `overflow: hidden`. |
| **Hoist** | The title morphs through a shared `layoutId`. **Measured on Chromium: it starts from the wrong place.** The source row sat at (405, 200) and the title rests at (381, 106). On its first frame the title stood at (403, 78): right column, 122 px above the row. It travels down-left for ~280 ms. The hoisted block's children appear at their final place, fully opaque, in the first frame. The code shows why the morph can't land (see U3.1): the outgoing title keeps its space for 180 ms, the incoming one mounts empty, and the wrapper around the flying text fades up from 0. A hoist that crosses roots (a clone or tagged node routes to the Library; the first hoist from Calendar) remounts the whole outliner, so the morph is thrown away. The previous block's properties table can show under the new title until its fetch returns. | The title flies in from the top right, the symptom recorded in May under WebKit. The engine was not the cause. **Fixed 2026-09-28** (U3.1 below). |
| **Unhoist** | The returning row glides from the title's position into its slot over ~280 ms (measured: (384, 118) → (405, 200)). Its siblings are in place from the first frame. Wired only when the destination lists the block; back/forward and date navigation never morph. | Works, one level up. |
| **Breadcrumbs, back/forward** | Crumbs are keyed by index, so a reused crumb shows the previous label until its fetch returns; new crumbs show "…". The bar takes no space at a root, so content jumps down on the first hoist and back up on returning to a root. Back/forward (Cmd+[ / Cmd+]) shows the title fade and one blank list frame. | The jump when the bar appears. |
| **Sidebar sections** | Home, Calendar and Graph in the sidebar; the Library and the Tags and Properties section from the profile menu. Every switch remounts the outliner and snaps. Calendar arrives in three steps: nothing, then the outliner, then its list. Scroll position is never reset, so it carries over, clamped. | The three-step Calendar arrival; no sense of where you went. |
| **Graph** | The view mounts and unmounts at once; its backdrop fades over 280 ms. The force simulation settles live, ungated for reduced motion. Zoom-to-fit jumps. | The zoom jump. |
| **References panel** (from a row's count) | The panel fades in (`aleph-expand`, 180 ms), often on an empty box: the list arrives after its IPC call and pops in. Closing unmounts at once. Opening or closing swaps the element type around the row's children, which remounts them (measured: a child's editor element is replaced). The references at the foot of a hoisted view pop in after loading. | The fade plays on nothing, then the list pops. |
| **Properties** | The section appears only once its fetch finishes, then fades in. On a childless row it appears at full height; removing the last property unmounts it at once. Property rows themselves never animate. | Arrives late, leaves abruptly. |
| **Block notes** (Alt+Enter) | A textarea mounts with no animation and unmounts at once when emptied on blur. Rows below snap. | Snaps both ways. |
| **Calendar day navigation** | No morph. The title shows the old date for a frame, the list blanks, then pops in. | The blank frame. |
| **Workspace switch** | Relaunches the app. | Out of scope. |

### Ambient state, overlays and the caret

| Surface | Today | Where it feels abrupt |
|---|---|---|
| **Focus** | No row shows focus except through its caret. The global focus ring is off for editors, pills, the add row and notes. A focused pill's accent border snaps on. Moving between rows is an instant caret jump. | Acceptable in an outliner, where the caret is the focus. The pill border snapping is the one rough edge. |
| **Row hover** | The highlight and the reference count switch instantly, per `design-system.md` rule 3. Two things break the rule: the add row's toggle and label colours fade over 0.1 s (`outliner.css:1939`, `:1966`), and `.binding-required-word` fades in on row hover (`primitives.css:857`). | The two exceptions lag the highlight beside them. |
| **Selection** | The accent tint snaps on and off. The marquee appears once the drag passes its threshold and vanishes on mouse-up. Shift+↑/↓ select text, then rows (2026-09-28); a row selected from the keyboard snaps like the rest. | Snapping is right for the marquee, which tracks the pointer. |
| **Drag and drop (rows)** | A custom pointer hook. The source row dims to 40 %; a ghost follows the pointer with no pick-up motion; other rows never move during the drag. On drop the ghost and the drop line vanish, the source row snaps back to full opacity **in its old slot**, and only after the async write does it re-render in the new one (maybe sliding there on its `layoutId`; not verified). | The row blinks back to where it was before it moves. Nothing makes room while dragging. |
| **Drag and drop (search clauses)** | HTML5 drag; the list reorders on every midpoint crossing and neighbours slide on `layout="position"`. | The reference for what row drag could feel like. |
| **Popovers and pickers** | One paint primitive, `.overlay-surface`, behind context menus, @-mention and `#` autocomplete, the node picker, the link label editor, the date picker, the confirm dialog and the graph preview. Entrance: `aleph-pop`, 180 ms, scaling from the top-left corner. Exit: none, since every overlay is conditionally mounted. Measured: Escape removes the @ popover in one frame. | The top-left origin stays when the menu is clamped or flipped above the caret, so it grows from the wrong corner. No exit anywhere. |
| **Global search, confirm dialog** | The search modal and its blurred scrim have no entrance or exit; after Escape, focus sits on the page until an arrow key brings the caret back (the focus keeper's rule). The confirm backdrop snaps on; its dialog pops from the centre. | The scrim and blur snap. Animating `backdrop-filter` is expensive, so the scrim should fade and the blur stay fixed. |
| **Sidebar open/close** | 0.15 s transitions on `left`, `width` and `padding-left`, literal durations on the default `ease`. | Layout properties reflow every frame; the literal durations escape reduced motion. |
| **Tooltips** | Native `title=` attributes (19). | Filed separately ("Style the tooltips"). |
| **Native caret** | Chromium's hard on/off blink (measured: two alternating states). | The brief's example. |
| **Pill caret** | Drawn by `PillWidget` (and `AddBlockRow`): 2 px, a 1.1 s ease-in-out fade. | Arrowing down a column shows two caret styles, one fading and one blinking. |
| **Clone-edit warning** | Animates in, fades after 2.2 s; a separate JS timer unmounts it at 2.5 s. | Two clocks that have to stay in step. |

### Where the spec is out of date

The spec is background; the code and the plans are current. These
divergences are listed because the brief quotes the spec for its
constraints, and §4 reads those constraints against the code.

- **The write path.** SPEC §10.1 and `CLAUDE.md` describe the org file as
  written on blur or commit, with SQLite derived from it. The code writes
  SQLite first (typing autosaves after 300 ms; structural edits write
  before React updates) and a debounced flusher serializes the org file
  after 1 s of quiet (`electron/main/index.ts:32`). This is deliberate and
  documented (`docs/plans/org-sync-refactor.md`, carried into the Electron
  port), and the org file is still what the index rebuilds from. The two
  documents are out of date.
- **Focus is not synchronous.** SPEC §11.3 asks for synchronous focus;
  the code uses a rAF, `setTimeout(0)` and the 60 ms focus keeper.
- **Undo** lives in `services/history/history-store.ts` as a command log
  over the data service. SPEC §11.6 still places it in `useBlockEditor`.
- **Gestures.** Collapse and hoist both live on the bullet: a single click
  collapses, a double click hoists. There is no chevron. Cmd+Shift+↑/↓
  moves a row; Cmd+↑/↓ collapses and expands. Enter at the start focuses
  the new row above, on purpose. There are no tabs, so the brief's "tab
  switching" has nothing to inventory.

---

## 2. Motion language

Two rules already exist in `design-system.md` and stay: **motion answers an
action** (rule 3), and **the moved thing carries the move** (rule 4). The
language adds five, for seven in all. Once approved, it replaces the motion
paragraph in `design-system.md`, and the tokens follow.

1. **Typing is still.** Nothing animates because of a keystroke inside a
   row's text: characters, caret moves within the row, text selection, a
   row growing as its text wraps, a link turning into a pill. The
   pill ⇄ link switch is instant already, by design.
2. **Motion answers an action** (rule 3). A user action or an arriving
   result starts motion. Nothing loops except the caret. Whatever a row's
   hover changes switches instantly.
3. **The moved thing carries the move** (rule 4). A structural change
   animates the row that moved. The container it lands in appears at full
   size, silent. Presence animations belong to content that appears and
   disappears.
4. **Arrive at base, leave at quick.** Entrances take `base` (180 ms);
   exits take `quick` (120 ms). Something replaced by the next view has no
   exit at all: the new view is the answer.
5. **Travel springs, state tweens.** Anything that goes somewhere
   (position, size) moves on a spring. Opacity and colour tween on the
   tokens. A spring keeps its velocity when a new target arrives, so a held
   Tab or Cmd+Shift+↓ bends smoothly into the next move; a tween restarts
   from standstill and stutters. *(Measured in U2: motion's layout
   animations take no velocity, so rows don't carry it; see "U2, as
   built".)*
6. **Ambient is quick or instant.** Focus, selection, press and hover
   change instantly or over `quick`. No springs, no travel.
7. **Reduced motion keeps the meaning.** Travel and scale stop. Fades stay,
   at `quick`, because a dissolve still says what changed.

### Numbers

| Token | Today | Proposed |
|---|---|---|
| `quick` | 120 ms tween | unchanged: ambient state, exits, fades |
| `base` | 180 ms tween | unchanged for fades; entrances |
| `flow` | 280 ms, reserved for the hoist morph; rows morph on `base` | unchanged: view-level travel |
| `spring.row` | none | `{ type: 'spring', visualDuration: 0.18, bounce: 0 }`: row travel (Tab, move, the siblings of a new or removed row) |
| `spring.view` | none | `{ type: 'spring', visualDuration: 0.28, bounce: 0 }`: the hoist title, view-level travel |
| `--ease-spring` | none | a CSS `linear()` curve sampled from `spring.row`, for the few CSS travels (the DnD line, the sidebar) |

`visualDuration` (motion 12) makes a spring specifiable like a tween: it
is the time until the motion looks finished, and the tail runs on
invisibly. Bounce stays at 0 in the outline, where a row wobbling reads as
imprecision; whether the hoist title gets a trace of it is a question
below. CSS has no springs, but Chromium's `linear()` easing can trace one
at a fixed duration, which keeps the two halves on one clock.

### Structural changes and ambient state

Structural changes (create, delete, indent, move, collapse, hoist) follow
rules 3–5: a spring for whatever travels, a fade at `base` for what
arrives, at `quick` for what leaves. Ambient state (focus, hover,
selection, press) follows rule 6. The caret is the one loop, under rule 2.

---

## 3. The caret

**Measured: Chromium 152 supports `caret-animation: manual`.** With it, a
keyframed `caret-color` paints every step: 14 screenshots of the breathing
caret gave 13 distinct images, against 2 alternating images for the native
blink. Frame 0 shows a full caret, frame 4 a faint one.

**Option A: breathe the native caret with CSS.** `caret-animation: manual`
stops the system blink, and a keyframe fades `caret-color` in and out.
- Cost: a few lines of CSS, plus one small hook. The native blink resets to
  solid on every keystroke and caret move; a CSS loop keeps running, so the
  caret could be fading out while you type. A `selectionchange` listener
  restarts the animation (or holds it solid for ~500 ms) on every change.
  One document-level listener; no per-row work.
- The contenteditable keeps owning the selection. IME composition,
  line-wrap affinity, vertical movement and bidi stay the browser's.
- Limits: the caret stays the system's shape (1 px wide, the line's
  height). Colour and opacity are all it can change.

**Option B: hide the native caret and draw one.** `caret-color:
transparent`, and an element placed from the selection's client rects on
every `selectionchange`, input, scroll and resize.
- Cost: M–L, and a standing source of bugs. A caret at a line wrap has two
  valid positions (end of one line, start of the next) and the rects don't
  say which; IME composition, pills, zoom and scroll containers each need
  handling. This is the class of problem that SPEC §10.1 says sank the
  TipTap and Lexical attempts.
- What it buys: any shape, and a caret that glides between positions.

**Recommendation: A**, unless the look below is wanted. The pill caret is
drawn already; it moves onto the same keyframe and token, so every caret
on screen breathes in step, and it takes the same restart on change.

**The author's Inbox entry (2026-09-28): a caret 3 px wide, fully rounded,
in the accent colour.** The colour is `caret-color`, so A covers it. Width
and rounded ends are beyond the native caret: Chromium 152 supports
`caret-shape` (measured), but its values are bar, block and underscore,
and none takes a width. That caret has to be drawn, which is B. B would
also draw the pill caret, so the two stop differing. If B is chosen, it
comes out of the quick wins and becomes its own U3 item (M–L), and A
ships first as the interim: accent and breath on the native caret.
*B shipped as U3c on 2026-10-05: [`u3c-drawn-caret.md`](./u3c-drawn-caret.md).*

---

## 4. Technical approach

### The constraints, as the code has them

The brief names three. Read against the code:

- **"The write-on-blur path must never be interrupted by a re-render."**
  Writes are asynchronous (SQLite, then the debounced org flush), so a
  re-render can't interrupt one. The invariant that does hold is narrower:
  *a re-render never rewrites the focused editor's DOM while the user
  types, and an animation never moves focus.* Blur runs cleanup (an empty
  row is trashed, a sole link becomes a clone), so an animation that drops
  focus deletes or converts a row.
- **"The focused block must stay mounted."** There is no virtualiser. Tab
  already remounts the focused row and restores focus in the same frame
  (measured), so remounting is survivable. The risks are elsewhere: an
  exit animation keeps a removed editor connected, and the focus keeper's
  `isConnected` check could pick that ghost; blur auto-trash on a
  lingering row could fire a second delete.
- **"Undo must not be confused by DOM changes an animation makes."** Undo
  replays commands against the data service; animation never writes, so
  the two can't mix. The risk left is timing: an undo, or a fast second
  key, landing mid-animation.

And one the brief couldn't know: **structural edits are not optimistic.**
Each awaits its IPC write and a refetch before React commits. An entrance
animation starts after that round trip, and lists refetched separately can
land in different commits, briefly showing two live `row:` layoutIds.

### The options

| Option | Fit | Verdict |
|---|---|---|
| **motion** (installed, v12) | Layout projection (FLIP) for rows that move or remount, `layoutId` for shared elements, `AnimatePresence` for exits, springs with `visualDuration`, `MotionConfig reducedMotion`. Animates transforms on the existing elements, outside React renders, so it never re-parents DOM or re-renders an editor. Already in six components. Weakness: projection coordinate bugs, like the hoist's 122 px. | **Keep.** Everything that moves, arrives or leaves in React's tree. |
| **CSS**: transitions, keyframes, custom properties | Cheapest and compositor-friendly for state on elements that stay mounted. Chromium 152 adds what used to need JS: `@starting-style` for entrances on mount, `interpolate-size` for `height: auto`, `linear()` for spring-like curves. Can't animate an element React removes. | **Keep.** Hover, press, focus, the caret, overlay entrances. |
| **View Transitions API** (same-document) | The browser snapshots before and after a DOM change and morphs elements that share a `view-transition-name`. No projection maths, so no coordinate-space bugs. Suited to swapping one view for another. Costs: an update wrapped in `startViewTransition` with `flushSync`; names unique at snapshot time (placement-keyed, like the `layoutId`s); it must not overlap a motion animation on the same element. | **Hold in reserve** for the hoist if motion's projection can't be made to land, and for section switches. The brief didn't list it. |
| **Web Animations API** directly | motion already drives WAAPI for opacity and transform. Using it directly means rebuilding interruption, retargeting and reduced motion by hand. | **Rule out** as a layer. |
| **react-spring** | Springs only; no layout projection or shared elements. A second library beside motion for a subset of what motion does. | **Rule out.** |
| **auto-animate** | A MutationObserver animates every child added, removed or moved under a parent. It can't tell a Tab from an undo from a refetch, and it would fight motion over the same rows. | **Rule out.** |

**Recommendation.** One layer per kind of change, all on one clock:
motion for anything that moves, arrives or leaves in React's tree; CSS for
state on elements that stay; View Transitions only if the hoist needs it.
`lib/motion.ts` and `tokens.css` stay the single source of timing, with
the spring tokens from §2 added to both.

---

## 5. Prioritised list

Effort is Claude-Code-paced.

### Quick wins (U2): low risk, CSS and tokens, one PR

1. **The breathing caret** (S, 1–2 h). Option A: `caret-animation:
   manual`, one keyframe as a token, the accent colour, the
   restart-on-change hook, the pill caret on the same keyframe, the
   reduced-motion fallback (§7). A caret style is a visual token, so it
   starts in `design-system.md`. The 3 px rounded shape is question 5.
2. **Hygiene** (S, ~1 h). The two row-hover fades go instant (rule 3). The
   16 literal-duration transitions move onto the tokens, which puts them
   under reduced motion. The pill caret gets its gate. The stale
   "mirroring the real-pill rule above" comment at `outliner.css:1302`
   goes. The clone warning's CSS and JS timers read one constant.
3. **Springs for row travel** (S, ~1 h). `BlockRowShell`, `AddBlockRow`
   and the search clauses move from the 180 ms tween to `spring.row`.
   Verified with a held Tab and a held Cmd+Shift+↓: the motion should bend,
   never restart.
4. **Overlay exits and origin** (S–M, 2–3 h). `.overlay-surface` leaves
   over `quick` (fade and a slight scale), through one presence wrapper
   shared by its hosts. The transform origin follows the side the overlay
   opened towards when it is clamped or flipped. The global search modal
   and its scrim get the same entrance and exit.
5. **The task tick** (S, ~1 h). The check glyph draws in (a stroke
   animation) and the strike-through and muted colour fade over `quick`.
6. **The visual bell** (S, 1–2 h). The row wiggle from the Outliner item
   in `TASKS.md`: a short horizontal shake on a gesture that does nothing
   on purpose; under reduced motion, a brief tint. The toast half is a new
   primitive and waits for its `design-system.md` entry.

### U2, as built (2026-09-29)

Items 1 and 6 shipped on 2026-09-28 (D24, D25). Items 2–5 shipped together,
with the motion language and its tokens moved into `design-system.md`.
Measured with Playwright probes against the packaged app.

- **Hygiene.** 24 literal durations, eight more than counted here: the
  graph's seven and the segmented control. Colour and border fades went
  onto `quick`; what travels (the sidebar, the drop line, the graph's
  toggle knob) onto the CSS row spring. The add row's + and label, and the
  required word, switch instantly on the row's hover. The clone warning's
  CSS reads its hold from `CLONE_WARNING_HOLD_MS`, which also times its
  unmount. Two notes here were out of date: the pill caret's gate shipped
  with D24, and the "mirroring the real-pill rule" comment is right (the
  rule it names sits above it).
- **Springs.** Rows, the add row and search clauses move on `SPRING.row`,
  the hoist title on `SPRING.view`. The hope in rule 5 doesn't hold for
  rows: motion starts every layout animation from rest (`velocity: 0` in
  its projection code), so a held key still slows at each hand-off. It is
  smoother all the same. Five Cmd+Shift+↓ presses 110 ms apart: the largest
  frame-to-frame change of speed fell from 9.9 px to 3.4 px, the top speed
  from 10.4 to 5.8 px a frame, near-stalls from 7 to 4. At 40–70 ms both
  curves show single frames of 11–14 px as commits land; one-commit
  structural edits (U3a) are where that goes.
- **Overlay exits.** The "one presence wrapper" became an inert copy (D29).
  Overlays are mounted conditionally one or two components above the
  primitive that paints them, and some callers unmount by returning null,
  so `AnimatePresence` would have meant wrapping 20-odd call sites and
  keeping each live overlay, with its listeners and focus, mounted through
  its exit. Instead the primitive leaves a clone behind that fades and
  removes itself, and React removes the live overlay at once as before.
  The clones play in a closed shadow root carrying the page's rules, where
  no lookup finds them: kept beside the overlay, a clone made a spec that
  reopened a picker at once find two search inputs.
  The origin follows the anchor in all five primitives, and the confirm
  dialog and the graph preview leave too. Measured: the copy is gone
  ~140 ms after Escape, and focus is back on the row.
- **The task tick.** The check is a font glyph, with no stroke to draw, so
  it wipes in left to right (`clip-path`) over `base` after the fill's
  `quick` fade. The strike-through and muted ink fade over `quick`.
- **Reduced motion** (§7, question 4). `--motion-base` and `--motion-slow`
  fall to `quick` and `--motion-travel` to 0; moving keyframes are
  redefined as fades; `tween()` caps JS fades at `quick`. Measured: a
  menu's entrance is an opacity-only 120 ms fade, its exit the same, the
  sidebar's transition 0 s.

### Deeper investments (U3): need groundwork first

1. **The hoist morph** (M). The measurement (x lands on the row, y starts
   122 px above it; unhoist lands) and the code agree that the destination
   is measured wrong, a cause the three hypotheses from May did not cover:
   - `popLayout` does nothing here: it attaches a ref by cloning its child,
     and `HoistTitle` is a plain function component, so the ref is dropped
     and the outgoing title keeps its 36 + 12 px in the layout for 180 ms.
     The incoming title is measured below its final place, then jumps.
   - The incoming title mounts empty: its text is painted in an effect
     after an async fetch, so motion measures an empty box.
   - The flying text sits inside a wrapper that fades up from 0, so half
     the flight is invisible.
   - The children prefetch is read in an effect, so the hoisted list is
     one frame late and its rows never morph.
   - A hoist that crosses roots remounts the outliner and loses the morph.

   The order: forward the ref (or render the title so `popLayout` can pop
   it), paint the title's text on its first render, keep the morphing text
   out of the fading wrapper, then measure frame 0 again. Cross-root
   hoists fade. If projection still can't land, View Transitions. The
   hoisted block's children then fade in at `base`.

   **Done 2026-09-28**, differently. Instrumenting `getBoundingClientRect`
   showed the real cause: motion measured the leaving row only after React
   had removed the rows above it (read at y 76 while it sat at 200), so
   no ordering of the steps above could land it. The morph is now a FLIP
   from an origin the navigation records before anything moves
   (`lib/hoist-morph.ts`), played by `BlockTitleText` on both ends, for
   hoist and unhoist, and across a remount of the outliner. The ref is
   forwarded, so `popLayout` works. The `hoist:` layout ids, the
   `morphSourceId` state and its timer are gone. The children's fade is
   not built.
2. **One-commit structural edits** (M). Merge, selection indent and move,
   Move to…, drop and undo refetch each list on its own. Extend the
   `setChildrenOverride` pattern that Tab uses so every structural edit
   lands in one commit. It removes the doubled merge text, the vanishing
   split tail and the two-live-`layoutId` frames. Groundwork for 3 and 4.

   **Done 2026-09-29** (U3a, `plans/u3a-one-commit-edits.md`), at the
   source: `DataVersion`'s bump fetches the lists it touches first and every
   `useChildren` reads them in the same render, so no call site prefetches.
   A merge hides its leaving row until the commit; a split holds its tail;
   undo holds its text writes for the lists.
3. **Row entrances and exits** (M–L, after 2). A new row fades in at
   `base` while its siblings spring aside; a removed row fades out at
   `quick`. Needs a keyed exit layer at the list level (the comments in
   `BlockRowShell` record why `AnimatePresence` around rows caused
   duplicates before), a focus keeper that skips exiting rows, and blur
   auto-trash that ignores them.

   **Done 2026-10-05** (U3b, `plans/u3b-rows-undo-views.md`, item 2;
   design-system D43), differently: the live row goes at once, and a
   stand-in holds its space and closes while a picture of the row fades in
   a closed shadow root, so the focus keeper and blur cleanup needed no
   change.
4. **Live drag and drop** (L). Rows make room under the pointer the way
   search clauses do; the ghost settles into the slot on drop; the source
   row never blinks back. It shares its groundwork with virtualization
   (drag state out of per-row hooks, a Parked item), so the two belong
   together. Pinned nodes follow once R4 makes them `OutlineItem`s.
5. **Undo shows what it changed** (M). Undo restores the caret to where it
   was before the operation, and the rows it touched carry a brief tint.

   **Done 2026-10-05** (U3b, `plans/u3b-rows-undo-views.md`, item 3;
   design-system D44).
6. **View-level transitions** (M). Section switches and back/forward
   cross-fade over `base`, through View Transitions or motion. `.app-main`
   must not take a `transform`, `filter` or `will-change`: the graph and
   the ⌘F overlay are fixed-position inside it and would re-anchor to it.
   The Calendar's three-step arrival becomes one. The sidebar
   slides on `transform`, so opening it no longer reflows `left` and `width`
   on every frame.

   **Done 2026-10-05** (U3b, `plans/u3b-rows-undo-views.md`, item 4;
   design-system D45), through View Transitions. The sidebar's reflow
   measured cheap at 2,000 rows and stays; the stall at a toggle's start was
   React, and is gone.
7. **Collapse without the wait** (S once decided). Question 2 below.

   **Done 2026-10-05** (U3b, `plans/u3b-rows-undo-views.md`, item 1): a
   click collapses at once; a double click hoists and puts the row back.

---

## 6. The rules

Checked against `CLAUDE.md`:

- **§1–2, no business logic in components; one responsibility per file.**
  Motion props on components are rendering. Timing stays in
  `lib/motion.ts` and `tokens.css`. The caret restart is a hook, the right
  layer for a listener. Nothing here touches services.
- **§10, decorate, don't duplicate.** Every row animation lives on the row
  primitive (`BlockRowShell`, `OutlineItem`), so each surface that renders
  rows gets it: search results, references, portals. Pinned nodes (R4) and
  the hoisted title (R12) are parallel renderers and will miss row motion
  until those land. R12's note already requires the morph to survive the
  title becoming an `OutlineItem`: sequence U3.1 and R12 so the morph is
  fixed once, on the primitive it ends up on.
- **The standing invariant** (the same block shows the same affordances on
  every surface). Motion is part of how a row behaves. `disableMorph` on
  portals, search clauses and the graph preview is a deliberate exception
  (two live copies would share a `layoutId`), and stays documented where
  it is set.
- **No orphaned code.** If the hoist morph is dropped, its scaffolding goes
  with it: `morphSourceId`, the 600 ms clear, the `setChildrenOverride`
  prefetch on hoist and unhoist, and the `hoist:` `layoutId`s.
- **The design system.** New tokens (springs, the caret keyframe, an exit
  duration) and any new primitive (the toast) start in `design-system.md`.

No rule needs an exception. The nearest is §10, for the two parallel
renderers above, and that is sequencing.

---

## 7. Reduced motion

Today: the CSS tokens drop to 0 ms under `prefers-reduced-motion`, and
`MotionConfig reducedMotion="user"` turns off motion's transform and layout
animations. **Measured**: collapse under reduced motion snaps its height
but still fades opacity over 180 ms, because motion's "user" mode leaves
opacity alone. The CSS half drops every fade, motion keeps them. Not gated
at all: the pill caret's loop, the 16 literal-duration transitions, the
drag's smooth auto-scroll and the graph's force simulation.

Proposed, following rule 7:

| What | Under reduced motion |
|---|---|
| Row travel (springs), the hoist morph, the sidebar slide, overlay scale | Off. Things appear in place. |
| Fades (entrances, exits, collapse opacity, view cross-fades) | Kept, at `quick`. The CSS token override changes to match motion: travel durations go to 0, fade durations stay. |
| The breathing caret | The system caret, blinking as the OS draws it. A custom loop is exactly what reduced motion asks to avoid. |
| The visual bell | A brief tint on the row in place of the shake. |
| The task tick | The glyph appears at once; the colour fade stays. |
| Drag auto-scroll, the graph simulation | Instant scroll; the graph lays itself out before it paints. |

---

## 8. Timing

The brief calls Aleph pre-first-build. It isn't: the outliner is complete
(Part 3, 2026-09-26), and Part 2's publishing is what separates it from the
MVP. So the question is this pass against Part 2, and against Part 1's
stages 7–9.

- **For now:** the outline surface has just settled, so polish won't be
  redone by structural churn. The motion foundation exists. The quick wins
  are about a day of work, mostly CSS and tokens, and the author uses the
  app every day. `Next up` in `TASKS.md` is empty.
- **Against:** publishing is the product's other half and hasn't started.
  The deeper items are M–L each, and live drag shares its foundation with
  virtualization, which is parked.

**Recommendation:** do U2 now, as one PR. From U3, take the hoist morph's
diagnosis (one probe session) and one-commit structural edits, which also
fix visible glitches. Hold the rest until Part 2 is under way, and do live
drag with the virtualization foundation when that comes back.

---

## Questions

1. **Where Part 5 goes.** The recommendation is in §8: U2 now, two U3
   items, the rest after Part 2 starts.
2. **Collapse without the wait.** *Answered 2026-10-05: (b).* Both gestures stay on the bullet. A
   single click waits 250 ms to rule out a double-click, so collapse
   answers ~350 ms late. Two ways:
   - (a) keep the wait;
   - (b) collapse on the first click at once. If a second click follows,
     hoist, and put the row's collapse state back without animation, so it
     is as you left it when you come back.
   Recommended: (b). A click answers at once. The cost: on a double-click,
   the collapse starts and the hoist cuts it off after ~150 ms, which reads
   as part of the view changing.
3. **Springs.** Zero bounce everywhere in the outline, as proposed. And the
   hoist title: zero, or a trace (0.1)? *Answered 2026-09-29: row travel on
   `spring.row` with zero bounce, and zero for the hoist title too.*
4. **Reduced motion keeps fades** (§7), with the CSS token override changed
   to match. Yes or no? *Answered 2026-09-29: yes, fades stay at `quick`,
   travel goes to 0.*
5. **The caret.** Your Inbox entry asks for 3 px, rounded, accent (§3).
   The accent and the breath are CSS on the native caret (A, in U2). The
   width and the rounded ends need a drawn caret (B, M–L, the risks in
   §3). Recommended: A now, and B as a U3 item if the shape still matters
   once you've seen A in the accent colour. And the breath: how long a
   cycle, and how deep the fade (fully out, or down to ~15 % so it never
   quite disappears)? U2 can ship it tunable and show two or three
   variants side by side.
6. **The hoist morph's fallback.** If motion can't be made to land: View
   Transitions, or drop the morph and keep the fade?
