import { present } from '@aleph/shared'

// What the gestures act on, found in the workspace's file by its shape, so
// the same catalogue runs on evalspace and on any workspace grown from it.

export interface Targets {
  /** The node with the most rows of its own, outside the calendar. */
  page: { id: string; title: string; rows: number }
  /** The day with the most rows, the latest of the busiest. */
  day: { id: string; title: string; rows: number }
  /** The tag on the most rows. */
  tag: { id: string; name: string; rows: number }
  /** A word in the page's title, for Cmd+F and the pickers. */
  word: string
  /** The node the most holders' Properties outlines name as a value, and how many (E22, EA15). */
  named: { id: string; title: string; values: number }
}

interface Heading {
  line: number
  level: number
  text: string
  id: string | null
  kind: string | null
  children: number
}

const SYSTEM = '00000000-0000-0000-0000-0000000000'

function headings(text: string): Heading[] {
  const lines = text.split('\n')
  const out: Heading[] = []
  const open: Heading[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\*+) (.*)$/.exec(present(lines[i]))
    if (m === null) {
      const h = out.at(-1)
      if (h === undefined) continue
      const id = /^:ID: (\S+)/.exec(present(lines[i]))
      if (id !== null && h.id === null) h.id = present(id[1])
      const kind = /^:KIND: (\S+)/.exec(present(lines[i]))
      if (kind !== null) h.kind = present(kind[1])
      continue
    }
    const h: Heading = { line: i, level: present(m[1]).length, text: present(m[2]), id: null, kind: null, children: 0 }
    while (open.length > 0 && present(open.at(-1)).level >= h.level) open.pop()
    if (open.length > 0) present(open.at(-1)).children += 1
    open.push(h)
    out.push(h)
  }
  return out
}

export function findTargets(org: string): Targets {
  const all = headings(org)
  const top = (name: string) => all.find(h => h.level === 2 && h.text === name)
  const calendar = present(top('Calendar'))
  const tagsAt = present(top('Tags'))
  const inCalendar = (h: Heading) => h.line > calendar.line && h.line < tagsAt.line

  const pages = all.filter(h => h.id !== null && !h.id.startsWith(SYSTEM) && h.kind === null && h.level > 2 && !inCalendar(h))
  const page = pages.reduce((a, b) => (b.children > a.children ? b : a))

  const days = all.filter(h => inCalendar(h) && /^\d{4}-\d{2}-\d{2} \w+$/.test(h.text) && h.id !== null)
  const day = days.reduce((a, b) => (b.children >= a.children ? b : a))

  const tags = all.filter(h => h.level === 3 && h.line > tagsAt.line && h.id !== null && /^[^\s[]+$/.test(h.text))
  const headingLines = all.map(h => h.text)
  const counted = tags.map(t => ({ t, rows: headingLines.filter(l => l.includes(`:${t.text}:`)).length }))
  const tag = counted.reduce((a, b) => (b.rows > a.rows ? b : a))

  // A node's values are its Properties outline: a heading `:KIND: properties`, a heading
  // per property under it (its title links the definition, which is no value), and under
  // that the values, each a link line `[[id:…][label]]` or, for a node with no place of
  // its own, a heading carrying the node's `:ID:` under its first holder. A holder counts
  // once for a node.
  const valuesOf = new Map<string, number>()
  for (const [i, outline] of all.entries()) {
    if (outline.kind !== 'properties') continue
    const holds = new Set<string>()
    for (let j = i + 1; j < all.length; j++) {
      const v = present(all[j])
      if (v.level <= outline.level) break
      if (v.level !== outline.level + 2) continue
      const link = /^\[\[id:([^\]]+)\](?:\[[^\]]*\])?\]$/.exec(v.text)
      const id = link !== null ? present(link[1]) : v.id
      if (id !== null) holds.add(id)
    }
    for (const id of holds) valuesOf.set(id, (valuesOf.get(id) ?? 0) + 1)
  }
  const [namedId, values] = [...valuesOf].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])
  const namedHeading = all.find(h => h.id === namedId)

  const title = page.text.replace(/\[\[[^\]]*\]\[([^\]]*)\]\]/g, '$1')
  const word = title.split(/\s+/).find(w => /^\p{L}{4,}$/u.test(w)) ?? 'reun'
  return {
    page: { id: present(page.id), title, rows: page.children },
    day: { id: present(day.id), title: day.text, rows: day.children },
    tag: { id: present(tag.t.id), name: tag.t.text, rows: tag.rows },
    word: word.slice(0, 4).toLowerCase(),
    named: { id: namedId, title: namedHeading?.text ?? '', values },
  }
}
