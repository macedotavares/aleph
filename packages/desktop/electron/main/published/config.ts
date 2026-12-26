// Which instance publishing talks to, and how its address is written (the N4
// plan's §4.7 and D16). The environment is passed in by the caller, and
// nothing else in this folder reads it.

import { DEFAULT_INSTANCE, DOMAIN } from '@aleph/shared'

/** The hosts reached over plain `http`, which is a developer's own machine, as N3's configuration has it. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/** The instance the set-up fills in: `ALEPH_INSTANCE` when it is a domain, else `pub.alephweb.org`. */
export function defaultInstance(env: Readonly<Record<string, string | undefined>>): string {
  const named = env['ALEPH_INSTANCE']
  return named !== undefined && DOMAIN.test(named) ? named : DEFAULT_INSTANCE
}

/**
 * The domain in what a person typed, such as `pub.alephweb.org` for
 * `https://Pub.alephweb.org/@ana`: the scheme and the path are dropped and capitals are
 * lowered. Null when there is no domain in it, or when its scheme isn't a web one.
 */
export function domainOf(typed: string): string | null {
  const address = typed
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
  // Another scheme keeps its `:` and empty port here, which `DOMAIN` refuses.
  const host = address.split(/[/?#]/, 1)[0] ?? ''
  return DOMAIN.test(host) ? host : null
}

/** Where the instance of `domain` is reached: over `https`, and over `http` only on this computer. */
export function originOf(domain: string): string {
  const scheme = LOCAL_HOSTS.has(domain.replace(/:\d+$/, '')) ? 'http' : 'https'
  return `${scheme}://${domain}`
}
