// Which version of their messages an Aleph and a relay speak (docs/formats/shared-node.md, The versions of the line).
// People update Aleph and operators update their relay on different days, so each says what it speaks before anything
// else is read. The relay's `challenge` names its range and the hello names the one chosen from it. Those two members
// stay as they are in every later version, since they are what a newer or an older side reads first.

/** The versions one side speaks: every one from `oldest` to `newest`. */
export interface RelayProtocols {
  oldest: number
  newest: number
}

/** What this version of the code speaks: 2 since a device shows the marks of what it heard (backlog #2417). A change that an older side would misread raises `newest`, and `oldest` once the older messages are no longer understood. */
export const RELAY_PROTOCOLS: RelayProtocols = { oldest: 2, newest: 2 }

/** The side whose newest version is older than all the other speaks, which an update of that side mends. */
export type RelayApart = 'aleph-older' | 'relay-older'

/** The newest version that Aleph and the relay both speak, or the side that is behind when they share none. */
export function protocolBetween(aleph: RelayProtocols, relay: RelayProtocols): number | RelayApart {
  if (relay.oldest > aleph.newest) return 'aleph-older'
  if (relay.newest < aleph.oldest) return 'relay-older'
  return Math.min(aleph.newest, relay.newest)
}
