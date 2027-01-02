// A node's private link opened in Aleph (docs/plans/network-2-links.md, 2b; docs/formats/shared-node.md, The link):
// from the page's "Open in Aleph", a paste, a drop or the Join window.
//
// A node this person has already is gone to, and nobody is asked. For any other the instance the link names says who
// its handle is and what the link opens. The room is judged first, by the fingerprint in the link, because an instance
// can make up a room of its own. Then the signatures and the address are, and then whether this computer has seen a
// later answer (`link-seen.ts`).
//
// A link that lets people edit joins. The join is signed by the link's key and by this computer, and the content key
// comes from the answer's own box, so no computer of the owner's has to be on. The node's files are made before the
// relay is asked: its state, in the stage `joining` with the join waiting to be sent, and its sealed keys. From there
// the node is a live one. Its join goes as soon as the relay answers, whether Aleph was started again meanwhile or not
// (`node-send.ts`), then its room is heard from the start, and its rows land as those of an accepted node do
// (`landJoin`). Opened again while its join waits, a link makes a new join in place of the one before, since the
// node's key or its link may have changed.
//
// The link is a secret. It is in no file, no note and no state the windows are sent: what is kept is the join, which
// shows that its person had the link, and the one content key it opened. Its keys are wiped here.
//
// A join the relay refuses takes the node's files with it. The window that waits is told why, and with none waiting,
// as after a restart, the Join window lists the join as closed until the person dismisses it.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { checkKeptLink, isRoomOf, linkKeysOf, openLinkBox } from '@aleph/identity'
import {
  isRelayUrl,
  parsePrivateLink,
  type KeptLinkAnswer,
  type LinkAnswer,
  type NetworkAnswer,
  type NetworkFailure,
  type NetworkPerson,
  type NetworkRequest,
  type PrivateLink,
  type PublicKeyHex,
  type RelayErrorCode,
  type SharedJoin,
} from '@aleph/shared'
import { sharedCopyOf } from '../db/shared-rows.js'
import type { Actor } from '../identity/actor.js'
import { clientFor } from '../published/client.js'
import { landed, LAND_MS, type Arrivals } from './arrival.js'
import { keepsUp } from './link-seen.js'
import {
  joiningState,
  makeNodeDir,
  nodeDir,
  removeNodeFiles,
  writeNodeKeys,
  writeNodeState,
  type KeptJoin,
  type NodeKeys,
  type NodeState,
} from './node-store.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'
import type { Wait } from './relay-client.js'
import { holdsBlock, isStub } from './rows.js'

/** What opening a link needs of the service that holds the nodes and the lines. */
export interface LinkArriveHost {
  actor: Actor
  people: People
  /** The identity's folder in app data, where the furthest answers are kept. */
  dir: string
  /** The open workspace's folder in app data. */
  indexDir: () => string
  db: () => Database
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  nodes: () => ReadonlyMap<string, LiveNode>
  goLive: (dir: string, state: NodeState, keys: NodeKeys) => LiveNode | null
  arrivals: Arrivals
  /** Whether the relay at `relay` welcomes this computer, within a few seconds. */
  reached: (relay: string) => Promise<boolean>
  /** This person's inbox read now, and the invitations in it that wait for their word. */
  invitations: () => Promise<NetworkRequest[]>
  /** `node` leaves this computer with its files. */
  discard: (node: LiveNode) => Promise<void>
  /** A refused join of an earlier time is listed no more. */
  forget: (room: PublicKeyHex) => void
  /** A join was refused while no window waited for it. */
  closed: (kept: Omit<KeptJoin, 'request' | 'answer'>) => void
}

