// Where a block came from (docs/plans/mcp-and-api.md, F6), in words: what
// a row's bullet says in its tooltip, under its times. `:ORIGIN:` is `pasted`, `phone`
// or `mcp <app>`, then `, edited` once you edited it; `:CHANGED_BY:` the
// app that changed a block of yours since your last edit.

/** An origin read: where from, the app when an app wrote it, and whether you edited it since. */
export interface Origin {
  from: 'pasted' | 'phone' | 'app' | 'other'
  app?: string
  edited: boolean
}

export function parseOrigin(origin: string): Origin {
  const edited = origin.endsWith(', edited')
  const what = edited ? origin.slice(0, -', edited'.length) : origin
  if (what === 'pasted') return { from: 'pasted', edited }
  if (what === 'phone') return { from: 'phone', edited }
  if (what.startsWith('mcp ')) return { from: 'app', app: what.slice(4), edited }
  return { from: 'other', edited }
}

/** Where a block came from, in words. */
function originPlace(o: ReturnType<typeof parseOrigin>, origin: string): string {
  if (o.from === 'pasted') return 'Pasted'
  if (o.from === 'phone') return 'Captured on the phone'
  return o.from === 'app' ? `Written by ${String(o.app)}` : `From ${origin}`
}

/** The tooltip's words, or null for a block you typed and no app changed. */
export function originWords(origin: string | undefined, changedBy: string | undefined): string | null {
  const said: string[] = []
  if (origin !== undefined && origin !== '') {
    const o = parseOrigin(origin)
    const where = originPlace(o, origin)
    said.push(o.edited ? `${where}, then edited by you` : where)
  }
  if (changedBy !== undefined && changedBy !== '') said.push(`Changed by ${changedBy} since your last edit`)
  return said.length === 0 ? null : `${said.join('. ')}.`
}
