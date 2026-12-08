// What differs by platform in the window, in one place (the groundwork for
// ports, your answers of 2026-11-14), as `electron/main/platform.ts` holds
// the main process's: which platform the window runs on, and the words
// that name its parts. Keys read by role go through `isModKey` (lib/keys.ts),
// Cmd on the Mac and Ctrl elsewhere; the keymap writes `Mod+`, and the menu
// `CmdOrCtrl`.

export const IS_MAC = typeof navigator !== 'undefined' && navigator.platform.includes('Mac')
const IS_WINDOWS = typeof navigator !== 'undefined' && navigator.platform.includes('Win')

/** How a system draws a window's controls. */
export type WindowControlsLook = 'lights' | 'captions' | 'rounds'

/**
 * How this system draws the main window's controls (`windowControls`,
 * electron/main/platform.ts): the Mac's traffic lights at the top left;
 * Windows' caption buttons and Linux's round ones at the top right, where
 * Electron's overlay puts them. On `<html>` as `data-window-controls`
 * (main.tsx), for what makes room for the lights; `WindowControls` draws the
 * settings window's in the same look.
 */
export const WINDOW_CONTROLS: WindowControlsLook = IS_MAC ? 'lights' : IS_WINDOWS ? 'captions' : 'rounds'

/** Where the system lets an app read its location, in its own words; null where Aleph can't open it. */
export const LOCATION_SETTINGS = IS_MAC ? 'System Settings › Privacy & Security › Location Services' : IS_WINDOWS ? 'Settings › Privacy & security › Location' : null

/** The file manager's own words for showing a folder: Finder on the Mac. */
export const REVEAL_IN_FILES = IS_MAC ? 'Show in Finder' : 'Show in folder'

/** The system by its name, in a sentence about what it allowed: macOS on the Mac. */
export const SYSTEM_NAME = IS_MAC ? 'macOS' : 'The system'

/** The file manager by its name, inside a sentence: Finder on the Mac. */
export const FILE_MANAGER = IS_MAC ? 'Finder' : 'your file manager'

/** The computer you're on, inside a sentence: this Mac on the Mac, as the main process's `thisComputerWord`. */
export const THIS_COMPUTER = IS_MAC ? 'this Mac' : IS_WINDOWS ? 'this PC' : 'this computer'

/** Your computer, inside a sentence: your Mac on the Mac. */
export const YOUR_COMPUTER = IS_MAC ? 'your Mac' : IS_WINDOWS ? 'your PC' : 'your computer'

/**
 * Where the system keeps the files it deletes, inside a sentence: Finder's
 * Trash on the Mac, named so it reads apart from Aleph's own Trash.
 */
export const FILES_TRASH = IS_MAC ? 'Finder’s Trash' : IS_WINDOWS ? 'the Recycle Bin' : 'the system’s trash'

/** A URL link's tooltip: a plain click edits it, so it says how it opens. */
export const AUTO_LINK_HINT = IS_MAC ? '⌘-click to open' : 'Ctrl+click to open'
