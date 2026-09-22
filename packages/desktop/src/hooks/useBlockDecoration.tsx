// Computes the final Decoration for a block, given its role and any
// per-call overrides. This is the single source of truth the row
// primitive consumes — the visual output of any block is a function
// of (role-defaults ∘ block-specific computation ∘ caller overrides).
//
// In Phase A this hook is callable but unused; Phase B switches
// `OutlineItem` to consume it. Phase C populates property-definition
// trailingChips with TypeChip / MultiFlag.

import { useMemo } from 'react'
import type { ReactNode } from 'react'
import type { Block, BlockKind, BlockRole, Placement } from '@aleph/shared'
import { applyOverrides, defaultsFor, type Decoration } from '../lib/decoration.js'
import { getBlockRole } from '../lib/block-role.js'
import { formatDayLabel } from '../lib/calendar.js'
import { TypeChip } from '../components/decorations/TypeChip.js'
import { MultiFlag } from '../components/decorations/MultiFlag.js'
import { OptionsCount } from '../components/decorations/OptionsCount.js'
import { SuggestFlag } from '../components/decorations/SuggestFlag.js'
import { ValuesModeChip } from '../components/decorations/ValuesModeChip.js'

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
  /**
   * For calendar-day blocks, the parent month name and grandparent
   * year are needed to format the human label ("Friday, 8 May").
   * Caller passes these when known (the OutlineItem chain passes
   * `calendarMeta` already). When absent for a day block, the label
   * falls back to the raw content (the day number) — the same lossy
   * behavior the codebase has today.
   */
  calendarContext?: { year?: number | undefined; monthName?: string | undefined } | undefined
}

export function useBlockDecoration(input: BlockDecorationInput): {
  role: BlockRole
  decoration: Decoration
} {
  return useMemo(() => {
    const role = getBlockRole(
      input.block,
      input.placement,
      input.ancestorIds,
      input.parentKind,
    )
    let decoration: Decoration = defaultsFor(role)

    // Block-specific computation. Each branch produces additions on
    // top of the per-role default. Property-definition trailing chips
    // are added in Phase C — left empty here so Phase A can land
    // without dragging Phase C components into the dependency graph.
    if (role.role === 'calendar' && role.depth === 'day') {
      const ctx = input.calendarContext
      if (ctx?.year != null && ctx?.monthName) {
        const dayNum = parseInt(input.block.content, 10)
        if (!Number.isNaN(dayNum)) {
          decoration = {
            ...decoration,
            contentLabel: formatDayLabel(dayNum, ctx.monthName, ctx.year),
          }
        }
      }
    }
    if (role.role === 'calendar' && (role.depth === 'year' || role.depth === 'month')) {
      // Year and month rows render as a static label of their own
      // content (the year number or month name). The behavior matches
      // the existing OutlineItem calendar branch.
      decoration = {
        ...decoration,
        contentLabel: input.block.content,
      }
    }
    if (role.role === 'anchor') {
      decoration = {
        ...decoration,
        contentLabel: input.block.content,
      }
    }
    if (role.role === 'property-definition') {
      decoration = {
        ...decoration,
        trailingChips: [
          <TypeChip key="type" propertyId={input.block.id} />,
          <MultiFlag key="multi" propertyId={input.block.id} />,
          <ValuesModeChip key="values" propertyId={input.block.id} />,
          <SuggestFlag key="suggest" propertyId={input.block.id} />,
          <OptionsCount key="options" propertyId={input.block.id} />,
        ],
      }
    }

    return { role, decoration: applyOverrides(decoration, input.overrides) }
  }, [
    input.block.id,
    input.block.kind,
    input.block.content,
    input.placement?.parentId,
    input.ancestorIds.join('|'),
    input.parentKind,
    input.calendarContext?.year,
    input.calendarContext?.monthName,
    input.overrides,
  ])
}

// Re-export for callers that want the Decoration type without
// reaching into the lib directly.
export type { Decoration } from '../lib/decoration.js'
export type TrailingChip = ReactNode
