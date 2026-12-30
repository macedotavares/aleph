// The routes of a person's inbox. The adapter has held each path to its route's shape, so a key taken from it is one.

import type { PublicKeyHex } from '@aleph/shared'
import type { RouteRequest, Services } from './types.js'

/** The names of an invitation's path. */
type InvitationPath = Record<'person' | 'from' | 'room', PublicKeyHex>

export function inboxHandlers({ inbox, clock }: Services) {
  return {
    leaveInvitation: ({ params, body }: RouteRequest) => inbox.leave(params as InvitationPath, body, clock()),
    readInbox: ({ params, body }: RouteRequest) => inbox.read((params as InvitationPath).person, body, clock()),
    deleteInvitation: ({ params, body }: RouteRequest) => inbox.delete(params as InvitationPath, body, clock()),
  }
}
