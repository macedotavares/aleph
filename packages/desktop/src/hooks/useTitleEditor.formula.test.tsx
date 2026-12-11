// A hoisted formula's title is its row's editor's text (FX2,
// docs/plans/fx2-formula-rows.md 2.5): shown at the workspace's marks, saved
// in the one form the index and the file keep, shown again at new marks with
// the caret kept, and with no `#` menu. Before, the title showed the stored
// form and saved what was typed as it stood.
//
// A formula in a title's sentence (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// step 11): a plain title draws it as a chip, shown at the workspace's marks
// and saved in the stored form; a formula's title and a tag's name draw its
// `{=` as text. Before, a formula's title drew a `{=` inside its strings as a
// chip.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render } from '@testing-library/react'
import { useRef } from 'react'
import { DEFAULT_WORKSPACE_SETTINGS, FORMULA_KIND, type WorkspaceSettings } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { getCursorOffset, serializeEditorDOM, setCursorAt, setCursorAtEnd, setEditorContent } from '../lib/editor-dom.js'
import { changeWorkspaceSettings, loadWorkspaceSettings } from '../lib/workspace-settings.js'
import { useTitleEditor } from './useTitleEditor.js'

type UpdateBlock = (blockId: string, content: string) => Promise<{ id: string; content: string }>

const { updateBlock, PRICE } = vi.hoisted(() => ({ updateBlock: vi.fn<UpdateBlock>(), PRICE: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b' }))

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: vi.fn(() => Promise.resolve({ id: PRICE, content: 'Price', aliases: [] })),
    isBlockTrashed: vi.fn(() => Promise.resolve(false)),
  },
  rawLocalDataService: {
    historyCut: vi.fn(() => Promise.resolve()),
    settleLabels: vi.fn(() => Promise.resolve(null)),
    updateBlock,
  },
}))

const LINK = `[[id:${PRICE}][Price]]`
const COMMA = { decimalMark: ',', separator: ';' } as const
const POINT = { decimalMark: '.', separator: ',' } as const

/** A workspace whose numbers are `numbers`, as the window reads it at its boot. */
function workspace(numbers: WorkspaceSettings['numbers']): void {
  const kept: WorkspaceSettings = { ...DEFAULT_WORKSPACE_SETTINGS, numbers }
  vi.stubGlobal('aleph', {
    workspaceSettingsSync: () => kept,
    setWorkspaceSettings: () => Promise.resolve(null),
    onWorkspaceSettingsChanged: () => () => {},
  })
  loadWorkspaceSettings()
}

beforeEach(() => {
  updateBlock.mockImplementation((id, content) => Promise.resolve({ id, content }))
})

afterEach(() => {
  updateBlock.mockReset()
  vi.unstubAllGlobals()
})

/** A hoisted title of `kind` holding `content`, its editable and its handlers handed back. */
function mount(content: string, kind: string | null = FORMULA_KIND, isTagTitle = false) {
  const setTagQuery = vi.fn<React.Dispatch<React.SetStateAction<string | null>>>()
  const api = { el: null as HTMLDivElement | null, blur: () => {}, setTagQuery }
  function Title() {
    const ref = useRef<HTMLDivElement>(null)
    const editor = useTitleEditor({
      ref,
      blockId: 'title-block',
      block: { id: 'title-block', kind, content } as Parameters<typeof useTitleEditor>[0]['block'],
      isTagTitle,
      tagMenu: {
        tagQuery: null,
        setTagQuery,
        setTagWordStart: () => {},
        tagAnchorRef: { current: -1 },
        tagResults: [],
        selectedTagIndex: 0,
        closeTag: () => {},
        menuKey: () => false,
      },
      taskPrefixRef: { current: null },
      addTag: () => Promise.resolve(null),
      promptRequired: () => {},
    })
    api.blur = editor.handleBlur
    return <div ref={ref} contentEditable suppressContentEditableWarning onInput={editor.handleInput} />
  }
  const { container } = render(
    <DataVersionProvider>
      <Title />
    </DataVersionProvider>,
  )
  api.el = container.querySelector<HTMLDivElement>('[contenteditable]')
  return api as typeof api & { el: HTMLDivElement }
}

/** Types `text` over the title's, the caret at its end, then leaves the title. */
async function typeAndLeave(title: ReturnType<typeof mount>, text: string): Promise<void> {
  await act(async () => {
    setEditorContent(title.el, text)
    setCursorAtEnd(title.el)
    fireEvent.input(title.el)
    title.blur()
    await Promise.resolve()
  })
}

