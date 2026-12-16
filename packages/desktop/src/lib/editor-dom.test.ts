import { describe, it, expect } from 'vitest'
import { contentToVisibleText, renderLinksHTML } from './render-links.js'
import { insertContentAtCursor, appendFileChip, removeFileChipFromEditor, deleteTagQuery, renderEditorHtml, setEditorContent, serializeEditorDOM, splitAtCursor, syncAutoLinks, getCursorOffset, setCursorAt } from './editor-dom.js'
import { formatOrgLink, present } from '@aleph/shared'
import { setFileNodes } from './file-nodes.js'
import { redrawMentionsOf } from './redraw-mentions.js'

const ZWSP = '\u200b'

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
      `<span class="inline-link" contenteditable="false" data-link-id="abc-123">My Block</span>${ZWSP}`,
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
      expect(a.textContent.replace(/\u200b/g, '')).toBe(
        b.textContent.replace(/\u200b/g, ''),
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

describe('deleteTagQuery', () => {
  // `#query` runs from the `#` to the caret, which is where the tag popup
  // was when the tag was picked.
  function strip(text: string, query: string): { text: string; caret: number } {
    const el = imperative(text)
    const from = text.indexOf(`#${query}`)
    const caret = deleteTagQuery(el, from, from + query.length + 1)
    return { text: serializeEditorDOM(el), caret }
  }

  it('takes the space before a tag typed at the end', () => {
    expect(strip('Ana Costa #pessoa', 'pessoa')).toEqual({ text: 'Ana Costa', caret: 9 })
  })

  it('takes a non-breaking space too, which is what a trailing space types as', () => {
    expect(strip('Ana Costa\u00a0#pessoa', 'pessoa').text).toBe('Ana Costa')
  })

  it('leaves one space between words when the tag sat between them', () => {
    expect(strip('a #t b', 't')).toEqual({ text: 'a b', caret: 1 })
  })

  it('takes a doubled space before a tag typed mid-word', () => {
    expect(strip('a  #tb', 't')).toEqual({ text: 'a b', caret: 2 })
  })

  it('takes a space that would start the text', () => {
    expect(strip(' #t word', 't')).toEqual({ text: ' word', caret: 0 })
  })

  it('keeps the space before a tag typed mid-text with a word on each side', () => {
    expect(strip('a #tb', 't')).toEqual({ text: 'a b', caret: 2 })
  })

  it('keeps the text before a tag with no space before it', () => {
    expect(strip('word#t', 't')).toEqual({ text: 'word', caret: 4 })
  })

  it('leaves an empty row empty', () => {
    expect(strip('#t', 't')).toEqual({ text: '', caret: 0 })
  })
})

// docs/plans/link-label-escaping.md: a label holding `]` is escaped the way
// Org writes one, and the pill shows it whole.
describe('a link label that holds a ]', () => {
  const escaped = `[[id:W][Q1 [draft]${ZWSP}]]`

  it('draws the whole label in the pill, on both seed paths', () => {
    for (const el of [seed(`Read ${escaped} now`), imperative(`Read ${escaped} now`)]) {
      const pill = present(el.querySelector('.inline-link'))
      expect(pill.textContent).toBe('Q1 [draft]')
      expect(el.textContent).toBe('Read Q1 [draft] now')
    }
  })

  it('writes back the string it was given', () => {
    expect(serializeEditorDOM(seed(`Read ${escaped} now`))).toBe(`Read ${escaped} now`)
    expect(serializeEditorDOM(imperative(escaped))).toBe(escaped)
  })

  it('escapes a pill whose label ends in ] when it is saved', () => {
    const el = makeEditor()
    const pill = document.createElement('span')
    pill.className = 'inline-link'
    pill.dataset.linkId = 'W'
    pill.textContent = 'a]]b]'
    el.appendChild(pill)
    expect(serializeEditorDOM(el)).toBe(`[[id:W][a]${ZWSP}]b]${ZWSP}]]`)
  })

  it('draws a label holding [[ whole, and writes it back escaped', () => {
    const link = `[[id:W][see [${ZWSP}[id:x][X]${ZWSP}] there]]`
    const el = seed(`Read ${link} now`)
    expect(present(el.querySelector('.inline-link')).textContent).toBe('see [[id:x][X]] there')
    expect(serializeEditorDOM(el)).toBe(`Read ${link} now`)
  })
})

// One reader of a row's links (TASKS.md, 2026-10-05): a label holding a
// link, which only a hand edit writes, reads as one pill with the label
// flattened, in the editor as in the static renderer.
describe('a link label that holds a link', () => {
  const nested = 'see [[id:X][about [[id:Y][Yolanda]] here]] now'

  it('draws one pill, the label flattened, on both seed paths and in the static renderer', () => {
    const still = document.createElement('div')
    still.innerHTML = renderLinksHTML(nested)
    for (const el of [seed(nested), imperative(nested), still]) {
      const pills = el.querySelectorAll<HTMLElement>('.inline-link')
      expect(pills).toHaveLength(1)
      expect(present(pills[0]).dataset.linkId).toBe('X')
      expect(present(pills[0]).textContent).toBe('about Yolanda here')
      expect(el.textContent.replaceAll(ZWSP, '')).toBe('see about Yolanda here now')
    }
  })
})

// Typed text never passes through setEditorContent, so the links are
// brought in line with the text after each input and on leaving the row.
describe('syncAutoLinks', () => {
  // The editor's children as `text` and `[link]`, for compact assertions.
  function shape(el: HTMLElement): string {
    return Array.from(el.childNodes).map(n =>
      (n as HTMLElement).classList?.contains('auto-link') ? `[${String(n.textContent)}]`
        : (n as HTMLElement).classList?.contains('inline-link') ? `<${String(n.textContent)}>`
        : n.textContent,
    ).join('|')
  }
  function typed(text: string): HTMLDivElement {
    const el = makeEditor()
    el.appendChild(document.createTextNode(text))
    return el
  }

  it('links a URL once a space ends it', () => {
    const el = typed('see https://x.com ')
    expect(syncAutoLinks(el, 18)).toBe(true)
    expect(shape(el)).toBe('see |[https://x.com]| ')
  })

  it('leaves the URL being typed plain, dots and all', () => {
    const el = typed('see https://www.')
    expect(syncAutoLinks(el, 16)).toBe(false)
    expect(shape(el)).toBe('see https://www.')
  })

  it('links every URL when the row is left', () => {
    const el = typed('see https://x.com')
    expect(syncAutoLinks(el, null)).toBe(true)
    expect(shape(el)).toBe('see |[https://x.com]')
  })

  it('takes a space typed at the end of a link out of it', () => {
    const el = seed('https://x.com')
    present(el.firstChild).textContent = 'https://x.com\u00A0'
    expect(syncAutoLinks(el, 14)).toBe(true)
    expect(shape(el)).toBe('[https://x.com]|\u00A0')
  })

  it('unlinks text that is no longer a URL', () => {
    const el = seed('a example.com b')
    present(el.childNodes[1]).textContent = 'example.c'
    expect(syncAutoLinks(el, null)).toBe(true)
    expect(shape(el)).toBe('a example.c b')
  })

  it('changes nothing when the links already match', () => {
    const el = seed('a https://x.com b')
    const before = Array.from(el.childNodes)
    expect(syncAutoLinks(el, 17)).toBe(false)
    expect(Array.from(el.childNodes)).toEqual(before)
  })

  it('leaves pills alone and keeps the content', () => {
    const el = seed('[[id:P][Pill]] https://x.com and more')
    el.appendChild(document.createTextNode(' www.y.org '))
    const pill = el.querySelector('.inline-link')
    const content = serializeEditorDOM(el)
    syncAutoLinks(el, null)
    expect(el.querySelector('.inline-link')).toBe(pill)
    expect(serializeEditorDOM(el)).toBe(content)
    expect(shape(el)).toBe('<Pill>| |[https://x.com]| and more |[www.y.org]| ')
  })
})

// Attachments (A1, docs/plans/attachments.md): a `[[file:…]]` chip is
// atomic like a pill and round-trips through serializeEditorDOM.
describe('file chips', () => {
  const content = 'see [[file:assets/shot.png][shot.png]] here'

  it('renderEditorHtml emits the chip and serializeEditorDOM reads it back', () => {
    const el = document.createElement('div')
    el.innerHTML = renderEditorHtml(content)
    const chip = present(el.querySelector<HTMLElement>('.file-chip'))
    expect(chip).not.toBeNull()
    expect(chip.getAttribute('contenteditable')).toBe('false')
    expect(chip.dataset['filePath']).toBe('assets/shot.png')
    expect(serializeEditorDOM(el)).toBe(content)
  })

  it('append puts a separating space in; remove takes it back out', () => {
    const el = document.createElement('div')
    setEditorContent(el, 'Alpha')
    appendFileChip(el, 'assets/a.png', 'a.png')
    expect(serializeEditorDOM(el)).toBe('Alpha [[file:assets/a.png][a.png]]')
    expect(removeFileChipFromEditor(el, 'assets/a.png')).toBe(true)
    expect(serializeEditorDOM(el)).toBe('Alpha')

    setEditorContent(el, 'a [[file:assets/x.png][x]] b')
    removeFileChipFromEditor(el, 'assets/x.png')
    expect(serializeEditorDOM(el)).toBe('a b')

    setEditorContent(el, '[[file:assets/x.png][x]] tail')
    removeFileChipFromEditor(el, 'assets/x.png')
    expect(serializeEditorDOM(el)).toBe('tail')
  })

  it('setEditorContent builds the same DOM', () => {
    const a = document.createElement('div')
    a.innerHTML = renderEditorHtml(content)
    const b = document.createElement('div')
    setEditorContent(b, content)
    expect(b.innerHTML).toBe(a.innerHTML)
    expect(serializeEditorDOM(b)).toBe(content)
  })
})

// A3: a copied selection keeps its links, and pasted syntax lands live.
describe('insertContentAtCursor', () => {
  it('inserts text, pills and chips as live nodes, caret after', () => {
    const el = document.createElement('div')
    setEditorContent(el, '')
    el.focus?.()
    insertContentAtCursor(el, 'see [[id:00000000-0000-0000-0000-000000000001][plan]] and [[file:assets/a.png][a.png]]')
    expect(el.querySelectorAll('.inline-link').length).toBe(1)
    expect(el.querySelectorAll('.file-chip').length).toBe(1)
    expect(serializeEditorDOM(el)).toBe(
      'see [[id:00000000-0000-0000-0000-000000000001][plan]] and [[file:assets/a.png][a.png]]',
    )
  })
})

// splitAtCursor and the atomic islands (the Inbox bug of 2026-10-04): a
// boundary inside a chip cloned the chip into BOTH halves — the data
// attributes serialize whole from a partial clone — so Enter duplicated the
// link, one empty label and one mangled. The boundary snaps out of the
// island now: before it at its start edge, after it from anywhere inside.
describe('splitAtCursor', () => {
  const TWO_CHIPS = 'test node [[file:assets/eu.jpeg][eu.jpeg]][[file:assets/Workshop.jpeg][Workshop.jpeg]]'

  function mounted(content: string): HTMLDivElement {
    const el = seed(content)
    document.body.appendChild(el)
    return el
  }

  function placeCollapsed(node: Node, offset: number) {
    const range = document.createRange()
    range.setStart(node, offset)
    range.collapse(true)
    const sel = present(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }

  function firstTextInside(el: Element): Text {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const node = walker.nextNode()
    if (!node) throw new Error('no text inside the island')
    return node as Text
  }

  it('splits between two chips, one whole link in each half', () => {
    const el = mounted(TWO_CHIPS)
    const second = present(el.querySelectorAll('.file-chip')[1])
    const range = document.createRange()
    range.setStartBefore(second)
    range.collapse(true)
    const sel = present(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
    const { head, tail } = splitAtCursor(el)
    expect(head).toBe('test node [[file:assets/eu.jpeg][eu.jpeg]]')
    expect(tail).toBe('[[file:assets/Workshop.jpeg][Workshop.jpeg]]')
    el.remove()
  })

  it('a boundary inside a chip snaps after it — the link stays whole, nothing duplicates', () => {
    const el = mounted(TWO_CHIPS)
    const second = present(el.querySelectorAll('.file-chip')[1])
    placeCollapsed(firstTextInside(second), 3)
    const { head, tail } = splitAtCursor(el)
    expect(head).toBe(TWO_CHIPS)
    expect(tail).toBe('')
    el.remove()
  })

  it("a boundary at a chip's start edge snaps before it, where the caret shows", () => {
    const el = mounted(TWO_CHIPS)
    const second = present(el.querySelectorAll('.file-chip')[1])
    placeCollapsed(second, 0)
    expect(splitAtCursor(el)).toEqual({
      head: 'test node [[file:assets/eu.jpeg][eu.jpeg]]',
      tail: '[[file:assets/Workshop.jpeg][Workshop.jpeg]]',
    })
    placeCollapsed(firstTextInside(second), 0)
    expect(splitAtCursor(el)).toEqual({
      head: 'test node [[file:assets/eu.jpeg][eu.jpeg]]',
      tail: '[[file:assets/Workshop.jpeg][Workshop.jpeg]]',
    })
    el.remove()
  })

  it("a lone chip with the caret at its start: the whole chip goes to the tail, so Enter adds a row above", () => {
    const el = mounted('[[file:assets/Workshop.jpeg][Workshop.jpeg]]')
    placeCollapsed(firstTextInside(present(el.querySelector('.file-chip'))), 0)
    expect(splitAtCursor(el)).toEqual({ head: '', tail: '[[file:assets/Workshop.jpeg][Workshop.jpeg]]' })
    el.remove()
  })

  // A selection is cut out (the backlog's Enter-on-a-selection bug): the head
  // ends where it starts and the tail begins where it ends.
  function placeSelection(from: [Node, number], to: [Node, number]) {
    const range = document.createRange()
    range.setStart(from[0], from[1])
    range.setEnd(to[0], to[1])
    const sel = present(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }

  it('cuts a selection out: the head ends at its start and the tail begins at its end', () => {
    const el = mounted('one two three')
    const text = present(el.firstChild)
    placeSelection([text, 4], [text, 7])
    expect(splitAtCursor(el)).toEqual({ head: 'one ', tail: ' three' })
    el.remove()
  })

  it('cuts a selection from the row start: nothing before it, what follows in the tail', () => {
    const el = mounted('one two three')
    const text = present(el.firstChild)
    placeSelection([text, 0], [text, 4])
    expect(splitAtCursor(el)).toEqual({ head: '', tail: 'two three' })
    el.remove()
  })

  it('cuts a selection that reaches the row end: the tail is empty', () => {
    const el = mounted('one two three')
    const text = present(el.firstChild)
    placeSelection([text, 3], [text, 13])
    expect(splitAtCursor(el)).toEqual({ head: 'one', tail: '' })
    el.remove()
  })

  it('splits a collapsed caret as before', () => {
    const el = mounted('one two three')
    placeCollapsed(present(el.firstChild), 7)
    expect(splitAtCursor(el)).toEqual({ head: 'one two', tail: ' three' })
    el.remove()
  })

  it('a selection that ends inside a pill snaps the tail after it, the link whole in neither half', () => {
    const el = mounted('see [[id:aa000000-0000-4000-a000-000000000001][the label]] after')
    const pill = present(el.querySelector('.inline-link'))
    placeSelection([present(el.firstChild), 1], [firstTextInside(pill), 2])
    expect(splitAtCursor(el)).toEqual({ head: 's', tail: ' after' })
    el.remove()
  })

  it("a selection that ends at a pill's start edge keeps the pill in the tail", () => {
    const el = mounted('see [[id:aa000000-0000-4000-a000-000000000001][the label]] after')
    const pill = present(el.querySelector('.inline-link'))
    placeSelection([present(el.firstChild), 1], [pill, 0])
    expect(splitAtCursor(el)).toEqual({
      head: 's',
      tail: '[[id:aa000000-0000-4000-a000-000000000001][the label]] after',
    })
    el.remove()
  })

  it('a boundary inside a pill snaps after it too', () => {
    const el = mounted('see [[id:aa000000-0000-4000-a000-000000000001][the label]] after')
    const pill = present(el.querySelector('.inline-link'))
    placeCollapsed(firstTextInside(pill), 2)
    const { head, tail } = splitAtCursor(el)
    expect(head).toBe('see [[id:aa000000-0000-4000-a000-000000000001][the label]]')
    expect(tail).toBe(' after')
    el.remove()
  })
})

// A formula in a sentence (FX5 step 8): its chip is an island, as a pill is.
describe('a formula’s chip', () => {
  function caretIn(node: Node, offset: number) {
    const range = document.createRange()
    range.setStart(node, offset)
    range.collapse(true)
    const sel = present(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }

  it('is pasted live, and a cut from inside it takes the whole chip to one half', () => {
    const el = makeEditor()
    document.body.appendChild(el)
    setEditorContent(el, '')
    caretIn(el, 0)
    insertContentAtCursor(el, 'we have {=1200+40} left')
    expect(el.querySelectorAll('.inline-formula')).toHaveLength(1)
    expect(serializeEditorDOM(el)).toBe('we have {=1200+40} left')
    caretIn(present(el.querySelector('.formula-body')).firstChild as Node, 2)
    expect(splitAtCursor(el)).toEqual({ head: 'we have {=1200+40}', tail: ' left' })
    caretIn(present(el.querySelector('.formula-mark')).firstChild as Node, 0)
    expect(splitAtCursor(el)).toEqual({ head: 'we have ', tail: '{=1200+40} left' })
    el.remove()
  })
})

describe('redrawMentionsOf', () => {
  const FILE = 'aaaaaaaa-0000-4000-a000-000000000001'
  const text = `Read the [[id:${FILE}][Harbour notes]] first`

  it('draws a mention as a pill with its stored label once its node holds no file, and as a chip when it holds one', async () => {
    setFileNodes([{ id: FILE, path: 'assets/harbour.pdf', label: 'harbour.pdf' }])
    const el = makeEditor()
    el.dataset['blockId'] = 'bbbbbbbb-0000-4000-a000-000000000002'
    el.className = 'block-editor-input'
    setEditorContent(el, text)
    document.body.appendChild(el)
    try {
      expect(el.querySelector('.file-chip')).not.toBeNull()
      const stored = () => Promise.resolve(text)
      await redrawMentionsOf(setFileNodes([]), stored)
      expect(el.querySelector('.file-chip')).toBeNull()
      expect(el.querySelector('.inline-link')?.textContent).toBe('Harbour notes')
      await redrawMentionsOf(setFileNodes([{ id: FILE, path: 'assets/harbour.pdf', label: 'harbour.pdf' }]), stored)
      expect(el.querySelector('.file-chip')).not.toBeNull()
    } finally {
      el.remove()
      setFileNodes([])
    }
  })
})

describe('a formula’s text, its references to properties as chips (backlog #1562)', () => {
  const PRICE = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a01', 'X10')
  const QTY = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a02', 'Quantity')
  const TOTAL = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a03', 'Total')
  const INVOICE = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a04', 'invoice')
  const SAMPLES = [`Total =[@${PRICE}]*[@${QTY}]`, `=SUM(${INVOICE}[${TOTAL}])`, `=SUM(CHILDREN[${TOTAL}])`, `=1+[@${PRICE}]`]

  /** An editor inside a formula row's cell, attached to the document. */
  function formulaEditor(content: string): HTMLDivElement {
    const cell = document.createElement('div')
    cell.className = 'block-title-cell is-formula'
    const el = makeEditor()
    cell.appendChild(el)
    document.body.appendChild(cell)
    setEditorContent(el, content)
    return el
  }
  // jsdom has no `contentEditable`: a pill gets no attribute, and no space follows an atom at the end.
  const shape = (html: string) => html.replaceAll(' contenteditable="false"', '').replace(new RegExp(`${ZWSP}$`, 'u'), '')

  it('draws each reference as one chip, and reads the text back as it was', () => {
    const el = formulaEditor(SAMPLES[0] ?? '')
    expect(el.querySelectorAll(':scope > .formula-field[data-field-of="this"]')).toHaveLength(2)
    expect(serializeEditorDOM(el)).toBe(SAMPLES[0])
    for (const text of SAMPLES) expect(serializeEditorDOM(formulaEditor(text)), text).toBe(text)
    expect(formulaEditor(SAMPLES[1] ?? '').querySelector('.formula-field[data-field-of="list"] > .formula-field-of > .inline-link')?.textContent).toBe('invoice')
    expect(formulaEditor(SAMPLES[2] ?? '').querySelector('.formula-field[data-field-of="children"] > .formula-field-of')?.textContent).toBe('CHILDREN')
  })

  it('the first paint’s HTML is what setEditorContent builds, and the text what contentToVisibleText counts', () => {
    for (const text of SAMPLES) {
      const el = formulaEditor(text)
      expect(shape(renderEditorHtml(text, { formulas: false })), text).toBe(shape(el.innerHTML))
      expect(el.textContent.replace(new RegExp(`${ZWSP}$`, 'u'), ''), text).toBe(contentToVisibleText(text))
    }
    expect(renderEditorHtml(`=1+[@${PRICE}]`, { formulas: false }).endsWith(ZWSP)).toBe(true)
  })

  it('a caret offset inside a chip lands beside it, and an offset after a chip counts its whole text', () => {
    const el = formulaEditor(`=[@${PRICE}]*2`)
    const chipLength = '[@X10]'.length
    setCursorAt(el, 3)
    expect(getCursorOffset(el)).toBe(1 + chipLength)
    setCursorAt(el, 1 + chipLength + 1)
    expect(getCursorOffset(el)).toBe(1 + chipLength + 1)
  })

  it('draws a formula’s text as typed: no emphasis, its stars kept', () => {
    const el = formulaEditor('=2 *3* 4')
    expect(el.querySelector('.em')).toBeNull()
    expect(el.textContent).toBe('=2 *3* 4')
    expect(renderEditorHtml('=2 *3* 4', { formulas: false })).toBe('=2 *3* 4')
  })

  it('a row that is no formula draws no chip', () => {
    const el = imperative(`=[@${PRICE}]`)
    expect(el.querySelector('.formula-field')).toBeNull()
  })
})
