// Renaming an attachment from its chip (A2): double-click, or the row
// menu's "Rename file…". The chip's own label becomes editable in place —
// no popup, the chip is the editor — with the stem selected, Enter or blur
// committing and Escape restoring. The commit renames the file on disk
// (`renameAsset`, which keeps the extension and suffixes collisions), and
// the main process moves every link to it, in this row and any other, as
// one undo step (docs/plans/clones-pills-links.md); the open editors show
// the new text. The caller migrates any per-path UI state.

import { localDataService } from '../services/local-data-service.js'
import { assetUrl } from './render-links.js'

export interface ChipRenameResult {
  from: string
  to: string
  fileName: string
}

export function beginChipRename(
  chip: HTMLElement,
  onDone: (renamed: ChipRenameResult | null) => void,
): void {
  const label = chip.querySelector<HTMLElement>('.file-chip-label')
  const from = chip.dataset['filePath']
  if (!label || !from || chip.dataset['renaming'] === 'true') return
  const original = label.textContent ?? ''
  chip.dataset['renaming'] = 'true'
  label.contentEditable = 'plaintext-only'

  let settled = false
  const cleanup = () => {
    label.removeEventListener('keydown', onKeyDown)
    label.removeEventListener('blur', onBlur)
    label.removeEventListener('input', keepInput)
    label.contentEditable = 'false'
    delete chip.dataset['renaming']
  }
  const restore = () => {
    label.textContent = original
    onDone(null)
  }

  const commit = () => {
    if (settled) return
    settled = true
    cleanup()
    const typed = (label.textContent ?? '').trim()
    if (typed === '' || typed === original) {
      restore()
      return
    }
    void (async () => {
      try {
        const saved = await localDataService.renameAsset(from, typed)
        chip.dataset['filePath'] = saved.relPath
        label.textContent = saved.fileName
        const thumb = chip.querySelector<HTMLImageElement>('.file-chip-thumb')
        if (thumb) thumb.src = assetUrl(saved.relPath)
        onDone({ from, to: saved.relPath, fileName: saved.fileName })
      } catch {
        // why: a rename that fails puts the old name back.
        restore()
      }
    })()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    // The row's editor must see none of this: its Enter splits the row,
    // its Escape leaves it.
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      settled = true
      cleanup()
      restore()
    }
  }
  const onBlur = () => { commit() }
  // The name being typed is no edit of the row: the rename is the step.
  const keepInput = (e: Event) => { e.stopPropagation() }

  label.addEventListener('keydown', onKeyDown)
  label.addEventListener('blur', onBlur)
  label.addEventListener('input', keepInput)
  label.focus()

  // Select the stem, so typing replaces the name and keeps the extension.
  const text = label.firstChild
  if (text?.nodeType === Node.TEXT_NODE) {
    const dot = original.lastIndexOf('.')
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, dot > 0 ? dot : original.length)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
}
