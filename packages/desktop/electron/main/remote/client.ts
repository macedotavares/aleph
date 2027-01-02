// The client a read of another person's node goes through (the N5 plan's §4.2
// and D37): N4's guarded client, with no redirect, no cookie and a time limit,
// whose answer is held to `ANSWER_BYTES_MOST`, a limit of the reader's own. The
// bytes are counted as they arrive, and an answer past the limit is given up
// and read as the refusal `too-large`, which the instance's own client then
// reports like any other.

import { verifyStatement } from '@aleph/identity'
import { ANSWER_BYTES_MOST, BLOCK_VERSION, type DeviceRemoval, type PublicKeyHex, type RemoteFailure, type RemoteState } from '@aleph/shared'
import { AnswerTooLarge, bodyOf, clientFor, type PublishClient } from '../published/client.js'

/** A client of one instance for reading, which can also tell whether an answer the schema refused was in a later form. */
export type RemoteClient = PublishClient & {
  /**
   * Whether the last answer that arrived held a block of a later version than
   * this Aleph reads. The schema refuses such an answer as `bad-answer`, and
   * this tells it apart from an address that is no instance.
   */
  newer(): boolean
}

/** The client of the instance of a domain, handed in so a test can count and change what is asked. */
export type ClientOf = (domain: string) => RemoteClient

/** What the client is given for an answer past the limit: the instance format's own refusal. */
const TOO_LARGE = JSON.stringify({ error: { code: 'too-large', message: 'The answer is larger than this reader takes.' } })

/** Whether a member `v` of `value`'s block, or of one block of its list, is a later version than this Aleph reads. */
function laterForm(text: string): boolean {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    // why: an answer that is no JSON holds no block of any form, and the caller reads it as no instance.
    return false
  }
  const listed = (value as { blocks?: unknown } | null)?.blocks
  const blocks: unknown[] = Array.isArray(listed) ? listed : [value]
  return blocks.some((signed) => {
    const v = (signed as { block?: { v?: unknown } } | null)?.block?.v
    return typeof v === 'number' && Number.isInteger(v) && v > BLOCK_VERSION
  })
}

/** The clients of reading, each request made with `send` (Electron's `net.fetch` in the app). */
export function remoteClientOf(send: typeof fetch): ClientOf {
  return (domain) => {
    let last: Uint8Array | null = null
    const within: typeof fetch = async (input, init) => {
      const response = await send(input, init)
      let body: Uint8Array<ArrayBuffer>
      try {
        body = await bodyOf(response, ANSWER_BYTES_MOST)
      } catch (error) {
        if (!(error instanceof AnswerTooLarge)) throw error
        last = null
        return new Response(TOO_LARGE, { status: 413 })
      }
      last = response.ok ? body : null
      return new Response(body.byteLength === 0 ? null : body, { status: response.status })
    }
    return { ...clientFor(domain, within), newer: () => last !== null && laterForm(new TextDecoder().decode(last)) }
  }
}

/** The states a refused read of a block or a tree means, which are also reasons a text didn't become a reference. */
export type Refused = Extract<RemoteState, RemoteFailure>

/**
 * What a read's refusal `code` means for the node. A refusal the caller judges
 * from its document (`unpublished`, `released`) is answered here as the
 * instance said it. An answer the schema refused is a newer form when it held a
 * block of a later version, and no instance otherwise.
 */
export function refusalOf(code: string, client: RemoteClient): Refused {
  switch (code) {
    case 'unpublished':
    case 'withheld':
    case 'taken-down':
    case 'too-large':
      return code
    case 'released':
      return 'left'
    case 'not-found':
      return 'missing'
    case 'unreachable':
    case 'unavailable':
    case 'internal':
      return 'unreachable'
    case 'bad-answer':
      return client.newer() ? 'newer' : 'not-instance'
    default:
      return 'not-instance'
  }
}

/** A computer that signed a block: its person's key and its own. */
export interface Signer {
  person: PublicKeyHex
  device: PublicKeyHex
}

/**
 * The removal the instance holds for `signer`, null when it holds none, or
 * `unreachable` when it didn't answer, since no removal can then be ruled out.
 * A removal is kept only when its person signed it and it names that computer,
 * so an instance can't make a computer of someone else's look removed.
 */
export async function askRemoval(client: RemoteClient, { person, device }: Signer): Promise<DeviceRemoval | null | 'unreachable'> {
  const answer = await client.readRemoval({ params: { person, device } })
  if (!answer.ok) return refusalOf(answer.code, client) === 'unreachable' ? 'unreachable' : null
  const removal = answer.value
  return removal.issuer === person && removal.subject === device && verifyStatement(removal) ? removal : null
}
