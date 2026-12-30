// The app menu's keys follow the keymap (K2, backlog #1735): the workspace's
// shortcuts and this computer's global keys, read where they are kept, so the
// menu is right from the start and after a change made in any window.

import { menuKeys, type Keymap } from '@aleph/shared'
import { setMenuKeys } from './menu.js'
import { IS_MAC } from './platform.js'
import { workspaceSettings } from './workspace-settings.js'

/**
 * Give the menu the keys in force for the workspace in `dir` (null with none
 * open, the defaults), `global` being this computer's. It builds the menu
 * again only when a key of its own changed.
 */
export function followMenuKeys(dir: string | null, global: Keymap): void {
  setMenuKeys(menuKeys(dir === null ? {} : workspaceSettings(dir).shortcuts, global, IS_MAC))
}
