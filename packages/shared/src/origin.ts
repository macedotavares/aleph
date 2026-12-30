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

/** The apps whose own name for themselves isn't the one a person knows. Claude's are one writer, whichever of its apps asked. */
const KNOWN_APPS: Readonly<Record<string, string>> = {
  'claude-ai': 'Claude',
  'claude-code': 'Claude',
  'claude-desktop': 'Claude',
  'claude code': 'Claude',
  cursor: 'Cursor',
  'cursor-vscode': 'Cursor',
  windsurf: 'Windsurf',
  zed: 'Zed',
}

/** Claude Desktop's agent modes name themselves by this and the entry's name in its settings: `local-agent-mode-aleph-dev` (#2283). */
const CLAUDE_AGENT_MODE = 'local-agent-mode'

/** Whether a client's own name is Claude Desktop's, which Settings › Connections waits to hear from. A command started before #2283 says `Claude` for it. */
export function isClaudeDesktop(client: string): boolean {
  const name = client.trim().toLowerCase()
  return name === 'claude' || name === 'claude-ai' || name === 'claude-desktop' || name === CLAUDE_AGENT_MODE || name.startsWith(`${CLAUDE_AGENT_MODE}-`)
}

/**
 * The name a person knows an app by, from what its client says of itself: its
 * title where it gives one, else its name with the parts that speak of the
 * protocol taken off, `note-helper-mcp-client` reading "Note helper". A name
 * already in words stays as it is. Empty for a client that says nothing.
 */
export function connectedAppName(client: string, title = ''): string {
  const name = client.replace(/\s+/gu, ' ').trim()
  const known = isClaudeDesktop(name) ? 'Claude' : KNOWN_APPS[name.toLowerCase()]
  if (known !== undefined) return known
  const words = title.replace(/\s+/gu, ' ').trim()
  if (words !== '') return words
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/u.test(name)) return name
  const parts = name.split(/[-_]/u)
  const own = parts.filter((p) => p !== 'mcp' && p !== 'client')
  const said = (own.length === 0 ? parts : own).join(' ')
  return said.charAt(0).toUpperCase() + said.slice(1)
}

/** Where a block came from, in words. */
function originPlace(o: ReturnType<typeof parseOrigin>, origin: string): string {
  if (o.from === 'pasted') return 'Pasted'
  if (o.from === 'phone') return 'Captured on the phone'
  return o.from === 'app' ? `Written by ${connectedAppName(String(o.app))}` : `From ${origin}`
}

/** The tooltip's words, or null for a block you typed and no app changed. */
export function originWords(origin: string | undefined, changedBy: string | undefined): string | null {
  const said: string[] = []
  if (origin !== undefined && origin !== '') {
    const o = parseOrigin(origin)
    const where = originPlace(o, origin)
    said.push(o.edited ? `${where}, then edited by you` : where)
  }
  if (changedBy !== undefined && changedBy !== '') said.push(`Changed by ${connectedAppName(changedBy)} since your last edit`)
  return said.length === 0 ? null : `${said.join('. ')}.`
}
