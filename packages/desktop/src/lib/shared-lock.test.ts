// What a shared node takes no change to yet is refused in one place, and never
// offered first (backlog #2195). The toast's own words and its one showing are
// held in `components/outline-item/SharedMarks.test.tsx`.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHARED_NOT_YET, SHARED_VIEW_ONLY } from '@aleph/shared'
import { ignoreTrigger, offeredTrigger } from './ignored-triggers.js'
import { addTag } from './ipc.js'
import { noTagHere, sharedTakes } from './shared-lock.js'
import { currentToast, dismissToast } from './toast.js'

afterEach(() => {
  vi.unstubAllGlobals()
  const shown = currentToast()
  if (shown) dismissToast(shown.id)
})

const REFUSED = `AppError: InvalidInput: ${SHARED_NOT_YET}`

describe('a change the main process refused in a shared node', () => {
  it('says why, whichever call made it, and the caller still hears the refusal', async () => {
    vi.stubGlobal('aleph', { invoke: () => Promise.reject(new Error(`Error invoking remote method 'aleph:add_tag': ${REFUSED}`)) })
    await expect(addTag('row', 'errand')).rejects.toThrow(SHARED_NOT_YET)
    expect(currentToast()?.text).toBe(SHARED_NOT_YET)
  })

  it('tells someone who can only view the node that, in place of what it takes', async () => {
    vi.stubGlobal('aleph', { invoke: () => Promise.reject(new Error(`AppError: InvalidInput: ${SHARED_VIEW_ONLY}`)) })
    await expect(addTag('row', 'errand')).rejects.toThrow(SHARED_VIEW_ONLY)
    expect(currentToast()?.text).toBe('You can view this node. Its owner can let you edit it.')
  })

  it('leaves any other failure to its caller', async () => {
    vi.stubGlobal('aleph', { invoke: () => Promise.reject(new Error('NotFound: no such block')) })
    await expect(addTag('row', 'errand')).rejects.toThrow('no such block')
    expect(currentToast()).toBeNull()
  })
})

describe('what a menu offers in a shared node', () => {
  it('leaves out what changes more than the text, on the node and in it', () => {
    for (const id of ['add-tag', 'add-field', 'note', 'checkbox', 'icon', 'turn-into-search', 'view', 'unwrap', 'set-field-0'])
      expect([sharedTakes(id, false), sharedTakes(id, true)], id).toEqual([false, false])
  })

  it('leaves the shared node its own place, which is the member’s, and no row inside it', () => {
    for (const id of ['wrap', 'pin']) expect([sharedTakes(id, false), sharedTakes(id, true)], id).toEqual([true, false])
  })

  it('offers Move to… and Duplicate on a row inside it to someone who can edit it, and not to someone who can only view', () => {
    for (const id of ['move-to', 'duplicate']) {
      expect([sharedTakes(id, false), sharedTakes(id, true), sharedTakes(id, true, true)], id).toEqual([true, true, true])
      expect(sharedTakes(id, true, false), id).toBe(false)
    }
  })

  it('keeps what changes nothing of the node', () => {
    for (const id of ['copy-link', 'history', 'share', 'open-in-new-tab', 'show-in-graph']) expect(sharedTakes(id, true), id).toBe(true)
  })
})

describe('a # where a row takes no tag', () => {
  it('is refused once, as it is typed, and not again at each letter after it', () => {
    const refuse = vi.fn()
    for (const query of ['', 't', 'tr']) expect(noTagHere(query, refuse)).toBeNull()
    expect(refuse).toHaveBeenCalledTimes(1)
  })
  it('opens nothing on the row, where @ still opens its list and a dismissed trigger stays dismissed', () => {
    const refuseTag = vi.fn()
    const at = (kind: 'tag' | 'mention', index: number) => ({ kind, index, query: '', wordStart: true })
    ignoreTrigger('row', 'mention', 9)
    const row = { blockId: 'row', mentions: true, refuseTag }
    expect([offeredTrigger(at('tag', 0), row), offeredTrigger(at('mention', 0), row)?.kind, offeredTrigger(at('mention', 9), row)]).toEqual([
      null,
      'mention',
      null,
    ])
    expect(refuseTag).toHaveBeenCalledTimes(1)
    expect(offeredTrigger(at('mention', 0), { ...row, mentions: false })).toBeNull()
    expect(offeredTrigger(at('tag', 0), { blockId: 'row', mentions: true })?.kind).toBe('tag')
  })
})
