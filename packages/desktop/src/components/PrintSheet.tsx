import { useEffect, useRef } from 'react'
import { ROOT_BLOCK_ID } from '@aleph/shared'
import { now } from '@aleph/shared/clock'
import { NavigationProvider } from '../contexts/NavigationContext.js'
import { InsideSidePaneProvider } from '../contexts/SidePaneContext.js'
import { RowLayoutScope, SIDE_ROW_LAYOUT_GROUP } from '../lib/row-layout-group.js'
import { usePrintSheet, type Sheet } from '../lib/print-sheet.js'
import { Outliner } from './Outliner.js'

/** How long the sheet stands unchanged before its page counts as drawn, and the longest it is waited for. */
const QUIET_MS = 400
const WAIT_MS = 30_000

/** Resolves once the page in `el` has its title, has stopped changing and has its pictures. */
async function pageSettled(el: HTMLElement, alive: () => boolean): Promise<void> {
  let changedAt = now()
  const watch = new MutationObserver(() => {
    changedAt = now()
  })
  watch.observe(el, { subtree: true, childList: true, characterData: true, attributes: true })
  const until = now() + WAIT_MS
  const settled = () => el.querySelector('.hoist-title') !== null && now() - changedAt >= QUIET_MS
  while (alive() && !settled() && now() < until) await new Promise<void>((resolve) => setTimeout(resolve, 50))
  watch.disconnect()
  // A picture off the window is not asked for until it is wanted.
  const pictures = [...el.querySelectorAll('img')]
  for (const picture of pictures) picture.loading = 'eager'
  await Promise.allSettled(pictures.map((picture) => picture.decode()))
}

function SheetPage({ sheet }: { sheet: Sheet }) {
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (el === null) return
    el.inert = true
    let live = true
    void pageSettled(el, () => live).then(() => {
      if (live) sheet.drawn()
    })
    return () => {
      live = false
    }
  }, [sheet])
  const { blockId } = sheet
  return (
    <div className="print-sheet" ref={ref} aria-hidden="true">
      <NavigationProvider initialView={{ type: 'block', rootId: ROOT_BLOCK_ID, blockId, hoistStack: [blockId], pathFrom: 0 }} logViews={false} fade={false}>
        <InsideSidePaneProvider>
          <div className="app-main-inner">
            <RowLayoutScope.Provider value={SIDE_ROW_LAYOUT_GROUP}>
              <Outliner key={blockId} rootId={ROOT_BLOCK_ID} initialHoistId={blockId} initialHoistStack={[blockId]} />
            </RowLayoutScope.Provider>
          </div>
        </InsideSidePaneProvider>
      </NavigationProvider>
    </div>
  )
}

/** A node's page drawn out of sight for its print or PDF, while one is being made (#2215). */
export function PrintSheet() {
  const sheet = usePrintSheet()
  return sheet === null ? null : <SheetPage sheet={sheet} />
}
