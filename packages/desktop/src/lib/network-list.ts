// Which of Network's lists shows (docs/plans/network.md, rule 21): the nodes
// shared with you and by you, or the ones the people you follow made public.
// Each view of Network holds its own (`AppView`), so Back, Forward and a tab
// return to it; the sidebar opens the one used last on this computer.

export type NetworkList = 'shared' | 'public'

const KEY = 'aleph.networkList'

/** `value` as a list, Shared for anything else. */
export const networkList = (value: unknown): NetworkList => (value === 'public' ? 'public' : 'shared')

export const lastNetworkList = (): NetworkList => networkList(localStorage.getItem(KEY))

export const keepNetworkList = (list: NetworkList): void => {
  localStorage.setItem(KEY, list)
}
