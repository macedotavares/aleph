// A1 acceptance test: does the TypeScript writer produce BYTE-IDENTICAL output
// to the Rust writer, given identical input?
//
// The Rust oracle (`src-tauri/src/bin/org-oracle.rs`) loads a real .org file
// into SQLite, then emits both its own `serialized.org` and the exact
// `SerializeData` struct its writer consumed. Feeding that same struct to
// `serialize()` isolates the writer from the SQLite query layer, which is
// ported separately in A3.
//
// KNOWN NORMALISATION: the six anchor blocks' `:CREATED:` values are masked
// before comparing. The Rust pre-creates anchors with the load-time clock to
// satisfy foreign keys, then upserts them with a clause that omits
// `created_at`, so the file's real value is discarded and the timestamp
// changes on every load. That is fixes_and_improvements.md:224, reproduced
// deterministically by this harness. Per decision D3 it is ported faithfully
// and fixed after parity, so the harness masks it rather than hiding a real
// divergence. Nothing else is normalised.
//
// Fixtures are produced by scripts/run-oracle.sh and are gitignored (they
// derive from the user's real notes), so this suite skips cleanly without them.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { serialize } from './serialize.js'
import { ANCHOR_IDS } from './types.js'
import type { PropertyDef, SerializeData } from './serialize-types.js'

const FIXTURES = resolve(import.meta.dirname, '../fixtures/oracle')

interface RawSerializeData {
  blocks: Record<string, [string, number]>
  tags: Record<string, string[]>
  children: Record<string, string[]>
  linkedIds: string[]
  clonedCanonical: Record<string, string>
  referencePlacements: string[]
  blockProps: Record<string, Array<[string, string]>>
  propDefs: Array<[string, string, string, boolean, number]>
  tagProps: Array<[string, Array<[string, string]>]>
  blockKinds: Record<string, string>
  blockSearchQueries: Record<string, string>
  templateTags: Record<string, string>
  templateSources: Record<string, string>
  isTemplateSource: string[]
}

function hydrate(raw: RawSerializeData): SerializeData {
  return {
    blocks: new Map(Object.entries(raw.blocks).map(([k, v]) => [k, [v[0], v[1]] as const])),
    tags: new Map(Object.entries(raw.tags)),
    children: new Map(Object.entries(raw.children)),
    linkedIds: new Set(raw.linkedIds),
    clonedCanonical: new Map(Object.entries(raw.clonedCanonical)),
    referencePlacements: new Set(raw.referencePlacements),
    blockProps: new Map(
      Object.entries(raw.blockProps).map(([k, v]) => [k, v.map(p => [p[0], p[1]] as const)]),
    ),
    propDefs: raw.propDefs.map(d => d as unknown as PropertyDef),
    tagProps: raw.tagProps.map(([tag, b]) => [tag, b.map(x => [x[0], x[1]] as const)] as const),
    blockKinds: new Map(Object.entries(raw.blockKinds)),
    blockSearchQueries: new Map(Object.entries(raw.blockSearchQueries)),
    templateTags: new Map(Object.entries(raw.templateTags)),
    templateSources: new Map(Object.entries(raw.templateSources)),
    isTemplateSource: new Set(raw.isTemplateSource),
  }
}

/**
 * Blank the `:CREATED:` line of the six anchor drawers. See the note above:
 * the Rust value is load-time nondeterministic, so comparing it would fail for
 * a reason unrelated to the port.
 */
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

const cases = existsSync(FIXTURES)
  ? readdirSync(FIXTURES, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .filter(
        name =>
          existsSync(resolve(FIXTURES, name, 'serialize-data.json')) &&
          existsSync(resolve(FIXTURES, name, 'serialized.org')),
      )
  : []

describe.skipIf(cases.length === 0)('serializer vs the Rust oracle', () => {
  for (const name of cases) {
    it(`${name}: byte-identical output from identical input`, () => {
      const raw = JSON.parse(
        readFileSync(resolve(FIXTURES, name, 'serialize-data.json'), 'utf8'),
      ) as RawSerializeData
      const expected = readFileSync(resolve(FIXTURES, name, 'serialized.org'), 'utf8')

      const actual = serialize(hydrate(raw))

      const a = maskAnchorCreated(actual)
      const b = maskAnchorCreated(expected)

      if (a !== b) {
        // Report the first divergence with context, rather than dumping
        // thousands of lines into the failure output.
        const al = a.split('\n')
        const bl = b.split('\n')
        let i = 0
        while (i < al.length && i < bl.length && al[i] === bl[i]) i++
        const ctx = Math.max(0, i - 3)
        throw new Error(
          `${name}: first divergence at line ${i + 1}\n` +
            `  context:\n${bl.slice(ctx, i).map(l => `    ${l}`).join('\n')}\n` +
            `  rust: ${JSON.stringify(bl[i])}\n` +
            `  ts:   ${JSON.stringify(al[i])}\n` +
            `  (rust ${bl.length} lines, ts ${al.length} lines)`,
        )
      }
      expect(a).toBe(b)
    })
  }
})
