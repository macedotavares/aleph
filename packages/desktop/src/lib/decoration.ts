// Decoration is the typed contract that drives the row primitive's
// rendering. It replaced the ad-hoc context props (`calendarMeta`,
// `informational`, `disableMorph`, …) accumulated on `OutlineItem` over
// time; `informational` is gone, and its eight suppressions are now
// eight fields a surface sets by name.
//
// Three sources combine into the final Decoration:
//   1. defaultsFor(role) — per-kind base. Same block in any context
//      starts here.
//   2. Context overrides — partial Decoration passed by the caller,
//      naming the capabilities this surface gives up (see `listingRow`).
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
   * shows anything below it. See the note on `hoistable`: nothing reads
   * this yet.
   */
  belowSlots: BelowSlot[]
  /**
   * Whether the row participates in shared-layout motion. False for
   * listing copies (references panel entries, search results mirroring
   * an outline placement) so two simultaneous mounts of the same
   * layoutId don't visually teleport.
   */
  motion: boolean
  /**
   * Whether the bullet is hoist-clickable. False for anchor blocks
   * that should never be hoisted away from their canonical location.
   *
   * NOTE: declared and read by nothing, along with `belowSlots`. Both
   * shipped with R0 ahead of their consumers. Setting either changes no
   * behaviour today; wiring them is the `PropertyValueOutlineItem` fold,
   * which restructures how `below` is composed.
   */
  hoistable: boolean
  /**
   * Whether this surface exposes the block's own editors — the trailing
   * chips, and the synthesised settings rows a property definition opens
   * into.
   *
   * Separate from {@link trailingChips} on purpose. An empty array means
   * "this role has no chips of its own"; `editors: false` means "this
   * surface does not show them", and a surface has to say which it means.
   * The distinction is the whole reason a tag's field list carries the
   * type / multi / values editors while a block's properties table does
   * not: one is where the definition is configured, the other is where a
   * value is entered.
   */
  editors: boolean
  /**
   * Whether Tab / Shift+Tab reparent the placement.
   *
   * False on listing surfaces, which are not tree positions: indenting a
   * property-def row in a schema panel would move the placement under its
   * previous sibling, out of the listing's source, and the row would
   * vanish. The editor still receives the focus event, which is all the
   * user sees.
   */
  structural: boolean
  /**
   * Whether the row may dress itself as a pill — the diamond-bulleted
   * clone form, or the sole-link "virtual" pill that appears the moment
   * content becomes a bare link.
   */
  pillable: boolean
  /**
   * Whether the row can be dragged, and whether clicking it focuses the
   * editor. Both are the same question — "is this row a thing you
   * manipulate, or a thing you are being shown".
   */
  draggable: boolean
}

/**
 * Every capability off except the one every listing has to decide about.
 *
 * `editors` is a REQUIRED argument, deliberately. It was a silent default of
 * `false`, and a surface that forgot to think about it quietly rendered a
 * property definition with its real children and without its settings rows —
 * which is what a tagged block's properties pane did until 2026-09-24: it
 * showed `Options` and hid Type / Multi / Values / Suggest saved.
 *
 * Making it an argument means the compiler asks the question at every call
 * site. A test can only check the surfaces someone remembered to list; this
 * catches the surface nobody thought of, which is the one that breaks.
 *
 * Pass `editors: true` wherever the block can be CONFIGURED — anywhere its
 * subtree is on screen. Pass `false` for a compact listing that shows the row
 * and nothing under it.
 *
 * Returned fresh each call so a caller can spread and override without
 * touching a shared object.
 */
export function listingRow(opts: { editors: boolean }): Partial<Decoration> {
  return {
    motion: false,
    editors: opts.editors,
    structural: false,
    pillable: false,
    draggable: false,
  }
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
        editors: true,
        structural: true,
        pillable: true,
        draggable: true,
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
        editors: true,
        structural: true,
        pillable: true,
        draggable: true,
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
        editors: true,
        structural: true,
        pillable: true,
        draggable: true,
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
        editors: true,
        structural: true,
        pillable: true,
        draggable: true,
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
        editors: true,
        structural: true,
        pillable: true,
        draggable: true,
      }
  }
}

/**
 * Apply a partial override on top of a base decoration. Caller-provided
 * overrides win field-by-field. Used inside `OutlineItem` to translate
 * `disableMorph` and caller overrides into Decoration deltas.
 */
export function applyOverrides(
  base: Decoration,
  overrides: Partial<Decoration> | undefined,
): Decoration {
  if (!overrides) return base
  return { ...base, ...overrides }
}
