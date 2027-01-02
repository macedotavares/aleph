// One handler for each route of the table. A handler calls a service and shapes its answer,
// and does nothing else.

import type { RouteName } from '@aleph/shared/instance-api'
import type { ServiceResult } from '../services/result.js'
import { blockHandlers } from './blocks.js'
import { handleHandlers } from './handles.js'
import { inboxHandlers } from './inbox.js'
import { linkHandlers } from './links.js'
import { metaHandlers, type InstanceFacts } from './meta.js'
import { operatorHandlers } from './operator.js'
import { peopleHandlers } from './people.js'
import type { RouteRequest, Services } from './types.js'

type Answer = ServiceResult<object | Uint8Array>

/** One function for each route, so that a route with none fails the typecheck. */
export type Handlers = Record<RouteName, (request: RouteRequest) => Answer | Promise<Answer>>

export function makeHandlers(services: Services, config: InstanceFacts): Handlers {
  return {
    ...metaHandlers(services, config),
    ...handleHandlers(services),
    ...blockHandlers(services),
    ...peopleHandlers(services),
    ...inboxHandlers(services),
    ...linkHandlers(services),
    ...operatorHandlers(services),
  }
}
