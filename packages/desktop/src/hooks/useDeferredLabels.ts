import { useCallback, useRef, type RefObject } from 'react'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { attachRelabel } from '../services/history/index.js'
import { rawLocalDataService } from '../services/local-data-service.js'

/**
 * A rename's labels, which the typing saves defer until the edit ends
 * (docs/plans/other-names.md), for the row editor and the hoisted title. A
 * typing save sets `labelsDeferred`; `settleLabels`, at the edit's end, sends
 * them once, after the last save, which the main process takes first. What
 * they changed joins the step that wrote the name, for undo to put back
 * (docs/plans/clones-pills-links.md).
 */
export function useDeferredLabels(blockId: string, ref: RefObject<HTMLDivElement | null>) {
  const labelsDeferred = useRef(false)
  const settleLabels = useCallback(() => {
    if (!labelsDeferred.current) return
    labelsDeferred.current = false
    const el = ref.current
    const content = el ? serializeEditorDOM(el) : null
    void rawLocalDataService
      .settleLabels(blockId)
      .then((receipt) => {
        const named = receipt?.content ?? content
        if (named !== null) attachRelabel(blockId, named, receipt)
      })
      .catch((e: unknown) => {
        console.error('[labels] settling labels failed', e)
      })
  }, [blockId, ref])
  return { labelsDeferred, settleLabels }
}
