import { render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'
import { caretAt, select, type } from '../../test-support/editor-fixtures.js'
import { recordingService } from '../../test-support/recording-service.js'
import { hubLabel, sharedHub, type SharedHub } from '../../test-support/shared-copies.js'
import { selectionOffsets, selectOffsets, serializeEditorDOM, setEditorContent, toggleEmphasis } from '../lib/editor-dom.js'
import { beginTextEdit, flushTextEdit, historyStore, settleTextEdit, updateTextEdit } from '../services/history/index.js'
import type { SharedReplica } from '../services/shared-replica.js'
import { savesThroughCopy, useSharedText } from './useSharedText.js'

// A row editor bound to the window's copy of a shared node
// (docs/plans/shared-node.md, D14 to D18): two windows on one node, as Ana
// and Bea would each see it. Examples are invented.

const LIST = '33333333-3333-4333-8333-333333333333'
const FERRY = 'row-ferry'
const PACK = 'row-pack'
const CALL = 'row-call'
const SEE = 'row-see'

const ROWS = [
  { id: FERRY, content: 'Book the ferry' },
  { id: PACK, content: `Pack [[id:${LIST}][Camping list]] and maps` },
  { id: CALL, content: 'Call the harbour office' },
  { id: SEE, content: `See [[id:${LIST}][Camping list]]` },
]
hubLabel(LIST, 'Camping list')

interface Window {
  el(id: string): HTMLDivElement
  bound(id: string): boolean
  othersIn(id: string): boolean
  replica: SharedReplica
  sent: Uint8Array[]
  menu: { open: boolean }
  unmount(): void
}

function Row(props: {
  id: string
  content: string
  replica: SharedReplica
  menu: { open: boolean }
  bounds: Map<string, () => boolean>
  others: Map<string, () => boolean>
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const shared = useSharedText(ref, props.id, () => props.menu.open, props.replica)
  props.bounds.set(props.id, shared.bound)
  props.others.set(props.id, shared.othersIn)
  // The row's text as the index holds it, drawn before the hook's effect runs, as the first paint draws it.
  const mount = (node: HTMLDivElement | null) => {
    ref.current = node
    if (node !== null && !node.hasChildNodes()) setEditorContent(node, props.content)
  }
  return <div ref={mount} data-row={props.id} contentEditable suppressContentEditableWarning tabIndex={-1} />
}

/** A window showing the node's rows (as its index holds them, `contents`), bound once its copy opens. */
async function window(hub: SharedHub, contents = ROWS, who?: { person: string; device: string }): Promise<Window> {
  const { replica, sent } = hub.window(who)
  const menu = { open: false }
  const bounds = new Map<string, () => boolean>()
  const others = new Map<string, () => boolean>()
  const { container, unmount } = render(
    <>
      {contents.map((row) => (
        <Row key={row.id} id={row.id} content={row.content} replica={replica} menu={menu} bounds={bounds} others={others} />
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
  return { el, bound: (id) => bounds.get(id)?.() ?? false, othersIn: (id) => others.get(id)?.() ?? false, replica, sent, menu, unmount }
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

/** Types ` today` at the end of "Call the harbour office", as the row editor hears it. */
function typeToday(el: HTMLElement): void {
  el.focus()
  selectOffsets(el, 23, 23)
  beginTextEdit(CALL, 'Call the harbour office')
  for (const ch of ' today') {
    type(el, ch)
    updateTextEdit(CALL, serializeEditorDOM(el))
  }
}

/** Cmd+B from `from` to `to`, as the row editor runs it: the typing before it ends, the marks change, and their own step ends, all in the one key. */
function pressBold(el: HTMLElement, from: number, to: number): void {
  select(el, from, to)
  settleTextEdit(CALL, serializeEditorDOM(el))
  toggleEmphasis(el, 'bold')
  updateTextEdit(CALL, serializeEditorDOM(el))
  settleTextEdit(CALL, serializeEditorDOM(el))
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('useSharedText', () => {
  it('shows what one window types in the other, and leaves the typist’s row alone when its own change comes back', async () => {
    const { hub, a, b } = await two()
    expect(a.bound(FERRY)).toBe(true)
    expect(a.el(FERRY).dataset['shared']).toBe('bound')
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

  it('binds nothing, and saves as before, where no node is shared', async () => {
    const hub = sharedHub(ROWS)
    const { replica } = hub.nothingShared()
    const bounds = new Map<string, () => boolean>()
    render(<Row id={FERRY} content="Book the ferry" replica={replica} menu={{ open: false }} bounds={bounds} others={new Map()} />)
    await new Promise((r) => setTimeout(r, 30))
    expect(bounds.get(FERRY)?.()).toBe(false)
    expect(document.querySelector('[data-shared]')).toBeNull()
    expect(savesThroughCopy(FERRY)).toBe(false)
  })

  // SN2 step 4: Enter in a bound row writes the new row into the copy first, so its editor binds in the frame it mounts.
  it('binds the editor of a row made at the key as it mounts, and what is typed in it reaches the other window', async () => {
    const { hub, a, b } = await two()
    const made = '019b5a10-0000-7000-8000-00000000b002'
    a.replica.atKey({ made: [{ id: made, parent: CALL, content: 'Bring the tickets', at: Date.parse('2026-12-30T10:15:00Z') }], texts: [] })
    const bounds = new Map<string, () => boolean>()
    const { container } = render(<Row id={made} content="Bring the tickets" replica={a.replica} menu={a.menu} bounds={bounds} others={new Map()} />)
    expect(bounds.get(made)?.()).toBe(true)
    const el = present(container.querySelector<HTMLDivElement>(`[data-row="${made}"]`))
    typeInto(el.firstChild, 'Bring the tickets'.length, ' and the map')
    await hub.settle()
    expect(hub.mainText(made)).toBe('Bring the tickets and the map')
    // Bea's copy holds the row's text too; her outline draws the row once its place reaches her index.
    expect(b.replica.row(made)?.read().text).toBe('Bring the tickets and the map')
    expect(serializeEditorDOM(el)).toBe('Bring the tickets and the map')
  })

  it('draws the copy’s text where the index’s is behind it', async () => {
    const { hub, a } = await two()
    typeInto(a.el(CALL).firstChild, 23, ' today')
    await hub.settle()
    const late = await window(hub)
    expect(serializeEditorDOM(late.el(CALL))).toBe('Call the harbour office today')
  })

  it('keeps the caret beside the same character for text arriving before, at and after it (D15)', async () => {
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

  // Ana splits "Call the harbour office" after "Call the", as Enter writes it at the key: the new row, and the row cut to its head.
  const split = (window: Window, made: string, head: string, tail: string) =>
    window.replica.atKey({ made: [{ id: made, parent: CALL, content: tail, at: Date.parse('2026-12-31T10:15:00Z') }], texts: [{ id: CALL, content: head }] })
  const MADE = '019b5a10-0000-7000-8000-00000000b003'
  /** Bea's list draws the new row. */
  const drawMade = (b: Window, content: string, id = MADE): HTMLDivElement => {
    const { container } = render(<Row id={id} content={content} replica={b.replica} menu={b.menu} bounds={new Map()} others={new Map()} />)
    return present(container.querySelector<HTMLDivElement>(`[data-row="${id}"]`))
  }

  it('moves the caret with its letters into the row a split makes, once that row is drawn (#2356)', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 16, 16) // "Call the harbour| office"
    split(a, MADE, 'Call the', 'harbour office')
    await hub.settle()
    expect(serializeEditorDOM(call)).toBe('Call the')
    // Ana types in the new row before Bea's list draws it: the caret keeps its letter.
    present(a.replica.row(MADE)).write({ text: 'the harbour office', spans: [] }, 4)
    await hub.settle()
    const made = drawMade(b, 'the harbour office')
    expect(document.activeElement).toBe(made)
    expect(caretIn(made)).toBe('the harbour'.length)
  })

  it('follows the letters through a second split, of the row the first one made a moment before', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 20, 20) // "Call the harbour off|ice"
    split(a, MADE, 'Call the', 'harbour office')
    await hub.settle()
    const first = drawMade(b, 'harbour office')
    expect(caretIn(first)).toBe('harbour off'.length)
    const second = '019b5a10-0000-7000-8000-00000000b004'
    a.replica.atKey({
      made: [{ id: second, parent: CALL, content: 'office', at: Date.parse('2026-12-31T10:15:00Z') }],
      texts: [{ id: MADE, content: 'harbour' }],
    })
    await hub.settle()
    const last = drawMade(b, 'office', second)
    expect(document.activeElement).toBe(last)
    expect(caretIn(last)).toBe('off'.length)
  })

  it('moves a selection with its letters too, and leaves a caret before the split where it was', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 9, 16) // "harbour"
    split(a, MADE, 'Call the', 'harbour office')
    await hub.settle()
    const made = drawMade(b, 'harbour office')
    expect(document.activeElement).toBe(made)
    expect(selectionOffsets(made)).toEqual([0, 7])

    const again = await two()
    const kept = again.b.el(CALL)
    kept.focus()
    selectOffsets(kept, 8, 8) // "Call the| harbour office"
    split(again.a, MADE, 'Call the', 'harbour office')
    await again.hub.settle()
    drawMade(again.b, 'harbour office')
    expect(document.activeElement).toBe(kept)
    expect(caretIn(kept)).toBe(8)
  })

  it('leaves the caret where Bea put it when she types before the new row is drawn, and when Ana only deletes the letters', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 16, 16)
    split(a, MADE, 'Call the', 'harbour office')
    await hub.settle()
    type(call, '!')
    await hub.settle()
    drawMade(b, 'harbour office')
    expect(document.activeElement).toBe(call)
    expect(serializeEditorDOM(call)).toBe('Call the!')

    selectOffsets(call, 9, 9)
    present(a.replica.row(CALL)).write({ text: 'Call', spans: [] }, 4)
    await hub.settle()
    expect(document.activeElement).toBe(call)
    expect(caretIn(call)).toBe(4)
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
      expect((pills[0] as HTMLElement).dataset['linkId']).toBe(LIST)
      expect(pills[0]?.textContent).toBe('Camping list')
      expect(serializeEditorDOM(w.el(PACK))).toBe(`Pack the [[id:${LIST}][Camping list]], and maps`)
    }
  })

  it('draws a mention from the other window with its label once the index gives it, and a node it doesn’t hold as a private node', async () => {
    const { hub, a, b } = await two()
    const tent = '44444444-4444-4444-8444-444444444444'
    const garden = '55555555-5555-4555-8555-555555555555'
    hubLabel(tent, 'Tent repairs')
    // Bea mentions a node both windows' index holds, and one only hers does: Ana's window asks its index for each label.
    setEditorContent(b.el(FERRY), `Book the ferry, [[id:${tent}][Tent repairs]] and [[id:${garden}][Garden jobs]]`)
    await hub.settle()
    await hub.settle()
    const pills = Array.from(a.el(FERRY).querySelectorAll('.inline-link'), (pill) => pill.textContent)
    expect(pills).toEqual(['Tent repairs', 'private node'])
  })

  it('counts a pill as one character of the shared text, at the end of a row too', async () => {
    const { hub, a, b } = await two()
    const see = b.el(SEE)
    see.focus()
    // A click past the pill lands after the zero-width space that follows it.
    caretAt(see.lastChild as Text, 1)
    typeInto(a.el(SEE).firstChild, 0, 'Do: ')
    await hub.settle()
    type(see, 'x')
    await hub.settle()
    expect(serializeEditorDOM(a.el(SEE))).toBe(`Do: See [[id:${LIST}][Camping list]]x`)
    expect(hub.mainText(SEE)).toBe('Do: See \uFFFCx')
  })

  it('keeps bold over the word when the other window types inside it meanwhile', async () => {
    const { hub, a, b } = await two()
    // Ana makes "harbour" bold while Bea, not yet hearing it, types inside the word.
    setEditorContent(a.el(CALL), 'Call the *harbour* office')
    typeInto(b.el(CALL).firstChild, 12, 'x')
    await hub.settle()
    expect(serializeEditorDOM(a.el(CALL))).toBe('Call the *harxbour* office')
    expect(serializeEditorDOM(b.el(CALL))).toBe('Call the *harxbour* office')
  })

  it('holds the other window’s text while an accent is composed, then lands the letter beside the letters it was typed beside (D16)', async () => {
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
    expect(b.sent.length).toBe(sentBefore + 1)
    expect(serializeEditorDOM(call)).toBe('Now Call the harbour officeé')
    expect(serializeEditorDOM(a.el(CALL))).toBe('Now Call the harbour officeé')
    expect(caretIn(call)).toBe(28)
  })

  it('draws another row at once while a composition holds one', async () => {
    const { hub, a, b } = await two()
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 23, 23)
    call.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
    typeInto(call.firstChild, 23, '´')
    typeInto(a.el(FERRY).firstChild, 14, ' at noon')
    await hub.settle()
    expect(serializeEditorDOM(b.el(FERRY))).toBe('Book the ferry at noon')
    expect(serializeEditorDOM(call)).toBe('Call the harbour office´')
    ;(call.firstChild as Text).replaceData(23, 1, 'é')
    call.dispatchEvent(new CompositionEvent('compositionend', { data: 'é' }))
    await hub.settle()
    expect(serializeEditorDOM(a.el(CALL))).toBe('Call the harbour officeé')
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

  it('lands a held row’s text as the editor goes', async () => {
    const { hub, a, b } = await two()
    b.el(CALL).dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
    b.unmount()
    typeInto(a.el(CALL).firstChild, 0, 'Now ')
    await hub.settle()
    expect(b.replica.row(CALL)?.read().text).toBe('Now Call the harbour office')
  })

  it('undoes Ana’s typing through the app’s history and keeps Bea’s, saving nothing through the data service (D17)', async () => {
    const hub = sharedHub(ROWS)
    // The history asks the copies of the window opened last: Ana's.
    const b = await window(hub)
    const a = await window(hub)
    historyStore.clear()
    const recorder = recordingService()
    historyStore.setRawService(recorder.service)
    expect(savesThroughCopy(CALL)).toBe(true)
    const call = a.el(CALL)
    call.focus()
    selectOffsets(call, 23, 23)
    beginTextEdit(CALL, 'Call the harbour office')
    for (const ch of ' today') type(call, ch)
    await hub.settle()
    updateTextEdit(CALL, serializeEditorDOM(call))
    flushTextEdit()
    typeInto(b.el(CALL).firstChild, 0, 'Bea: ')
    await hub.settle()
    expect(serializeEditorDOM(call)).toBe('Bea: Call the harbour office today')
    await historyStore.undo()
    await hub.settle()
    expect(serializeEditorDOM(call)).toBe('Bea: Call the harbour office')
    expect(serializeEditorDOM(b.el(CALL))).toBe('Bea: Call the harbour office')
    await historyStore.redo()
    await hub.settle()
    expect(serializeEditorDOM(b.el(CALL))).toBe('Bea: Call the harbour office today')
    expect(recorder.calls.filter((c) => c.method === 'updateBlock')).toEqual([])
  })

  it('undoes a mark and then the typing before it, and redoes them in order (#2111)', async () => {
    const hub = sharedHub(ROWS)
    const b = await window(hub)
    const a = await window(hub)
    historyStore.clear()
    historyStore.setRawService(recordingService().service)
    const both = () => [a, b].map((w) => serializeEditorDOM(w.el(CALL)))
    typeToday(a.el(CALL))
    await hub.settle()
    pressBold(a.el(CALL), 9, 16)
    await hub.settle()
    expect(both()).toEqual(Array(2).fill('Call the *harbour* office today'))
    await historyStore.undo()
    await hub.settle()
    expect(both()).toEqual(Array(2).fill('Call the harbour office today'))
    await historyStore.undo()
    await hub.settle()
    expect(both()).toEqual(Array(2).fill('Call the harbour office'))
    await historyStore.redo()
    await hub.settle()
    expect(both()).toEqual(Array(2).fill('Call the harbour office today'))
    await historyStore.redo()
    await hub.settle()
    expect(both()).toEqual(Array(2).fill('Call the *harbour* office today'))
  })

  it('undoes a mark and the typing before it around what Bea typed between them, and keeps hers (#2111)', async () => {
    const hub = sharedHub(ROWS)
    const b = await window(hub)
    const a = await window(hub)
    historyStore.clear()
    historyStore.setRawService(recordingService().service)
    typeToday(a.el(CALL))
    await hub.settle()
    typeInto(b.el(CALL).firstChild, 0, 'Bea: ')
    await hub.settle()
    pressBold(a.el(CALL), 14, 21)
    await hub.settle()
    expect(serializeEditorDOM(b.el(CALL))).toBe('Bea: Call the *harbour* office today')
    await historyStore.undo()
    await historyStore.undo()
    await hub.settle()
    for (const w of [a, b]) expect(serializeEditorDOM(w.el(CALL))).toBe('Bea: Call the harbour office')
    await historyStore.redo()
    await historyStore.redo()
    await hub.settle()
    for (const w of [a, b]) expect(serializeEditorDOM(w.el(CALL))).toBe('Bea: Call the *harbour* office today')
  })

  it('shows Bea’s caret in Ana’s copy at the offset it has in hers (D18)', async () => {
    const hub = sharedHub(ROWS)
    const a = await window(hub, ROWS, { person: 'ana', device: 'ana-mac' })
    const b = await window(hub, ROWS, { person: 'bea', device: 'bea-mac' })
    const call = b.el(CALL)
    call.focus()
    selectOffsets(call, 9, 16)
    document.dispatchEvent(new Event('selectionchange'))
    await hub.settle()
    expect(a.replica.row(CALL)?.carets()).toEqual([{ person: 'bea', device: 'bea-mac', start: 9, end: 16 }])
    call.blur()
    await hub.settle()
    expect(a.replica.row(CALL)?.carets()).toEqual([])
  })

  it('says while another member’s caret is in the row, so leaving it keeps a space they typed at its end', async () => {
    const hub = sharedHub(ROWS)
    const a = await window(hub, ROWS, { person: 'ana', device: 'ana-mac' })
    const b = await window(hub, ROWS, { person: 'bea', device: 'bea-mac' })
    expect(a.othersIn(FERRY)).toBe(false)
    const ferry = b.el(FERRY)
    ferry.focus()
    selectOffsets(ferry, 14, 14)
    document.dispatchEvent(new Event('selectionchange'))
    await hub.settle()
    expect(a.othersIn(FERRY)).toBe(true)
    expect(a.othersIn(CALL)).toBe(false)
    // Her own caret is no one else's.
    expect(b.othersIn(FERRY)).toBe(false)
    ferry.blur()
    await hub.settle()
    expect(a.othersIn(FERRY)).toBe(false)
  })
})
