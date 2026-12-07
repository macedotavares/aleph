import { present } from './present'
// A clipping's place in its PDF (MD2, docs/plans/media-figures.md), kept as
// org-noter writes a note's location in `:NOTER_PAGE:`: the page alone
// (`3`); the page and the height down it as a fraction of the page
// (`(3 . 0.4213)`); or with the width across as well (`(3 0.42 . 0.11)`).
// The value is kept in the file as written, so an edit in Emacs survives a
// save; this reads the three forms and writes Aleph's own.

export interface NoterPlace {
  /** The page, from 1. */
  page: number
  /** How far down the page, 0 at its top and 1 at its bottom; null when the location names the page alone. */
  top: number | null
  /** How far across the page, 0 at its left; null when the location names no width. */
  left: number | null
}

/** A clipping as the viewer marks it (MD2b): its block, its passage and its place. */
export interface Clipping {
  id: string
  passage: string
  place: NoterPlace
}

const PAGE_ONLY = /^\s*(\d+)\s*$/u
const PAGE_TOP = /^\s*\(\s*(\d+)\s+\.\s+([\d.eE+-]+)\s*\)\s*$/u
const PAGE_TOP_LEFT = /^\s*\(\s*(\d+)\s+([\d.eE+-]+)\s+\.\s+([\d.eE+-]+)\s*\)\s*$/u

function fraction(s: string): number | null {
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** The place a `:NOTER_PAGE:` value names, or null when it reads as none. */
export function noterPage(value: string | null | undefined): NoterPlace | null {
  if (value === null || value === undefined) return null
  let m = PAGE_ONLY.exec(value)
  if (m !== null) {
    const page = Number(m[1])
    return page >= 1 ? { page, top: null, left: null } : null
  }
  m = PAGE_TOP.exec(value)
  if (m !== null) {
    const page = Number(m[1])
    const top = fraction(present(m[2]))
    return page >= 1 && top !== null ? { page, top, left: null } : null
  }
  m = PAGE_TOP_LEFT.exec(value)
  if (m !== null) {
    const page = Number(m[1])
    const top = fraction(present(m[2]))
    const left = fraction(present(m[3]))
    return page >= 1 && top !== null && left !== null ? { page, top, left } : null
  }
  return null
}

/** A place as Aleph writes it: `(3 . 0.4213)`, the page alone when it names no height. */
export function formatNoterPage(place: NoterPlace): string {
  if (place.top === null) return String(place.page)
  const top = clamp(place.top).toFixed(4)
  if (place.left === null) return `(${place.page} . ${top})`
  return `(${place.page} ${top} . ${clamp(place.left).toFixed(4)})`
}

function clamp(n: number): number {
  return Math.min(1, Math.max(0, n))
}
