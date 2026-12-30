// What a shortcut's keys mean to each other (K2, docs/plans/custom-shortcuts.md;
// the conflict check, backlog #1735), pure: when two are one press, which
// action holds keys two could claim, where two actions are live at once, the
// system's own keys, and what the app menu shows. The window reads key
// presses against them (`desktop/src/lib/keymap.ts`), and the main process
// builds the menu from them.

import { ACTION_CATALOG, catalogAction, type CatalogAction } from './action-catalog.js'
import { present } from './present.js'
import { QUICK_CAPTURE_ACTION } from './types/capture.js'
import { isGlobalAction, type Keymap } from './types/keymap.js'

export interface ParsedKeys {
  mod: boolean
  ctrl: boolean
  alt: boolean
  shift: boolean
  key: string
}

export function parseKeys(keys: string): ParsedKeys {
  const parts = keys.split('+')
  // `Mod++`: the key itself is a plus.
  const key = keys.endsWith('++') ? '+' : present(parts.pop())
  return { mod: parts.includes('Mod'), ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift'), key }
}

/** Whether `a` and `b` are one press. Off the Mac, Mod is Ctrl: the one Control key, whichever of the two names it. */
export function sameKeys(a: string, b: string, isMac: boolean): boolean {
  const x = parseKeys(a)
  const y = parseKeys(b)
  const sameControl = isMac ? x.mod === y.mod && x.ctrl === y.ctrl : (x.mod || x.ctrl) === (y.mod || y.ctrl)
  return sameControl && x.alt === y.alt && x.shift === y.shift && x.key.toLowerCase() === y.key.toLowerCase()
}

/** Where the caret or the selection can be, as far as keys care. */
export type KeyPlace = 'row' | 'title' | 'selection' | 'page'

const EVERYWHERE: readonly KeyPlace[] = ['row', 'title', 'selection', 'page']

/**
 * Where an action's keys do something: a row's action with the caret in a row
 * or rows selected, a text action in a row or a title, and every other one
 * anywhere. An action this version has no name for is taken to be anywhere.
 */
export function placesOf(id: string): readonly KeyPlace[] {
  const group = catalogAction(id)?.group
  // The outline's own (`outline.*`) work with no row in hand.
  if (group === 'Row' && !id.startsWith('outline.')) return ['row', 'selection']
  if (group === 'Text') return ['row', 'title']
  return EVERYWHERE
}

/** Whether two actions can be live at once, so that one key can't serve both. */
export function liveTogether(a: readonly KeyPlace[], b: readonly KeyPlace[]): boolean {
  return a.some((place) => b.includes(place))
}

/** An action and the keys it answers to now. */
export interface HeldKeys {
  id: string
  keys: string
  places: readonly KeyPlace[]
}

/** The action of `held` that `asking` clashes with: other than itself, the same press, live at once; null for none. */
export function clashingHolder(asking: HeldKeys, held: readonly HeldKeys[], isMac: boolean): string | null {
  const holder = held.find((h) => h.id !== asking.id && sameKeys(h.keys, asking.keys, isMac) && liveTogether(h.places, asking.places))
  return holder?.id ?? null
}

/**
 * The workspace's keys, each held by one action: keys the person gave an
 * action are its own, and an action whose default they are has none. A
 * default can come to a key after the person gave it away: New tab's Cmd+T
 * arrived in a workspace where Add tag had it, and the palette listed both
 * (backlog #1735). Of two actions given the same keys, which only a hand edit
 * or two computers' changes can leave, the first holds them. Off the Mac,
 * keys naming Ctrl hold a press before keys naming Mod, as the window reads
 * it. `defaultKeys` is an action's keys while the person gives it no others.
 */
export function oneHolderEach(shortcuts: Keymap, isMac: boolean, defaultKeys: (id: string) => string | undefined): Keymap {
  // An action this version doesn't know takes nothing from one it does.
  const given = Object.keys(shortcuts).filter((id) => catalogAction(id) !== undefined && catalogAction(id)?.fixed !== true)
  const rest = ACTION_CATALOG.map((a) => a.id).filter((id) => !given.includes(id) && !isGlobalAction(id))
  const wants = [...given.map((id) => ({ id, keys: shortcuts[id] })), ...rest.map((id) => ({ id, keys: defaultKeys(id) }))].flatMap(({ id, keys }) =>
    keys === null || keys === undefined ? [] : [{ id, keys, places: placesOf(id) }],
  )
  // A fixed action's keys are its own before anyone's: its menu item fires
  // them whatever the settings say. Then the keys naming Ctrl, off the Mac.
  const rank = (w: HeldKeys) => (catalogAction(w.id)?.fixed === true ? 0 : !isMac && parseKeys(w.keys).ctrl ? 1 : 2)
  const out: Keymap = { ...shortcuts }
  const held: HeldKeys[] = []
  for (const want of [...wants].sort((a, b) => rank(a) - rank(b))) {
    if (clashingHolder(want, held, isMac) !== null) out[want.id] = null
    else held.push(want)
  }
  return out
}

/** Keys the system or the app menu keeps for itself, by the name their menu item has. */
export interface SystemKeys {
  keys: string
  name: string
}

/**
 * The keys of the menu's own items, which no action can take: the menu would
 * do its thing as well. Select all and Settings are actions of the catalog,
 * `fixed` there.
 */
export function systemKeys(isMac: boolean): readonly SystemKeys[] {
  const own: SystemKeys[] = [
    { keys: 'Mod+Q', name: 'Quit' },
    { keys: 'Mod+X', name: 'Cut' },
    { keys: 'Mod+C', name: 'Copy' },
    { keys: 'Mod+V', name: 'Paste' },
    { keys: 'Mod+P', name: 'Print' },
    { keys: 'Mod+M', name: 'Minimise' },
    { keys: 'Mod+R', name: 'Reload' },
    { keys: 'Shift+Mod+R', name: 'Force reload' },
    { keys: 'Mod+0', name: 'Actual size' },
    { keys: 'Mod+=', name: 'Zoom in' },
    { keys: 'Mod++', name: 'Zoom in' },
    { keys: 'Mod+-', name: 'Zoom out' },
  ]
  return [
    ...own,
    ...(isMac
      ? [
          { keys: 'Mod+H', name: 'Hide' },
          { keys: 'Alt+Mod+H', name: 'Hide others' },
          { keys: 'Alt+Mod+I', name: 'Developer tools' },
          { keys: 'Ctrl+Mod+F', name: 'Full screen' },
        ]
      : [
          { keys: 'Shift+Mod+I', name: 'Developer tools' },
          { keys: 'F11', name: 'Full screen' },
        ]),
  ]
}

/** The app menu's items that are actions of the catalog: each shows its action's keys. */
export const MENU_COMMANDS = [
  'app.settings',
  'app.new-tab',
  'app.new-window',
  'app.close-tab',
  'app.paste-as-clones',
  'app.select-all',
  'app.writing-mode',
] as const

export type MenuCommand = (typeof MENU_COMMANDS)[number]

export function isMenuCommand(id: string): id is MenuCommand {
  return (MENU_COMMANDS as readonly string[]).includes(id)
}

/**
 * The keys the menu shows and fires for each of its actions, null for none:
 * the workspace's `shortcuts` over the defaults, and none for keys a global
 * action holds (`global`, this computer's). A fixed action keeps its own.
 */
export function menuKeys(shortcuts: Keymap, global: Keymap, isMac: boolean): Record<MenuCommand, string | null> {
  const given = oneHolderEach(shortcuts, isMac, (id) => catalogAction(id)?.keys)
  const capture = Object.hasOwn(global, QUICK_CAPTURE_ACTION) ? global[QUICK_CAPTURE_ACTION] : catalogAction(QUICK_CAPTURE_ACTION)?.keys
  const keysFor = (action: CatalogAction | undefined, id: string): string | null => {
    if (action?.fixed === true) return action.keys ?? null
    const keys = Object.hasOwn(given, id) ? given[id] : action?.keys
    if (keys === null || keys === undefined) return null
    return typeof capture === 'string' && sameKeys(capture, keys, isMac) ? null : keys
  }
  return Object.fromEntries(MENU_COMMANDS.map((id) => [id, keysFor(catalogAction(id), id)])) as Record<MenuCommand, string | null>
}
