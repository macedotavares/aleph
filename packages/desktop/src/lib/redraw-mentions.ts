import { getCursorOffset, serializeEditorDOM, setCursorAt, setEditorContent } from './editor-dom.js'

/**
 * Every editor on screen that holds a mention of one of `ids` draws it again,
 * the way the registries now say (a file node's mention is a chip while the
 * node holds one file link, a pill once it holds none). A chip does not keep
 * the label its text stored, so an editor at rest draws from `stored`, the
 * block's text from the index; one being typed in draws from its own text and
 * keeps its caret. Nothing is written.
 */
export async function redrawMentionsOf(ids: ReadonlySet<string>, stored: (blockId: string) => Promise<string | null>): Promise<void> {
  if (ids.size === 0) return
  const editors = [...document.querySelectorAll<HTMLElement>('.block-editor-input[data-block-id]:not([data-pill-widget]), .hoist-title[data-block-id]')].filter(
    (el) => [...el.querySelectorAll<HTMLElement>('[data-link-id]')].some((m) => ids.has(m.dataset['linkId'] ?? '')),
  )
  for (const el of editors) {
    const focused = document.activeElement === el
    const text = focused
      ? null
      : await stored(el.dataset['blockId'] ?? '').catch(() => /* why: a block that can't be read is drawn from the editor's own text. */ null)
    if (!el.isConnected) continue
    const offset = focused ? getCursorOffset(el) : 0
    setEditorContent(el, text ?? serializeEditorDOM(el))
    if (focused) setCursorAt(el, Math.min(offset, el.textContent.length))
  }
}
