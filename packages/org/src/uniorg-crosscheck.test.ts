// Cross-check: does the hand-ported scanner agree with `uniorg-parse` on the
// real workspace corpus?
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
// The corpus files are gitignored (they are the user's real notes), so this
// suite skips cleanly when they are absent.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { unified } from 'unified'
import uniorgParse from 'uniorg-parse'
import { hostTimeZone } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { RESERVED_KEYS } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const REPO = resolve(import.meta.dirname, '../../..')
const CORPUS = [
  'ACME.org',
  'workspace.org',
  'ACME.org.bak.org',
  'ACME.org.bak2.org',
].map(f => resolve(REPO, f))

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
        raw: ((node['rawValue'] as string) ?? '').replace(/\s+$/u, ''),
        tags: [...((node['tags'] as string[]) ?? [])],
        props: [],
      })
    }
    if (node['type'] === 'property-drawer') {
      const target = out[out.length - 1]
      if (target) {
        for (const c of (node['children'] as Array<Record<string, unknown>>) ?? []) {
          if (c['type'] === 'node-property') {
            target.props.push([c['key'] as string, ((c['value'] as string) ?? '').trim()])
          }
        }
      }
      return
    }
    for (const c of (node['children'] as Array<Record<string, unknown>>) ?? []) walk(c)
  }
  walk(ast)
  return out
}

const present = CORPUS.filter(f => existsSync(f))

describe.skipIf(present.length === 0)('uniorg cross-check on the real corpus', () => {
  for (const file of present) {
    const name = file.split('/').pop()!

    it(`${name}: heading levels and content agree`, () => {
      const src = readFileSync(file, 'utf8')
      const mine = parse(src)
      const theirs = viaUniorg(src)

      expect(mine.length).toBe(theirs.length)
      for (let i = 0; i < mine.length; i++) {
        const m = mine[i]!
        const u = theirs[i]!
        expect(m.level, `${name} heading ${i} level`).toBe(u.level)
        // ONE deliberate divergence, and only this one: where a heading's
        // content ends in whitespace before the two-space tag delimiter,
        // uniorg trims it (org convention treats a title as trimmed) and
        // Aleph keeps it.
        //
        // Aleph keeps it because the content is real and is stored
        // elsewhere: `livro ` in ACME.org appears both as `**** livro   :book:`
        // and as a clone label `[[id:…][livro ]]`. Trimming on read makes the
        // heading and its own clone labels disagree, and makes the file
        // change on every load — which is the no-data-loss standard this
        // project holds itself to.
        //
        // The assertion is still exact in both directions apart from that:
        // the trimmed forms must match, and Aleph's may differ ONLY by
        // trailing whitespace. Anything else is a real disagreement.
        expect(m.content.replace(/\s+$/u, ''), `${name} heading ${i} content`).toBe(
          u.raw.replace(/\s+$/u, ''),
        )
        expect(
          m.content.startsWith(u.raw.replace(/\s+$/u, '')),
          `${name} heading ${i}: Aleph's content may only ADD trailing whitespace`,
        ).toBe(true)
        expect(m.tags, `${name} heading ${i} tags`).toEqual(u.tags)
      }
    })

    it(`${name}: drawer key/value pairs agree`, () => {
      const src = readFileSync(file, 'utf8')
      const mine = parse(src)
      const theirs = viaUniorg(src)

      for (let i = 0; i < mine.length; i++) {
        const m = mine[i]!
        const u = theirs[i]!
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
        const uniUser = fromUni.filter(([k]) => !RESERVED_KEYS.includes(k))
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
