import type { ReactNode } from 'react'
import { TagColorsProvider } from './TagColorsContext.js'
import { NodeIconsProvider } from './NodeIconsContext.js'

/**
 * What a name is drawn with, fetched once for the whole app before the first
 * paint: its tags' colours (docs/plans/tag-colours.md) and its node's icon
 * (docs/plans/page-icons-and-covers.md). A window mounts this one provider,
 * and `LinkIcons` beside `LinkTints` for its links.
 */
export function LooksProvider({ children }: { children: ReactNode }) {
  return (
    <TagColorsProvider>
      <NodeIconsProvider>{children}</NodeIconsProvider>
    </TagColorsProvider>
  )
}
