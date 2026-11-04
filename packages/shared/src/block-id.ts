// The ids Aleph gives blocks (EA12c, docs/plans/ea12-the-folder-of-org-files.md,
// The drawer trimmed). A new block's id is a UUIDv7: its first 48 bits are the
// millisecond it was made, so its drawer needs no `:CREATED:` while that minute
// is its creation's. Every caller makes one here, the window's instant edits
// (P4) among them. An id that holds no time (one Emacs's `org-id` made, or a
// block made before EA12c) keeps its `:CREATED:`.
//
// A year of the Calendar has no file of its own, so its id comes from its date,
// the same at every load on every Mac: the Calendar's `3` in its fourth group,
// the year in its last.

const hex = (b: number): string => b.toString(16).padStart(2, '0')

/** A new block's id, a UUIDv7 holding `at`, the time it is made. */
export function newBlockId(at: number = Date.now()): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let ms = Math.max(0, Math.floor(Number.isFinite(at) ? at : 0))
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256
    ms = Math.floor(ms / 256)
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const h = Array.from(bytes, hex).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const V7 = /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu

/** The time a UUIDv7 holds, in epoch ms; null for an id that holds none. */
export function timeOfId(id: string): number | null {
  const m = V7.exec(id)
  return m === null ? null : parseInt(`${m[1]}${m[2]}`, 16)
}

/** A year's id in the Calendar, from its date. */
export function yearBlockId(y: number): string {
  return `00000000-0000-0000-0003-${String(y).padStart(12, '0')}`
}

const YEAR_ID = /^00000000-0000-0000-0003-0{8}(\d{4})$/u

/** The year an id names, when it is a year's id; null otherwise. */
export function yearOfId(id: string): number | null {
  const m = YEAR_ID.exec(id)
  return m === null ? null : Number(m[1])
}
