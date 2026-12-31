// Settings › Storage (backlog #2299): the Unused row keeps its Clean up
// button in every state, disabled while there is nothing to move, so no row
// on the page is one you can't act on; the folder's file count is a fact,
// shown in Settings › About.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { AssetStorageStats } from '@aleph/shared'

const read = vi.hoisted(() => ({ stats: null as AssetStorageStats | null }))
vi.mock('../../hooks/useAssetStorageStats.js', () => ({ useAssetStorageStats: () => ({ stats: read.stats, refresh: () => {} }) }))
vi.mock('../../lib/record-activity.js', () => ({ useRecordActivity: () => true, setRecordActivity: () => {} }))

import { StorageSection } from './StorageSection.js'

const cleanUp = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Clean up…' })
const unused = () => screen.getByText('Unused').closest('.settings-item')?.textContent

afterEach(cleanup)

describe('Settings › Storage', () => {
  it('offers Clean up while there is an unused file', () => {
    read.stats = { files: 3, bytes: 300, unused: [{ name: 'a.png', bytes: 100 }], held: null }
    render(<StorageSection />)
    expect(cleanUp().disabled).toBe(false)
    expect(screen.queryByText('In the workspace folder')).toBeNull()
  })

  it('keeps the button, disabled, while the folder is counted, with nothing unused, and while another computer looks after the files', () => {
    read.stats = null
    const counting = render(<StorageSection />)
    expect(cleanUp().disabled).toBe(true)
    expect(unused()).toBe('UnusedCounting…Clean up…')
    counting.unmount()

    read.stats = { files: 3, bytes: 300, unused: [], held: null }
    const none = render(<StorageSection />)
    expect(cleanUp().disabled).toBe(true)
    expect(unused()).toBe('UnusedEvery file here is linked from a node.Clean up…')
    none.unmount()

    read.stats = { files: 3, bytes: 300, unused: [], held: 'not-writer' }
    render(<StorageSection />)
    expect(cleanUp().disabled).toBe(true)
    expect(unused()).toContain('Another computer looks after these files. Clean up from there.')
  })
})
