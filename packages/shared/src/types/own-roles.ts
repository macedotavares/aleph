// The tags and fields Aleph makes and relies on (CLAUDE.md, rule 12,
// docs/plans/own-tags-and-fields.md). Each carries its role in its drawer,
// `:ALEPH_ROLE: places`, so Aleph finds it by what it is, whatever you name it;
// its name here is the one it takes when Aleph first makes it.

/** A tag Aleph relies on: the role it carries, and the name it's made with. */
export const OWN_TAGS = {
  /** Every place a node was made in (docs/plans/where-made.md). */
  places: 'place',
  /** Every page Keep page kept (docs/plans/keep-page.md). */
  'kept-pages': 'page',
} as const

export type OwnTagRole = keyof typeof OWN_TAGS

/** A field Aleph relies on: the role it carries, the name, type and multi it's made with. */
export const OWN_FIELDS = {
  /** The place a place is part of, up to the country. */
  'place-within': { name: 'within', type: 'node', multi: false },
  /** A kept page's web address. */
  'kept-page-address': { name: 'Address', type: 'free', multi: true },
  /** The day a page was kept. */
  'kept-page-date': { name: 'Kept', type: 'date', multi: true },
  /** Each web archive's address for a kept page. */
  'kept-page-archived-at': { name: 'Archived at', type: 'free', multi: true },
  /** A kept page's local copy, one self-contained HTML file: a file chip. */
  'kept-page-copy': { name: 'Local copy', type: 'free', multi: false },
  /** A picture of the whole kept page, WebP: a file chip whose figure starts closed. */
  'kept-page-picture': { name: 'Picture', type: 'free', multi: false },
} as const

export type OwnFieldRole = keyof typeof OWN_FIELDS
