# The startup screens, without a card (#1380)

Backlog item macedotavares/aleph-backlog#1380, with your words of
2026-12-06: "Instead of a card, any startup wait UI should be centered on a
full screen, with a clean, elegant, modern design. No other ui showing
around or behind it." Your answer the same day: all startup screens, the
Welcome screen, a workspace not found, in use or unreadable, and the
failure after an open that stopped, follow the waits.

Your answer of 2026-12-10, on the screenshots: build it, and make sure the
screens fade out as well. Built the same day (D151).

## What the window showed before

Every screen before the workspace was one card (`.workspace-setup-card`):
at most 520 px wide, a border, `--radius-lg`, `--shadow-lg`, on a grey
ground (`.workspace-setup`, `--color-surface-3`, the sunken surface) that
fills the window. The title was the heading size (19 px), left-aligned, as
were the words under it. The opening wait left with no exit. The screens:

- **The ground alone**, before the first status reaches the window (`App.tsx`).
- **The opening wait** (`WorkspaceOpening`, D145 part 2 and #1378): `Opening
  {name}…`, its line, the bar from 5 s, the seconds from 15 s, the long
  sentence from 60 s; for the wait on the base, the block with `Open now`.
- **Welcome**, **can't find the workspace**, **open in another copy** and
  **couldn't read the workspace** (`WorkspaceSetup`): the title, a sentence,
  the action rows, the recent workspaces, an error line, a busy line.

## The design

One look for all of them, from the design system's tokens. No new token
and no new primitive.

1. **The ground is the page's** (`--color-bg`, the surface a page stands
   on), not the sunken grey. The opening wait stands where the app's first
   screen will stand (D145), and the workspace's page takes over on the same
   ground, so the hand-over has no change of colour behind the words. Both
   themes follow from the token.
2. **No card, no border, no shadow.** The screen's content is a column, at
   most 440 px wide, in the middle of the window, set a little above the
   middle (by 3% of the window's height), where the eye expects the centre. In
   a window too short for it, the column scrolls and is never cut off at the
   top. Nothing else is drawn: no title bar, no sidebar, no mark.
3. **The title is the page title's size** (`--type-title-size`, 29 px,
   `--weight-semibold`, `--type-title-tracking`), centred, its lines
   balanced. On a screen holding nothing else, the title carries it.
4. **The words under it are centred**, in `--ink-muted` at the body size, its
   lines balanced, so a paragraph ends on no lone word. A path in it
   (`<code>`) takes a line of its own before it breaks, and breaks only when
   it's longer than the column.
5. **The action rows stay as they are** (`workspace-setup-btn`, the button
   primitive's states, one primary): full-width in the column, their icon
   and two lines left-aligned inside them. They're controls, not the card.
6. **The recent workspaces** sit `--space-8` under the rows, set off by space
   alone: the rule above them goes. Their label and rows stay left-aligned,
   as a list reads.
7. **The opening wait's line, bar, long sentence and `Open now`** are centred
   in the same column. The bar takes the column's width.
8. **The error line** keeps its wash and border (it's an alert, not the
   card) and reads left-aligned. The busy line stays centred.
9. **The window drags from the ground**; the column doesn't, as the card
   didn't.

## States and motion

The entrances are D145's and #1378's, unchanged; only the card that carried
them is gone, its column carrying them now. The exits are new (your answer
of 2026-12-10): every screen fades out when it leaves.

- **Leaving**, when the workspace opens or a screen of another kind follows
  (the ground for the opening wait, Welcome for the opening wait, the wait
  for its failure): the screen keeps its words as they were and fades out
  over `slow`, above what came. What came is already there under it and
  takes the keys and the pointer: the leaving screen is inert, lets the
  pointer through, and the window doesn't drag from it. At the end of its
  fade it is removed. A status of the same kind (a missing workspace found
  unreadable on Try again) changes the screen in place, with no motion.
  Each screen keeps its own instance while it leaves, its clock and its
  words included (`StartupScreens`, `useStartupLayers`, `lib/startup-layers.ts`).

- **The ground alone**, before the first status: the page's ground, nothing
  on it.
- **The opening wait.** Hidden, 0 to 0.3 s: the ground alone, the column
  transparent. Line, from 0.3 s: the column fades in over `base`, with no
  rise. Count from 1 s, text in place. Bar from 5 s with a count: fades in
  over `base`, steps at once with each report. Slow, the seconds in place
  from 15 s. Long, from 60 s: the sentence fades in over `base`. The wait for
  the base: the skip block's space opens on the row spring from 5 s, the
  title and the line moving up with it, its content fading in over `base`.
  Ready: the screen fades out over the workspace. Failed: the failure
  screen comes in under it at once, as it fades.
- **Welcome, missing, in use, unreadable**: shown at once, as before; the
  rows' hover, press and disabled states are the button primitive's; the
  busy line and the error line appear at once below the rows.
- **Reduced motion**: as D145 says, `base` and `slow` fall to `quick` and
  the fades stay; the skip block's space is whole in its first frame.

## What doesn't change

Every word. The screens' structure and their order. D145's clock
(0.3 s, 1 s, 5 s, 15 s, 60 s). The phone's wait, which already stands alone
(`RootView.swift`).

## The build

- `outliner.css`: the startup block, above. `.workspace-setup-card` becomes
  `.workspace-setup-content`, since it's no card.
- `WorkspaceOpening.tsx` and `WorkspaceSetup.tsx`: the class name, and their
  comments ("the card" becomes "the screen").
- `App.tsx`: the workspace renders once it's ready, and `StartupScreens`
  stands over it in every state, holding each screen as a layer
  (`.startup-layer`) that stays while it fades out.
- `surface-ratchet.test.ts`: `.workspace-setup-card` leaves the allow-list of
  real debt, since the column has no shadow.
- `docs/design-system.md`: a new row (the next free D number) with the look
  and the states above, and D145's "card" read as the startup screen.
- `docs/spec.md`: "the opening card" becomes "the opening screen".

## Tests

- `e2e/startup-screens.spec.ts`, new: on Welcome, a missing workspace and
  the opening wait, the column has no border, shadow or background of its
  own, the ground is the page's (`--color-bg`), the title is centred in the
  window within 1 px across, and the column sits above the middle; a path
  in the sentence doesn't break inside a word when it fits on a line; in a
  window 420 px tall, Welcome's title can be scrolled to and isn't cut off.
  Both themes, screenshots kept in the test's output. The fade-out read by
  frame as the workspace opens: from whole, falling and never rising, the
  workspace under it from the first frame, gone after; and the same under
  reduced motion, shorter.
- `startup-layers.test.ts`: which screen each status shows, which leave and
  which stay, and that a leaving screen keeps its words.
- `e2e/welcome.spec.ts`, `opening-card.spec.ts` and `opening-base.spec.ts`
  run as they are: they read the words and the classes that stay.
- `WorkspaceOpening.test.tsx` and `WorkspaceSetup.test.tsx` as they are.
