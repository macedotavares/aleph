import type { BlockWithPlacement } from '@aleph/shared'
import { formatBlockLabel } from './calendar.js'

/** A row of the @ menu: a result, and the label its link takes. */
export interface MentionRow {
  result: BlockWithPlacement
  label: string
  /** For a row of one of the node's other names: its main name, shown beside it. */
  mainName?: string
}

/**
 * The @ menu's rows: each result's own, labelled with its title ("Friday,
 * 8 May" for a day), then one per other name the query matched, whose link
 * takes that name (docs/plans/other-names.md).
 */
export function mentionRows(results: readonly BlockWithPlacement[]): MentionRow[] {
  const rows: MentionRow[] = []
  for (const result of results) {
    const label = formatBlockLabel(result.block.content, result.ancestors) || result.block.id.slice(0, 8)
    rows.push({ result, label })
    for (const name of result.matchedNames ?? []) rows.push({ result, label: name, mainName: label })
  }
  return rows
}
