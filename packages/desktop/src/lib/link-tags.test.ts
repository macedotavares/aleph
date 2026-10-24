// The tags the window holds for its links (EA6, ./link-tags.ts): a row holds
// its links' while it shows, the newest read wins, and what was read for a
// link no row holds gives way to a row's and goes when the link does.

import { afterEach, describe, expect, it } from 'vitest'
import { forgetLinkTags, holdLinkTags, knowsLinkTags, linkTagsSnapshot, noteLinkTags, readLinkIds } from './link-tags.js'

const releases: Array<() => void> = []
const hold = (links: Record<string, readonly string[] | null>) => {
  const release = holdLinkTags(links)
  releases.push(release)
  return release
}

afterEach(() => {
  for (const release of releases.splice(0)) release()
  forgetLinkTags(new Set())
})

describe('the link tags', () => {
  it('holds a node while a row linking to it shows, however many do', () => {
    const one = hold({ ana: ['pessoa'] })
    const two = hold({ ana: ['pessoa'], rio: null })
    expect(linkTagsSnapshot()).toEqual(new Map([['ana', ['pessoa']], ['rio', null]]))
    one()
    expect(knowsLinkTags('ana')).toBe(true)
    two()
    expect(knowsLinkTags('ana')).toBe(false)
    expect(linkTagsSnapshot().size).toBe(0)
  })

  it("takes the newest row's read of a node", () => {
    hold({ ana: ['pessoa'] })
    hold({ ana: ['pessoa', 'colega'] })
    expect(linkTagsSnapshot().get('ana')).toEqual(['pessoa', 'colega'])
  })

  it("keeps what was read for a link no row holds until the link goes, and gives way to a row's", () => {
    noteLinkTags({ ana: ['pessoa'], rio: [] })
    expect(readLinkIds().sort()).toEqual(['ana', 'rio'])
    forgetLinkTags(new Set(['ana']))
    expect(readLinkIds()).toEqual(['ana'])
    hold({ ana: ['colega'] })
    expect(readLinkIds()).toEqual([])
    expect(linkTagsSnapshot().get('ana')).toEqual(['colega'])
    // A read never overwrites what a row holds.
    noteLinkTags({ ana: ['pessoa'] })
    expect(linkTagsSnapshot().get('ana')).toEqual(['colega'])
  })

  it('gives the same snapshot until something changes', () => {
    hold({ ana: ['pessoa'] })
    const first = linkTagsSnapshot()
    expect(linkTagsSnapshot()).toBe(first)
    hold({ rio: [] })
    expect(linkTagsSnapshot()).not.toBe(first)
  })
})
