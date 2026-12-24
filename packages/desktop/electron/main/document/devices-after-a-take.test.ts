// What a device holds after it takes another's log (test audit W21). `devices.test.ts` compares the two documents, the
// two indexes and the list counts. Here one device writes, the other takes, and the taker is held to what a load of
// the files it would save builds: the files themselves, the trash file, the kept search words, the filters' tables,
// the Graph's nodes and edges, the pins, the counts and the tag settings (`graphOf`). The writer is held to a load of
// its own files too, since the index of a computer that wrote can differ from its load without any take (the kept
// index's tests hold that); what counts against a take is the difference the taker has and the writer has not.
//
// The semantic index is the one thing left out: it needs the model, and its own tests hold it to a rebuild.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadFiles } from '../org-sync/load-files.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { graphDiff, graphOf } from '../org-sync/test-support.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { exchange, settled, withDevices, type Device } from '../../../test-support/devices.js'

/** What a device's index holds that a load of the files it would save does not, spelled out; empty when they hold alike. */
function apartFromItsFiles(device: Device): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-after-a-take-'))
  try {
    const { text, written } = renderWorkspace(device.ctx.db)
    const trash = renderTrash(device.ctx.db, written).text
    const fresh = openDatabase(join(root, 'fresh'))
    try {
      loadFiles(fresh, text, { zone: hostTimeZone(), trash, now: device.clock.now })
      const againstLoad = graphDiff(graphOf(device.ctx.db), graphOf(fresh))
      return againstLoad
    } finally {
      fresh.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/**
 * The lines of the taker's difference that the writer's own difference lacks. The writer's difference is read only
 * when the taker has one: a taker apart from nothing has no line to take off, and the writer's load (a render, a
 * fresh index, a load) is half of a crossing's cost (#1935).
 */
const takeOnly = (taker: string, writer: () => string): string => {
  if (taker === '') return ''
  const known = new Set(writer().split('\n'))
  return taker
    .split('\n')
    .filter((line) => !known.has(line))
    .join('\n')
}

// A device is seeded from the files Aleph saved, as a computer new to the workspace is: the case that starts from a
// row only the writer's own load makes is left out, as devices-cases.test.ts leaves it (W14).
const LEFT_OUT = ['after a value takes children, loses them, and is shared']

// The cases whose take leaves the taker apart from its files, each with the bug that says why. They fail until it is
// fixed, and the day it is, vitest reports the case as passing, which is the cue to take it off this list.
const TAKE_DRIFTS: ReadonlyArray<readonly [start: string, bug: string]> = []

describe('a device after it takes another’s log holds what a load of its files builds', () => {
  for (const [name, run] of SCENARIOS) {
    if (LEFT_OUT.some((start) => name.startsWith(start))) continue
    const bug = TAKE_DRIFTS.find(([start]) => name.startsWith(start))?.[1]
    for (const [from, to] of [
      ['a', 'b'],
      ['b', 'a'],
    ] as const) {
      const title = `after ${name}, written on ${from} and taken on ${to}`
      const test = bug === undefined ? it : it.fails
      test(
        bug === undefined ? title : `${title} (known: ${bug})`,
        async () => {
          await withDevices((a, b) => {
            const by = { a, b }
            let crossed = 0
            run(by[from].ctx, (label) => {
              crossed++
              by[from].clock.now += 60_000
              settled(by[from])
              exchange([a, b])
              const apart = takeOnly(apartFromItsFiles(by[to]), () => apartFromItsFiles(by[from]))
              if (apart !== '') expect.fail(`after ${label}, the taker holds what a load of its files does not:\n${apart}`)
            })
            expect(crossed).toBeGreaterThan(0)
          })
          // Its own timeout (#1935): a case loads the taker's files into a fresh index at every crossing its scenario
          // makes, so the long scenarios take 2.5 to 4 s at a load of 10 to 15, and 8 s when another run holds the Mac too.
        },
        60_000,
      )
    }
  }
})
