// What an editor saves when an undo or redo puts its text back (backlog
// #2353): nothing, since the replay stored it. A save still waiting goes
// before the replay, an editor typed into during one saves what is put back,
// and a refused replay gives the editors the stored text again. The note's
// editor is the stand-in here; a row's is held by e2e/undo-writes.spec.ts.

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const setBlockNote = vi.fn((_id: string, note: string) => Promise.resolve(note))
vi.mock('../local-data-service.js', () => ({
  rawLocalDataService: { setBlockNote: (id: string, note: string) => setBlockNote(id, note), historyCut: () => Promise.resolve() },
  localDataService: {},
}))

const { useBlockNote } = await import('../../hooks/useBlockNote.js')
const { holdDomWrites, releaseDomWrites, sendPendingSaves, setNoteDomContent, forgetTyping, revertNoteDomContent } = await import('./dom-writes.js')

const sent = () => setBlockNote.mock.calls.map((c) => c[1])

/** A note's editor, wired to its hook as `BlockNote` wires it. */
function noteEditor() {
  const el = document.createElement('textarea')
  el.dataset['noteFor'] = 'note-1'
  document.body.append(el)
  const hook = renderHook(() => useBlockNote('note-1'))
  el.addEventListener('input', (e) => {
    hook.result.current.change(el.value, e)
  })
  const type = (text: string) => {
    act(() => {
      el.value = text
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  return { el, type, unmount: hook.unmount }
}

const settle = () => act(() => vi.advanceTimersByTimeAsync(1000))

describe('text put back into an editor', () => {
  let editor: ReturnType<typeof noteEditor>
  beforeEach(() => {
    vi.useFakeTimers()
    setBlockNote.mockClear()
    editor = noteEditor()
  })
  afterEach(() => {
    editor.unmount()
    editor.el.remove()
    vi.useRealTimers()
  })

  it('is shown and not saved again, and typing after it saves as before', async () => {
    act(() => {
      setNoteDomContent('note-1', 'first draft')
    })
    await settle()
    expect(editor.el.value).toBe('first draft')
    expect(sent()).toEqual([])
    editor.type('first draft, longer')
    await settle()
    expect(sent()).toEqual(['first draft, longer'])
  })

  it('drops a save of older text still waiting', async () => {
    editor.type('typed just now')
    act(() => {
      setNoteDomContent('note-1', 'first draft')
    })
    await settle()
    expect(sent()).toEqual([])
  })

  it('leaves a waiting save to go before the replay, once', async () => {
    editor.type('typed just now')
    act(() => {
      sendPendingSaves()
    })
    expect(sent()).toEqual(['typed just now'])
    await settle()
    expect(sent()).toEqual(['typed just now'])
  })

  it('is saved when the editor was typed into while the replay ran', async () => {
    const writes: Array<() => void> = []
    holdDomWrites(writes)
    setNoteDomContent('note-1', 'first draft')
    releaseDomWrites()
    editor.type('typed during the replay')
    await settle()
    act(() => {
      for (const write of writes) write()
      forgetTyping()
    })
    await settle()
    expect(sent()).toEqual(['typed during the replay', 'first draft'])
  })

  it('goes back to the stored text when the replay is refused, unless typed over', async () => {
    act(() => {
      setNoteDomContent('note-1', 'put back')
    })
    act(() => {
      revertNoteDomContent('note-1', 'put back', 'stored')
    })
    expect(editor.el.value).toBe('stored')
    editor.type('typed over')
    act(() => {
      revertNoteDomContent('note-1', 'put back', 'stored')
    })
    expect(editor.el.value).toBe('typed over')
    await settle()
    expect(sent()).toEqual(['typed over'])
  })
})
