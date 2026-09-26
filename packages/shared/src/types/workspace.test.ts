import { describe, expect, it } from 'vitest'
import { workspaceName } from './workspace.js'

describe('workspaceName', () => {
  it('names a workspace by its file, without .org', () => {
    expect(workspaceName('/Users/me/Notes/ACME.org')).toBe('ACME')
    expect(workspaceName('C:\\notes\\work.ORG')).toBe('work')
    expect(workspaceName('journal.org')).toBe('journal')
  })

  it('keeps a name that would be left empty, and any other extension', () => {
    expect(workspaceName('/tmp/.org')).toBe('.org')
    expect(workspaceName('/tmp/notes.txt')).toBe('notes.txt')
  })
})
