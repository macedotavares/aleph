// Someone who shares by link alone (docs/plans/network.md, rule 26; Miguel's
// word, 2026-12-29): their instance gives handles only to people its operator
// listed, and they chose to go on without one. Share… then opens its window
// at once, whose field offers the set-up again. Kept on this computer.

const KEY = 'aleph.shareByLink'

export const sharesByLink = (domain: string): boolean => localStorage.getItem(KEY) === domain

export function shareByLinkAlone(domain: string): void {
  localStorage.setItem(KEY, domain)
}
