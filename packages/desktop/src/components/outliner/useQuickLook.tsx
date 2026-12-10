import { useEffect, useRef, useState } from 'react'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { useSelectionContext } from '../../contexts/SelectionContext.js'
import { isQuickLookSpace, quickLookFile } from '../../lib/quick-look.js'
import { AttachmentLightbox } from '../AttachmentLightbox.js'

interface Looking {
  path: string
  label: string
  hostId: string
  /** The key the row's children fold under: a passage clipped from a PDF shows there. */
  foldKey: string
}

/**
 * Quick Look (#146): Space on the one selected row, when its text holds an
 * image or a PDF, opens the first of them large, the lightbox or the PDF
 * viewer a click on its figure opens, and Space again closes it. Anything
 * else and Space does what it did. The selection stays, so Space opens it
 * once more.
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
      setLooking({ ...file, hostId, foldKey: row.collapseKey ?? row.key })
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
