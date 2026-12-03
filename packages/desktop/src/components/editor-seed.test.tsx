import { describe, it, expect } from 'vitest'
import { useRef } from 'react'
import { act, render } from '@testing-library/react'
import { usePillModeEditor } from '../hooks/usePillModeEditor.js'

// A row editor's seed for `dangerouslySetInnerHTML`, as usePillModeEditor gives it to OutlineItem and
// PropertyValueOutlineItem. The seed is kept while the editor lives: a seed made anew at a parent's render would make
// React apply it again, which wipes what was typed and puts the caret at the start. And it is taken again each time
// the editor comes back from a resting pill, since the text may have changed while the row was a pill: a seed taken
// once, at the row's first mount, brought a row untagged after a pill back blank. Before 2026-12-03 these cases ran
// two editors written here, copies of a pattern the hook no longer keeps (RA2, docs/test-audit.md).

/** A row as OutlineItem draws it: the editor, or the resting pill a PillWidget draws in its place. */
function Row({ content, pill = false }: { content: string; pill?: boolean }) {
  const divRef = useRef<HTMLDivElement>(null)
  const { pillModeActive, initialEditorHtml } = usePillModeEditor({
    divRef,
    isPill: pill,
    blockContent: content,
    warningCount: pill ? 2 : 1,
    onDetach: () => {},
    delegateKeyDown: () => {},
  })
  if (pillModeActive) return <span data-testid="pill">{content}</span>
  return <div ref={divRef} data-testid="editor" contentEditable suppressContentEditableWarning dangerouslySetInnerHTML={initialEditorHtml} />
}

describe('a row editor’s seed', () => {
  it('keeps what was typed through a parent’s render with the saved text', () => {
    const { rerender, getByTestId } = render(<Row content="hello" />)
    const editor = getByTestId('editor')
    // Typing, as the browser adds to a contentEditable.
    act(() => {
      editor.appendChild(document.createTextNode(' typed'))
    })
    expect(editor.textContent).toBe('hello typed')
    // The save round-trips the text back, and a parent renders the row with it, or with text another change gave.
    rerender(<Row content="hello typed" />)
    expect(getByTestId('editor')).toBe(editor)
    expect(editor.textContent).toBe('hello typed')
    rerender(<Row content="something else" />)
    expect(editor.textContent).toBe('hello typed')
  })

  it('takes the text again when the editor comes back from a resting pill', () => {
    const { rerender, getByTestId, queryByTestId } = render(<Row content="a row" />)
    expect(getByTestId('editor').textContent).toBe('a row')
    // A clone: the pill rests in the editor's place, and the text changes while it does.
    rerender(<Row content="a row" pill />)
    expect(queryByTestId('editor')).toBeNull()
    rerender(<Row content="a row, renamed while a pill" pill />)
    // Down to one rendering: the editor comes back with the text as it is now.
    rerender(<Row content="a row, renamed while a pill" />)
    expect(getByTestId('editor').textContent).toBe('a row, renamed while a pill')
  })

  it('paints the text at the first mount, with no fill after it', () => {
    const { getByTestId } = render(<Row content="paints in first frame" />)
    expect(getByTestId('editor').textContent).toBe('paints in first frame')
  })
})
