// Enter in a row's @ and # menus before the search has answered for what is
// typed (backlog #2176): it takes the match for what was typed, and never
// makes a second node or tag because the list was late. Every example is
// invented.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { localDataService } from '../services/local-data-service.js'
import { mockedMethod } from '../../test-support/mocked-method.js'
import { blockRow } from '../../test-support/block-rows.js'
import { useMentionTagPopups } from './useMentionTagPopups.js'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { searchBlocks: vi.fn(), recentBlocks: vi.fn(), searchTags: vi.fn() },
}))

mockedMethod(localDataService, 'recentBlocks').mockResolvedValue([])
mockedMethod(localDataService, 'searchBlocks').mockImplementation(async (q: string) => (q === 'Season' ? [blockRow('season')] : []))
mockedMethod(localDataService, 'searchTags').mockImplementation(async (q: string) => ['source', 'season'].filter((t) => t.includes(q)))

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

function open() {
  const acts = {
    insertMention: vi.fn(),
    insertReference: vi.fn(),
    applyTagAndAdd: vi.fn(),
    createTagFromQuery: vi.fn(),
    createAndMentionBlock: vi.fn(),
  }
  function Row({ mention, tag }: { mention: string | null; tag: string | null }) {
    const menus = useMentionTagPopups({ blockId: 'row', mentionQuery: mention, tagQuery: tag, ...acts })
    return <div data-testid="row" onKeyDown={(e) => void menus.handlePopupKeys(e)} />
  }
  const view = render(<Row mention={null} tag={null} />)
  const type = (mention: string | null, tag: string | null) => {
    view.rerender(<Row mention={mention} tag={tag} />)
  }
  // False once the key is taken: its default is prevented.
  const press = (key: string) => !fireEvent.keyDown(view.getByTestId('row'), { key })
  return { ...acts, type, press }
}

afterEach(cleanup)

describe('Enter in a row menu before the list has answered', () => {
  it('links the node typed, and makes no second one', async () => {
    const { type, press, insertMention, createAndMentionBlock } = open()
    type('', null)
    await settle()
    type('Season', null)
    expect(press('Enter')).toBe(true)
    await settle(50)
    expect(createAndMentionBlock).not.toHaveBeenCalled()
    expect(insertMention).toHaveBeenCalledWith('season', expect.any(String))
    expect(insertMention.mock.calls).toHaveLength(1)
  })

  it('applies the tag typed, not the first of the older matches', async () => {
    const { type, press, applyTagAndAdd, createTagFromQuery } = open()
    type(null, '')
    await settle()
    type(null, 'season')
    expect(press('Enter')).toBe(true)
    await settle(50)
    expect(applyTagAndAdd.mock.calls).toEqual([['season']])
    expect(createTagFromQuery).not.toHaveBeenCalled()
  })
})
