// The routes of the instance's operator. Each body is a signed request, which the service judges.

import type { RouteRequest, Services } from './types.js'

export function operatorHandlers({ operator, clock }: Services) {
  return {
    claimInstance: ({ body }: RouteRequest) => operator.claim(body, clock()),
    orderInstance: ({ body }: RouteRequest) => operator.order(body, clock()),
  }
}
