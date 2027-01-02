// The routes about the instance itself, and the well-known answer of a name.

import { INSTANCE_PROTOCOL } from '@aleph/shared'
import { openApiDocument } from '@aleph/shared/instance-api'
import { accept } from '../services/result.js'
import type { InstanceSettings } from '../services/settings.js'
import type { RouteRequest, Services } from './types.js'

/** What the instance says of itself: its settings as they now are, and where its source is. */
export interface InstanceFacts {
  settings: InstanceSettings
  sourceUrl: string
}

export function metaHandlers({ names }: Services, { settings, sourceUrl }: InstanceFacts) {
  // Worked out once: it is the same for every request.
  const document = openApiDocument()
  return {
    health: () => accept({ ok: true }),
    instance: () => {
      const { domain, registration, limits } = settings
      return accept({ protocol: INSTANCE_PROTOCOL, domain, registration, limits, source: sourceUrl })
    },
    apiDocument: () => accept(document),
    wellKnown: ({ query }: RouteRequest) => names.wellKnown(query['name']),
  }
}
