// Whose node a formula in a shared row reads and this workspace doesn't hold
// (docs/plans/shared-node.md, SN3 step 3), for the error's words.

import type { ErrorDetail, FormulaResult } from '@aleph/shared'
import { windowSharedNodes } from '../services/shared-nodes.js'

/** The other member's name when the shared node has one other, as a grey mention's tooltip gives it (`privateNodeWords`); nothing for any other result. */
export function sharerOf(value: FormulaResult): ErrorDetail {
  if (value.kind !== 'error' || value.node === undefined) return {}
  const details = windowSharedNodes().detailsOf(value.node)
  // Someone named who hasn't answered yet has shared nothing here.
  const others = details?.members.filter((member) => member.person !== details.you && member.waiting !== true) ?? []
  const name = others.length === 1 ? others[0]?.name : undefined
  return name === undefined ? {} : { sharer: name }
}
