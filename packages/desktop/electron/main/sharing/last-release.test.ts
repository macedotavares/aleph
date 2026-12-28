// Whoever came by a view link has the node's last release (docs/plans/
// network.md, rule 7): what its owner writes afterwards waits for the next.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop, bea } from '../../../../relay/src/test-support/parties.js'
import { LastRelease } from './last-release.js'
import type { NodeState } from './node-store.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'
import { testActor } from './test-support.js'

const NODE = '019b5a10-0000-7000-8000-00000000c010'
const CREATED = Date.parse('2026-09-30T12:00:00Z')
const roots: string[] = []
const closes: Array<() => void> = []

afterEach(() => {
  for (const close of closes.splice(0)) close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-last-release-'))
  roots.push(root)
  return root
}

function documentIn(root: string): SharedDocument {
  const document = openSharedDocument(join(root, 'doc.db'))
  closes.push(() => {
    document.close()
  })
  return document
}

/** Ana's node, a reader's copy of it, and what each change of Ana's sends. */
function shared(state: Partial<NodeState> = {}, byLink = true) {
  const card = testActor(ana, anaDesktop, 'Ana Lima').card()
  if (card === null) throw new Error('the test actor has no card')
  const live = documentIn(folder())
  live.seed([{ id: NODE, created: CREATED, updated: CREATED, kind: null, content: 'Trip plan', children: [] }], card)
  const root = folder()
  const shown = documentIn(root)
  const role = { ...(byLink ? { link: true } : {}), role: 'view', stage: 'joining', ...state } as NodeState
  let release = new LastRelease(root, role, shown, bea.key)
  closes.push(() => {
    release.stop()
  })
  const take = (bytes: Uint8Array): void => {
    const now = release.pass(bytes)
    if (now !== null) shown.take(now)
  }
  return {
    live,
    role,
    take,
    send: (change: () => void): void => {
      const before = live.version()
      change()
      take(live.updatesSince(before))
    },
    write: (text: string) => () => {
      live.setTextFrom(NODE, text, null)
    },
    reads: () => shown.rowContent(NODE, () => 'a node'),
    reading: () => release.reading,
    restart: () => {
      release.stop()
      release = new LastRelease(root, role, shown, bea.key)
    },
  }
}

describe('a reader by the link', () => {
  it('has the release, and what came after it only at the next one', () => {
    const node = shared()
    node.live.setAudience('link-view')
    node.live.makeRelease(1)
    node.live.setTextFrom(NODE, 'Trip plan, being written', null)
    node.take(node.live.snapshot())
    expect(node.reads()).toBe('Trip plan')
    node.role.stage = 'open'
    node.send(node.write('Trip plan for April'))
    expect(node.reads()).toBe('Trip plan')
    node.restart()
    expect(node.reading()).toBe(true)
    node.send(() => {
      node.live.makeRelease(2)
    })
    expect(node.reads()).toBe('Trip plan for April')
  })

  it('has nothing until the record that says who can open the node arrives', () => {
    const node = shared()
    node.take(node.live.snapshot())
    expect(node.reads()).toBeNull()
    node.send(() => {
      node.live.setAudience('link-view')
      node.live.makeRelease(1)
    })
    expect(node.reads()).toBe('Trip plan')
  })

  it.each([
    [
      'the owner names them',
      (live: SharedDocument) => {
        live.name(bea.key)
      },
      'view',
    ],
    [
      'the link lets them edit',
      (live: SharedDocument) => {
        live.setAudience('link-edit')
      },
      'edit',
    ],
  ] as const)('is in the node as it is written once %s', (_when, say, role) => {
    const node = shared()
    node.live.setAudience('link-view')
    node.live.makeRelease(1)
    node.take(node.live.snapshot())
    node.role.stage = 'open'
    node.send(node.write('Trip plan for April'))
    node.role.role = role
    node.send(() => {
      say(node.live)
    })
    expect(node.reads()).toBe('Trip plan for April')
    expect(node.reading()).toBe(false)
    node.send(node.write('Trip plan for May'))
    expect(node.reads()).toBe('Trip plan for May')
  })

  it('who could edit reads a release from the moment the link only shows the node', () => {
    const node = shared({ role: 'edit' })
    node.live.setAudience('link-edit')
    node.take(node.live.snapshot())
    node.role.stage = 'open'
    node.send(node.write('Trip plan for April'))
    node.role.role = 'view'
    node.send(() => {
      node.live.setAudience('link-view')
      node.live.makeRelease(1)
    })
    node.send(node.write('Trip plan for May'))
    expect(node.reads()).toBe('Trip plan for April')
  })
})

describe('someone the owner shared the node with', () => {
  it('sees it as it is written, whoever else reads by the link', () => {
    const node = shared({}, false)
    node.live.setAudience('link-view')
    node.live.makeRelease(1)
    node.live.setTextFrom(NODE, 'Trip plan for April', null)
    node.take(node.live.snapshot())
    expect(node.reads()).toBe('Trip plan for April')
  })
})
