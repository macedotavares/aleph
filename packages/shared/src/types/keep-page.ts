// Keep page (docs/plans/keep-page.md): a web page kept as a page of its own,
// a local copy, and its address sent to web archives.

/** What Keep page keeps: any or all of its parts. */
export interface KeepParts {
  article: boolean
  copy: boolean
  /** A picture of the whole page, as WebP (your answer of 2026-11-17). */
  picture: boolean
  archive: boolean
}

/** A block of an article: a heading at its level (1 to 6), or a paragraph (0). */
export interface ArticleBlock {
  level: number
  text: string
}

/** The size before you commit: the article's words, the copy's bytes, the title. */
export interface KeepEstimate {
  title: string
  words: number
  bytes: number
}

/** A part's progress, as the card shows it. */
export interface KeepProgress {
  url: string
  part: keyof KeepParts
  state: 'working' | 'done' | 'failed'
  /** "34 rows", "2.1 MB", the archived address, or why it failed. */
  detail?: string
}

/** What a keep made: the page, placed under your row too. */
export interface KeptPage {
  pageId: string | null
  title: string
  failed: Array<keyof KeepParts>
}

/**
 * A kept page of an address (docs/plans/web-link-pill.md): a link's
 * toolbar shows Open page once there is one, and keeping the address again
 * adds today's version beside it, its title dated.
 */
export interface KeptPageRef {
  id: string
  title: string
}
