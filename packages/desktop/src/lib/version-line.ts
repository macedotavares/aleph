import type { NodeVersion } from '@aleph/shared'
import { namesInWords } from './field-offer-words.js'

// A node's version as the History bar and its list name it (H2,
// docs/plans/history.md): what it changed and where it came from, a whole
// phrase per case, so each reads, and translates, as one piece
// (docs/plans/copy-rewrite.md). The cases: the node alone, the node and the
// nodes under it, the nodes under it alone, or nodes that were under it then
// and are no longer. Aleph's own versions name no source; an edit outside
// Aleph and the phone's captures say where they came from. A phrase with no
// verb, as the bar's line was before: a sentence's "changed" made the line
// wider, and the bar took two rows in a window 90 px wider than it had.

const VERSION_LINES: Record<NodeVersion['writer'], {
  self: string
  selfAndOne: string
  selfAndMany: (n: string) => string
  one: string
  many: (n: string) => string
  were: string
}> = {
  aleph: {
    self: 'This node',
    selfAndOne: 'This node and 1 under it',
    selfAndMany: (n) => `This node and ${n} under it`,
    one: '1 node under it',
    many: (n) => `${n} nodes under it`,
    were: 'Nodes under it then',
  },
  outside: {
    self: 'This node, outside Aleph',
    selfAndOne: 'This node and 1 under it, outside Aleph',
    selfAndMany: (n) => `This node and ${n} under it, outside Aleph`,
    one: '1 node under it, outside Aleph',
    many: (n) => `${n} nodes under it, outside Aleph`,
    were: 'Nodes under it then, outside Aleph',
  },
  phone: {
    self: 'This node, on the phone',
    selfAndOne: 'This node and 1 under it, on the phone',
    selfAndMany: (n) => `This node and ${n} under it, on the phone`,
    one: '1 node under it, on the phone',
    many: (n) => `${n} nodes under it, on the phone`,
    were: 'Nodes under it then, on the phone',
  },
}

/** Who made a version of a shared node, as its line starts: "You", "Ana Lima", "Ana Lima and you". */
function whoLine(by: ReadonlyArray<string | null>): string {
  const names = by.flatMap((name) => (name === null ? [] : [name === '' ? 'Someone' : name]))
  if (names.length === 0) return 'You'
  return namesInWords(by.includes(null) ? [...names, 'you'] : names)
}

export function versionLine(v: NodeVersion): string {
  if (v.by !== undefined) return v.first ? 'Shared' : `${whoLine(v.by)}: ${changedLine(v).toLowerCase()}`
  return changedLine(v)
}

function changedLine(v: NodeVersion): string {
  if (v.first) return 'History starts'
  const lines = VERSION_LINES[v.writer]
  const n = v.changed.toLocaleString('en')
  if (v.self) return v.changed === 0 ? lines.self : v.changed === 1 ? lines.selfAndOne : lines.selfAndMany(n)
  return v.changed === 0 ? lines.were : v.changed === 1 ? lines.one : lines.many(n)
}
