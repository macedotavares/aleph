import { useEffect, useRef } from 'react'
import { breakTextEdit, restartTextEdit } from '../services/history/index.js'
import { rawLocalDataService } from '../services/local-data-service.js'
import { getCursorOffset, serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { parseSoleFileLink } from '../lib/render-links.js'
import { updateFileNodes } from '../lib/file-nodes.js'
import { OUTSIDE_TEXT_EVENT, outsideTextAction, type OutsideText } from '../lib/outside-text.js'

const identity = (content: string): string => content

/**
 * An editor of a block's text (a row's, a value's, a page's title) takes the
 * block's text when a write changes it from anywhere but its own typing:
 * `showTextInEditors` (local-data-service.ts) reads the text once the writes
 * pause and sends it here, and `outsideTextAction` decides
 * (docs/plans/open-editors-take-their-text.md). An editor being typed in
 * keeps its typing; another device's text then goes beside the row as a
 * copy. A focused editor that takes the text keeps its caret at its offset.
 *
 * `shown` is how the editor draws a block's text (a tag's display name);
 * `kept`, how the index keeps what the editor shows, where that differs (a
 * formula's stored text); `busy` names what holds text the index doesn't
 * have yet; `stored` takes what each of the editor's own saves stored.
 */
export function useOutsideText({ blockId, ref, shown, kept, busy, onTaken }: {
  blockId: string
  ref: React.RefObject<HTMLElement | null>
  shown?: ((content: string) => string) | undefined
  kept?: ((shown: string) => string) | undefined
  busy: () => boolean
  onTaken?: ((text: string) => void) | undefined
}): { stored: (content: string) => void } {
  const latest = useRef({ blockId, shown, kept, busy, onTaken })
  latest.current = { blockId, shown, kept, busy, onTaken }
  const lastStored = useRef<string | null>(null)
  const composing = useRef(false)
  const attached = useRef<HTMLElement | null>(null)

  const handlers = useRef<{ start: () => void; end: () => void; outside: (e: Event) => void } | null>(null)
  if (handlers.current === null) {
    handlers.current = {
      start: () => { composing.current = true },
      end: () => { composing.current = false },
      outside: (e: Event) => {
        const el = attached.current
        if (el === null) return
        const { blockId: id, shown: draw, kept: keep, busy: isBusy, onTaken: taken } = latest.current
        const { text, source, seen } = (e as CustomEvent<OutsideText>).detail
        const next = (draw ?? identity)(text)
        const dom = serializeEditorDOM(el)
        const action = outsideTextAction({
          dom, seen, text: next, lastStored: lastStored.current,
          busy: composing.current || isBusy(), source, ...(keep !== undefined ? { kept: { dom: keep(dom), text } } : {}),
        })
        if (action === 'agree') {
          lastStored.current = next
          return
        }
        if (action === 'keep-copy') {
          void rawLocalDataService.keepDeviceText(id, text).catch((e: unknown) => { console.error('[outside text] keeping the text of the device failed', e) })
          return
        }
        if (action === 'skip') return
        const focused = document.activeElement === el
        const offset = focused ? getCursorOffset(el) : 0
        updateFileNodes([{ id, file: parseSoleFileLink(text) }])
        setEditorContent(el, next)
        if (focused) {
          setCursorAt(el, Math.min(offset, el.textContent.length))
          breakTextEdit(id)
          restartTextEdit(id, next)
        }
        lastStored.current = next
        taken?.(next)
      },
    }
  }

  // Pill mode swaps the editable in and out: follow whatever element the ref
  // holds after each render.
  useEffect(() => {
    const el = ref.current
    if (el === attached.current) return
    const h = handlers.current
    if (h === null) return
    const old = attached.current
    if (old !== null) {
      old.removeEventListener('compositionstart', h.start)
      old.removeEventListener('compositionend', h.end)
      old.removeEventListener(OUTSIDE_TEXT_EVENT, h.outside)
    }
    attached.current = el
    composing.current = false
    if (el !== null) {
      el.addEventListener('compositionstart', h.start)
      el.addEventListener('compositionend', h.end)
      el.addEventListener(OUTSIDE_TEXT_EVENT, h.outside)
    }
  })
  useEffect(() => () => {
    const el = attached.current
    const h = handlers.current
    if (el === null || h === null) return
    el.removeEventListener('compositionstart', h.start)
    el.removeEventListener('compositionend', h.end)
    el.removeEventListener(OUTSIDE_TEXT_EVENT, h.outside)
    attached.current = null
  }, [])

  const stored = useRef((content: string) => { lastStored.current = (latest.current.shown ?? identity)(content) })
  return { stored: stored.current }
}
