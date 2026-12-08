// Cross-check: does the hand-ported scanner agree with `uniorg-parse` on the
// committed corpus?
//
// This is where uniorg earns its place. It is not used in the production read
// path — Aleph's format is a strict subset of org with four measured
// divergences from uniorg's semantics (see parse.ts) — but as an independent
// second implementation it is an excellent oracle for the parts they DO share:
// heading levels, heading tags, and drawer key/value pairs.
//
// Because uniorg is used only here and in scripts/spike-parse.mjs, it is a
// DEV dependency and is never bundled into the distributed app.
//
// The corpus is the one the load's tests read, committed with the repository,
// so this suite runs on every checkout. The shapes Aleph reads otherwise, by
// design, are set apart in `withoutOtherShapes` and named where they differ.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { unified } from 'unified'
import uniorgParse from 'uniorg-parse'
import { hostTimeZone, present } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { RESERVED_KEYS } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

// The corpus the load's own tests read (a folder of files and a trash file,
// every kind of heading Aleph writes), committed with the repository.
const CORPUS_DIR = resolve(import.meta.dirname, '../../desktop/electron/main/org-sync/corpus')
const CORPUS = [
  'workspace/home.org',
  'workspace/tags.org',
  'workspace/properties.org',
  'workspace/favorites.org',
  'workspace/calendar/2026-09.org',
  'workspace/calendar/2026-10.org',
  'workspace/calendar/2026-11.org',
  'workspace/library/2026-09.org',
  'workspace/library/2026-10.org',
  'trash.org',
].map((f) => resolve(CORPUS_DIR, f))

/**
 * The text without the shapes Aleph reads otherwise, by design, which the
 * cross-check holds apart: a quote block and a code block, whose lines are
 * content that uniorg reads as headings and drawers, and a node's Properties
 * outline (`:KIND: properties`), whose headings are fields and values.
 * Everything else is what the two readers share.
 */
function withoutOtherShapes(src: string): string {
  const lines = src.split('\n')
  const out: string[] = []
  let endOfBlock: RegExp | null = null
  let skipLevel = 0
  lines.forEach((line, i) => {
    if (endOfBlock !== null) {
      if (endOfBlock.test(line)) endOfBlock = null
      return
    }
    const begin = /^[ \t]*#\+begin_(quote|src)\b/iu.exec(line)
    if (begin !== null) {
      endOfBlock = new RegExp(`^[ \\t]*#\\+end_${begin[1] ?? ''}\\b`, 'iu')
      return
    }
    const level = (/^(\*+) /u.exec(line)?.[1] ?? '').length
    if (skipLevel > 0) {
      if (level === 0 || level > skipLevel) return
      skipLevel = 0
    }
    if (level > 0 && propertiesDrawerOf(lines, i)) {
      skipLevel = level
      return
    }
    out.push(line)
  })
  return out.join('\n')
}

/** Whether the heading at `i` has a drawer that marks it a node's Properties outline. */
function propertiesDrawerOf(lines: readonly string[], i: number): boolean {
  if (lines[i + 1]?.trim() !== ':PROPERTIES:') return false
  for (let j = i + 2; j < lines.length && lines[j]?.trim() !== ':END:'; j++) if (/^:KIND:\s+properties\s*$/u.test(lines[j] ?? '')) return true
  return false
}

interface UniHeading {
  level: number
  raw: string
  tags: string[]
  props: Array<[string, string]>
}

function viaUniorg(src: string): UniHeading[] {
  const ast = unified().use(uniorgParse).parse(src) as unknown as Record<string, unknown>
  const out: UniHeading[] = []
  function walk(node: Record<string, unknown>): void {
    if (node['type'] === 'headline') {
      out.push({
        level: node['level'] as number,
        // uniorg's rawValue already has the tag suffix stripped, and its own
        // `tags` field carries them.
        raw: ((node['rawValue'] as string | undefined) ?? '').replace(/\s+$/u, ''),
        tags: [...((node['tags'] as string[] | undefined) ?? [])],
        props: [],
      })
    }
    if (node['type'] === 'property-drawer') {
      const target = out[out.length - 1]
      if (target) {
        for (const c of (node['children'] as Array<Record<string, unknown>> | undefined) ?? []) {
          if (c['type'] === 'node-property') {
            target.props.push([c['key'] as string, ((c['value'] as string | undefined) ?? '').trim()])
          }
        }
      }
      return
    }
    for (const c of (node['children'] as Array<Record<string, unknown>> | undefined) ?? []) walk(c)
  }
  walk(ast)
  return out
}

