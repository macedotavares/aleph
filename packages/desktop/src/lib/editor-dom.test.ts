import { describe, it, expect } from 'vitest'
import { renderEditorHtml, setEditorContent, serializeEditorDOM } from './editor-dom.js'

const ZWSP = '​'

// Build a contentEditable-shaped div the way useBlockEditor does at runtime.
function makeEditor(): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  return el
}

// Apply the dangerouslySetInnerHTML-equivalent seed (renderEditorHtml) and
// return the populated div.
function seed(content: string): HTMLDivElement {
  const el = makeEditor()
  el.innerHTML = renderEditorHtml(content)
  return el
}

// Apply the imperative path (setEditorContent) and return the populated div.
function imperative(content: string): HTMLDivElement {
  const el = makeEditor()
  setEditorContent(el, content)
  return el
}

describe('renderEditorHtml', () => {
  it('returns empty string for empty content', () => {
    expect(renderEditorHtml('')).toBe('')
  })

  it('emits plaintext as-is', () => {
    expect(renderEditorHtml('hello world')).toBe('hello world')
  })

  it('escapes HTML-significant characters in plaintext', () => {
    expect(renderEditorHtml('1 < 2 & 3 > 0')).toBe('1 &lt; 2 &amp; 3 &gt; 0')
  })

  it('emits a pill span for an inline link', () => {
    const html = renderEditorHtml('[[id:abc-123][My Block]]')
    expect(html).toBe(
      `<span class="inline-link" data-link-id="abc-123" contenteditable="false">My Block</span>${ZWSP}`,
    )
  })

  it('appends ZWSP only when the last child is a pill', () => {
    expect(renderEditorHtml('foo[[id:x][bar]]').endsWith(ZWSP)).toBe(true)
    expect(renderEditorHtml('[[id:x][bar]] tail').endsWith(ZWSP)).toBe(false)
    expect(renderEditorHtml('plain').endsWith(ZWSP)).toBe(false)
  })

  it('escapes pill labels and ids', () => {
    const html = renderEditorHtml('[[id:a"b][<script>]]')
    expect(html).toContain('data-link-id="a&quot;b"')
    expect(html).toContain('>&lt;script&gt;<')
  })

  it('round-trips through serializeEditorDOM (seed path)', () => {
    const cases = [
      '',
      'plain',
      'left [[id:abc][label]] right',
      '[[id:abc][label]]',
      '[[id:a][x]][[id:b][y]]',
      '1 < 2 & "quoted"',
    ]
    for (const c of cases) {
      const el = seed(c)
      expect(serializeEditorDOM(el)).toBe(c)
    }
  })

  it('produces the same DOM as setEditorContent for representative inputs', () => {
    const cases = [
      'plain text',
      'left [[id:abc][label]] right',
      '[[id:abc-123][trailing pill]]',
      'pre [[id:a][A]][[id:b][B]] post',
    ]
    for (const c of cases) {
      const a = seed(c)
      const b = imperative(c)
      // Compare via the canonical serialization — the DOMs should round-trip
      // to the same string. Direct innerHTML compare is brittle (attribute
      // ordering, ZWSP placement), but the canonical form is stable.
      expect(serializeEditorDOM(a)).toBe(serializeEditorDOM(b))
      // And the visible text the user reads should match too.
      expect(a.textContent?.replace(/​/g, '')).toBe(
        b.textContent?.replace(/​/g, ''),
      )
    }
  })
})

describe('serializeEditorDOM', () => {
  it('strips ZWSP from text', () => {
    const el = makeEditor()
    el.appendChild(document.createTextNode(`hello${ZWSP}`))
    expect(serializeEditorDOM(el)).toBe('hello')
  })

  it('emits a canonical link for a pill with id and label', () => {
    const el = makeEditor()
    const pill = document.createElement('span')
    pill.className = 'inline-link'
    pill.dataset.linkId = 'xyz'
    pill.textContent = 'Label'
    el.appendChild(pill)
    expect(serializeEditorDOM(el)).toBe('[[id:xyz][Label]]')
  })

  it('recurses into unknown wrappers (e.g. <br> the browser inserted)', () => {
    const el = makeEditor()
    el.appendChild(document.createTextNode('a'))
    const wrapper = document.createElement('div')
    wrapper.appendChild(document.createTextNode('b'))
    el.appendChild(wrapper)
    expect(serializeEditorDOM(el)).toBe('ab')
  })
})
