// `node:inspector` on the phone (M6, docs/plans/m6-phone-peer.md, step 4):
// the audit's CPU profile of a launch, which runs only under `ALEPH_AUDIT`,
// an environment the phone never has. Every call throws.

import { notOnThePhone } from './host.js'

export class Session {
  constructor() {
    notOnThePhone('inspector.Session')
  }

  connect(): never {
    return notOnThePhone('inspector.Session.connect')
  }

  post(): never {
    return notOnThePhone('inspector.Session.post')
  }
}
