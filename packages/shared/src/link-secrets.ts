// What opens a shared node, taken out of a text that is shown or sent
// (docs/plans/network.md, rule 16). A node's link carries it after its #, and
// an invitation after its ?.

/** Text that may hold what opens a shared node: a cheap look before the reading. */
const mayHoldSecret = (text: string): boolean => text.includes('s=')

/** An address up to its # or, for an invitation, its ?, and what follows when a secret is in it. */
const SECRETS = /(https?:\/\/[^\s[\]#]+|aleph:\/\/join)[#?](?=[^\s[\]]*\bs=[0-9a-f]{64})[\w%.~:&=+*-]*\w/giu

/**
 * `text` with nothing in it that opens a shared node: each link keeps its
 * page's address and its label. Read as plain text, so a link in code, in a
 * note or with a dot after it loses its secret too.
 */
export const withoutLinkSecrets = (text: string): string => (mayHoldSecret(text) ? text.replace(SECRETS, '$1') : text)
