// Keep page (docs/plans/keep-page.md): a web page kept as a page of its own,
// a local copy, and its address sent to web archives.

/** What Keep page keeps: any or all of its three parts. */
export interface KeepParts {
  article: boolean
  copy: boolean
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

/** What a keep made: the page, and the row under yours that links to it. */
export interface KeptPage {
  pageId: string | null
  linkRowId: string | null
  title: string
  failed: Array<keyof KeepParts>
}