describe('uniorg cross-check on the committed corpus', () => {
  for (const file of CORPUS) {
    const name = file.slice(CORPUS_DIR.length + 1)

    it(`${name}: heading levels and content agree`, () => {
      const src = withoutOtherShapes(readFileSync(file, 'utf8'))
      const mine = parse(src)
      const theirs = viaUniorg(src)
      const apart: string[] = []

      expect(mine.length).toBe(theirs.length)
      for (let i = 0; i < mine.length; i++) {
        const m = present(mine[i])
        const u = present(theirs[i])
        expect(m.level, `${name} heading ${i} level`).toBe(u.level)
        // A heading with no text, only a run of tags: Aleph reads the tags, Org the run as the text.
        if (m.content === '' && m.tags.length > 0) {
          if (u.raw !== `:${m.tags.join(':')}:` || u.tags.length > 0) apart.push(`${name} heading ${String(i)}`)
          continue
        }
        // One more deliberate divergence, and only this: where a heading's
        // content ends in whitespace before the two-space tag delimiter,
        // uniorg trims it (org convention treats a title as trimmed) and
        // Aleph keeps it.
        //
        // Aleph keeps it because the content is real and is stored
        // elsewhere: `novel ` in a workspace appears both as `**** novel   :book:`
        // and as a clone label `[[id:…][novel ]]`. Trimming on read makes the
        // heading and its own clone labels disagree, and makes the file
        // change on every load — which is the no-data-loss standard this
        // project holds itself to.
        //
        // The assertion is still exact in both directions apart from that:
        // the trimmed forms must match, and Aleph's may differ ONLY by
        // trailing whitespace. Anything else is a real disagreement.
        expect(m.content.replace(/\s+$/u, ''), `${name} heading ${i} content`).toBe(u.raw.replace(/\s+$/u, ''))
        expect(m.content.startsWith(u.raw.replace(/\s+$/u, '')), `${name} heading ${i}: Aleph's content may only ADD trailing whitespace`).toBe(true)
        expect(m.tags, `${name} heading ${i} tags`).toEqual(u.tags)
      }
      expect(apart).toEqual([])
    })

    it(`${name}: drawer key/value pairs agree`, () => {
      const src = withoutOtherShapes(readFileSync(file, 'utf8'))
      const mine = parse(src)
      const theirs = viaUniorg(src)

      for (let i = 0; i < mine.length; i++) {
        const m = present(mine[i])
        const u = present(theirs[i])
        // Reconstruct what the scanner saw, including the reserved keys it
        // routes into dedicated fields, so both sides describe the same set.
        const reconstructed: Array<[string, string]> = []
        if (m.id !== null) reconstructed.push(['ID', m.id])
        const fromUni = u.props.filter(([k]) => k !== 'ID')
        const mineUser = m.properties.map(([k, v]) => [k, v] as [string, string])

        // Every user property the scanner kept must be present in uniorg's
        // view with the same value, in the same order.
        // RESERVED_KEYS, not a copy of it. The copy that used to live here
        // went stale the moment `:VALUES:` was added, and the failure looked
        // like a parser disagreement rather than a list nobody updated.
        // `ID` is handled separately above, so it is filtered already.
        // Org's `:key+:` adds to the value of `:key:`; Aleph reads both as one key.
        const uniUser = fromUni.map(([k, v]) => [k.replace(/\+$/u, ''), v] as [string, string]).filter(([k]) => !RESERVED_KEYS.includes(k))
        expect(mineUser, `${name} block ${i} user properties`).toEqual(uniUser)

        if (m.id !== null) {
          const uniId = u.props.find(([k]) => k === 'ID')
          expect(uniId?.[1], `${name} block ${i} :ID:`).toBe(m.id)
        }
        expect(reconstructed.length).toBeLessThanOrEqual(u.props.length + 1)
      }
    })
  }
})
