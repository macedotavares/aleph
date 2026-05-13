// Decoration is the typed contract that drives the row primitive's
// rendering. It replaces the ad-hoc context props (`calendarMeta`,
// `informational`, `disableMorph`, …) accumulated on `OutlineItem` over
// time.
//
// Three sources combine into the final Decoration:
//   1. defaultsFor(role) — per-kind base. Same block in any context
//      starts here.
//   2. Context overrides — partial Decoration passed by the caller for
//      per-call needs (e.g. `informational: true` => motion off,
//      belowSlots empty).
//   3. Block-specific computation — performed inside
//      `useBlockDecoration` (which calls `defaultsFor` then merges
//      block-derived chips like the property-def TypeChip).
//
// See `docs/architecture-audit.md` R0 + `docs/plans/decoration-
// contract-property-defs.md` for the architectural rationale.

import type { ReactNode } from 'react'
import type { BlockRole } from '@aleph/shared'

export type BulletKind =
  | 'block'              // Standard block bullet (round / diamond clone form).
  | 'calendar-readonly'  // Calendar tree bullet — always round, not hoist-clickable.
  | 'anchor'             // Anchor-block visual (root, library, days, tags, properties).

export type BelowSlot =
  | 'children'    // Recursive child rows.
  | 'properties'  // BlockPropertiesSection.
  | 'references'  // ReferencesSection (when toggled open).
  | 'portal'      // In-place portal panel.

export interface Decoration {
  /** Bullet variant rendered in the row's leading column. */
  bullet: BulletKind
  /**
   * Override the displayed content. When non-null, the row renders a
   * read-only label (e.g. "Friday, 8 May" for a day block) instead of
   * a contentEditable. When null, the row renders the block's content
   * via the standard editor pipeline.
   */
  contentLabel: string | null
  /**
   * Trailing chips rendered after the content, before tags. Each chip
   * is a self-contained component (TypeChip, MultiFlag, …); ordering
   * is the array order. Default-empty for most roles; populated by
   * `useBlockDecoration` based on the block (e.g. property defs get a
   * TypeChip referring to their own id).
   */
  trailingChips: ReactNode[]
  /**
   * Inline expansion slots rendered under the row when not collapsed.
   * The order is the render order. An empty array means the row never
   * shows anything below it (used for compact / informational modes).
   */
  belowSlots: BelowSlot[]
  /**
   * Whether the row participates in shared-layout motion. False for
   * informational copies (references panel entries, search results
   * mirroring an outline placement) so two simultaneous mounts of the
   * same layoutId don't visually teleport.
   */
  motion: boolean
  /**
   * Whether the bullet is hoist-clickable. False for anchor blocks
   * that should never be hoisted away from their canonical location.
   */
  hoistable: boolean
}

/**
 * Per-role base decoration. The `trailingChips` array is left empty
 * here even for property definitions — chips that reference the
 * specific block (TypeChip needing the propertyId) are added by
 * `useBlockDecoration` after this base is fetched. This keeps
 * `defaultsFor` pure and React-free.
 */
export function defaultsFor(role: BlockRole): Decoration {
  switch (role.role) {
    case 'regular':
      return {
        bullet: 'block',
        contentLabel: null,
        trailingChips: [],
        belowSlots: ['children', 'properties', 'references', 'portal'],
        motion: true,
        hoistable: true,
      }
    case 'search':
      return {
        bullet: 'block',
        contentLabel: null,
        trailingChips: [],
        // Search nodes always reveal their setup panel + result list
        // under the row; properties/portal don't apply.
        belowSlots: ['children', 'references'],
        motion: true,
        hoistable: true,
      }
    case 'property-definition':
      return {
        bullet: 'block',
        contentLabel: null,
        // Populated by useBlockDecoration with TypeChip + MultiFlag.
        trailingChips: [],
        belowSlots: ['children', 'properties', 'references', 'portal'],
        motion: true,
        hoistable: true,
      }
    case 'calendar':
      return {
        bullet: 'calendar-readonly',
        // Populated by useBlockDecoration with the formatted day label
        // when role.depth === 'day'. For year/month, label stays the
        // raw content (year string or month name).
        contentLabel: null,
        trailingChips: [],
        belowSlots: ['children'],
        motion: true,
        hoistable: true,
      }
    case 'anchor':
      return {
        bullet: 'anchor',
        contentLabel: null,
        trailingChips: [],
        belowSlots: ['children'],
        motion: true,
        // Anchors are not user-hoistable away — they are the workspace
        // root navigation entries.
        hoistable: false,
      }
  }
}

/**
 * Apply a partial override on top of a base decoration. Caller-provided
 * overrides win field-by-field. Used inside `OutlineItem` to translate
 * legacy props (`informational`, `disableMorph`) into Decoration deltas.
 */
export function applyOverrides(
  base: Decoration,
  overrides: Partial<Decoration> | undefined,
): Decoration {
  if (!overrides) return base
  return { ...base, ...overrides }
}

/**
 * Convenience: an "informational" override switches motion off and
 * empties belowSlots. Used by references panels and search results so
 * a row rendered as an entry inside another panel doesn't recursively
 * expand its own panels (or duplicate motion layoutIds).
 */
export const INFORMATIONAL_OVERRIDE: Partial<Decoration> = {
  motion: false,
  belowSlots: [],
  // Hide the per-block decoration chips (TypeChip / MultiFlag /
  // OptionsCount on property defs) in informational contexts — the
  // block's properties table, TagSchemaList, references panels, etc.
  // These editors are meant to live only on the hoisted-block title,
  // where the user has navigated to *that* block specifically and is
  // making config-level changes. Surfacing them inline turns every
  // tagged row into a config bar.
  trailingChips: [],
}