const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`

/** What a relay's refusal of a join means to the person. */
function refusalOf(code: RelayErrorCode | 'cancelled'): NetworkFailure {
  if (code === 'cancelled') return code
  if (code === 'not-allowed') return 'link-ended'
  if (code === 'stale-turn') return 'link-changed'
  return code === 'too-many-joined' || code === 'too-many-members' || code === 'room-full' ? 'link-full' : 'failed'
}

/** Whether `state` is what a stop left of a node whose join by the link the relay had refused: nothing of it will come. */
export const wasRefused = (state: NodeState): boolean => state.by_link !== undefined && !state.opened && state.pending.length === 0

type Live = Extract<LinkAnswer, { opens: 'live' }>

export class LinkArrivals {
  /** The nodes a link is being opened for: a second press waits for the first one's answer. */
  private readonly opening = new Map<string, Promise<NetworkAnswer>>()
  /** The rooms a window waits to join, each with the relay's refusal once it gave one, or `cancelled` once the person gave up. */
  private readonly asking = new Map<PublicKeyHex, RelayErrorCode | 'cancelled' | null>()

  constructor(private readonly host: LinkArriveHost) {}

  /** Opens the node `text`, a private link, is for. With `here` only one that is here already is answered. */
  open(text: string, here: boolean): Promise<NetworkAnswer> {
    const link = parsePrivateLink(text)
    if (link === null) return Promise.resolve({ ok: false, reason: 'bad-link' })
    if (this.isHere(link)) return Promise.resolve({ ok: true, node: link.node })
    if (here) return Promise.resolve({ ok: true })
    const running = this.opening.get(link.node)
    if (running !== undefined) return running
    const run = this.ask(link).finally(() => {
      link.part.secret.fill(0)
      this.opening.delete(link.node)
    })
    this.opening.set(link.node, run)
    return run
  }

  /** Whether the node of the link's own room is open here, or is in the index, whose document another computer of this person's may yet send. */
  private isHere({ node, part }: PrivateLink): boolean {
    const live = this.host.nodes().get(node)
    if (live !== undefined) return live.state.stage === 'open' && isRoomOf(part, live.room)
    const held = sharedCopyOf(this.host.db(), node)
    return held !== null && !held.ended && isRoomOf(part, held.room)
  }

  private async ask(link: PrivateLink): Promise<NetworkAnswer> {
    const { people, fetch, dir } = this.host
    const found = await people.find(`@${link.handle}@${link.domain}`)
    if (!found.ok) {
      // The owner's own link, to a node they share no more: the node is still theirs.
      const own = found.reason === 'yourself' && holdsBlock(this.host.db(), link.node)
      return own ? { ok: true, node: link.node } : found
    }
    const from = found.person
    const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason, from })
    const said = await clientFor(link.domain, fetch).readLink({ params: { person: from.person, node: link.node } })
    if (!said.ok) {
      if (said.code === 'not-found') return this.notOpened('link-nothing', from, link.node)
      return refused(said.code === 'taken-down' ? 'link-taken-down' : 'instance-away')
    }
    const check = checkKeptLink(link.part, said.value, { person: from.person, node: link.node })
    if (!check.ok) return refused('link-refused')
    const { open, answer } = check.kept
    if (!keepsUp(dir, open.issuer, answer)) return refused('link-older')
    return this.opened(link, { open, answer }, from)
  }

  /** A link that brings no node here, with the invitation to the same node that waits for this person, where its owner named them. */
  private async notOpened(reason: 'link-nothing' | 'link-views', from: NetworkPerson, node: string): Promise<NetworkAnswer> {
    const invited = (await this.host.invitations()).find((request) => request.node === node && request.from.person === from.person)
    return { ok: false, reason, from, ...(invited === undefined ? {} : { invited: invited.room }) }
  }

  /** What an answer that passed its checks opens with this link's own secret. */
  private async opened({ part, node }: PrivateLink, { open, answer }: KeptLinkAnswer, from: NetworkPerson): Promise<NetworkAnswer> {
    if (answer.opens === 'nothing') return this.notOpened('link-nothing', from, node)
    const keys = linkKeysOf(part.secret, open.issuer)
    const key = openLinkBox(answer.opens === 'live' ? keys.live : keys.release, answer.box)
    try {
      if (key === null) return { ok: false, reason: 'link-reset', from }
      return answer.opens === 'live' ? await this.join({ open, answer }, { key, seed: keys.seed }, from) : await this.notOpened('link-views', from, node)
    } finally {
      for (const secret of [key, keys.seed, keys.live, keys.release]) secret?.fill(0)
    }
  }

  /** Joins the node `answer` opens for editing, with the key its box held, and waits for its rows. */
  private async join(
    { open, answer }: KeptLinkAnswer & { answer: Live },
    by: { key: Uint8Array; seed: Uint8Array },
    from: NetworkPerson,
  ): Promise<NetworkAnswer> {
    const { actor, clock, nodes, discard, forget } = this.host
    const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason, from })
    const [room, { relay, turn, epoch }] = [open.issuer, answer]
    if (actor.card()?.profile.name === undefined) return refused('no-name')
    if (!isRelayUrl(relay)) return refused('link-refused')
    const at = clock()
    const joins = await actor.linkJoin({ room, turn, at }, by.seed)
    const held = nodes().get(open.node)
    if (held !== undefined && held.room !== room) return refused('failed')
    // One the relay let in already has its rows on their way.
    if (held?.state.opened === true) return this.arrive(held, from)
    if (held !== undefined) await discard(held)
    forget(room)
    const state = joiningState({ node: open.node, room, relay, owner: open.subject, opened_at: open.issued_at, opened: false, pending: [joins] })
    const node = await this.make({ ...state, by_link: stamp(at) }, { node: null, epochs: new Map([[epoch, new Uint8Array(by.key)]]), invitations: new Map() })
    return node === null ? refused('failed') : this.arrive(node, from)
  }

  /** The node's files made, its keys first, and the node live. Null where its folder is another room's, or the key store can't seal. */
  private async make(state: NodeState, keys: NodeKeys): Promise<LiveNode | null> {
    const { indexDir, actor, goLive, people } = this.host
    const dir = nodeDir(indexDir(), state.node)
    const db = this.host.db()
    // A row of this person's own, which a file they copied may have brought, keeps its place.
    if (existsSync(join(dir, 'state.json')) || (holdsBlock(db, state.node) && !isStub(db, state.node))) return null
    makeNodeDir(dir)
    if (!(await writeNodeKeys(dir, actor, keys))) {
      removeNodeFiles(dir)
      return null
    }
    writeNodeState(dir, state)
    // What their instance called them is kept, so a join that waits through a restart still says whose node it is.
    people.note(state.owner, {})
    return goLive(dir, state, keys)
  }

  /** The window's answer once the node's rows are made or its join is refused, or `joining` while it still waits for its relay. */
  private async arrive(node: LiveNode, from: NetworkPerson): Promise<NetworkAnswer> {
    const { arrivals, wait, reached, discard } = this.host
    const { room } = node
    this.asking.set(room, null)
    const look = (): 'open' | 'failed' | NetworkFailure | null => {
      const refusal = this.asking.get(room) ?? null
      return refusal === null ? landed(node) : refusalOf(refusal)
    }
    try {
      const how = (await reached(node.state.relay)) ? await arrivals.until(room, wait, LAND_MS, look) : look()
      if (how === null) return { ok: true, joining: room }
      if (how === 'open') return { ok: true, node: node.id }
      if (how === 'failed' && !node.closed) await discard(node)
      return { ok: false, reason: how, from }
    } finally {
      this.asking.delete(room)
    }
  }

  /** The relay's answer to the join that waits in `node` (`node-send.ts`). */
  answered(node: LiveNode, refusal: RelayErrorCode | null): void {
    const { people, closed } = this.host
    const { room, owner, relay, by_link: requested_at } = node.state
    if (refusal === null) {
      people.note(owner, { known: true, blocked: false })
      return
    }
    if (this.asking.has(room)) this.asking.set(room, refusal)
    else if (requested_at !== undefined) closed({ room, relay, requested_at, ...calledIn(people.of(owner)) })
    this.letGo(node)
  }

  /** `node` goes with its files, and whoever waits for it looks again. */
  private letGo(node: LiveNode): void {
    void this.host.discard(node).finally(() => {
      this.host.arrivals.moved(node.room)
    })
  }

  /** The joins by a link whose node isn't here yet, as the Join window lists them. */
  waiting(): SharedJoin[] {
    return [...this.host.nodes().values()].flatMap(({ state: { stage, by_link: requested_at, room, relay, owner } }) =>
      stage === 'joining' && requested_at !== undefined
        ? [{ room, relay, requested_at, state: 'waiting' as const, byLink: true as const, ...calledIn(this.host.people.of(owner)) }]
        : [],
    )
  }

  /** The person gave up a join that waits for its relay. Whether there was one. */
  dismiss(room: PublicKeyHex): boolean {
    const node = [...this.host.nodes().values()].find(({ state }) => state.room === room && state.by_link !== undefined && state.stage === 'joining')
    if (node === undefined) return false
    if (this.asking.has(room)) this.asking.set(room, 'cancelled')
    this.letGo(node)
    return true
  }
}

/** What the owner of a link is called in the Join window's list: by their name, or else their handle. */
function calledIn({ name, handle }: NetworkPerson): { inviter?: string } {
  const inviter = name ?? (handle === null ? null : `@${handle}`)
  return inviter === null ? {} : { inviter }
}
