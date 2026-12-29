import { describe, expect, it } from 'vitest'
import type { SharedNodeDetails } from '@aleph/shared'
import { byMeLine, publicNodes } from './network-words.js'

const node = (over: Partial<SharedNodeDetails>): SharedNodeDetails =>
  ({ audience: 'people', members: [{ person: 'b', role: 'edit', name: 'Bob Tan' }], ...over }) as SharedNodeDetails

describe('the line over a node in By me', () => {
  it('names nobody: a node only named people are in has none (backlog #2162)', () => {
    expect(byMeLine(node({}), undefined)).toBeNull()
    expect(byMeLine(node({ audience: 'link-edit' }), 'changed')).toBe('Anyone with the link can edit')
  })

  it('says that whoever only reads has the latest, by the link or on the public page, and leaves waiting changes to the row’s Release changes…', () => {
    expect(byMeLine(node({ audience: 'link-view', released: { at: 0, changed: 0 } }), undefined)).toBe('Anyone with the link can view · up to date')
    expect(byMeLine(node({ audience: 'everyone' }), 'changed')).toBe('Everyone can view')
    expect(byMeLine(undefined, 'in-step')).toBe('Everyone can view · up to date')
    expect(byMeLine(undefined, undefined)).toBe('Everyone can view')
  })
})

it('counts someone’s public nodes', () => {
  expect([0, 1, 1200].map(publicNodes)).toEqual(['Nothing public yet', '1 public node', '1,200 public nodes'])
})
