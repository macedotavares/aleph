// Windows' copies of a shared node wired back to back, for the renderer's
// tests of the shared node (docs/plans/shared-node.md, step 7). A stand-in
// for the main process keeps the node's document, seeded as the sharing
// service seeds one (`electron/main/sharing/share.ts`): each row's record a
// map, its text a Loro text with its marks. It hands each window a snapshot
// at its open, passes every update a window sends to the other windows a turn
// of the event loop later, as IPC would, and passes each window's presence to
// the others as from its own person and device. Examples are invented.

import {
  markChanges,
  SHARED_BLOCKS,
  SHARED_MEMBERS,
  SHARED_TEXT,
  SHARED_TEXT_STYLES,
  toSharedText,
  type BlockKind,
  type MemberRole,
  type SharedNodePresence,
  type SharedNodeUpdate,
} from '@aleph/shared'
import * as loro from 'loro-crdt/base64'
import type { SharedBridge } from '../src/lib/shared-ipc.js'
import { createSharedReplica, type ReplicaDeps, type SharedReplica } from '../src/services/shared-replica.js'

/** A row of the node as the index holds it. */
export interface HubRow {
  id: string
  content: string
  kind?: BlockKind | null
}

/** One window on the hub: its copies, and what it sent. */
export interface HubWindow {
  replica: SharedReplica
  sent: Uint8Array[]
  /** How often the window asked which nodes are shared, opened one, and loaded Loro. */
  asked: { nodes: number; open: number; load: number; ancestors: number }
  /** What the window's person may do in the node, from now on. */
  become(role: MemberRole): void
}

export interface SharedHub {
  node: string
  /** A window on the hub, as the person `person` on the device `device`. */
  window(who?: { person: string; device: string }): HubWindow
  /** A window where no node is shared. */
  nothingShared(): HubWindow
  /** The row's text as the main process's document holds it. */
  mainText(id: string): string
  /** The row's record as the main process's document holds it, its text left out; null for none. */
  mainRecord(id: string): Record<string, unknown> | null
  /** The Loro id of the row's record in the main process's document; null for none. */
  mainRecordId(id: string): string | null
  /** The id Loro gives the record of the row `id` that any copy writes with `ensureMergeableMap`. */
  mergeableId(id: string): string
  /** When each change the main process's document holds was made, in seconds, the seed's left out. */
  mainChangeTimes(): number[]
  /** Wait until every update and presence sent has been heard. */
  settle(): Promise<void>
  /** What the main process answers a window asking who changed a step's rows since (D45), from now on; nobody at first. */
  answerLater(answer: (rows: readonly string[]) => string[]): void
  /** Each time a window asked who changed a step's rows since, with the rows it named. */
  askedLater: Array<readonly string[]>
}

/** Nodes this workspace holds, by id, with their labels: what a mention is drawn with. */
const LABELS = new Map<string, string>()

/** Registers the label the index gives node `id`, for the hub's windows. */
export function hubLabel(id: string, label: string): void {
  LABELS.set(id, label)
}

/** A member's card as the node's document holds it, by their person key (D30): only what a window reads of it. */
export interface HubMember {
  person: string
  name: string
}

function seeded(node: string, rows: readonly HubRow[], members: readonly HubMember[]): loro.LoroDoc {
  const main = new loro.LoroDoc()
  main.setPeerId(1n)
  main.configTextStyle(SHARED_TEXT_STYLES)
  const blocks = main.getMap(SHARED_BLOCKS)
  for (const row of [{ id: node, content: 'Trip plan' }, ...rows]) {
    const record = blocks.setContainer(row.id, new loro.LoroMap())
    if ('kind' in row && row.kind) record.set('kind', row.kind)
    const shared = toSharedText(row.content, ('kind' in row ? row.kind : null) ?? null)
    const text = record.setContainer(SHARED_TEXT, new loro.LoroText())
    if (shared.text !== '') text.insert(0, shared.text)
    for (const mark of markChanges({ text: shared.text, spans: [] }, shared).set) text.mark({ start: mark.start, end: mark.end }, mark.key, mark.value)
  }
  const cards = main.getMap(SHARED_MEMBERS)
  for (const member of members) cards.set(member.person, { profile: { v: 1, author: member.person, name: member.name, issued_at: '2026-12-23T10:15:00Z' } })
  main.commit()
  return main
}

