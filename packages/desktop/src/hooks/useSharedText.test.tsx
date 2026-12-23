import { render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { caretAt, select, type } from '../../test-support/editor-fixtures.js'
import { sharedHub, type SharedHub } from '../../test-support/shared-copies.js'
import { selectionOffsets, selectOffsets, serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'
import { createSharedReplica, type SharedReplica } from '../services/shared-replica.js'
import { useSharedText } from './useSharedText.js'

const NOTE = '33333333-3333-4333-8333-333333333333'
const FERRY = 'row-ferry'
const PACK = 'row-pack'
const CALL = 'row-call'
const SEE = 'row-see'

const ROWS = [
  { id: FERRY, content: 'Book the ferry' },
  { id: PACK, content: `Pack [[id:${NOTE}][Camping list]] and maps` },
  { id: CALL, content: 'Call the harbour office' },
  { id: SEE, content: `See [[id:${NOTE}][Camping list]]` },
]

interface Window {
  el(id: string): HTMLDivElement
  bound(id: string): boolean
  replica: SharedReplica
  sent: Uint8Array[]
  releasedIds: string[]
  menu: { open: boolean }
  unmount(): void
}

function Row(props: { id: string; content: string; replica: SharedReplica; menu: { open: boolean }; bounds: Map<string, () => boolean> }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const shared = useSharedText(ref, props.id, () => props.menu.open, props.replica)
  props.bounds.set(props.id, shared.bound)
  // The row's text as the index holds it, drawn before the hook's effect runs, as the first paint draws it.
  const mount = (node: HTMLDivElement | null) => {
    ref.current = node
    if (node !== null && !node.hasChildNodes()) setEditorContent(node, props.content)
  }
  return <div ref={mount} data-row={props.id} contentEditable suppressContentEditableWarning tabIndex={-1} />
}

/** A window showing the node's rows (as its index holds them, `contents`), bound once its copy opens. */
async function window(hub: SharedHub, contents = ROWS): Promise<Window> {
  const bridge = hub.bridge()
  const replica = createSharedReplica(bridge)
  const menu = { open: false }
  const bounds = new Map<string, () => boolean>()
  const { container, unmount } = render(
    <>
      {contents.map((row) => (
        <Row key={row.id} id={row.id} content={row.content} replica={replica} menu={menu} bounds={bounds} />
      ))}
    </>,
  )
  // The first open loads Loro, which takes a while.
  for (let i = 0; i < 300 && contents.some((row) => bounds.get(row.id)?.() !== true); i++) await new Promise((r) => setTimeout(r, 10))
  const el = (id: string): HTMLDivElement => {
    const found = container.querySelector<HTMLDivElement>(`[data-row="${id}"]`)
    if (found === null) throw new Error(`no row ${id}`)
    return found
  }
  return { el, bound: (id) => bounds.get(id)?.() ?? false, replica, sent: bridge.sent, releasedIds: bridge.releasedIds, menu, unmount }
}

/** Two windows on one shared node. */
async function two(): Promise<{ hub: SharedHub; a: Window; b: Window }> {
  const hub = sharedHub(ROWS)
  return { hub, a: await window(hub), b: await window(hub) }
}

/** Text typed into one of the editor's text nodes, the selection left where it is (in the other window). */
function typeInto(node: ChildNode | null | undefined, at: number, text: string): void {
  if (!(node instanceof Text)) throw new Error('no text node there')
  node.insertData(at, text)
}

const caretIn = (el: HTMLElement): number | undefined => {
  const offsets = selectionOffsets(el)
  return offsets !== null && offsets[0] === offsets[1] ? offsets[0] : undefined
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('useSharedText', () => {
  it('shows what one window types in the other, and leaves the typist’s row alone when its own change comes back', async () => {
    const { hub, a, b } = await two()
    expect(a.bound(FERRY)).toBe(true)
    const ferry = a.el(FERRY)
    ferry.focus()
    selectOffsets(ferry, 14, 14)
    for (const ch of ' on Friday') type(ferry, ch)
    const typedNode = ferry.firstChild
    await hub.settle()
    expect(serializeEditorDOM(b.el(FERRY))).toBe('Book the ferry on Friday')
    expect(ferry.firstChild).toBe(typedNode)
    expect(caretIn(ferry)).toBe(24)
    // And back the other way.
    typeInto(b.el(FERRY).firstChild, 0, 'Do: ')
    await hub.settle()
    expect(serializeEditorDOM(ferry)).toBe('Do: Book the ferry on Friday')
  })

  it('draws the copy’s text where the index’s is behind it', async () => {
    const { hub, a } = await two()
    typeInto(a.el(CALL).firstChild, 23, ' today')
    await hub.settle()
    const late = await window(
      hub,
      ROWS.map((row) => (row.id === CALL ? { id: CALL, content: 'Call the harbour office' } : row)),
    )
    expect(serializeEditorDOM(late.el(CALL))).toBe('Call the harbour office today')
  })

  it('keeps the caret beside the same character for text arriving before, at and after it (D7)', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 5, 5) // "Call |the harbour office"
    typeInto(a.el(CALL).firstChild, 0, 'Xx ')
    await hub.settle()
    expect(caretIn(call)).toBe(8)
    typeInto(a.el(CALL).firstChild, 8, 'yy')
    await hub.settle()
    expect(serializeEditorDOM(call)).toBe('Xx Call yythe harbour office')
    expect(caretIn(call)).toBe(8)
    typeInto(a.el(CALL).firstChild, 28, '!')
    await hub.settle()
    expect(caretIn(call)).toBe(8)
    type(call, 'Q')
    await hub.settle()
    expect(serializeEditorDOM(a.el(CALL))).toBe('Xx Call Qyythe harbour office!')
  })

  it('keeps a selected word selected when text arrives at both its ends', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    select(call, 9, 16)
    expect(getSelection()?.toString()).toBe('harbour')
    typeInto(a.el(CALL).firstChild, 0, 'So ')
    await hub.settle()
    typeInto(a.el(CALL).firstChild, 12, 'big ')
    await hub.settle()
    typeInto(a.el(CALL).firstChild, 23, 's')
    await hub.settle()
    expect(serializeEditorDOM(call)).toBe('So Call the big harbours office')
    expect(getSelection()?.toString()).toBe('harbour')
  })

  it('keeps a pill whole on both sides when text is typed right beside it', async () => {
    const { hub, a, b } = await two()
    const pack = a.el(PACK)
    typeInto(pack.childNodes[0], 5, 'the ')
    await hub.settle()
    typeInto(a.el(PACK).childNodes[2], 0, ',')
    await hub.settle()
    for (const w of [a, b]) {
      const pills = w.el(PACK).querySelectorAll('.inline-link')
      expect(pills).toHaveLength(1)
      expect((pills[0] as HTMLElement).dataset['linkId']).toBe(NOTE)
      expect(pills[0]?.textContent).toBe('Camping list')
      expect(serializeEditorDOM(w.el(PACK))).toBe(`Pack the [[id:${NOTE}][Camping list]], and maps`)
    }
  })

  it('counts a pill as long as its label on screen, at the end of a row too (stop condition 4)', async () => {
    const { hub, a, b } = await two()
    const see = b.el(SEE)
    const pill = see.querySelector('.inline-link')
    expect(pill?.textContent).toHaveLength('Camping list'.length)
    // "See " and the pill: 16 visible characters.
    see.focus()
    selectOffsets(see, 16, 16)
    expect(selectionOffsets(see)).toEqual([16, 16])
    // A click past the pill lands after the zero-width space that follows it: one more in the editor's text.
    caretAt(see.lastChild as Text, 1)
    expect(selectionOffsets(see)).toEqual([17, 17])
    typeInto(a.el(SEE).firstChild, 0, 'Do: ')
    await hub.settle()
    expect(caretIn(see)).toBe(20)
    type(see, 'x')
    await hub.settle()
    expect(serializeEditorDOM(a.el(SEE))).toBe(`Do: See [[id:${NOTE}][Camping list]]x`)
  })

  it('holds the other window’s text while an accent is composed, then sends the letter and takes the text (D9)', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 23, 23)
    const sentBefore = b.sent.length
    call.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
    typeInto(call.firstChild, 23, '´')
    typeInto(a.el(CALL).firstChild, 0, 'Now ')
    await hub.settle()
    expect(serializeEditorDOM(call)).toBe('Call the harbour office´')
    expect(b.sent.length).toBe(sentBefore)
    ;(call.firstChild as Text).replaceData(23, 1, 'é')
    selectOffsets(call, 24, 24)
    call.dispatchEvent(new CompositionEvent('compositionend', { data: 'é' }))
    await hub.settle()
    await hub.settle()
    expect(b.sent.length).toBe(sentBefore + 1)
    expect(serializeEditorDOM(call)).toBe('Now Call the harbour officeé')
    expect(serializeEditorDOM(a.el(CALL))).toBe('Now Call the harbour officeé')
    expect(caretIn(call)).toBe(28)
  })

  it('holds the other window’s text through an input method’s steps', async () => {
    const { hub, a, b } = await two()
    const ferry = b.el(FERRY)
    ferry.focus()
    selectOffsets(ferry, 14, 14)
    ferry.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
    const text = ferry.firstChild as Text
    text.insertData(14, 'k')
    text.replaceData(14, 1, 'か')
    text.replaceData(14, 1, 'かん')
    typeInto(a.el(FERRY).firstChild, 0, 'Go: ')
    await hub.settle()
    expect(serializeEditorDOM(ferry)).toBe('Book the ferryかん')
    text.replaceData(14, 2, '漢')
    selectOffsets(ferry, 15, 15)
    ferry.dispatchEvent(new CompositionEvent('compositionend', { data: '漢' }))
    await hub.settle()
    await hub.settle()
    expect(serializeEditorDOM(ferry)).toBe('Go: Book the ferry漢')
    expect(serializeEditorDOM(a.el(FERRY))).toBe('Go: Book the ferry漢')
  })

  it('holds the other window’s text while a menu is open, looking again every 50 ms', async () => {
    const { hub, a, b } = await two()
    b.menu.open = true
    typeInto(a.el(FERRY).firstChild, 14, ' soon')
    await hub.settle()
    await new Promise((r) => setTimeout(r, 70))
    expect(serializeEditorDOM(b.el(FERRY))).toBe('Book the ferry')
    b.menu.open = false
    await new Promise((r) => setTimeout(r, 70))
    expect(serializeEditorDOM(b.el(FERRY))).toBe('Book the ferry soon')
  })

  it('stops sharing a row that gains bold', async () => {
    const { hub, a, b } = await two()
    setEditorContent(b.el(CALL), 'Call the *harbour* office')
    await hub.settle()
    expect(b.releasedIds).toEqual([CALL])
    expect(b.bound(CALL)).toBe(false)
    expect(b.bound(FERRY)).toBe(true)
    typeInto(a.el(CALL).firstChild, 0, 'Now ')
    await hub.settle()
    expect(serializeEditorDOM(b.el(CALL))).toBe('Call the *harbour* office')
  })

  it('lets go of a composition’s hold when the editor goes', async () => {
    const { hub, a, b } = await two()
    b.el(CALL).dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
    b.unmount()
    typeInto(a.el(CALL).firstChild, 0, 'Now ')
    await hub.settle()
    expect(b.replica.row(CALL)?.read().text).toBe('Now Call the harbour office')
  })
})
