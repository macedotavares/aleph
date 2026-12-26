import type { ReactNode } from 'react'
import { BlockBullet } from './BlockBullet.js'
import type { BulletGlyph } from '../lib/bullet-glyph.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import type { OpenKeys } from '../hooks/useOpenElsewhere.js'

interface BlockBulletSmartProps {
  blockId: string
  // What the bullet's tooltip says: the block's times. Forwarded to BlockBullet.
  title?: string | undefined
  ancestorIds: string[]
  hasHiddenContent: boolean
  /** Forwarded to BlockBullet. */
  noDisc?: boolean | undefined
  glyph: BulletGlyph
  onHoist: (blockId: string, ancestorIds: string[]) => void | Promise<void>
  // A double click with Cmd or Shift opens the block elsewhere. Forwarded to BlockBullet.
  onOpenElsewhere?: ((blockId: string, keys: OpenKeys, ancestorIds?: readonly string[]) => boolean) | undefined
  tinted?: boolean
  // True when the block was seeded by a tag template — bullet is rendered
  // in the template's tag colour so the user can spot template content at
  // a glance.
  templated?: boolean
  // The tag's colour for the bullet. Forwarded to BlockBullet.
  tint?: string | undefined
  // The tags' colours one by one, for the halo. Forwarded to BlockBullet.
  tints?: readonly string[] | undefined
  // Override the key under which collapse state is stored. Defaults to the
  // bare blockId. Property-value renderings pass a `propvalue:<value-id>`
  // key so their collapse state is scoped to the value field rather than
  // shared with the same block elsewhere in the outline.
  collapseKey?: string | undefined
  // Drop the pointer cursor on hover. Forwarded to BlockBullet.
  passive?: boolean | undefined
  // What a decoration draws on the bullet. Forwarded to BlockBullet.
  marks?: ReactNode
}

// BlockBullet wired to the block's own collapse state and a hoist callback
// that takes (blockId, ancestorIds). Callers no longer thread toggle
// handlers manually.
export function BlockBulletSmart({
  blockId,
  title,
  ancestorIds,
  hasHiddenContent,
  noDisc,
  glyph,
  onHoist,
  onOpenElsewhere,
  tinted,
  templated,
  tint,
  tints,
  collapseKey,
  passive,
  marks,
}: BlockBulletSmartProps) {
  const { collapsed, toggle } = useBlockCollapse(collapseKey ?? blockId)
  return (
    <BlockBullet
      title={title}
      hasHiddenContent={hasHiddenContent}
      noDisc={noDisc === true}
      collapsed={collapsed}
      glyph={glyph}
      onToggleCollapse={toggle}
      onHoist={() => onHoist(blockId, ancestorIds)}
      onOpenElsewhere={onOpenElsewhere && ((keys) => onOpenElsewhere(blockId, keys, ancestorIds))}
      tinted={tinted}
      templated={templated}
      tint={tint}
      tints={tints}
      passive={passive}
      marks={marks}
    />
  )
}
