// The names editor opens before its node is read, and its field takes typing
// at once (backlog #2114): a name added then joins the names the node holds.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { present } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { OtherNamesEditor } from './OtherNamesEditor.js'

/** The reads not answered yet, and the lists of names saved. */
const service = vi.hoisted(() => ({ reads: [] as Array<() => void>, saved: [] as string[][] }))

vi.mock('../services/local-data-service.js', () => {
  const data = {
    getBlock: (id: string) =>
      new Promise((resolve) =>
        service.reads.push(() => {
          resolve({ id, content: 'clara', aliases: ['Clar'] })
        }),
      ),
    setOtherNames: (_id: string, names: string[]) => {
      service.saved.push(names)
      return Promise.resolve(names)
    },
  }
  return { localDataService: data, rawLocalDataService: data }
})

afterEach(() => {
  cleanup()
  service.reads.length = 0
  service.saved.length = 0
})

const answerReads = async () => {
  while (service.reads.length > 0) {
    await act(async () => {
      present(service.reads.shift())()
      await Promise.resolve()
    })
  }
}

describe('a name added before the node is read', () => {
  it('joins the names the node holds', async () => {
    render(
      <DataVersionProvider>
        <OtherNamesEditor blockId="clara" anchorEl={document.body} onClose={() => {}} />
      </DataVersionProvider>,
    )
    const add = screen.getByLabelText('Add another name')
    fireEvent.change(add, { target: { value: 'Clara Nogueira' } })
    fireEvent.keyDown(add, { key: 'Enter' })
    await answerReads()

    expect(service.saved).toEqual([['Clar', 'Clara Nogueira']])
  })
})
