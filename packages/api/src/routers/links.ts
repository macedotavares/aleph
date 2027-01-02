// The routes of a node's private link. The adapter has held each path to its route's shape.

import type { NodePath } from '../services/node-links.js'
import type { RouteRequest, Services } from './types.js'

export function linkHandlers({ links, clock }: Services) {
  return {
    readLink: ({ params }: RouteRequest) => links.read(params as NodePath),
    readLinkRelease: ({ params }: RouteRequest) => links.readRelease(params as NodePath),
    keepLink: ({ params, body }: RouteRequest) => links.keep(params as NodePath, body, clock()),
  }
}
