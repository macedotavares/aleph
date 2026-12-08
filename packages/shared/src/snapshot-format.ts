// The snapshot's and a capture's formats as code (docs/formats/
// snapshot-and-captures.md): what a reader of `.aleph/snapshot.json` may
// count on, and what a phone writes into `captures/<id>.json`. A port to
// another phone, or any other reader, checks a file against these; the
// desktop's tests hold what it writes to them.

import { SNAPSHOT_FILE, type GraphSnapshot } from './types/snapshot.js'
import { isPhoneCapture, type PhoneCapture } from './types/capture.js'

/** The snapshot's format version, which a change a reader must know of raises. */
export const SNAPSHOT_VERSION = 1
/** A capture's format version. */
export const CAPTURE_VERSION = 1

export { SNAPSHOT_FILE }

const KINDS = new Set(['search', 'code', 'quote', 'trail', 'formula', 'options', 'fields', 'template'])
const TASKS = new Set(['todo', 'done'])
const RUNS = new Set(['text', 'code', 'link', 'web', 'file'])
const TYPES = new Set(['free', 'number', 'date', 'boolean'])

/**
 * What is wrong with `v` as a snapshot, each a sentence naming its place
 * (`nodes.<id>.rows[2]`); empty when it is one. Every id it names is a node
 * it holds.
 */
export function snapshotProblems(v: unknown): string[] {
  const out: string[] = []
  const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
  if (!obj(v)) return ['the snapshot is not an object']
  const s = v as Partial<GraphSnapshot> & Record<string, unknown>
  if (s.version !== SNAPSHOT_VERSION) out.push(`version is ${String(s.version)}, not ${SNAPSHOT_VERSION}`)
  for (const k of ['writtenAt'] as const) if (typeof s[k] !== 'number') out.push(`${k} is not a number`)
  for (const k of ['orgSha256', 'resultsSha256'] as const) if (typeof s[k] !== 'string') out.push(`${k} is not a string`)
  if (!obj(s.nodes)) return [...out, 'nodes is not an object']
  const nodes = s.nodes
  const known = (id: unknown, where: string) => {
    if (typeof id !== 'string' || !(id in nodes)) out.push(`${where} names no node: ${String(id)}`)
  }
  if (!obj(s.roots)) out.push('roots is not an object')
  else {
    for (const k of ['home', 'library', 'calendar', 'tags'] as const) known(s.roots[k], `roots.${k}`)
    if (!Array.isArray(s.roots.pinned)) out.push('roots.pinned is not a list')
    else s.roots.pinned.forEach((id, i) => { known(id, `roots.pinned[${i}]`) })
  }
  if (!obj(s.days)) out.push('days is not an object')
  else for (const [day, id] of Object.entries(s.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) out.push(`days has a key that is no date: ${day}`)
    known(id, `days.${day}`)
  }
  if (!obj(s.tags)) out.push('tags is not an object')
  else for (const [name, t] of Object.entries(s.tags)) {
    if (!obj(t) || typeof t['id'] !== 'string') out.push(`tags.${name} has no id`)
  }
  if (s.siteIcons !== undefined) {
    if (!obj(s.siteIcons)) out.push('siteIcons is not an object')
    else for (const [site, icon] of Object.entries(s.siteIcons)) {
      if (typeof icon !== 'string' || !icon.startsWith('data:image/')) out.push(`siteIcons.${site} is not an image`)
    }
  }
  if (!obj(s.fields)) out.push('fields is not an object')
  else for (const [id, f] of Object.entries(s.fields)) {
    if (!obj(f) || typeof f['name'] !== 'string' || typeof f['multi'] !== 'boolean' || !TYPES.has(String(f['type']))) out.push(`fields.${id} is not a field`)
  }
  for (const [id, n] of Object.entries(nodes)) {
    const at = `nodes.${id}`
    if (!obj(n)) { out.push(`${at} is not an object`); continue }
    if (typeof n['title'] !== 'string') out.push(`${at}.title is not a string`)
    if (typeof n['created'] !== 'number' || typeof n['updated'] !== 'number') out.push(`${at} has no times`)
    if (n['kind'] !== undefined && !KINDS.has(String(n['kind']))) out.push(`${at}.kind is ${String(n['kind'])}`)
    if (n['task'] !== undefined && !TASKS.has(String(n['task']))) out.push(`${at}.task is ${String(n['task'])}`)
    if (n['runs'] !== undefined) {
      if (!Array.isArray(n['runs'])) out.push(`${at}.runs is not a list`)
      else (n['runs'] as unknown[]).forEach((r, i) => {
        if (!obj(r) || typeof r['s'] !== 'string' || !RUNS.has(String(r['t']))) out.push(`${at}.runs[${i}] is not a run`)
        else if (r['t'] === 'link') known(r['id'], `${at}.runs[${i}]`)
      })
    }
    if (n['rows'] !== undefined) {
      if (!Array.isArray(n['rows'])) out.push(`${at}.rows is not a list`)
      else (n['rows'] as unknown[]).forEach((r, i) => { known(obj(r) ? r['id'] : undefined, `${at}.rows[${i}]`) })
    }
    if (n['results'] !== undefined) {
      if (!Array.isArray(n['results'])) out.push(`${at}.results is not a list`)
      else (n['results'] as unknown[]).forEach((r, i) => { known(r, `${at}.results[${i}]`) })
    }
    if (n['filter'] !== undefined) {
      const f = n['filter']
      if (!obj(f) || typeof f['matched'] !== 'number' || typeof f['total'] !== 'number' || !obj(f['shown'])) out.push(`${at}.filter is not a filter`)
      else for (const [parent, ids] of Object.entries(f['shown'])) {
        known(parent, `${at}.filter.shown`)
        if (!Array.isArray(ids)) out.push(`${at}.filter.shown[${parent}] is not a list`)
        else (ids as unknown[]).forEach((r, i) => { known(r, `${at}.filter.shown[${parent}][${i}]`) })
      }
    }
    if (n['fields'] !== undefined) {
      if (!Array.isArray(n['fields'])) out.push(`${at}.fields is not a list`)
      else (n['fields'] as unknown[]).forEach((f, i) => {
        if (!obj(f) || typeof f['field'] !== 'string' || !Array.isArray(f['values'])) out.push(`${at}.fields[${i}] is not a field's values`)
        else if (!f['field'].startsWith('key:') && obj(s.fields) && !(f['field'] in s.fields)) out.push(`${at}.fields[${i}] names no field: ${f['field']}`)
      })
    }
  }
  return out
}

/** What is wrong with `v` as a phone's capture; empty when it is one. */
export function captureProblems(v: unknown): string[] {
  if (isPhoneCapture(v)) return (v as PhoneCapture).version === CAPTURE_VERSION ? [] : [`version is ${(v as PhoneCapture).version}`]
  return ['not a capture: { version: 1, day: "YYYY-MM-DD", draft: { id (a UUID), content, note, tags, task, createdAt } }']
}
