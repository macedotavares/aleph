// A formula's references to properties drawn as chips (backlog #1562,
// docs/plans/formula-field-chips.md step 2): the parts a formula's text
// draws as, the chip's two builders agreeing, and its text and written text
// the reference's own.

import { afterEach, describe, expect, it } from 'vitest'
import { formatOrgLink, present } from '@aleph/shared'
import { setEditorContent } from './editor-dom.js'
import { formulaChipText, readFormulaChip } from './inline-formula-dom.js'
import { appendFieldChip, fieldChipHtml, fieldPartText, formulaTextParts, writtenText, type FieldPart } from './formula-field-dom.js'

const PRICE = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a01', 'Unit price')
const QTY = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a02', 'Quantity')
const TOTAL = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a03', 'Total')
const INVOICE = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a04', 'invoice')
const MEETING = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a05', 'meeting')

afterEach(() => {
  document.body.replaceChildren()
})

type Link = Extract<FieldPart['field'], { kind: 'link' }>
const pillHtml = (p: Link): string => `<span class="inline-link" data-link-id="${p.id}">${p.label}</span>`
const appendPill = (host: Node, p: Link): void => {
  const pill = document.createElement('span')
  pill.className = 'inline-link'
  pill.dataset['linkId'] = p.id
  pill.textContent = p.label
  host.appendChild(pill)
}

/** The parts of a formula row's text, each as its kind and its text. */
function shape(text: string): string[] {
  return formulaTextParts(text, text.indexOf('=') + 1).map((p) =>
    p.kind === 'field' ? `${p.of}:${fieldPartText(p)}` : p.kind === 'text' ? p.text : `link:${p.label}`,
  )
}

const fields = (text: string): FieldPart[] => formulaTextParts(text, text.indexOf('=') + 1).filter((p): p is FieldPart => p.kind === 'field')

describe('a formula’s text as parts', () => {
  it('draws each reference to a property as one part, the rest as typed', () => {
    expect(shape(`Total =[@${PRICE}]*[@${QTY}]`)).toEqual(['Total =', 'this:[@Unit price]', '*', 'this:[@Quantity]'])
    expect(shape(`=SUM(${INVOICE}[${TOTAL}])`)).toEqual(['=SUM(', 'list:invoice[Total]', ')'])
    expect(shape(`=SUM(CHILDREN[${TOTAL}])`)).toEqual(['=SUM(', 'children:CHILDREN[Total]', ')'])
    expect(shape(`=THIS[${PRICE}]+${QTY}`)).toEqual(['=', 'this:THIS[Unit price]', '+', 'link:Quantity'])
    // No emphasis is read in a formula's text (D4).
    expect(shape('=2 *3* 4')).toEqual(['=2 *3* 4'])
  })

  it('reads the owner and the lead as typed', () => {
    const [list] = fields(`=${INVOICE}[${TOTAL}]`)
    expect(list).toMatchObject({ of: 'list', lead: '[', owner: { kind: 'link', label: 'invoice' }, field: { label: 'Total' } })
    const [word] = fields(`=above[${TOTAL}]`)
    expect(word).toMatchObject({ of: 'above', owner: 'above', lead: '[' })
    const [typedThis] = fields(`=THIS[${PRICE}]`)
    expect(typedThis).toMatchObject({ of: 'this', owner: null, lead: 'THIS[' })
  })
})

describe('the nodes above as owners (#1576)', () => {
  it('draws PARENT and the ANCESTOR call as the owner, and marks a node’s own', () => {
    expect(shape(`=PARENT[@${PRICE}]*2`)).toEqual(['=', 'parent:PARENT[@Unit price]', '*2'])
    expect(shape(`=ANCESTOR(${MEETING})[@${TOTAL}]+7`)).toEqual(['=', 'ancestor:ANCESTOR(meeting)[@Total]', '+7'])
    const [parent] = fields(`=PARENT[@${PRICE}]`)
    expect(parent).toMatchObject({ of: 'parent', own: true, owner: 'PARENT', lead: '[@' })
    const [rows] = fields(`=SUM(PARENT[${TOTAL}])`)
    expect(rows).toMatchObject({ of: 'parent', own: false, lead: '[' })
    const [call] = fields(`=ANCESTOR(${MEETING})[@${TOTAL}]`)
    expect(call?.owner).toMatchObject([
      { kind: 'text', text: 'ANCESTOR(' },
      { kind: 'link', label: 'meeting' },
      { kind: 'text', text: ')' },
    ])
    const chip = appendFieldChip(document.createElement('div'), present(call), appendPill)
    expect(chip.dataset['fieldOf']).toBe('ancestor')
    expect(chip.hasAttribute('data-field-own')).toBe(true)
    expect(appendFieldChip(document.createElement('div'), present(rows), appendPill).hasAttribute('data-field-own')).toBe(false)
  })
})

describe('the chip', () => {
  const samples = [
    `=[@${PRICE}]`,
    `=${INVOICE}[${TOTAL}]`,
    `=CHILDREN[${TOTAL}]`,
    `=THIS[${PRICE}]`,
    `=PARENT[@${PRICE}]`,
    `=ANCESTOR(${MEETING})[@${TOTAL}]`,
    `=ANCESTOR(2)[${TOTAL}]`,
  ]

  it('is built alike from its HTML and in the DOM, its text the part’s, its written text the reference’s', () => {
    for (const text of samples) {
      const part = present(fields(text)[0])
      const holder = document.createElement('div')
      const chip = appendFieldChip(holder, part, appendPill)
      expect(chip.outerHTML, text).toBe(fieldChipHtml(part, pillHtml))
      expect(chip.textContent, text).toBe(fieldPartText(part))
      expect(writtenText(chip), text).toBe(text.slice(1))
      expect(chip.getAttribute('contenteditable')).toBe('false')
    }
  })

  it('in a sentence’s formula, the chip’s text is what formulaChipText counts, and the body reads back whole', () => {
    for (const body of [`[@${PRICE}]*[@${QTY}]`, `SUM(CHILDREN[${TOTAL}])`]) {
      const el = document.createElement('div')
      document.body.appendChild(el)
      setEditorContent(el, `x {=${body}} y`)
      const chip = present(el.querySelector<HTMLElement>('.inline-formula'))
      expect(chip.querySelector('.formula-field'), body).not.toBeNull()
      expect(chip.textContent, body).toBe(formulaChipText(body))
      expect(readFormulaChip(chip, [])?.body, body).toBe(body)
    }
  })
})
