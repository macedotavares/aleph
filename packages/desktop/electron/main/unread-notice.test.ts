// The notice for a file or folder the session can't read (macedotavares/aleph-backlog#1362,
// docs/plans/unread-toast.md): each path is told once a session, sorted, and a window that
// starts later takes what no window heard.

import { describe, expect, it, vi } from 'vitest'
import { createUnreadNotices } from './unread-notice.js'

describe('the notice of an unread file', () => {
  it('tells the fresh paths once, sorted, and nothing the second time', () => {
    const hear = vi.fn(() => true)
    const notices = createUnreadNotices(hear)
    const found = new Map([
      ['library/b.org', 'EACCES'],
      ['a.org', 'EIO'],
    ])
    notices.note(found)
    expect(hear).toHaveBeenCalledTimes(1)
    expect(hear).toHaveBeenCalledWith([
      { path: 'a.org', code: 'EIO' },
      { path: 'library/b.org', code: 'EACCES' },
    ])
    notices.note(found)
    expect(hear).toHaveBeenCalledTimes(1)
  })

  it('queues what no window heard, and gives it once to the next to ask', () => {
    const notices = createUnreadNotices(() => false)
    notices.note(new Map([['a.org', 'EACCES']]))
    expect(notices.take()).toEqual([{ path: 'a.org', code: 'EACCES' }])
    expect(notices.take()).toEqual([])
  })

  it('tells a path no more when it comes with another code, or comes back after it was gone', () => {
    const hear = vi.fn(() => true)
    const notices = createUnreadNotices(hear)
    notices.note(new Map([['a.org', 'EACCES']]))
    notices.note(new Map([['a.org', 'EIO']]))
    notices.note(new Map())
    notices.note(new Map([['a.org', 'EACCES']]))
    expect(hear).toHaveBeenCalledTimes(1)
  })

  it('tells only the paths it has not told', () => {
    const hear = vi.fn(() => true)
    const notices = createUnreadNotices(hear)
    notices.note(new Map([['a.org', 'EACCES']]))
    notices.note(
      new Map([
        ['a.org', 'EACCES'],
        ['b.org', 'EIO'],
      ]),
    )
    expect(hear).toHaveBeenLastCalledWith([{ path: 'b.org', code: 'EIO' }])
  })

  it('forgets the told paths and the queue on a reset', () => {
    const hear = vi.fn(() => false)
    const notices = createUnreadNotices(hear)
    notices.note(new Map([['a.org', 'EACCES']]))
    notices.reset()
    expect(notices.take()).toEqual([])
    notices.note(new Map([['a.org', 'EACCES']]))
    expect(hear).toHaveBeenCalledTimes(2)
  })

  it('calls nothing for no entries', () => {
    const hear = vi.fn(() => true)
    createUnreadNotices(hear).note(new Map())
    expect(hear).not.toHaveBeenCalled()
  })
})
