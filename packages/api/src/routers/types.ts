// What the handler files share: the services they call and the request they get.

import type { makeBlockTree } from '../services/block-tree.js'
import type { makeHandles } from '../services/handles.js'
import type { makeInbox } from '../services/inbox.js'
import type { makeNodeLinks } from '../services/node-links.js'
import type { makeOperator } from '../services/operator.js'
import type { makePublishedBlocks } from '../services/published-blocks.js'
import type { makeTakedowns } from '../services/takedowns.js'
import type { Signers } from '../services/signers.js'

/** What the handlers call, and the clock they read the time from, in milliseconds. */
export interface Services {
  names: ReturnType<typeof makeHandles>
  blocks: ReturnType<typeof makePublishedBlocks>
  takedowns: ReturnType<typeof makeTakedowns>
  tree: ReturnType<typeof makeBlockTree>
  inbox: ReturnType<typeof makeInbox>
  links: ReturnType<typeof makeNodeLinks>
  operator: ReturnType<typeof makeOperator>
  signers: Signers
  clock: () => number
}

/** A request as a handler gets it: the path's names, the query, the body, and a signal that aborts when the client hangs up. */
export interface RouteRequest {
  params: Record<string, string>
  query: Record<string, string>
  body: unknown
  signal: AbortSignal
}
