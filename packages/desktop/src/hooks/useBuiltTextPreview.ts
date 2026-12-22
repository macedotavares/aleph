// What a tag's text formula row builds, shown after it while it is edited
// (backlog #1748, `built_text_preview`): asked as the caret arrives, and again
// once the typing pauses for `LINKS_PAUSE_MS`, from the text the row holds
// then. The last answer stays until the next one comes.

import { useEffect, useRef, useState } from 'react'
import type { BuiltTextPreview } from '@aleph/shared'
import { LINKS_PAUSE_MS } from '../lib/formula-link-values.js'
import { builtTextPreview } from '../lib/tag-text-ipc.js'

/** The preview of the tag's text formula row `row` from its text `content`, while `row` is set; undefined until the first answer. */
export function useBuiltTextPreview(row: string | null, content: string): BuiltTextPreview | null | undefined {
  const [shown, setShown] = useState<{ readonly row: string; readonly preview: BuiltTextPreview | null } | null>(null)
  const asked = useRef<string | null>(null)
  useEffect(() => {
    if (row === null) {
      asked.current = null
      return
    }
    let live = true
    const ask = () => {
      void builtTextPreview(row, content).then(
        (preview) => {
          if (live) setShown({ row, preview })
        },
        () => {
          // why: the row keeps the preview it shows until the next pause asks again.
        },
      )
    }
    // The caret arriving asks at once; a change of text waits for the pause.
    const first = asked.current !== row
    asked.current = row
    if (first) {
      ask()
      return () => {
        live = false
      }
    }
    const timer = setTimeout(ask, LINKS_PAUSE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [row, content])
  return row === null || shown?.row !== row ? undefined : shown.preview
}
