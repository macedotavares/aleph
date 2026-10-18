// Came by (TR3, docs/plans/trails.md): on a node's page, a caption line under
// the title and its other names, for the walks of the last 14 days that
// made something on this node, with 3 stops before it. "Came by 5 stops"
// with one walk, "Came by 3 walks" with several, a kept walk by its trail's
// name. A click opens the walks under the line, in the page (their rows are
// live, which a popover can't host), and closes them again. Hidden, and no
// space taken, when there are none. Read as the page opens, and held while
// you stay (`useCameBy`).

import { Fragment } from 'react'
import { useRememberedState } from '../hooks/useRememberedState.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useCameBy } from '../hooks/useWalks.js'
import { blockTitleText } from '../lib/render-links.js'
import { cameByParts } from '../lib/walk-label.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { WalkEntry } from './WalkEntry.js'

interface CameByProps {
  blockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}

export function CameBy({ blockId, onHoist }: CameByProps) {
  const walks = useCameBy(blockId)
  const [open, setOpen] = useRememberedState(`came-by:${blockId}`, false)
  if (walks === null || walks.length === 0) return null
  const parts = cameByParts(walks.map(w => ({
    stops: w.steps.filter(s => s.stop).length,
    kept: w.kept === null ? null : blockTitleText(w.kept.block),
  })))
  return (
    <>
      <button
        type="button"
        className={open ? 'hoist-title-also came-by is-open' : 'hoist-title-also came-by'}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <span className="hoist-title-also-word">Came by</span>
        {parts.map((part, i) => (
          <Fragment key={i}>
            {(i > 0 || walks.some(w => w.kept !== null)) && <span className="hoist-title-also-sep" aria-hidden="true">·</span>}
            <span className="hoist-title-also-name">{part}</span>
          </Fragment>
        ))}
      </button>
      <CollapsibleBody open={open} className="came-by-walks">
        {/* Framed as an inline References panel is, so its rows read apart
            from the page's own below it. Its own collapse state, as
            References has: a row opened here stays closed elsewhere. */}
        <div className="came-by-frame">
          <CollapseProvider storageKey={null} rememberAs={`came-by:${blockId}`} defaultCollapsed>
            <ExpansionDepthBoundary>
              {walks.map(w => (
                <WalkEntry
                  key={`${w.key}:${w.end}`}
                  walk={w}
                  dated={walks.length > 1}
                  initiallyOpen={walks.length === 1}
                  onHoist={onHoist}
                />
              ))}
            </ExpansionDepthBoundary>
          </CollapseProvider>
        </div>
      </CollapsibleBody>
    </>
  )
}
