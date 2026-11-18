// Where the map's drawing comes from (docs/plans/map-section.md, The drawing):
// OpenFreeMap's public tiles, OpenStreetMap's data, free, with no key and no
// account. Their terms (read 2026-11-18, updated 2026-10-14) let an app keep
// pieces for offline use when each download is at most 3,000 tiles or 50 MB,
// made with at most 4 requests at a time, and sent with a User-Agent naming the
// app. The built-in world's script (`pnpm map:world`) and the main process's
// fetches both keep to that.

/** OpenFreeMap's address; a test's stand-in replaces it (`ALEPH_MAP_URL`). */
export function openFreeMapBase(): string {
  return process.env['ALEPH_MAP_URL'] ?? 'https://tiles.openfreemap.org'
}

/** The tiles' index, whose `tiles` names the current build's address, which changes each week. */
export const TILE_INDEX_PATH = '/planet'

/** The style's icons, at the version positron names. */
export const SPRITE_PATH = '/sprites/ofm_f384/ofm'

/** The sprite files the style reads: its icons and their places, at 1× and 2×. */
export const SPRITE_FILES = ['ofm.json', 'ofm.png', 'ofm@2x.json', 'ofm@2x.png'] as const

/** The label fonts the style names. */
export const FONTS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'] as const

/**
 * The glyph ranges built in, each 256 code points: Latin with its
 * extensions (Portuguese, Romanian's ș and ț, Vietnamese), Greek, Cyrillic,
 * and the punctuation of a name (dashes, curly quotes). Other scripts come
 * from the web, and Chinese, Japanese and Korean draw from the system's own
 * fonts.
 */
export const BUILT_IN_RANGES = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '1280-1535', '7680-7935', '7936-8191', '8192-8447'] as const

/** At most this many requests to OpenFreeMap at once. */
export const MAX_REQUESTS = 4

/** A font file's place in the archive and the store: `fonts/<stack>/<range>.pbf`. */
export function fontPath(stack: string, range: string): string {
  return `fonts/${stack}/${range}.pbf`
}

/** A font file's address on OpenFreeMap. */
export function fontUrl(base: string, stack: string, range: string): string {
  return `${base}/fonts/${encodeURIComponent(stack)}/${range}.pbf`
}

/** A tile's address, from the index's template. */
export function tileUrl(template: string, z: number, x: number, y: number): string {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
}