/** The main process's side for one shared node, `node`, holding `rows`, and the cards of `members`. */
export function sharedHub(rows: readonly HubRow[], node = 'node-trip', members: readonly HubMember[] = []): SharedHub {
  const main = seeded(node, rows, members)
  const ids = new Set(rows.map((row) => row.id))
  const updates = new Set<(update: SharedNodeUpdate) => void>()
  const presences = new Set<(presence: SharedNodePresence) => void>()
  let inFlight = 0
  let answerLater = (_rows: readonly string[]): string[] => []
  const askedLater: Array<readonly string[]> = []
  const later = (fn: () => void) => {
    inFlight++
    setTimeout(() => {
      inFlight--
      fn()
    }, 0)
  }
  const make = (shares: boolean, who: { person: string; device: string }): HubWindow => {
    const sent: Uint8Array[] = []
    const asked = { nodes: 0, open: 0, load: 0, ancestors: 0 }
    let role: MemberRole = 'edit'
    let changed: (() => void) | null = null
    let hearUpdate: ((update: SharedNodeUpdate) => void) | null = null
    let hearPresence: ((presence: SharedNodePresence) => void) | null = null
    const bridge: SharedBridge = {
      nodes: () => {
        asked.nodes++
        return Promise.resolve(new Map<string, MemberRole>(shares ? [[node, role]] : []))
      },
      open: (asked_) => {
        asked.open++
        return Promise.resolve(asked_ === node ? { snapshot: main.export({ mode: 'snapshot' }), role } : null)
      },
      close: () => undefined,
      later: (_node, _since, rows) => {
        askedLater.push(rows)
        return Promise.resolve(answerLater(rows))
      },
      send: (to, update) => {
        sent.push(update)
        // As the main process does, whatever the window believes it may do.
        if (role !== 'edit') return
        main.import(update)
        // The main process sends an update to every window but the one it came from.
        for (const listener of updates)
          if (listener !== hearUpdate)
            later(() => {
              listener({ node: to, update })
            })
      },
      presence: (to, bytes) => {
        for (const listener of presences)
          if (listener !== hearPresence)
            later(() => {
              listener({ node: to, person: who.person, device: who.device, bytes })
            })
      },
      onUpdate: (callback) => {
        hearUpdate = callback
        updates.add(callback)
        return () => updates.delete(callback)
      },
      onPresence: (callback) => {
        hearPresence = callback
        presences.add(callback)
        return () => presences.delete(callback)
      },
      onChanged: (callback) => {
        changed = callback
        return () => {
          changed = null
        }
      },
    }
    const deps: ReplicaDeps = {
      bridge,
      load: () => {
        asked.load++
        return import('loro-crdt/base64')
      },
      ancestors: (id) => {
        asked.ancestors++
        return Promise.resolve(ids.has(id) ? ['root', node] : ['root'])
      },
      label: (id) => Promise.resolve(LABELS.get(id) ?? null),
    }
    return {
      replica: createSharedReplica(deps),
      sent,
      asked,
      become: (next) => {
        role = next
        changed?.()
      },
    }
  }
  let count = 0
  return {
    node,
    window: (who) => {
      count++
      return make(true, who ?? { person: `person-${count}`, device: `device-${count}` })
    },
    nothingShared: () => make(false, { person: 'person-0', device: 'device-0' }),
    mainText: (id) => {
      const record: unknown = main.getMap(SHARED_BLOCKS).get(id)
      const text: unknown = record instanceof loro.LoroMap ? record.get(SHARED_TEXT) : null
      return text instanceof loro.LoroText ? text.toString() : ''
    },
    mainRecord: (id) => {
      const record: unknown = main.getMap(SHARED_BLOCKS).get(id)
      if (!(record instanceof loro.LoroMap)) return null
      const { [SHARED_TEXT]: _text, ...rest } = record.toJSON() as Record<string, unknown>
      return rest
    },
    mainRecordId: (id) => {
      const record: unknown = main.getMap(SHARED_BLOCKS).get(id)
      return record instanceof loro.LoroMap ? record.id : null
    },
    mergeableId: (id) => {
      const probe = new loro.LoroDoc()
      try {
        return probe.getMap(SHARED_BLOCKS).ensureMergeableMap(id).id
      } finally {
        probe.free()
      }
    },
    mainChangeTimes: () =>
      [...main.getAllChanges().values()]
        .flat()
        .filter((change) => change.peer !== '1')
        .map((change) => change.timestamp),
    async settle() {
      // A few turns for the editors' observers to write and send, then until every update has been heard.
      for (let i = 0; i < 3 || (inFlight > 0 && i < 50); i++) await new Promise((r) => setTimeout(r, 0))
    },
    answerLater: (answer) => {
      answerLater = answer
    },
    askedLater,
  }
}
