// The handle the formula picker and the signature read (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5, 2.6 and step 9): each popup
// reads its own part of the store's snapshot, and a part keeps its identity
// while a key changes another, so `useSyncExternalStore` draws only the popup
// whose part changed. Every example is invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { FormulaAssist, type FormulaAssistCalls } from '../lib/formula-assist.js'
import { FormulaAssistHandle } from './useFormulaAssist.js'

const OPTIONS = () => ({ decimalMark: '.' as const, separator: ';' as const })
const calls: FormulaAssistCalls = {
  candidates: () => new Promise(() => {}),
  fields: () => new Promise(() => {}),
  preview: () => new Promise(() => {}),
}

let el: HTMLDivElement
let store: FormulaAssist
let handle: FormulaAssistHandle
let told: number

function type(content: string): void {
  setEditorContent(el, content)
  setCursorAt(el, el.textContent.length)
  store.read(true)
}

beforeEach(() => {
  el = document.createElement('div')
  el.contentEditable = 'true'
  document.body.appendChild(el)
  store = new FormulaAssist(el, 'self-0000', calls, OPTIONS)
  handle = new FormulaAssistHandle({ listbox: 'l', signature: 's', option: (key) => `o-${key}` })
  handle.attach(store, el)
  told = 0
  handle.subscribe(() => {
    told++
  })
})

afterEach(() => {
  handle.detach()
  store.dispose()
  el.remove()
})

describe('each popup reads its own part', () => {
  it('keeps the signature while the picker narrows, and the picker while the signature moves to the next argument', () => {
    type('=SUM(A')
    const signature = handle.getSignature()
    expect(signature?.parts.map((p) => p.text).join('')).toBe('SUM(number; …)')
    expect(handle.getPicker()?.rows.map((r) => r.key)).toEqual(['f:ABS', 'f:ANCESTOR', 'f:AVERAGE', 'w:ABOVE', 'w:ANCESTORS'])
    type('=SUM(AB')
    expect(handle.getPicker()?.rows.map((r) => r.key)).toEqual(['f:ABS', 'w:ABOVE'])
    expect(handle.getSignature()).toBe(signature)
    type('=SUM(1')
    expect(handle.getPicker()).toBeNull()
    expect(handle.getSignature()).toBe(signature)
  })

  it('changes neither part when only the place under the caret changes', () => {
    type('=SUM(1')
    const before = { picker: handle.getPicker(), signature: handle.getSignature(), slot: handle.getSnapshot().slot }
    expect(before.slot).toBeNull()
    told = 0
    type('=SUM(1+')
    expect(told).toBe(1)
    expect(handle.getSnapshot().slot).toEqual({ shape: 'value', takes: 'number' })
    expect(handle.getPicker()).toBe(before.picker)
    expect(handle.getSignature()).toBe(before.signature)
  })
})

describe('the signature of the list and graph functions (FX6)', () => {
  const shown = () =>
    handle
      .getSignature()
      ?.parts.map((p) => (p.current === true ? `<${p.text}>` : p.text))
      .join('')

  it.each([
    ['=FILTER(', 'FILTER(<list>; test; [fallback])'],
    ['=FILTER(CHILDREN;', 'FILTER(list; <test>; [fallback])'],
    ['=SORT(CHILDREN;1;', 'SORT(list; [index]; <[order]>)'],
    ['=SORTBY(CHILDREN;ABOVE;', 'SORTBY(list; by; <[order]>; …)'],
    ['=SORTBY(CHILDREN;ABOVE;1;', 'SORTBY(list; <by>; [order]; …)'],
    ['=UNIQUE(CHILDREN;', 'UNIQUE(list; <[by column]>; [once])'],
    ['=REFS(', 'REFS(<node>; [property])'],
    ['=REFS(THIS;', 'REFS(node; <[property]>)'],
    ['=REFS(THIS;[Att', 'REFS(node; <[property]>)'],
    ['=COUNTA(LINKS(', 'LINKS(<node>)'],
    ['=COUNTA(PLACES(', 'PLACES(<node>)'],
    ['=COUNTA(DESCENDANTS(', 'DESCENDANTS(<node>)'],
    ['=MAX(DAYOF(', 'DAYOF(<node>)'],
    ['=LET(', 'LET(<name>; value; …; calculation)'],
    ['=LET(r;', 'LET(name; <value>; …; calculation)'],
    ['=LET(r;CHILDREN;', 'LET(name; value; …; <calculation>)'],
  ])('%s shows %s', (typed, signature) => {
    type(typed)
    expect(shown()).toBe(signature)
  })

  it('names the place under the caret for pointing: a node’s in REFS(, none where a property’s name goes inside its brackets', () => {
    type('=REFS(')
    expect(handle.getSnapshot().slot).toEqual({ shape: 'node', takes: 'any' })
    type('=REFS(THIS;[')
    expect(handle.getSnapshot().slot).toBeNull()
  })
})

describe('the picker’s gap under the signature', () => {
  it('is none while no signature shows, and the one the signature set while it does', () => {
    type('=1+')
    handle.setPickerGap(40)
    expect(handle.getPickerGap()).toBeUndefined()
    type('=SUM(')
    expect(handle.getPickerGap()).toBe(40)
    type('=SUM()')
    expect(handle.getPickerGap()).toBeUndefined()
  })

  it('tells the popups only when it changes', () => {
    told = 0
    handle.setPickerGap(40)
    handle.setPickerGap(40)
    expect(told).toBe(1)
    handle.setPickerGap(undefined)
    expect(told).toBe(2)
  })
})
