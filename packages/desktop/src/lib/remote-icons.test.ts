import { describe, expect, it, vi } from 'vitest'
import { remoteRowId } from '@aleph/shared'
import { remoteIcon, subscribeRemoteIcons, withRemoteIcons } from './remote-icons.js'

const at = (id: string) => remoteRowId({ domain: 'pub.example', author: 'a'.repeat(64), id })

describe('the icons of other people’s nodes', () => {
  it('are taken from each answer that brings their rows, and told once for each change', () => {
    const heard = vi.fn()
    const off = subscribeRemoteIcons(heard)
    const rows = [{ block: { id: at('walks'), content: 'Walks to take', icon: '🥾' }, tags: [] }, { block: { id: at('hill'), content: 'The hill' } }]
    expect(withRemoteIcons(rows)).toBe(rows)
    withRemoteIcons(rows)
    expect([remoteIcon(at('walks')), remoteIcon(at('hill')), heard.mock.calls.length]).toEqual(['🥾', undefined, 1])
    withRemoteIcons({ id: at('walks'), content: 'Walks to take' })
    expect([remoteIcon(at('walks')), heard.mock.calls.length]).toEqual([undefined, 2])
    off()
  })

  it('leave the reader’s own nodes to their own list', () => {
    withRemoteIcons({ id: 'mine', content: 'Mine', icon: '🌱' })
    expect(remoteIcon('mine')).toBeUndefined()
  })
})
