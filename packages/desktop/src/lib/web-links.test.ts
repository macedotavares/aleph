// A web link with a label (`[[https://…][label]]`, Org's own form): read,
// drawn as one piece, a pill (docs/plans/web-link-pill.md), and written back;
// made from a selection, given a new address, and taken off (TASKS.md,
// Outliner, "A web link with a label").

import { afterEach, describe, expect, it } from 'vitest'
import {
  insertContentAtCursor,
  insertPillAtCursor,
  linkSelection,
  renderEditorHtml,
  repairInlineCode,
  selectWebLinkAround,
  serializeEditorDOM,
  setCursorAt,
  splitAtCursor,
  syncAutoLinks,
  toggleEmphasis,
  unlinkSelection,
} from './editor-dom.js'
import { asWebAddress, contentToPlainText, contentToVisibleText, hasWebLink, linkPieces, parseSoleLink, renderLinksHTML } from './render-links.js'
import { editor, select } from '../../test-support/editor-fixtures.js'
import { present } from '@aleph/shared'

const LINK = '[[https://example.com/a][the site]]'

afterEach(() => {
  document.body.replaceChildren()
})

describe('reading a web link', () => {
  it('reads as its label, and a link with none as its address', () => {
    const content = `see ${LINK} and [[https://y.org]] now`
    expect(contentToPlainText(content)).toBe('see the site and https://y.org now')
    expect(contentToVisibleText(content)).toBe('see the site and https://y.org now')
    expect(linkPieces(content).map((p) => p.kind)).toEqual(['text', 'web', 'text', 'web', 'text'])
    expect(parseSoleLink(LINK)).toBeNull()
  })

  it('keeps emphasis around it, and reads no emphasis inside its address', () => {
    expect(linkPieces(`*${LINK}*`)).toEqual([{ kind: 'web', href: 'https://example.com/a', label: 'the site', em: ['bold'] }])
    expect(linkPieces('[[https://x.com/a_b_/c][x]]')).toEqual([{ kind: 'web', href: 'https://x.com/a_b_/c', label: 'x', em: [] }])
  })

  it('is drawn as one piece, its label in it, its address and site kept for a click and its icon', () => {
    expect(renderLinksHTML(LINK)).toMatch(
      /^<span class="web-link" contenteditable="false" data-href="https:\/\/example.com\/a" data-site="example.com" title="[^"]*"><span class="web-link-label">the site<\/span><\/span>$/u,
    )
    expect(renderEditorHtml(LINK)).toBe(renderLinksHTML(LINK))
    expect(renderLinksHTML('see www.x.org')).toContain('<span class="auto-link" contenteditable="false" data-href="https://www.x.org" data-site="x.org"')
  })

  it("marks a reference to another person's node, and no page address or other link (docs/plans/n5-remote-nodes.md, 4.6)", () => {
    const address = `https://pub.example.org/@${'c'.repeat(64)}/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b`
    const reference = `[[${address}][Reading list]]`
    expect(renderLinksHTML(reference)).toContain(`data-href="${address}" data-remote=""`)
    // It carries no site: the site icons would ask the instance for one, and an instance is read only with its own yes (D18).
    expect(renderLinksHTML(reference)).not.toContain('data-site')
    expect(renderLinksHTML(`see ${address}`)).toContain('class="auto-link" contenteditable="false"')
    expect(renderLinksHTML(`see ${address}`)).toContain('data-remote=""')
    expect(renderLinksHTML('[[https://pub.example.org/@ana/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b][Reading list]]')).not.toContain('data-remote')
    expect(renderLinksHTML(LINK)).not.toContain('data-remote')
    // The mark is the pill's alone: the file keeps the link as it was written.
    expect(serializeEditorDOM(editor(`a ${reference} b`))).toBe(`a ${reference} b`)
  })

  it('tells a pasted address and pasted link syntax', () => {
    expect(asWebAddress(' https://example.com/a ')).toBe('https://example.com/a')
    expect(asWebAddress('example.com/a')).toBe('https://example.com/a')
    expect(asWebAddress('see example.com')).toBeNull()
    expect(asWebAddress('app.py')).toBeNull()
    expect(hasWebLink(`x ${LINK}`)).toBe(true)
    expect(hasWebLink('[[https://x.com][open')).toBe(false)
  })
})

