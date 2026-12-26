// How a published node's address is written, read alike by the main process
// and the window (the N4 plan's section 4.7 and D16): the instance's origin,
// then the handle, then the node's id.

/** The hosts reached over plain `http`, which is a developer's own machine, as N3's configuration has it. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/** Where the instance of `domain` is reached: over `https`, and over `http` only on this computer. */
export function originOf(domain: string): string {
  const scheme = LOCAL_HOSTS.has(domain.replace(/:\d+$/, '')) ? 'http' : 'https'
  return `${scheme}://${domain}`
}

/** The address readers open for node `id`, published on `domain` by the person with `handle` there. */
export const addressOf = (domain: string, handle: string, id: string): string => `${originOf(domain)}/@${handle}/${id}`
