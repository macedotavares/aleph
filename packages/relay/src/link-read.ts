// The one request a relay answers over plain HTTP beside its line (docs/formats/shared-node.md, The reading copy): a
// page that has a link that lets people edit asks for the room's log and the copy to read. The page is on the relay's
// own address, so no other site is told it may read the answer.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { LINK_READ_BYTES } from '@aleph/shared'
import { readingFor } from './readings.js'
import type { RoomContext } from './rooms.js'

interface Asked {
  ctx: RoomContext
  address: () => string
  log: (line: string) => void
}

/** The status and the sentence of each refusal. One without the link hears the same as for a room that isn't here. */
const REFUSALS = {
  malformed: [400, 'The request is no request to read a node by its link.'],
  'wrong-relay': [403, 'The request was signed for another relay.'],
  'wrong-time': [403, 'The request was signed more than five minutes from now.'],
  'no-link': [404, 'No link that lets people edit opens that room here.'],
  'not-post': [405, 'A request to read a node by its link is a POST.'],
  internal: [500, 'The relay failed on this request.'],
} as const

function send(response: ServerResponse, status: number, value: object): void {
  const body = JSON.stringify(value)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  })
  response.end(body)
}

function refuse(response: ServerResponse, code: keyof typeof REFUSALS): void {
  const [status, message] = REFUSALS[code]
  send(response, status, { error: { code, message } })
}

/** The JSON of a request's body, or undefined for one that is none or longer than a request is. */
async function bodyIn(request: IncomingMessage): Promise<unknown> {
  const pieces: Buffer[] = []
  let length = 0
  for await (const piece of request as AsyncIterable<Buffer>) {
    length += piece.length
    // The rest is read and dropped, so that the one who asks hears the refusal.
    if (length <= LINK_READ_BYTES) pieces.push(piece)
  }
  if (length > LINK_READ_BYTES) return undefined
  try {
    return JSON.parse(Buffer.concat(pieces).toString('utf8')) as unknown
  } catch {
    // why: text that is no JSON is no request, and it arrives from anyone.
    return undefined
  }
}

/** Answers `request`, which came to the address a page reads at. */
export function answerLinkRead({ ctx, address, log }: Asked, request: IncomingMessage, response: ServerResponse): void {
  if (request.method !== 'POST') {
    request.resume()
    refuse(response, 'not-post')
    return
  }
  bodyIn(request)
    .then((value) => {
      const said = readingFor(ctx, address(), value)
      if (typeof said === 'string') refuse(response, said)
      else send(response, 200, said)
    })
    .catch((error: unknown) => {
      // why: a request cut off as it came, and a fault of the relay's own. The server goes on.
      log(`The relay failed on a request to read: ${error instanceof Error ? error.message : String(error)}`)
      if (response.headersSent) response.destroy()
      else refuse(response, 'internal')
    })
}
