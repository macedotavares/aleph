import { useEffect, useRef, useState } from 'react'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { useSelectionContext } from '../../contexts/SelectionContext.js'
import { centreOf } from '../../lib/overlay-motion.js'
import { isQuickLookSpace, quickLookFile } from '../../lib/quick-look.js'
import type { Point } from '../../lib/zoom-pan.js'
import { AttachmentLightbox } from '../AttachmentLightbox.js'

interface Looking {
  path: string
  label: string
  hostId: string
  /** The key the row's children fold under: a passage clipped from a PDF shows there. */
  foldKey: string
  /** The middle of the row's chip for the file, where the viewer grows from; none when the chip is out of the page. */
  from: Point | undefined
}

/**
 * Quick Look (#146): Space on the one selected row, when its text holds an
 * image or a PDF, opens the first of them large, the lightbox or the PDF
 * viewer a click on its figure opens, and Space again closes it. Anything
 * else and Space does what it did. The selection stays, so Space opens it
 * once more. It grows from the row's chip (D29).
 */
export function useQuickLook(): React.ReactNode {
  const { selectedIds } = useSelectionContext()
  const { rows } = useOutlinerContext()
  const { ensureExpanded } = useCollapseContext()
  const [looking, setLooking] = useState<Looking | null>(null)
  const selectedRef = useRef(selectedIds)
  selectedRef.current = selectedIds

  useEffect(() => {
    if (looking !== null) return
    const onKey = (e: KeyboardEvent) => {
      // Another outline's selection took it: one key, one viewer.
      if (e.defaultPrevented || selectedRef.current.size !== 1 || !isQuickLookSpace(e)) return
      const [key] = selectedRef.current
      const row = key === undefined ? null : rows.byKey(key)
      const hostId = row?.blockId ?? null
      if (row === null || hostId === null) return
      const file = quickLookFile(row.content)
      if (file === null) return
      e.preventDefault()
      e.stopPropagation()
      const chip = row.el.querySelector(`.file-chip[data-file-path="${CSS.escape(file.path)}"]`)
      setLooking({ ...file, hostId, foldKey: row.collapseKey ?? row.key, from: chip === null ? undefined : centreOf(chip) })
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [looking, rows])

  if (looking === null) return null
  return (
    <AttachmentLightbox
      path={looking.path}
      label={looking.label}
      hostId={looking.hostId}
      from={looking.from}
      onClipped={() => {
        ensureExpanded(looking.foldKey)
      }}
      spaceCloses
      onClose={() => {
        setLooking(null)
      }}
    />
  )
}
