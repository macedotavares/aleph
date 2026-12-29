// Computes the final Decoration for a block, given its role and any
// per-call overrides. This is the single source of truth the row
// primitive consumes — the visual output of any block is a function
// of (role-defaults ∘ block-specific computation ∘ caller overrides).
//
// In Phase A this hook is callable but unused; Phase B switches
// `OutlineItem` to consume it. Phase C populates property-definition
// trailingChips with TypeChip / MultiFlag.

import { useMemo } from 'react'
import { calendarLabel, dateBlockLabel, type Block, type BlockKind, type BlockRole, type Placement } from '@aleph/shared'
import { usePropertyDefinitionTypes } from '../contexts/PropertyDefinitionsContext.js'
import { applyOverrides, defaultsFor, sharedOf, type Decoration } from '../lib/decoration.js'
import { useSharedRoles } from './useSharedNode.js'
import { getBlockRole } from '../lib/block-role.js'

export interface BlockDecorationInput {
  block: Pick<Block, 'id' | 'kind' | 'content'>
  placement: Pick<Placement, 'parentId'> | null
  ancestorIds: string[]
  /** Kind of the block this row is rendered under; see `getBlockRole`. */
  parentKind?: BlockKind | null | undefined
  /**
   * Caller-side overrides. Applied last, after the role default and
   * any block-specific computation. This is where a surface names the
   * capabilities it gives up — see `listingRow` in lib/decoration.
   */
  overrides?: Partial<Decoration>
}

export function useBlockDecoration(input: BlockDecorationInput): {
  role: BlockRole
  decoration: Decoration
} {
  // One map for the whole app, so "is this a property definition" costs
  // nothing per row and does not depend on where the row is rendered.
  const definitionTypes = usePropertyDefinitionTypes()
  // The shared nodes, from context: empty where nothing is shared (step 8).
  const sharedRoles = useSharedRoles()
  return useMemo(() => {
    const role = getBlockRole(
      input.block,
      input.placement,
      input.ancestorIds,
      input.parentKind,
      // Unknown until the first fetch lands; the role falls back to position.
      definitionTypes === null ? undefined : definitionTypes.has(input.block.id),
    )
    let decoration: Decoration = defaultsFor(role)

    // Block-specific computation. Each branch produces additions on
    // top of the per-role default. Property-definition trailing chips
    // are added in Phase C — left empty here so Phase A can land
    // without dragging Phase C components into the dependency graph.
    if (role.role === 'calendar') {
      // A year, a month or a day renders as a static label read from its
      // own heading: "2026", "September", "Friday, 8 May"
      // (docs/plans/datetree-names.md). A heading that names no date shows
      // as written.
      decoration = {
        ...decoration,
        contentLabel: calendarLabel(role.depth, input.block.content) ?? input.block.content,
      }
    }
    if (role.role === 'date-value') {
      decoration = {
        ...decoration,
        contentLabel: dateBlockLabel(input.block.content) ?? input.block.content,
      }
    }
    if (role.role === 'anchor') {
      decoration = {
        ...decoration,
        contentLabel: input.block.content,
      }
    }
    // A property definition carries no trailing chips. Its type, multi,
    // values mode and suggestions are ROWS the definition opens into now
    // (`PropertySettingsRows`) — which is the program's opening complaint
    // answered: the settings moved from the right of the row into the
    // outline. Keeping the chips as well would be the parallel renderer
    // this program exists to remove.
    const shared = sharedOf(sharedRoles, input.block.id, input.ancestorIds)
    if (shared !== undefined) decoration = { ...decoration, shared }

    return { role, decoration: applyOverrides(decoration, input.overrides) }
  }, [
    input.block.id,
    input.block.kind,
    input.block.content,
    input.placement?.parentId,
    input.ancestorIds.join('|'),
    input.parentKind,
    input.overrides,
    // The map is replaced, never mutated, when definitions change — a new
    // property's row has to re-derive its role when the set arrives.
    definitionTypes,
    sharedRoles,
  ])
}

// Re-export for callers that want the Decoration type without
// reaching into the lib directly.
export type { Decoration } from '../lib/decoration.js'
