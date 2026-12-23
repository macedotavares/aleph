import { useEffect, useRef } from 'react'
import { fromSharedText, sharedOffset, toSharedText, visibleOffset, ZWSP } from '@aleph/shared'
import { breakTextEdit, restartTextEdit } from '../services/history/index.js'
import { windowReplica, type SharedAnchor, type SharedBinder, type SharedReplica, type SharedRow } from '../services/shared-replica.js'
import { selectionOffsets, selectOffsets, serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'

/**
 * A row's editor bound to the window's copy of the shared node (the
 * multiplayer spike, docs/plans/multiplayer-spike.md, D6 to D9). Where the
 * row is shared, what is typed goes into the copy as it lands, and text from
 * elsewhere is drawn in place in the same frame, the caret and a selection
 * kept beside the characters they were beside. A composition (an accent, an
 * input method) holds the window's changes from elsewhere until it ends, and
 * so does a menu that remembers a place in the row (`menuOpen`). A row that
 * gains anything the shared text can't hold (bold, code) stops being shared
 * here.
 *
 * `bound()` is true while the editor's text is the copy's: a write of the
 * row's text from the index is then no news to it (`useOutsideText`'s busy).
 * `replica` is the window's copy; tests give their own.
 */
export function useSharedText(
  ref: React.RefObject<HTMLElement | null>,
  blockId: string,
  menuOpen: () => boolean,
  replica: SharedReplica = windowReplica(),
): { bound: () => boolean } {
  const menu = useRef(menuOpen)
  menu.current = menuOpen
  const binding = useRef<EditorBinding | null>(null)

  // The editable can be swapped (pill mode): follow whatever the ref holds after each render.
  useEffect(() => {
    const el = ref.current
    const now = binding.current
    if (now !== null && now.el === el && now.blockId === blockId && now.replica === replica) return
    now?.stop()
    binding.current = el === null ? null : new EditorBinding(el, blockId, replica, () => menu.current())
  })
  useEffect(
    () => () => {
      binding.current?.stop()
      binding.current = null
    },
    [],
  )

  const bound = useRef(() => binding.current?.bound() ?? false)
  return { bound: bound.current }
}

/** One editor element bound to one shared row, from its attach to its stop. */
class EditorBinding implements SharedBinder {
  private row: SharedRow | null = null
  private unbind: (() => void) | null = null
  private stopWaiting: (() => void) | null = null
  private readonly observer: MutationObserver
  private composing = false
  private letGo: (() => void) | null = null
  private endTimer: ReturnType<typeof setTimeout> | null = null
  private anchor: SharedAnchor | null = null
  private stopped = false

  constructor(
    readonly el: HTMLElement,
    readonly blockId: string,
    readonly replica: SharedReplica,
    private readonly menuOpen: () => boolean,
  ) {
    this.observer = new MutationObserver(() => {
      if (!this.composing) this.write()
    })
    el.addEventListener('compositionstart', this.onCompositionStart)
    el.addEventListener('compositionend', this.onCompositionEnd)
    this.attach()
    if (this.row === null && !this.stopped) {
      this.stopWaiting = replica.whenOpen(() => {
        this.stopWaiting = null
        this.attach()
      })
    }
  }

  bound(): boolean {
    return this.row !== null && this.replica.isShared(this.blockId)
  }

  flush(): void {
    if (this.observer.takeRecords().length > 0 && !this.composing) this.write()
  }

  beforeRemote(): void {
    this.forgetAnchor()
    const row = this.row
    if (row === null || !this.focused()) return
    const selection = selectionOffsets(this.el)
    if (selection === null) return
    const now = row.read()
    const [start, end] = selection.map((at) => sharedOffset(now, visibleOf(this.el, at)))
    this.anchor = row.anchor(start ?? 0, end ?? 0)
  }

  afterRemote(changed: boolean): void {
    const anchor = this.anchor
    this.anchor = null
    const row = this.row
    if (row === null) return
    const where = anchor === null ? null : row.resolve(anchor)
    if (!changed) return
    const shared = row.read()
    const content = fromSharedText(shared)
    if (content === serializeEditorDOM(this.el)) return
    const focused = this.focused()
    setEditorContent(this.el, content)
    this.observer.takeRecords()
    if (where !== null) selectOffsets(this.el, domOf(this.el, visibleOffset(shared, where[0])), domOf(this.el, visibleOffset(shared, where[1])))
    if (focused) {
      // One undo step never spans text from elsewhere.
      breakTextEdit(this.blockId)
      restartTextEdit(this.blockId, content)
    }
  }

  holding(): boolean {
    return this.menuOpen()
  }

  stop(): void {
    this.stopped = true
    this.stopWaiting?.()
    this.stopWaiting = null
    this.el.removeEventListener('compositionstart', this.onCompositionStart)
    this.el.removeEventListener('compositionend', this.onCompositionEnd)
    if (this.endTimer !== null) clearTimeout(this.endTimer)
    this.endTimer = null
    this.detach()
  }

  /** Bind to the row once the copy holds it: its text drawn here where the editor's differs. */
  private attach(): void {
    if (this.stopped || this.row !== null || this.composing) return
    const row = this.replica.row(this.blockId)
    if (row === null) return
    if (toSharedText(serializeEditorDOM(this.el)) === null) {
      this.replica.release(this.blockId)
      return
    }
    this.row = row
    const content = fromSharedText(row.read())
    if (content !== serializeEditorDOM(this.el)) {
      const selection = this.focused() ? selectionOffsets(this.el) : null
      setEditorContent(this.el, content)
      if (selection !== null) selectOffsets(this.el, Math.min(selection[0], this.el.textContent.length), Math.min(selection[1], this.el.textContent.length))
    }
    this.observer.observe(this.el, { childList: true, characterData: true, subtree: true })
    this.unbind = row.bind(this)
    // A mark a test can wait on: the editor's text is the copy's from here on.
    this.el.dataset['shared'] = 'bound'
  }

  private detach(): void {
    delete this.el.dataset['shared']
    this.observer.disconnect()
    this.unbind?.()
    this.unbind = null
    this.forgetAnchor()
    this.row = null
    this.letGo?.()
    this.letGo = null
  }

  /** What the editor holds, into the copy; a row the copy can't hold any more is let go. */
  private write(): void {
    const row = this.row
    if (row === null) return
    const next = toSharedText(serializeEditorDOM(this.el))
    if (next === null) {
      this.detach()
      this.replica.release(this.blockId)
      return
    }
    const selection = selectionOffsets(this.el)
    const caret = selection !== null && selection[0] === selection[1] ? sharedOffset(next, visibleOf(this.el, selection[1])) : null
    row.write(next, caret)
  }

  private focused(): boolean {
    const active = document.activeElement
    return active !== null && (active === this.el || this.el.contains(active))
  }

  private forgetAnchor(): void {
    if (this.anchor !== null) this.row?.resolve(this.anchor)
    this.anchor = null
  }

  private readonly onCompositionStart = (): void => {
    this.composing = true
    if (this.endTimer !== null) clearTimeout(this.endTimer)
    this.endTimer = null
    if (this.row !== null) this.letGo ??= this.replica.holdRemote()
  }

  // The input method's last input can land after `compositionend`: the composed text is read a turn later.
  private readonly onCompositionEnd = (): void => {
    if (this.endTimer !== null) clearTimeout(this.endTimer)
    this.endTimer = setTimeout(() => {
      this.endTimer = null
      this.composing = false
      this.observer.takeRecords()
      if (this.row === null) this.attach()
      else this.write()
      const letGo = this.letGo
      this.letGo = null
      letGo?.()
    }, 0)
  }
}

/** An offset in the editor's text, as `selectionOffsets` counts it, without the zero-width spaces a pill's neighbour holds. */
function visibleOf(el: HTMLElement, at: number): number {
  const text = el.textContent
  let shown = 0
  for (let i = 0; i < at && i < text.length; i++) if (text.charAt(i) !== ZWSP) shown++
  return shown
}

/** The editor's text offset of the visible offset `shown`, before any zero-width space there. */
function domOf(el: HTMLElement, shown: number): number {
  const text = el.textContent
  let seen = 0
  for (let i = 0; i < text.length; i++) {
    if (seen === shown) return i
    if (text.charAt(i) !== ZWSP) seen++
  }
  return text.length
}
