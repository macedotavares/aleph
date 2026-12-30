import { describe, expect, it } from 'vitest'
import { connectedAppName, isClaudeDesktop, originWords, parseOrigin } from './origin.js'

describe('where a block came from', () => {
  it('reads each origin the drawer holds, with or without the mark of an edit', () => {
    expect(parseOrigin('pasted')).toEqual({ from: 'pasted', edited: false })
    expect(parseOrigin('phone, edited')).toEqual({ from: 'phone', edited: true })
    expect(parseOrigin('mcp Note Helper')).toEqual({ from: 'app', app: 'Note Helper', edited: false })
    expect(parseOrigin('mcp Note Helper, edited')).toEqual({ from: 'app', app: 'Note Helper', edited: true })
    expect(parseOrigin('imported')).toEqual({ from: 'other', edited: false })
  })

  it('says it in words for the tooltip', () => {
    expect(originWords('pasted', undefined)).toBe('Pasted.')
    expect(originWords('phone', '')).toBe('Captured on the phone.')
    expect(originWords('mcp Note Helper, edited', undefined)).toBe('Written by Note Helper, then edited by you.')
    expect(originWords('imported, edited', undefined)).toBe('From imported, edited, then edited by you.')
  })

  it('adds the app that changed the block since the last edit, with or without an origin', () => {
    expect(originWords('pasted', 'Note Helper')).toBe('Pasted. Changed by Note Helper since your last edit.')
    expect(originWords(undefined, 'Note Helper')).toBe('Changed by Note Helper since your last edit.')
  })

  it('names the app a person knows in a row written before its name was cleaned (#2283)', () => {
    expect(originWords('mcp local-agent-mode-aleph-dev', undefined)).toBe('Written by Claude.')
    expect(originWords(undefined, 'local-agent-mode-aleph')).toBe('Changed by Claude since your last edit.')
  })

  it('says nothing for a block typed by hand that no app changed', () => {
    expect(originWords(undefined, undefined)).toBeNull()
    expect(originWords('', '')).toBeNull()
  })
})

describe('the name of an app that writes through a connection (#2283)', () => {
  it.each(['claude-ai', 'claude-desktop', 'claude-code', 'Claude Code', 'Claude', 'local-agent-mode', 'local-agent-mode-aleph', 'local-agent-mode-aleph-dev'])(
    'is Claude for %s',
    (client) => {
      expect(connectedAppName(client)).toBe('Claude')
      expect(connectedAppName(client, 'Some title')).toBe('Claude')
    },
  )

  it.each([
    ['cursor-vscode', '', 'Cursor'],
    ['zed', '', 'Zed'],
    ['note-helper', 'Note Helper', 'Note Helper'],
    ['note-helper-mcp-client', '', 'Note helper'],
    ['mcp-client', '', 'Mcp client'],
    ['Visual Studio Code', '', 'Visual Studio Code'],
    ['notes', '', 'notes'],
    ['Note\nHelper', '', 'Note Helper'],
    ['claude-notes', '', 'Claude notes'],
    ['', '', ''],
  ])('reads %s, titled %s, as %s', (client, title, known) => {
    expect(connectedAppName(client, title)).toBe(known)
  })

  it('knows Claude Desktop from Claude’s other apps', () => {
    expect(['Claude', 'claude-ai', 'claude-desktop', 'local-agent-mode-aleph-dev'].every(isClaudeDesktop)).toBe(true)
    expect(['claude-code', 'Claude Code', 'cursor', 'local-agent', ''].some(isClaudeDesktop)).toBe(false)
  })
})
