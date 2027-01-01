// Tana's full JSON export as the tests write it: nodes, and searches whose
// conditions read as in Tana's query builder. The layout is the one
// `tana/full.ts` reads, taken from what is public about the file; no export
// of a real workspace has confirmed it.

/** A line typed (a keyword, a text), a node named by its id, or an operator or a field with its lines. */
export type Line = string | { ref: string } | { date: string } | { key: string; of: Line[] }

const SYSTEM = ['AND', 'OR', 'NOT', 'LT', 'GT', 'LINKS TO', 'CHILD OF', 'OWNED BY', 'COMPONENTS REC', 'DATE OVERLAPS', 'Set', 'Not Set', 'Defined']
const systemId = (name: string): string => `SYS_${name.replace(/ /gu, '_')}`

interface Doc {
  id: string
  children?: string[]
  props: Record<string, unknown>
}

export function fullJson(nodes: ReadonlyArray<{ id: string; name?: string; created?: number }>, searches: Readonly<Record<string, Line[]>>): string {
  const docs: Doc[] = [
    { id: 'SYS_A15', props: { name: 'Search expression' } },
    ...SYSTEM.map((name) => ({ id: systemId(name), props: { name } })),
    ...nodes.map(({ id, ...props }) => ({ id, props })),
  ]
  let made = 0
  const add = (props: Record<string, unknown>, children: string[] = []): string => {
    const id = `made${String(made++)}`
    docs.push({ id, children, props })
    return id
  }
  const own = (owner: string, line: Line): string => {
    if (typeof line === 'string') return SYSTEM.includes(line) ? systemId(line) : add({ name: line, _ownerId: owner })
    if ('ref' in line) return line.ref
    if ('date' in line) {
      const held = JSON.stringify({ dateTimeString: line.date }).replace(/"/gu, '&quot;')
      return add({ name: `<span data-inlineref-date="${held}"></span>`, _ownerId: owner })
    }
    return tuple(owner, SYSTEM.includes(line.key) ? systemId(line.key) : line.key, line.of)
  }
  const tuple = (owner: string, key: string, lines: readonly Line[]): string => {
    const id = add({ _docType: 'tuple', _ownerId: owner }, [key])
    docs.find((d) => d.id === id)?.children?.push(...lines.map((line) => own(id, line)))
    return id
  }
  for (const [id, lines] of Object.entries(searches)) {
    const settings = add({ _docType: 'metanode', _ownerId: id })
    const entries = [tuple(settings, 'SYS_A16', []), tuple(settings, 'SYS_A15', lines)]
    docs.find((d) => d.id === settings)?.children?.push(...entries)
    docs.push({ id, props: { _docType: 'search', _metaNodeId: settings } })
  }
  return JSON.stringify({ formatVersion: 1, docs })
}
