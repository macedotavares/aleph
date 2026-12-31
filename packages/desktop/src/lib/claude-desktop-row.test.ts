// Settings › Connections' row for Claude Desktop (docs/plans/claude-desktop-setup.md):
// in each state, the words it says, its tag and the buttons it offers; when Claude
// last called, in words; and a failed write said in place of the state's words.

import { describe, expect, it } from 'vitest'
import type { ClaudeDesktop, ClaudeDesktopState } from '@aleph/shared'
import { claudeDesktopRow, hasEntry } from './claude-desktop-row.js'

const of = (state: ClaudeDesktopState, failed: ClaudeDesktop['failed'] = null): ClaudeDesktop => ({ state, failed })
const NOW = new Date(2026, 11, 24, 16, 30).getTime()
const buttons = (cd: ClaudeDesktop) => {
  const { setUp, show, remove, warning } = claudeDesktopRow(cd, NOW, true)
  return { setUp, show, remove, warning }
}

describe('the row for Claude Desktop', () => {
  it('offers Set up, Update or Set up again, the trash icon while Aleph is in the file, and Show in Finder for a file it can’t read', () => {
    expect(buttons(of({ kind: 'not-set-up' }))).toEqual({ setUp: 'Set up', show: false, remove: false, warning: false })
    expect(buttons(of({ kind: 'set-up' }))).toEqual({ setUp: null, show: false, remove: true, warning: false })
    expect(buttons(of({ kind: 'waiting' }))).toEqual({ setUp: null, show: false, remove: true, warning: false })
    expect(buttons(of({ kind: 'connected', at: NOW }))).toEqual({ setUp: null, show: false, remove: true, warning: false })
    expect(buttons(of({ kind: 'out-of-date' }))).toEqual({ setUp: 'Update', show: false, remove: true, warning: false })
    expect(buttons(of({ kind: 'taken-out' }))).toEqual({ setUp: 'Set up again', show: false, remove: false, warning: false })
    for (const problem of ['not-json', 'not-settings', 'refused'] as const) {
      expect(buttons(of({ kind: 'unreadable', problem }))).toEqual({ setUp: null, show: true, remove: false, warning: true })
    }
  })

  it('says the button changes Claude’s own file and keeps the rest, that Claude has to be quit, and what may have taken Aleph out', () => {
    const says = (state: ClaudeDesktopState) => claudeDesktopRow(of(state), NOW, true).description
    expect(says({ kind: 'not-set-up' })).toBe(
      'Adds Aleph to Claude’s own settings file and keeps everything else in the file as it was. Claude reads the file when it opens, so quit Claude and open it again afterwards.',
    )
    expect(says({ kind: 'waiting' })).toBe(
      'Aleph is in Claude’s settings, and Claude reads them when it opens. Quit Claude and open it again, since closing its window leaves Claude running with the settings it had.',
    )
    expect(says({ kind: 'set-up' })).toBe('Aleph is in Claude’s settings. Claude hasn’t connected since Aleph opened.')
    expect(says({ kind: 'out-of-date' })).toBe(
      'Claude’s settings for Aleph are out of date, because Aleph moved or its token changed. Update them, then quit Claude and open it again.',
    )
    expect(says({ kind: 'taken-out' })).toMatch(
      /^Aleph is no longer in Claude’s settings\. Claude may have taken it out when it saved its own settings, or a policy on this (Mac|PC|computer) may have removed it\.$/,
    )
    expect(says({ kind: 'unreadable', problem: 'not-json' })).toBe(
      'Aleph can’t read Claude’s settings file because its text isn’t valid JSON, so Aleph leaves the file as it is until it’s fixed.',
    )
  })

  it('says when Claude last reached Aleph: today by the time, yesterday, and further back by the day', () => {
    const says = (at: Date) => claudeDesktopRow(of({ kind: 'connected', at: at.getTime() }), NOW, true).description
    expect(says(new Date(2026, 11, 24, 9, 5))).toBe('Claude is connected, and last reached Aleph at 09:05.')
    expect(says(new Date(2026, 11, 23, 22, 40))).toBe('Claude is connected, and last reached Aleph yesterday at 22:40.')
    expect(says(new Date(2026, 11, 21, 8, 0))).toMatch(/^Claude is connected, and last reached Aleph on Monday, 21 December( 2026)? at 08:00\.$/)
  })

  it('says a write that failed in place of the state’s words, a refusal as a warning with Show in Finder', () => {
    const refused = claudeDesktopRow(of({ kind: 'not-set-up' }, 'refused'), NOW, true)
    expect(refused).toMatchObject({ setUp: 'Set up', show: true, warning: true })
    expect(refused.description).toMatch(/didn’t let Aleph change Claude’s settings file, so the file is as it was\. Check its permissions in /)
    const busy = claudeDesktopRow(of({ kind: 'out-of-date' }, 'busy'), NOW, true)
    expect(busy).toMatchObject({ setUp: 'Update', show: false, warning: false, remove: true })
    expect(busy.description).toBe('Aleph didn’t change Claude’s settings file because something else kept changing it at the same time. Try again in a moment.')
    // A file Aleph can't read says so, whatever the write said.
    expect(claudeDesktopRow(of({ kind: 'unreadable', problem: 'not-json' }, 'refused'), NOW, true).description).toMatch(/isn’t valid JSON/)
  })

  it('names each state in one tag, amber for what waits on you and red only for a file Aleph can’t open', () => {
    const tag = (state: ClaudeDesktopState, failed: ClaudeDesktop['failed'] = null, mcp = true) => {
      const { status } = claudeDesktopRow(of(state, failed), NOW, mcp)
      return status === null ? null : `${status.tone}: ${status.label}`
    }
    expect(tag({ kind: 'not-set-up' })).toBeNull()
    expect(tag({ kind: 'set-up' })).toBe('attention: Waiting for Claude')
    expect(tag({ kind: 'waiting' })).toBe('attention: Restart Claude')
    expect(tag({ kind: 'connected', at: NOW })).toBe('success: Connected')
    expect(tag({ kind: 'out-of-date' })).toBe('attention: Needs update')
    expect(tag({ kind: 'taken-out' })).toBe('attention: Removed')
    for (const problem of ['not-json', 'not-settings', 'refused'] as const) {
      expect(tag({ kind: 'unreadable', problem })).toBe('error: Can’t open settings')
    }
    expect(tag({ kind: 'not-set-up' }, 'refused')).toBe('error: Can’t open settings')
    expect(tag({ kind: 'out-of-date' }, 'busy')).toBe('attention: Try again')
    // The connection off, the entry still in Claude's file.
    for (const state of [{ kind: 'set-up' }, { kind: 'waiting' }, { kind: 'connected', at: NOW }, { kind: 'out-of-date' }] as const) {
      expect(tag(state, null, false)).toBe('neutral: Off')
    }
    // A write that failed says so with the connection off too.
    expect(tag({ kind: 'set-up' }, 'refused', false)).toBe('error: Can’t open settings')
    expect(tag({ kind: 'set-up' }, 'busy', false)).toBe('attention: Try again')
  })

  it('says, with the switch off, that Claude can’t reach Aleph and how to let it, and keeps the words its Update button and a failed write need', () => {
    const cd = (state: ClaudeDesktopState, failed: ClaudeDesktop['failed'] = null) => of(state, failed)
    for (const state of [{ kind: 'set-up' }, { kind: 'waiting' }, { kind: 'connected', at: NOW }] as const) {
      const off = claudeDesktopRow(cd(state), NOW, false)
      expect(off.description).toBe(
        'Aleph is in Claude’s settings, but Claude can’t reach it while AI apps are switched off. Turn on “Let AI apps connect” to let it.',
      )
      expect(off.remove).toBe(true)
    }
    for (const kept of [
      cd({ kind: 'out-of-date' }),
      cd({ kind: 'connected', at: NOW }, 'busy'),
      cd({ kind: 'connected', at: NOW }, 'refused'),
      cd({ kind: 'taken-out' }),
    ]) {
      expect(claudeDesktopRow(kept, NOW, false).description).toBe(claudeDesktopRow(kept, NOW, true).description)
    }
  })

  it('stays, with the switch off, while Aleph’s entry is in the file', () => {
    expect([of({ kind: 'set-up' }), of({ kind: 'waiting' }), of({ kind: 'connected', at: NOW }), of({ kind: 'out-of-date' })].every(hasEntry)).toBe(true)
    expect([of({ kind: 'not-set-up' }), of({ kind: 'taken-out' }), of({ kind: 'unreadable', problem: 'refused' })].some(hasEntry)).toBe(false)
  })
})