describe('a hoisted formula’s title in a workspace with a comma decimal mark', () => {
  it('shows the stored formula at the workspace’s marks', () => {
    workspace(COMMA)
    const title = mount(`=0.23*${LINK}+SUM(1;2.5)`)
    expect(serializeEditorDOM(title.el)).toBe(`=0,23*${LINK}+SUM(1;2,5)`)
  })

  it('saves what is typed in the stored form, with a point', async () => {
    workspace(COMMA)
    const title = mount(`=1*${LINK}`)
    await typeAndLeave(title, `=0,23*${LINK}`)
    expect(updateBlock).toHaveBeenLastCalledWith('title-block', `=0.23*${LINK}`, null, { labelsLater: true })
  })

  it('saves the text it showed as the text it was given', async () => {
    workspace(COMMA)
    const stored = `=0.23*${LINK}+SUM(1;2.5)`
    const title = mount(stored)
    await typeAndLeave(title, serializeEditorDOM(title.el))
    expect(updateBlock).toHaveBeenLastCalledWith('title-block', stored, null, { labelsLater: true })
  })

  it('shows the formula again at a new decimal mark, the caret kept', async () => {
    workspace(POINT)
    const title = mount('=0.23*4')
    title.el.focus()
    setCursorAt(title.el, 4)
    await act(async () => {
      await changeWorkspaceSettings({ numbers: COMMA }, () => Promise.resolve(null))
    })
    expect(serializeEditorDOM(title.el)).toBe('=0,23*4')
    expect(getCursorOffset(title.el)).toBe(4)
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('types # as a character: no tag menu opens', async () => {
    workspace(COMMA)
    const title = mount('=1')
    await typeAndLeave(title, '=1 #ab')
    expect(title.setTagQuery).not.toHaveBeenCalled()
  })

  it('leaves a plain title’s text as typed, and its # menu', async () => {
    workspace(COMMA)
    const title = mount('Prices', null)
    expect(serializeEditorDOM(title.el)).toBe('Prices')
    await typeAndLeave(title, 'Prices 0,23 #ab')
    expect(updateBlock).toHaveBeenLastCalledWith('title-block', 'Prices 0,23 #ab', null, { labelsLater: true })
    expect(title.setTagQuery).toHaveBeenCalledWith('ab')
  })
})

describe('a formula in a title’s sentence (FX5 step 11)', () => {
  const chips = (el: HTMLElement) => el.querySelectorAll('.inline-formula').length

  it('draws a plain title’s formula as a chip at the workspace’s marks, and saves it in the stored form', async () => {
    workspace(COMMA)
    const title = mount('Costs {=1.5+2} in all', null)
    expect(chips(title.el)).toBe(1)
    expect(title.el.querySelector('.formula-body')?.textContent).toBe('1,5+2')
    await typeAndLeave(title, serializeEditorDOM(title.el))
    expect(updateBlock).toHaveBeenLastCalledWith('title-block', 'Costs {=1.5+2} in all', null, { labelsLater: true })
  })

  it('draws a `{=` inside a formula title’s string as text', () => {
    workspace(POINT)
    const title = mount('="a {=1} b"')
    expect(chips(title.el)).toBe(0)
    expect(title.el.textContent).toBe('="a {=1} b"')
  })

  it('makes `{=}` open from `{` then `=` typed, as a row does, and saves it as a formula (backlog #1565)', async () => {
    workspace(POINT)
    const title = mount('Budget {', null)
    title.el.focus()
    // The caret after the `{` typed, in its text, where the browser leaves it.
    window.getSelection()?.collapse(title.el.firstChild, 'Budget {'.length)
    await act(async () => {
      title.el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '=', bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    const chip = title.el.querySelector('.inline-formula')
    expect(chip?.classList.contains('is-open')).toBe(true)
    expect(window.getSelection()?.anchorNode?.parentElement?.closest('.formula-body')).not.toBeNull()
    expect(serializeEditorDOM(title.el)).toBe('Budget {=}')
    expect(updateBlock).toHaveBeenLastCalledWith('title-block', 'Budget {=}', null, { labelsLater: true })
  })

  it('draws a `{=` in a tag’s name as text', () => {
    workspace(POINT)
    const title = mount('budget {=1}', null, true)
    expect(chips(title.el)).toBe(0)
  })
})
