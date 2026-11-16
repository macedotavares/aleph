# The workspace's emoji panel

The backlog's item (App & settings): "Settings › Workspace picks the
workspace's emoji from a panel of Aleph's own, its categories as tabs and a
search, which opens at the first click and appears without a flicker."
Your answers of 2026-11-13 and Claude's defaults under them are the brief;
the autopilot of 2026-11-16 builds it, for your look.

## What you see

The emoji button in Settings › Workspace ("Emoji…", or the emoji) opens a
panel under it, at the first click. macOS's Character Viewer, which opened
on the second click and flickered, is gone, and with it the hidden field it
typed into.

The panel, top to bottom:

- **The search**, with the caret in it. Typing lists the emoji whose names
  match, in any of six languages: English, Portuguese, French, Spanish,
  German, Italian. "gato", "chat", "Katze", "gatto" and "cat" all find 🐈.
  It matches as every search in Aleph does (S5's rule, `search-words.ts`):
  each word typed starts a word of the emoji's name, accents and case aside,
  a plural finds its singular. An emoji named in your language comes first,
  then one named in another, then one found by its keywords alone. Fewer
  than 40 matches, and the emoji a typo may have meant follow under "Close
  to what you typed", as in every picker.
- **The tabs**: a Fluent icon for each category (Recent, Smileys & emotion,
  People & body, Animals & nature, Food & drink, Travel & places,
  Activities, Objects, Symbols, Flags), its name the tooltip. A tab scrolls
  the grid to its category, and clears a search first. The tab of the
  category at the grid's top is marked, its icon filled, as you scroll.
- **The grid**: nine emoji a row, each category under its name. The heads
  scroll with their emoji, and the grid's edges fade while there's more
  past them, as every overlay list's do (D87): a head held at the top
  showed the emoji under it through the glass. Recent comes first: the last
  18 emoji you picked, newest first. A search shows its results under
  "Results", with no categories.
- **The footer**: the emoji under the pointer or the keyboard, with its
  name in your language; at the right, the skin tone (✋ in it), which
  cycles through the six on a click. The tone you pick is used for every
  person emoji after, in the grid and in what you pick.

↑ ↓ ← → move through the grid from the search, Enter picks the emoji
marked, or the first result when none is. Escape, a click outside or the
button again close it. A pick sets the workspace's emoji and closes the
panel.

The emoji's names show in the system's language where it is one of the
six, and in English otherwise. The categories', the tones' and the panel's
own words are in English, as the rest of Aleph's are.

## States and motion

| State | What changes | Motion |
|---|---|---|
| Opening | The panel appears under the button, the caret in the search | The overlay floor's pop, over `base` (rule 4), as every picker |
| Closing | Escape, a click outside, a pick | The floor's leave, over `quick` (rule 4) |
| Searching | The grid's emoji are replaced by the results, scrolled to the top | At once: a filter puts rows in place without travel (rule 2) |
| Nothing found | "No emoji for “…”" in the grid's place | At once (rule 2) |
| A tab | The grid jumps to its category; the tab is marked | At once: a navigation, no travel (rule 2); the mark at once (rule 6) |
| Hover, keyboard | The emoji's cell takes the hover wash; the footer names it | At once (rule 6) |
| Skin tone | The grid's person emoji and the button's ✋ take the tone | At once (rule 6) |
| Picked | The button shows the emoji | At once, as the panel leaves |

Reduced motion: the pop fades with no scale (rule 7), as the floor does.

No flicker: the emoji's data is read when Settings › Workspace opens, so a
click finds it in memory, and the panel's first frame holds its grid. A
click before it's read (the first ever, on a slow disk) opens the panel once
it is, about 20 ms later.

## How it's built

- **Frimousse** (`frimousse`, MIT, at your word) draws the grid: its rows
  read as they scroll into view, its category heads, the keyboard's moves,
  the skin tones. Aleph gives it the data (`resolveEmojiData`), so it fetches
  nothing; its own search is unused, since its matching isn't S5's. Its
  parts are unstyled; Aleph's tokens style them (`outliner.css`,
  `.emoji-panel`).
- **The data** is emojibase's (`emojibase-data`, the data Frimousse reads,
  a build dependency), joined at build time into one module of the six
  languages (a Vite plugin, `scripts/emoji-data.mjs`): each emoji, its
  category and Unicode version, its name in each language, its skin tones,
  and its keywords' words cut by S5's rule. About 0.65 MB, read from disk
  when Settings › Workspace opens, never fetched. Emoji newer than the
  system draws are left out (checked once on a canvas, as Frimousse does),
  and flags where the system draws none (Windows).
- **The search** ranks by `rankByNames` (`search-words.ts`), S5's rule over
  an item with several names, best name first: `rankByWords` is the one-name
  case of it. The emoji's names are its six labels, your language's first,
  then its keywords as one name.
- **The tone and the recent picks** are this Mac's, in localStorage
  (`aleph:emoji-tone`, `aleph:emoji-recent`), as Cmd+F's recent searches
  are: no workspace file holds them.
- `showEmojiPanel` (`aleph:show_emoji_panel`) and the hidden field go.

## Checks

- `emoji-panel.test.ts`: the six languages find the same emoji; accents
  folded; a label match before a keyword match; near matches after; Recent
  first, newest first, deduplicated, as many as kept; a tone applied to
  person emoji alone; a version the system can't draw left out.
- `search-words.test.ts`: `rankByNames` with one name is `rankByWords`; the
  best name ranks.
- `e2e/workspace-settings.spec.ts`: the panel opens at the first click with
  its grid in its first painted frame; a search in Portuguese picks 🦊,
  which shows in the switcher; Recent holds it on the next open; a tab
  scrolls to its category; the tone outlives a relaunch; the footer's emoji
  centred on its name within 0.75 px, both themes.

## As built

- Apple Color Emoji draws its picture 0.055 of its size above its line
  box's centre (1.1px at 20px), so the panel drops each picture by that
  (`--emoji-drop`): centred in its cell, and on the footer's name's
  capitals, both held from the pixels in the e2e.
- The grid keeps the app's 11px scrollbar on its right whether it shows or
  not (Frimousse's stable gutter, `global.css`'s scrollbar), and the panel's
  width counts it.
- 🫡 is drawn cut on its right in every column: Chromium clips that picture
  to its glyph's bounds. It's the system's drawing, not the panel's layout.
- `e2e/workspace-settings.spec.ts`'s other test, "a folder opened with no
  settings starts from the open workspace's", fails on the build before
  this change too; it's filed in the backlog.
