// The editors that hear a block's text from the index when a write changes it
// (docs/plans/open-editors-take-their-text.md): this window's, another
// window's, the main process's own, a reload's, another device's. Moved out
// of `local-data-service.ts`, which calls it, as it is.

import { present } from '@aleph/shared'
import { editorTextOf } from './built-row.js'
import { serializeEditorDOM } from './editor-dom.js'
import * as ipc from './ipc.js'
import { OUTSIDE_TEXT_EVENT, type OutsideSource, type OutsideText } from './outside-text.js'

/** Every editor of a block's text: a row's, a value's, a page's title. A clone at rest is a pill React draws. */
const BLOCK_EDITORS = '.block-editor-input[data-block-id]:not([data-pill-widget]), .hoist-title[data-block-id]'

/**
 * A row's editor owns its text once painted. When a write changes its block
 * (this window's, another window's, the main process's own, a reload,
 * another device's), each editor showing it hears the block's text from the
 * index, with what it showed when the read went, and its hook decides
 * (`useOutsideText`). No input event goes out, so nothing is written back.
 */
export async function showTextInEditors(changed: ReadonlySet<string>, every: boolean, source: OutsideSource): Promise<void> {
  const editors = [...document.querySelectorAll<HTMLElement>(BLOCK_EDITORS)].filter((el) => every || changed.has(present(el.dataset['blockId'])))
  if (editors.length === 0) return
  const seen = new Map(editors.map((el) => [el, serializeEditorDOM(el)] as const))
  const ids = [...new Set(editors.map((el) => present(el.dataset['blockId'])))]
  const blocks = await Promise.all(ids.map((id) => ipc.getBlock(id).catch(() => /* why: a block that can't be read keeps what the editor shows. */ null)))
  // A built row's editor holds its typed text (backlog #31).
  const texts = new Map(blocks.flatMap((b) => (b === null ? [] : [[b.id, editorTextOf(b)] as const])))
  for (const el of editors) {
    const text = texts.get(present(el.dataset['blockId']))
    if (text === undefined || !el.isConnected) continue
    el.dispatchEvent(new CustomEvent<OutsideText>(OUTSIDE_TEXT_EVENT, { detail: { text, source, seen: present(seen.get(el)) } }))
  }
}
