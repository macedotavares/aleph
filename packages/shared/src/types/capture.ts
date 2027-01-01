import type { TaskState } from './block.js'
import type { CalendarDate } from '../calendar-names.js'
import { dayString, parseDateValue } from '../date-value.js'
import { present } from '../present'
import { invitationsIn, invitationTagFormsIn } from '../shared-node-link.js'

/**
 * Quick capture (W2, docs/plans/tabs-and-windows.md): a global key opens a
 * small window holding one row, a draft until Enter lands it at the end of
 * today's day node (docs/plans/capture-draft.md).
 */

/** The action Settings › Shortcuts lists the global key under. */
export const QUICK_CAPTURE_ACTION = 'app.quick-capture'

/** Its keys until the person gives it others: Ctrl+Option+Space. */
export const QUICK_CAPTURE_KEYS = 'Ctrl+Alt+Space'

/** The capture box's width (design-system D74). */
export const CAPTURE_BOX_WIDTH = 600

/**
 * The clear room the window keeps around the box for its shadow, which the
 * page draws: macOS's own shadow for a see-through window traced the box and
 * its menus with a hard dark rim.
 */
export const CAPTURE_SHADOW_ROOM = 32

/**
 * A capture not landed yet (docs/plans/capture-draft.md): what its row holds
 * in the capture window, which nothing else sees until Enter or the Add
 * button lands it in today. Saved with the app, never in the workspace file.
 */
export interface CaptureDraft {
  /**
   * The id the window's row goes by. The row that lands gets its own; a
   * phone's capture keeps it (`PhoneCapture`).
   */
  id: string
  content: string
  note: string
  /** Its tags, by name, in the order given. */
  tags: string[]
  task: TaskState | null
  createdAt: number
}

/** An empty draft. */
export function newCaptureDraft(id: string, now: number): CaptureDraft {
  return { id, content: '', note: '', tags: [], task: null, createdAt: now }
}

/** Whether the draft holds nothing to land: no text, note, tag or checkbox. */
export function isBlankDraft(d: CaptureDraft): boolean {
  return d.content.trim() === '' && d.note.trim() === '' && d.tags.length === 0 && d.task === null
}

const withoutInvitations = (text: string): string => invitationsIn(text).reduce((left, link) => left.replaceAll(link, ''), text)

/**
 * The draft as its file holds it: an invitation link is a secret, so it is
 * left out of the text, the note and the tags (backlog #2430). The window's
 * own draft keeps what was typed.
 */
export function draftToSave(d: CaptureDraft): CaptureDraft {
  const tags = d.tags.filter((tag) => invitationsIn(tag).length === 0 && invitationTagFormsIn(tag).length === 0)
  return { ...d, content: withoutInvitations(d.content), note: withoutInvitations(d.note), tags }
}

/** Whether `v` is a draft, as the saved file is read back. */
export function isCaptureDraft(v: unknown): v is CaptureDraft {
  if (typeof v !== 'object' || v === null) return false
  const d = v as Record<string, unknown>
  return (
    typeof d['id'] === 'string' &&
    typeof d['content'] === 'string' &&
    typeof d['note'] === 'string' &&
    Array.isArray(d['tags']) &&
    d['tags'].every((t) => typeof t === 'string') &&
    (d['task'] === null || d['task'] === 'todo' || d['task'] === 'done') &&
    typeof d['createdAt'] === 'number'
  )
}

/** The folder in the workspace the phone writes its captures to, one file each. */
export const PHONE_CAPTURES_DIR = 'captures'

/**
 * A capture made on the phone (M2, docs/plans/m2-snapshot-and-captures.md):
 * the file `captures/<id>.json` in the workspace folder, the id being the
 * draft's. The desktop files it at the end of its day, the day made if
 * needed, and deletes the file. The row keeps the draft's id as its `:ID:`
 * and its time as `:CREATED:`, so a file that syncs twice files once.
 */
export interface PhoneCapture {
  version: 1
  /** The day it was made, `2026-10-20`, on the phone's clock: the day it lands under. */
  day: string
  draft: CaptureDraft
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The date a capture's day names, `2026-10-20`; null for any other text or an impossible date. */
export function captureDay(day: string): CalendarDate | null {
  const v = parseDateValue(day)
  if (v?.end !== null || v.start.time !== null || dayString(v.start) !== day) return null
  return { y: v.start.y, m: v.start.m, d: v.start.d }
}

/**
 * Whether `v` is a phone's capture, as its file is read: a draft whose id is
 * a UUID, since it becomes the row's `:ID:` as written, and a real day.
 */
export function isPhoneCapture(v: unknown): v is PhoneCapture {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  return c['version'] === 1 && typeof c['day'] === 'string' && captureDay(c['day']) !== null && isCaptureDraft(c['draft']) && UUID.test(c['draft'].id)
}

/** Whether the main process holds the global key: `keys` null when there are none. */
export interface CaptureKeyStatus {
  keys: string | null
  registered: boolean
}

const NAMED: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  '+': 'Plus',
}

const SYMBOLS = new Set([
  ')',
  '!',
  '@',
  '#',
  '$',
  '%',
  '^',
  '&',
  '*',
  '(',
  ':',
  ';',
  '<',
  '=',
  '>',
  '?',
  '_',
  '-',
  '.',
  ',',
  '/',
  '~',
  '`',
  '{',
  ']',
  '[',
  '|',
  '\\',
  '}',
  '"',
  "'",
])

/**
 * The Electron accelerator for keys written as the keymap writes them
 * (`Ctrl+Alt+Space`), or null for keys that can't be a global key: one
 * with no Cmd, Ctrl or Option (bar an F key) would take a key every app
 * types, and a character the layout makes with Option has no key of its
 * own to register.
 */
export function acceleratorOf(keys: string, { bare = false }: { bare?: boolean } = {}): string | null {
  const parts = keys.split('+')
  const key = keys.endsWith('++') ? '+' : present(parts.pop())
  if (keys.endsWith('++')) parts.splice(parts.length - 2, 2)
  const mods: string[] = []
  if (parts.includes('Mod')) mods.push('CommandOrControl')
  if (parts.includes('Ctrl')) mods.push('Control')
  if (parts.includes('Alt')) mods.push('Alt')
  if (parts.includes('Shift')) mods.push('Shift')
  const isF = /^F([1-9]|1\d|2[0-4])$/.test(key)
  if (!bare && !isF && !mods.some((m) => m !== 'Shift')) return null
  let name: string
  if (/^[a-z]$/i.test(key)) name = key.toUpperCase()
  else if (/^\d$/.test(key) || isF) name = key
  else if (NAMED[key] !== undefined) name = NAMED[key]
  else if (SYMBOLS.has(key)) name = key
  else return null
  return [...mods, name].join('+')
}
