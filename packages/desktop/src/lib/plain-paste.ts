// A paste of whole rows and a Duplicate at the key (P4,
// docs/plans/p4-instant-row-move.md): the rows the window can build itself,
// as the main process's paste would make them (`paste-rows.ts`). Plain rows
// alone, each its text, note and box, with its rows under it: anything else
// a paste carries (tags, fields, a kind, a view, dates, a template mark, a
// clipping, a link to a node, a row placed again, a cut's rows coming back,
// an ID a load would keep) is the main process's to make, as before.

import {
  ROWS_CLIPBOARD_VERSION,
  hostTimeZone,
  isNoView,
  parseOutlineText,
  pasteIsOrg,
  textToContent,
  type BlockWithPlacement,
  type OutlineNode,
  type PastedNode,
  type RowsClipboardPayload,
} from '@aleph/shared'
import { normalizeNote, parseFragment, parseSolePlacementHeading, plainOrgBlock, type FragmentNode, type OrgBlock } from '@aleph/org'

/** This window's workspace, as its copies name it: what tells a paste of its own rows. */
let ownWorkspace: string | null = null

/** A copy this window made: its payload names the workspace the window shows. */
export function rememberCopied(payload: RowsClipboardPayload): void {
  ownWorkspace = payload.workspace
}

/**
 * The rows a paste brings, as the window builds them, or null when the main
 * process builds them: the clipboard's own rows when they are a copy of this
 * workspace's (their IDs taken, so every row is a fresh copy), else the text
 * as Org or as an indented outline, read as `paste-rows.ts` reads it.
 */
export function pastedNodes(payloadJson: string | null, text: string, asClones: boolean): PastedNode[] | null {
  if (asClones) return null
  const payload = readPayload(payloadJson)
  let roots: FragmentNode[]
  // Where the rows came from (F6): text from outside is pasted, your own
  // rows keep theirs, as `paste-rows.ts` marks them.
  const origin = payload === null ? 'pasted' : null
  if (payload !== null) {
    // A cut's rows come back whole, and another workspace's IDs may be kept.
    if (payload.mode !== 'copy' || ownWorkspace === null || payload.workspace !== ownWorkspace) return null
    // The clipboard's times are the Mac's (docs/plans/home-time-zone.md).
    roots = parseFragment(payload.org, hostTimeZone()).roots
  } else {
    roots = textRoots(text)
    // A heading of Org from elsewhere keeps an ID this workspace lacks.
    if (anyHeading(roots, (n) => n.block.id !== null)) return null
  }
  if (roots.length === 0) return null
  const out: PastedNode[] = []
  for (const root of roots) {
    const node = plainNode(root, origin)
    if (node === null) return null
    out.push(node)
  }
  return out
}

/**
 * A Duplicate's copy of a row, as the window builds it from the rows it
 * holds (`held`, by parent): null when a row in it is anything a plain copy
 * can't make, or when the rows under one aren't all held.
 */
export function copiedNode(row: BlockWithPlacement, held: (parentId: string) => readonly BlockWithPlacement[] | undefined): PastedNode | null {
  const b = row.block
  const facts = row.facts
  const plain =
    facts !== undefined &&
    (b.kind ?? null) === null &&
    row.isClone !== true &&
    row.placementCount === 1 &&
    (row.tags?.length ?? 0) === 0 &&
    facts.fields === 'none' &&
    facts.dated !== true &&
    facts.repeats !== true &&
    (b.templateTag ?? null) === null &&
    b.clipPlace === undefined &&
    b.clipDocument === undefined &&
    b.codeHeader === undefined &&
    isNoView(b.view) &&
    // A link to a node gone becomes its label in a copy.
    Object.values(facts.links).every((tags) => tags !== null)
  if (!plain) return null
  const own = facts.children === 0 ? [] : held(b.id)
  if (own === undefined || own.length !== facts.children) return null
  const children: PastedNode[] = []
  for (const r of own) {
    const child = copiedNode(r, held)
    if (child === null) return null
    children.push(child)
  }
  return {
    content: b.content,
    note: b.note ?? '',
    task: b.task ?? null,
    closedAt: b.closedAt ?? null,
    links: facts.links,
    children,
    // A copy keeps where its row came from (F6), as the main process's does.
    ...(facts.origin !== undefined ? { origin: facts.origin } : {}),
  }
}

/** The clipboard's own rows, as `paste-rows.ts` reads them: null for anything else. */
function readPayload(json: string | null): RowsClipboardPayload | null {
  if (json === null || json === '') return null
  try {
    const payload = JSON.parse(json) as RowsClipboardPayload
    return payload.version === ROWS_CLIPBOARD_VERSION && typeof payload.org === 'string' ? payload : null
  } catch {
    return null
  }
}

/** Text from outside Aleph as headings: Org when it is Org, else indented text and Markdown. */
function textRoots(text: string): FragmentNode[] {
  if (pasteIsOrg(text)) {
    const { roots, preamble } = parseFragment(text, hostTimeZone())
    return [...outlineRoots(parseOutlineText(preamble), 1), ...roots]
  }
  return outlineRoots(parseOutlineText(text), 1)
}

function outlineRoots(nodes: OutlineNode[], level: number): FragmentNode[] {
  return nodes.map((n) => ({
    block: plainOrgBlock(textToContent(n.text), level, n.task),
    children: outlineRoots(n.children, level + 1),
  }))
}

function anyHeading(nodes: readonly FragmentNode[], test: (n: FragmentNode) => boolean): boolean {
  return nodes.some((n) => test(n) || anyHeading(n.children, test))
}

/**
 * A heading the window can make a row of, and its rows: null when one isn't
 * plain. Each takes the origin its heading holds, else `origin` (F6).
 */
function plainNode(node: FragmentNode, origin: string | null): PastedNode | null {
  const b = node.block
  if (!plainBlock(b)) return null
  // A bare placement line places the node it names.
  const bare = b.id === null && b.note === '' && b.task === null && b.planning === null && node.children.length === 0
  if (bare && parseSolePlacementHeading(b.content) !== null) return null
  const children: PastedNode[] = []
  for (const child of node.children) {
    const made = plainNode(child, origin)
    if (made === null) return null
    children.push(made)
  }
  const from = b.origin ?? origin
  return {
    content: b.content,
    note: normalizeNote(b.note),
    task: b.task,
    closedAt: b.task === 'done' ? b.closedAt : null,
    links: {},
    children,
    ...(from !== null ? { origin: from } : {}),
  }
}

/** Nothing a load would write beside the row's text, note and box. */
function plainBlock(b: OrgBlock): boolean {
  return (
    b.kind === null &&
    b.tags.length === 0 &&
    b.properties.length === 0 &&
    b.hiddenKeys.length === 0 &&
    b.requiredIds.length === 0 &&
    b.queryJson === null &&
    b.trailFrom === null &&
    b.trailTo === null &&
    b.viewSort === null &&
    b.viewGroup === null &&
    b.viewFilter === null &&
    b.viewWhere === null &&
    b.viewShow === null &&
    b.templateTag === null &&
    b.templateSourceId === null &&
    b.planning === null &&
    b.lastRepeat === null &&
    b.codeHeader === null &&
    b.clipPlace === null &&
    b.clipDocument === null &&
    b.propType === null &&
    b.trashedAt === null &&
    // A link to a node is settled against the index (`settleLinks`).
    !b.content.includes('[[id:') &&
    !b.content.includes('[[ref:')
  )
}
