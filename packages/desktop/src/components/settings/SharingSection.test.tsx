import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SharingResult } from '@aleph/shared'
import { SharingSection } from './SharingSection.js'

// Settings › Sharing's one row (docs/plans/shared-node.md, step 9, D40): the
// relay new shared nodes go through. Addresses are invented.

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

/** The main process: `own` is the app's relay, `saved` the one Settings keeps. */
function fakeRelay(own: string | null, saved: string | null = null) {
  const fake = { saved, set: [] as string[] }
  vi.stubGlobal('aleph', {
    onSharingChanged: () => () => {},
    sharingProfile: () => Promise.resolve({ ready: true, name: null, relay: fake.saved ?? own }),
    sharingSetRelay: (url: string): Promise<SharingResult> => {
      fake.set.push(url)
      fake.saved = url === '' ? null : url
      return Promise.resolve({ ok: true })
    },
  })
  return fake
}

async function show() {
  render(<SharingSection />)
  await settle()
  return screen.getByRole<HTMLInputElement>('textbox', { name: 'Relay' })
}

async function type(field: HTMLInputElement, value: string) {
  fireEvent.change(field, { target: { value } })
  fireEvent.keyDown(field, { key: 'Enter' })
  await settle()
}

describe('Settings › Sharing', () => {
  it('shows the relay the app was started with, and keeps the one typed', async () => {
    const fake = fakeRelay('wss://relay.example')
    const field = await show()
    expect(field.value).toBe('wss://relay.example')
    expect(field.placeholder).toBe('Relay address…')
    await type(field, ' wss://other.example ')
    expect(fake.set).toEqual(['wss://other.example'])
    expect(field.value).toBe('wss://other.example')
  })

  it('keeps nothing for a field left as it was', async () => {
    const fake = fakeRelay('wss://relay.example')
    fireEvent.blur(await show())
    await settle()
    expect(fake.set).toEqual([])
  })

  it('refuses an address the app won’t connect to, and leaves it in the field', async () => {
    const fake = fakeRelay(null)
    const field = await show()
    expect(field.value).toBe('')
    await type(field, 'ws://relay.example')
    expect(screen.getByRole('alert').textContent).toBe(
      'Aleph can’t use that address. A relay’s address starts with wss://, or with ws:// on this computer or a .local name.',
    )
    // The app's refusal line, under the help, which stays.
    expect(screen.getByRole('alert').className).toBe('publish-refusal')
    expect(screen.getByText(/^Changes to your shared nodes go through this server/)).toBeTruthy()
    expect(field.value).toBe('ws://relay.example')
    expect(fake.set).toEqual([])
    await type(field, 'ws://localhost:8787')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(fake.set).toEqual(['ws://localhost:8787'])
  })

  it('goes back to the app’s relay when the field is emptied', async () => {
    const fake = fakeRelay('wss://relay.example', 'wss://other.example')
    const field = await show()
    await type(field, '')
    expect(fake.set).toEqual([''])
    expect(field.value).toBe('wss://relay.example')
  })
})
