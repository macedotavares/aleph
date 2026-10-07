// Focus a row's editor and select its text once the row has mounted: the row
// Keep just made (TR3, docs/plans/trails.md), named by typing over it. Not
// tied to the component that asks, which may leave first (a walk kept on its
// day leaves the Walks section as the trail arrives in the day's outline).

const FRAMES = 30

/**
 * `within`: where to look, read each frame. `skip`: a selector whose rows
 * don't count, another rendering of the same block.
 */
export function selectRowText(blockId: string, within: () => ParentNode | null, skip?: string): void {
  let frames = 0
  const attempt = () => {
    const root = within()
    const editor = root === null
      ? undefined
      : [...root.querySelectorAll<HTMLElement>(
          `.outline-item-row[data-row-block-id="${CSS.escape(blockId)}"] [contenteditable="true"]`,
        )].find(el => skip === undefined || el.closest(skip) === null)
    if (editor === undefined) {
      if (++frames < FRAMES) requestAnimationFrame(attempt)
      return
    }
    editor.focus()
    const range = document.createRange()
    range.selectNodeContents(editor)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
  requestAnimationFrame(attempt)
}
