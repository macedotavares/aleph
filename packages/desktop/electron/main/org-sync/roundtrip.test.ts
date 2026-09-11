// The strongest test in the port: org file in, org file out, byte-compared
// against the Rust.
//
// This exercises the whole local data path end to end — parse, the fold and
// its eleven repair passes, the eight serializer queries, and the writer — and
// its acceptance criterion is byte identity, not "looks right".
//
// KNOWN NORMALISATION: the six anchor `:CREATED:` lines are masked, because
// the Rust regenerates them on every load (fixes_and_improvements.md:224,
// ported faithfully per decision D3). Nothing else is normalised.
//
// Fixtures come from packages/org/scripts/run-oracle.sh and are gitignored.

import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ANCHOR_IDS } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const FIXTURES = resolve(import.meta.dirname, '../../../../org/fixtures/oracle')
const REPO = resolve(import.meta.dirname, '../../../../..')

function maskAnchorCreated(org: string): string {
  const lines = org.split('\n')
  const anchors = new Set<string>(ANCHOR_IDS)
  let pendingAnchor = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith(':ID: ')) {
      pendingAnchor = anchors.has(line.slice(5).trim())
      continue
    }
    if (pendingAnchor && line.startsWith(':CREATED: ')) {
      lines[i] = ':CREATED: <masked-anchor-timestamp>'
      pendingAnchor = false
    }
  }
  return lines.join('\n')
}

function firstDivergence(a: string, b: string, label: string): string | null {
  if (a === b) return null
  const al = a.split('\n')
  const bl = b.split('\n')
  let i = 0
  while (i < al.length && i < bl.length && al[i] === bl[i]) i++
  const ctx = Math.max(0, i - 3)
  return (
    `${label}: first divergence at line ${i + 1}\n` +
    `  context:\n${bl.slice(ctx, i).map(l => `    ${l}`).join('\n')}\n` +
    `  rust: ${JSON.stringify(bl[i])}\n` +
    `  ts:   ${JSON.stringify(al[i])}\n` +
    `  (rust ${bl.length} lines, ts ${al.length} lines)`
  )
}

const cases = existsSync(FIXTURES)
  ? readdirSync(FIXTURES, { withFileTypes: true })
      .filter(
        e =>
          e.isDirectory() &&
          existsSync(resolve(FIXTURES, e.name, 'serialized.org')) &&
          existsSync(resolve(FIXTURES, e.name, 'serialized2.org')),
      )
      .map(e => e.name)
      .filter(name => existsSync(resolve(REPO, name)))
  : []

describe.skipIf(cases.length === 0)('org round trip vs the Rust oracle', () => {
  for (const name of cases) {
    it(`${name}: load then serialize is byte-identical`, () => {
      const source = readFileSync(resolve(REPO, name), 'utf8')
      const expected = readFileSync(resolve(FIXTURES, name, 'serialized.org'), 'utf8')

      const dir = mkdtempSync(join(tmpdir(), 'aleph-rt-'))
      let actual: string
      try {
        const db = openDatabase(dir)
        loadWorkspace(db, source)
        actual = serializeWorkspace(db)
        db.close()
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }

      expect(actual.length).toBeGreaterThan(1000)
      const a = maskAnchorCreated(actual)
      const b = maskAnchorCreated(expected)
      const diff = firstDivergence(a, b, name)
      if (diff !== null) throw new Error(diff)
      expect(a).toBe(b)
    })

    it(`${name}: a second pass matches the Rust's second pass`, () => {
      // NOT an idempotence test, deliberately. Reloading a serialized file
      // into the SAME database — which is what an app relaunch does, since
      // the file persists and `trash` is never wiped — changes the output.
      // The Rust does exactly the same thing, verified by running its own
      // oracle twice, so this asserts the two agree rather than asserting a
      // property neither has. The underlying churn is recorded as a finding.
      const source = readFileSync(resolve(REPO, name), 'utf8')
      const expected2 = readFileSync(resolve(FIXTURES, name, 'serialized2.org'), 'utf8')

      const dir = mkdtempSync(join(tmpdir(), 'aleph-rt2-'))
      try {
        const db = openDatabase(dir)
        loadWorkspace(db, source)
        const once = serializeWorkspace(db)
        loadWorkspace(db, once)
        const twice = serializeWorkspace(db)
        db.close()

        const diff = firstDivergence(
          maskAnchorCreated(twice),
          maskAnchorCreated(expected2),
          `${name} (second pass)`,
        )
        if (diff !== null) throw new Error(diff)
        expect(maskAnchorCreated(twice)).toBe(maskAnchorCreated(expected2))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  }
})
