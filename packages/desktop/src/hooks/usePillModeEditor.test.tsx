// Enter on a row that is only a link, dressed as a pill from what its editor shows (backlog #2465). Its list may still
// hold the text from before the link, so the key reads the editor.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { useRef } from 'react'
import { setEditorContent } from '../lib/editor-dom.js'
import { usePillModeEditor } from './usePillModeEditor.js'

afterEach(cleanup)

const LINK = '[[id:me000000-0000-4000-a000-000000000002][Kiln schedule]]'

/** The row's editor showing the link, its list still holding `held`. */
function open(held: string) {
  const onEnter = vi.fn()
  const Row = () => {
    const divRef = useRef<HTMLDivElement>(null)
    const { handlePillKeyDown } = usePillModeEditor({
      divRef,
      isPill: false,
      isVirtualPill: true,
      blockContent: held,
      warningCount: 1,
      onDetach: vi.fn(),
      onEnter,
      delegateKeyDown: vi.fn(),
    })
    return <div ref={divRef} data-testid="row" contentEditable onKeyDown={handlePillKeyDown} />
  }
  const row = render(<Row />).getByTestId('row')
  setEditorContent(row, LINK)
  const press = (side: 'left' | 'right') => {
    const link = row.querySelector('.inline-link')
    if (link === null) throw new Error('the row shows no link')
    const range = document.createRange()
    if (side === 'left') range.setStartBefore(link)
    else range.setStartAfter(link)
    range.collapse(true)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.keyDown(row, { key: 'Enter' })
  }
  return { press, onEnter }
}

describe('Enter on a row that is only a link', () => {
  it.each(['', 'what it said before', LINK])('keeps the link the editor shows while its list holds “%s”', (held) => {
    const { press, onEnter } = open(held)
    press('right')
    expect(onEnter).toHaveBeenLastCalledWith(LINK, '')
    press('left')
    expect(onEnter).toHaveBeenLastCalledWith('', LINK)
  })
})
