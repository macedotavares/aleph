// The names editor opens before its node is read, and its field takes typing
// at once (backlog #2114): a name added then joins the names the node holds.
// And a change made before the editor has read the one before it (backlog
// #2130) keeps both.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { present } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { handOver } from '../lib/hand-over.js'
import { OtherNamesEditor } from './OtherNamesEditor.js'

/** The reads not answered yet, and the lists of names saved. */
const service = vi.hoisted(() => ({ reads: [] as Array<() => void>, saved: [] as string[][], held: ['Clar'] }))

vi.mock('../services/local-data-service.js', () => {
  const data = {
    getBlock: (id: string) =>
      new Promise((resolve) =>
        service.reads.push(() => {
          resolve({ id, content: 'clara', aliases: service.held })
        }),
      ),
    setOtherNames: (_id: string, names: string[]) => {
      service.saved.push(names)
      service.held = names
      return Promise.resolve(names)
    },
  }
  return { localDataService: data, rawLocalDataService: data }
})

afterEach(() => {
  cleanup()
  service.reads.length = 0
  service.saved.length = 0
  service.held = ['Clar']
})

/** Answers every read, the ones a change makes in its turn too, until none is left. */
const answerReads = async () => {
  const settled = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve))
    })
  await settled()
  while (service.reads.length > 0) {
    present(service.reads.shift())()
    await settled()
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

describe('a change made before the last one is read', () => {
  /** The editor on a node whose other name is "Clar", read, and the way to enter a name in it. */
  const opened = async () => {
    render(
      <DataVersionProvider>
        <OtherNamesEditor blockId="clara" anchorEl={document.body} onClose={() => {}} />
      </DataVersionProvider>,
    )
    await answerReads()
    const add = screen.getByLabelText('Add another name')
    return (name: string) => {
      fireEvent.change(add, { target: { value: name } })
      fireEvent.keyDown(add, { key: 'Enter' })
    }
  }

  it('keeps two names entered one right after the other', async () => {
    const enter = await opened()
    enter('Clara Nogueira')
    enter('C. Nogueira')
    await answerReads()
    expect(service.held).toEqual(['Clar', 'Clara Nogueira', 'C. Nogueira'])
  })

  it('keeps a name added right before another is removed', async () => {
    const enter = await opened()
    enter('Clara Nogueira')
    fireEvent.click(screen.getByTitle('Remove this name'))
    await answerReads()
    expect(service.held).toEqual(['Clara Nogueira'])
  })

  it('keeps a name added right before another is edited in place, and says the edit once', async () => {
    const enter = await opened()
    enter('Clara Nogueira')
    const line = screen.getByLabelText('Other name')
    fireEvent.change(line, { target: { value: 'Clarinha' } })
    fireEvent.keyDown(line, { key: 'Enter' })
    fireEvent.keyDown(line, { key: 'Enter' })
    await answerReads()
    expect(service.held).toEqual(['Clarinha', 'Clara Nogueira'])
    expect(service.saved).toHaveLength(2)
  })
})

// Backlog #2297: the window can go with the caret still in a line.
describe('the window going', () => {
  const opened = async () => {
    render(
      <DataVersionProvider>
        <OtherNamesEditor blockId="clara" anchorEl={document.body} onClose={() => {}} />
      </DataVersionProvider>,
    )
    await answerReads()
  }
  const going = async () => {
    const gone = handOver()
    await answerReads()
    await act(() => gone)
  }

  it('saves a name typed and not entered, once', async () => {
    await opened()
    fireEvent.change(screen.getByLabelText('Add another name'), { target: { value: 'Clara Nogueira' } })
    await going()
    expect(service.saved).toEqual([['Clar', 'Clara Nogueira']])
  })

  it('saves a name edited in place, once', async () => {
    await opened()
    fireEvent.change(screen.getByLabelText('Other name'), { target: { value: 'Clarinha' } })
    await going()
    expect(service.saved).toEqual([['Clarinha']])
  })

  it('writes nothing with nothing typed', async () => {
    await opened()
    await going()
    expect(service.saved).toEqual([])
  })
})
