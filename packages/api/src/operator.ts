// What the instance's operator orders on the server, as words after the instance's own file
// (docs/plans/takedown.md; SELF-HOSTING.md, Taking a node down). The instance may run meanwhile:
// it reads the takedowns at each request.

import { parseArgs } from 'node:util'
import { HANDLE_NAME } from '@aleph/shared'
import { decoded } from './http/adapter.js'
import type { Store } from './db/store.js'
import { makeTakedowns, type NodeAddress } from './services/takedowns.js'

/** The most characters of a reason or a note. */
const MOST_CHARS = 500

const USAGE = `The orders an operator can give:

  takedown <address> --reason "…" [--note "…"]   Takes a node down, with every node under it.
  let-back <address>                             Puts a node that was taken down back on its address.
  takedowns                                      Lists what is down.
  back-up                                        Copies the databases into the folder backup, beside them.

<address> is the node's page. Its author reads the reason, and anyone can through the instance's API.
Only you can read the note.`

/** What an order is refused with, as the sentence the operator reads. */
class Refused extends Error {}

interface Ground {
  store: Store
  domain: string
  /** The time now, in milliseconds. */
  clock: () => number
}

/** The node a page's address names. The name may be a former one. */
function nodeAt({ store, domain }: Ground, typed: string): NodeAddress {
  const url = URL.parse(typed)
  const [, name, id] = /^\/@([^/]+)\/([^/]+)$/.exec(url?.pathname ?? '') ?? []
  if (url === null || name === undefined || id === undefined || !HANDLE_NAME.test(name)) {
    throw new Refused(`That isn't a node's address. One looks like https://${domain}/@name/id.`)
  }
  if (url.host !== domain) throw new Refused(`That address is on ${url.host}, and this instance is ${domain}.`)
  const author = store.nameRow(name)?.author
  if (author === undefined) throw new Refused(`Nobody on ${domain} goes by @${name}.`)
  return { author, id: decoded(id) }
}

/** A reason or a note as it is kept: one line, held to a length. */
function lineOf(name: 'reason' | 'note', text: string | undefined): string | null {
  const line = text?.replaceAll(/\s+/g, ' ').trim() ?? ''
  if (Array.from(line).length > MOST_CHARS) throw new Refused(`The ${name} can be at most ${MOST_CHARS} characters.`)
  return line === '' ? null : line
}

const count = (nodes: number): string => (nodes === 1 ? '1 node' : `${nodes} nodes`)

function takeDown(ground: Ground, typed: string, said: { reason?: string | undefined; note?: string | undefined }): string {
  const address = nodeAt(ground, typed)
  const reason = lineOf('reason', said.reason)
  if (reason === null) throw new Refused('Give a reason with --reason "…". The author reads it.')
  const done = makeTakedowns(ground.store).takeDown(address, { reason, note: lineOf('note', said.note) }, ground.clock())
  if (!done.ok) throw new Refused('The instance has never held a node at that address.')
  return `Taken down: ${typed}, ${count(done.value.nodes)} in all.`
}

function letBack(ground: Ground, typed: string): string {
  if (!makeTakedowns(ground.store).letBack(nodeAt(ground, typed)).ok) throw new Refused("That node isn't down by itself. Run takedowns to see what is.")
  return `Let back: ${typed}`
}

function listed({ store, domain }: Ground): string {
  const rows = makeTakedowns(store).all()
  if (rows.length === 0) return 'Nothing is down.'
  return rows
    .map(({ author, node, takenDownAt, reason, note }) => {
      const names = store.namesOf(author)
      const name = (names.find((row) => row.state === 'current') ?? names[0])?.name ?? author
      const noted = note === null ? '' : `\n  Note: ${note}`
      return `https://${domain}/@${name}/${encodeURIComponent(node)}\n  ${takenDownAt}\n  Reason: ${reason}${noted}`
    })
    .join('\n\n')
}

/** Does the order in `words`, and answers what to print and whether it was done. */
export function operate(words: readonly string[], ground: Ground): { ok: boolean; said: string } {
  try {
    const { values, positionals } = parseArgs({
      args: [...words],
      allowPositionals: true,
      options: { reason: { type: 'string' }, note: { type: 'string' } },
    })
    const [order, address, ...rest] = positionals
    if (rest.length > 0) throw new Refused('Put the reason and the note in quotes.')
    if (order === 'takedowns') return { ok: true, said: listed(ground) }
    if (address === undefined) return { ok: false, said: USAGE }
    if (order === 'takedown') return { ok: true, said: takeDown(ground, address, values) }
    if (order === 'let-back') return { ok: true, said: letBack(ground, address) }
    return { ok: false, said: USAGE }
  } catch (error) {
    if (error instanceof Refused) return { ok: false, said: error.message }
    // why: `parseArgs` throws a TypeError for an option it doesn't know, which the operator mistyped.
    if (error instanceof TypeError && 'code' in error) return { ok: false, said: `${error.message}\n\n${USAGE}` }
    throw error
  }
}
