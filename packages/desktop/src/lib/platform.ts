// What differs by platform in the window, in one place (the groundwork for
// ports, your answers of 2026-11-14), as `electron/main/platform.ts` holds
// the main process's: which platform the window runs on, and the words
// that name its parts. Keys read by role go through `isModKey` (lib/keys.ts),
// Cmd on the Mac and Ctrl elsewhere; the keymap writes `Mod+`, and the menu
// `CmdOrCtrl`.

export const IS_MAC = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)

/** The file manager's own words for showing a folder: Finder on the Mac. */
export const REVEAL_IN_FILES = IS_MAC ? 'Show in Finder' : 'Show in folder'

/** A URL link's tooltip: a plain click edits it, so it says how it opens. */
export const AUTO_LINK_HINT = IS_MAC ? '⌘-click to open' : 'Ctrl-click to open'
