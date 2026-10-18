// The Walks section on a day's page (TR3, docs/plans/trails.md): below the
// outline, above References, styled as References is. That day's walks of 3
// stops or more, newest first, the ones that made something marked; a walk
// kept as a trail, or discarded, leaves it. This is
// where a walk that made nothing is found: reading, looking something up. A
// day with no walk shows none, and so does a day older than the log's 14
// days. View state: nothing here is in the file until a walk is kept.

import { motion } from 'motion/react'
import { useRowTravel } from '../contexts/DataVersion.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useDayWalks } from '../hooks/useWalks.js'
import { SPRING } from '../lib/motion.js'
import { WalkEntry } from './WalkEntry.js'

interface DayWalksProps {
  date: Date
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}

export function DayWalks({ date, onHoist }: DayWalksProps) {
  const walks = useDayWalks(date)
  const travel = useRowTravel()
  if (walks === null || walks.length === 0) return null
  // The day's walks keep their rows' open state for the session, as References do.
  const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  return (
    <CollapseProvider key={day} storageKey={null} rememberAs={`walks:${day}`} defaultCollapsed>
      <ExpansionDepthBoundary>
        {/* One piece with the rows above it, as References is. */}
        <motion.div className="references-section day-walks" layout="position" layoutDependency={travel} transition={SPRING.row}>
          <div className="references-heading">Walks</div>
          {walks.map((w, index) => (
            // Kept, a walk leaves for its trail in the day's outline above.
            <WalkEntry key={`${w.key}:${w.end}`} walk={w} index={index} keptInPlace={false} onHoist={onHoist} />
          ))}
        </motion.div>
      </ExpansionDepthBoundary>
    </CollapseProvider>
  )
}
