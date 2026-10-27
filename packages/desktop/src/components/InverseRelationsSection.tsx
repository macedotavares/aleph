import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useInverseRelations } from '../hooks/useInverseRelations.js'
import { RANK } from '../lib/visible-rows.js'
import { ReferenceSubsection, RememberUnder } from './ReferencesSection.js'

/**
 * What points at a block, under its Properties, by name (inverse relations,
 * docs/plans/part-of-and-inverse.md): "People" on Lardo, the blocks whose
 * company is Lardo. Each name is a group of References' own kind, its
 * holders their rows through `OutlineItem` (rule §10), folding as a
 * References group folds; their holders leave References' "Appears as".
 */
export function InverseRelationsSection({
  blockId,
  atPage = false,
  onHoist,
  onNavigateAbsolute,
}: {
  blockId: string
  /** On the block's own page, where a long section scrolls through every entry (EA10); under a row, "Show more…" reads 500 more. */
  atPage?: boolean
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}) {
  const { sections, more } = useInverseRelations(blockId)
  if (sections.length === 0) return null
  return (
    <RememberUnder.Provider value={`inverse:${blockId}`}>
      <CollapseProvider key={blockId} storageKey={null} rememberAs={`inverse:${blockId}`} defaultCollapsed>
        <ExpansionDepthBoundary>
          <div className="references-section inverse-relations-section">
            {sections.map((section, i) => (
              <ReferenceSubsection
                key={section.name}
                rank={RANK.inverse}
                index={i}
                title={section.name}
                entries={section.entries}
                total={section.total}
                defaultExpanded
                onLoadMore={more}
                windowed={atPage ? { list: { kind: 'named', blockId, name: section.name }, topics: [`inverse:${blockId}`, `references:${blockId}`] } : undefined}
                onHoist={onHoist}
                onNavigateAbsolute={onNavigateAbsolute}
              />
            ))}
          </div>
        </ExpansionDepthBoundary>
      </CollapseProvider>
    </RememberUnder.Provider>
  )
}
