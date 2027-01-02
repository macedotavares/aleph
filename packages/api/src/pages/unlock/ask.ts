// What a private link opens, asked of the instance that served the page. What is asked is the same for
// every node (R8 of docs/plans/network-2-links-review.md): what the link opens, and for a link to view, its
// release. The link's secret stays here. Every step is judged by `@aleph/identity/browser`.

import type { KeptLinkAnswer, LinkAnswer, LinkPart, LinkRelease, PublicKeyHex } from '@aleph/shared'
import { boxOpens, canOpenLinks, checkKeptLink, openReleaseWith } from '@aleph/identity/browser'

/** Where an answer stands among those of its room: its turn, and its number there. */
type Standing = readonly [turn: number, seq: number]

/** What this browser remembers of the links it opened: the furthest answer it saw for each room. */
export interface Seen {
  read: (room: PublicKeyHex) => Standing | null
  write: (room: PublicKeyHex, standing: Standing) => void
}

export interface Asked {
  part: LinkPart
  /** Whose the address is, by their key, and the node it names. */
  person: PublicKeyHex
  node: string
  seen: Seen
}

/**
 * What a link opened, or why it opened nothing:
 * - `named`: the link opens for named people alone, or its node is no longer here. The instance answers both the same way;
 * - `edit`: the live node, which Aleph alone opens;
 * - `reset`: the link was made new since, and this is the old one;
 * - `taken-down`: whoever runs the instance took the node down, at the time given;
 * - `older`: the instance answers with less than this browser has seen;
 * - `refused`: what the instance holds fails a check, so it isn't what the node's owner signed;
 * - `unsupported`: the browser lacks the cryptography;
 * - `unreachable`: the instance didn't answer.
 */
export type Opened =
  | { is: 'release'; release: LinkRelease }
  | { is: 'taken-down'; at: string }
  | { is: 'named' | 'edit' | 'reset' | 'older' | 'refused' | 'unsupported' | 'unreachable' }

type Reply = { ok: true; value: unknown } | { ok: false; opened: Opened }

/** What an answer that isn't the thing asked for says. */
function refusalIn(status: number, body: unknown): Opened {
  const error = (body as { error?: { code?: unknown; takedown?: { taken_down_at?: unknown } } } | null)?.error
  const at = error?.takedown?.taken_down_at
  if (error?.code === 'taken-down' && typeof at === 'string') return { is: 'taken-down', at }
  return { is: status === 404 ? 'named' : 'unreachable' }
}

async function get(path: string): Promise<Reply> {
  try {
    const response = await fetch(path, { cache: 'no-store', credentials: 'omit', redirect: 'error' })
    const body = (await response.json()) as unknown
    return response.ok ? { ok: true, value: body } : { ok: false, opened: refusalIn(response.status, body) }
  } catch {
    // why: no connection, and an answer that is no JSON, such as a gateway's page while the instance is down.
    return { ok: false, opened: { is: 'unreachable' } }
  }
}

const isOlder = ([turn, seq]: Standing, than: Standing | null): boolean => than !== null && (turn < than[0] || (turn === than[0] && seq < than[1]))

type Release = Extract<LinkAnswer, { opens: 'release' }>

async function releaseOf(kept: KeptLinkAnswer & { answer: Release }, path: string, secret: Uint8Array): Promise<Opened | 'changed'> {
  const reply = await get(`${path}/release`)
  if (!reply.ok) return reply.opened.is === 'named' ? 'changed' : reply.opened
  const { sealed } = reply.value as { sealed?: unknown }
  const check = await openReleaseWith(kept, typeof sealed === 'string' ? sealed : '', secret)
  if (check.ok) return { is: 'release', release: check.release }
  return check.reason === 'wrong-digest' ? 'changed' : { is: 'refused' }
}

async function once({ part, person, node, seen }: Asked): Promise<Opened | 'changed'> {
  const path = `/v1/people/${person}/links/${encodeURIComponent(node)}`
  const reply = await get(path)
  if (!reply.ok) return reply.opened
  const check = await checkKeptLink(part, reply.value, { person, node })
  if (!check.ok) return { is: 'refused' }
  const { open, answer } = check.kept
  const standing = [answer.turn, answer.seq] as const
  if (isOlder(standing, seen.read(open.issuer))) return { is: 'older' }
  seen.write(open.issuer, standing)
  if (answer.opens === 'nothing') return { is: 'named' }
  if (!(await boxOpens(answer, part.secret))) return { is: 'reset' }
  return answer.opens === 'live' ? { is: 'edit' } : releaseOf({ open, answer }, path, part.secret)
}

/** Opens the link. A release that changed between the two questions is asked for once more. */
export async function openLink(asked: Asked): Promise<Opened> {
  if (!(await canOpenLinks())) return { is: 'unsupported' }
  const first = await once(asked)
  const opened = first === 'changed' ? await once(asked) : first
  return opened === 'changed' ? { is: 'refused' } : opened
}