describe('a web link in the editor', () => {
  it('round-trips, both forms, the first paint and the imperative write alike', () => {
    for (const content of [`see ${LINK} now`, '[[https://y.org]]', `*${LINK}* and [[https://x.com/?a\\[0\\]=1][Q1]]`]) {
      const el = editor(content)
      expect(serializeEditorDOM(el)).toBe(content)
      const painted = document.createElement('div')
      painted.innerHTML = renderEditorHtml(content)
      expect(painted.innerHTML).toBe(el.innerHTML)
    }
  })

  it('writes its label back whole, and a link the browser emptied goes', () => {
    const el = editor(`see ${LINK} now`)
    const label = present(el.querySelector('.web-link > .web-link-label'))
    label.textContent = 'the new site'
    expect(serializeEditorDOM(el)).toBe('see [[https://example.com/a][the new site]] now')
    label.textContent = ''
    expect(serializeEditorDOM(el)).toBe('see  now')
  })

  it('is left alone by the URL linker, though its label is an address', () => {
    const el = editor('[[https://example.com/a][example.com]] and www.x.org')
    syncAutoLinks(el, null)
    expect(el.querySelectorAll('.auto-link').length).toBe(1)
    expect(serializeEditorDOM(el)).toBe('[[https://example.com/a][example.com]] and www.x.org')
  })

  it('puts a node the browser left inside it back in shape', () => {
    const el = editor(`see ${LINK}`)
    const a = present(el.querySelector('.web-link'))
    a.appendChild(document.createElement('br'))
    a.appendChild(document.createTextNode('!'))
    expect(repairInlineCode(el)).toBe(true)
    expect(present(el.querySelector('.web-link')).childNodes.length).toBe(1)
    expect(serializeEditorDOM(el)).toBe('see [[https://example.com/a][the site!]]')
  })

  it('splits beside it, never inside: a caret asked for in its label stands after it', () => {
    const el = editor(LINK)
    setCursorAt(el, 3)
    const { head, tail } = splitAtCursor(el)
    expect(head).toBe(LINK)
    expect(tail).toBe('')
  })

  it('puts a pill or pasted links beside it, never inside its label', () => {
    const el = editor(LINK)
    setCursorAt(el, 3)
    insertPillAtCursor(el, '00000000-0000-0000-0000-000000000001', 'Plan')
    expect(serializeEditorDOM(el)).toBe(`${LINK}[[id:00000000-0000-0000-0000-000000000001][Plan]]`)
    const at = editor(`x ${LINK}`)
    setCursorAt(at, 2)
    insertContentAtCursor(at, '[[https://y.org][y]] ')
    expect(serializeEditorDOM(at)).toBe(`x [[https://y.org][y]] ${LINK}`)
  })

  it('takes emphasis whole', () => {
    const el = editor(`see ${LINK}`)
    select(el, 4, 12)
    expect(toggleEmphasis(el, 'bold')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe(`see *${LINK}*`)
  })
})

describe('linking a selection', () => {
  it('makes the selected text a link, the spaces at its ends outside', () => {
    const el = editor('read the site now')
    select(el, 4, 14)
    expect(linkSelection(el, 'https://example.com/a')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe(`read ${LINK} now`)
    expect(present(getSelection()).toString()).toBe('the site')
  })

  it('keeps the styles all of the text had', () => {
    const el = editor('*bold /mixed/* text')
    select(el, 0, 10)
    expect(linkSelection(el, 'https://x.com')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('*[[https://x.com][bold mixed]]* text')
  })

  it('gives a link the selection covers its new address', () => {
    const el = editor(`see ${LINK} now`)
    select(el, 4, 12)
    expect(linkSelection(el, 'https://example.org/b')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('see [[https://example.org/b][the site]] now')
  })

  it('takes in the links it touches, whole', () => {
    const el = editor(`see ${LINK} now`)
    select(el, 0, 6)
    expect(linkSelection(el, 'https://y.org')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('[[https://y.org][see the site]] now')
  })

  it('refuses a selection holding a pill, code or only spaces', () => {
    const el = editor('a [[id:00000000-0000-0000-0000-000000000001][Plan]] b ~code~ c')
    select(el, 0, 8)
    expect(linkSelection(el, 'https://x.com')).toBe('refused')
    select(el, 10, 14)
    expect(linkSelection(el, 'https://x.com')).toBe('refused')
    select(el, 1, 2)
    expect(linkSelection(el, 'https://x.com')).toBe('refused')
  })

  it('finds the link a selection covers, spaces beside it allowed, for the picker', () => {
    const el = editor(`see ${LINK} now`)
    select(el, 4, 12)
    expect(selectWebLinkAround(el)).toEqual({ href: 'https://example.com/a', label: 'the site' })
    select(el, 3, 13)
    expect(selectWebLinkAround(el)).toEqual({ href: 'https://example.com/a', label: 'the site' })
    select(el, 2, 12)
    expect(selectWebLinkAround(el)).toBeNull()
    setCursorAt(el, 12)
    expect(selectWebLinkAround(el)).toBeNull()
  })

  it('takes a link off, its text and styles kept', () => {
    const el = editor(`see *${LINK}* now`)
    setCursorAt(el, 6)
    expect(unlinkSelection(el)).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('see *the site* now')
    expect(unlinkSelection(el)).toBe('refused')
  })

  it('leaves an address in the code style, written bare or as a label, so it stays text (backlog #2292)', () => {
    const bare = editor('see https://example.org here')
    expect(bare.querySelector('.auto-link')).not.toBeNull()
    select(bare, 4, 4 + 'https://example.org'.length)
    expect(unlinkSelection(bare)).toBe('changed')
    expect(serializeEditorDOM(bare)).toBe('see ~https://example.org~ here')
    expect(bare.querySelector('.auto-link')).toBeNull()
    // The selection ends after the code's closing mark, so the caret set there types plain text.
    expect(window.getSelection()?.toString()).toBe('`https://example.org`')
    expect(syncAutoLinks(bare, null)).toBe(false)

    const labelled = editor('see [[https://example.com/a][example.com/a]] here')
    setCursorAt(labelled, 6)
    expect(unlinkSelection(labelled)).toBe('changed')
    expect(serializeEditorDOM(labelled)).toBe('see ~example.com/a~ here')

    // Words around an address in a label stay plain.
    const words = editor('see [[https://example.com/b][the docs at example.com]] now')
    setCursorAt(words, 6)
    expect(unlinkSelection(words)).toBe('changed')
    expect(serializeEditorDOM(words)).toBe('see the docs at ~example.com~ now')

    // The caret inside a bare address reaches it; text with no link or address refuses.
    const caret = editor('go to example.org today')
    setCursorAt(caret, 9)
    expect(unlinkSelection(caret)).toBe('changed')
    expect(serializeEditorDOM(caret)).toBe('go to ~example.org~ today')
    setCursorAt(caret, 2)
    expect(unlinkSelection(caret)).toBe('refused')
  })
})
