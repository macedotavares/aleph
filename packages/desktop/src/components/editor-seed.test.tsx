import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { act, render } from '@testing-library/react'
import { renderEditorHtml } from '../lib/editor-dom.js'

// Reproduces the seed-once pattern used by OutlineItem and
// PropertyValueOutlineItem for `dangerouslySetInnerHTML`. The test
// guards against the cursor-jump regression: re-applying the seed on
// every render wipes the live DOM mid-edit and resets the caret to the
// start. The fix is to capture the seed object once via useState's
// initializer so React's reconciliation sees the same prop reference
// across renders.

interface SeededEditorProps {
  initialContent: string
  // Simulates the parent passing a (possibly stale, possibly fresh)
  // content string after an autosave bump. The seed must NOT be
  // recomputed from this — it's only here to mimic what the prop on
  // OutlineItem looks like across renders.
  refreshedContent: string
}

function SeededEditor({ initialContent }: SeededEditorProps) {
  const [seed] = useState(() => ({ __html: renderEditorHtml(initialContent) }))
  return (
    <div
      data-testid="editor"
      contentEditable
      suppressContentEditableWarning
      dangerouslySetInnerHTML={seed}
    />
  )
}

// Negative-control component: the buggy pattern that caused the cursor
// jump. Recomputes the seed prop object on every render. Kept here to
// document the contrast and to make the regression test fail loudly
// if a refactor ever switches to this shape.
function ReseedingEditor({ initialContent, refreshedContent }: SeededEditorProps) {
  // Use one or the other depending on whether parent has "refreshed".
  const content = refreshedContent ?? initialContent
  return (
    <div
      data-testid="editor"
      contentEditable
      suppressContentEditableWarning
      dangerouslySetInnerHTML={{ __html: renderEditorHtml(content) }}
    />
  )
}

describe('editor seed (dangerouslySetInnerHTML stability)', () => {
  it('keeps the live DOM after a parent re-render with refreshed content', () => {
    const { rerender, getByTestId } = render(
      <SeededEditor initialContent="hello" refreshedContent="hello" />,
    )
    const editor = getByTestId('editor')
    // Simulate the user typing — append a text node directly, the way
    // the browser does for a contentEditable.
    act(() => {
      editor.appendChild(document.createTextNode(' typed'))
    })
    expect(editor.textContent).toBe('hello typed')

    // Parent re-renders with the refreshed content (matches what
    // autosave round-tripped back). Without seed-once, React would
    // re-apply dangerouslySetInnerHTML and wipe the appended text.
    rerender(<SeededEditor initialContent="hello" refreshedContent="hello" />)
    expect(editor.textContent).toBe('hello typed')

    // Even when the refreshedContent prop differs, the seed must remain
    // anchored to the initial mount.
    rerender(<SeededEditor initialContent="hello" refreshedContent="hello typed" />)
    expect(editor.textContent).toBe('hello typed')
  })

  it('demonstrates the buggy reseeding pattern wipes typed content (negative control)', () => {
    const { rerender, getByTestId } = render(
      <ReseedingEditor initialContent="hello" refreshedContent="hello" />,
    )
    const editor = getByTestId('editor')
    act(() => {
      editor.appendChild(document.createTextNode(' typed'))
    })
    expect(editor.textContent).toBe('hello typed')

    // Refreshed content drops the user's edit — different string =>
    // React re-applies dangerouslySetInnerHTML => DOM is wiped.
    rerender(<ReseedingEditor initialContent="hello" refreshedContent="hello typed" />)
    // The buggy version should wipe back to 'hello typed' from the
    // refreshed prop — but importantly it would also wipe a *partial*
    // edit. Demonstrate the wipe on a divergent prop:
    rerender(<ReseedingEditor initialContent="hello" refreshedContent="something else" />)
    expect(editor.textContent).toBe('something else')
  })

  it('initial mount paints the seeded content immediately (no post-mount fill)', () => {
    const { getByTestId } = render(
      <SeededEditor initialContent="paints in first frame" refreshedContent="" />,
    )
    expect(getByTestId('editor').textContent).toBe('paints in first frame')
  })

  it('seed renders pills with stable structure', () => {
    const { getByTestId } = render(
      <SeededEditor
        initialContent="see [[id:abc][My Block]] for context"
        refreshedContent=""
      />,
    )
    const editor = getByTestId('editor')
    const pill = editor.querySelector('span.inline-link') as HTMLElement
    expect(pill).not.toBeNull()
    expect(pill.dataset.linkId).toBe('abc')
    expect(pill.textContent).toBe('My Block')
    expect(pill.getAttribute('contenteditable')).toBe('false')
  })
})
