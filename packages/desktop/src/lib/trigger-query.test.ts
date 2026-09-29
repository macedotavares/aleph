import { describe, expect, it } from 'vitest'
import { findTriggerQuery } from './trigger-query.js'

describe('findTriggerQuery', () => {
  it('opens the tag menu on a # that starts a word', () => {
    expect(findTriggerQuery('#pe', 3)).toEqual({ kind: 'tag', index: 0, query: 'pe' })
    expect(findTriggerQuery('a note #pe', 10)).toEqual({ kind: 'tag', index: 7, query: 'pe' })
  })

  it('opens the mention menu on an @ that starts a word, with a query that may span words', () => {
    expect(findTriggerQuery('see @Ana Mar', 12)).toEqual({ kind: 'mention', index: 4, query: 'Ana Mar' })
  })

  it("ignores a # inside a URL's fragment and an @ inside an email address", () => {
    const url = 'https://oklch.com/#0.4559,0.1949,271.06,100'
    expect(findTriggerQuery(url, url.length)).toBeNull()
    const mail = 'write to ana@example.org'
    expect(findTriggerQuery(mail, mail.length)).toBeNull()
  })

  it('closes the tag menu at the first space after the name', () => {
    expect(findTriggerQuery('#pessoa e mais', 14)).toBeNull()
    expect(findTriggerQuery('#pessoa ', 8)).toBeNull()
  })

  it('takes the trigger nearest the caret, and only what is before the caret', () => {
    expect(findTriggerQuery('@ana #pe', 8)).toEqual({ kind: 'tag', index: 5, query: 'pe' })
    expect(findTriggerQuery('#pe @an', 7)).toEqual({ kind: 'mention', index: 4, query: 'an' })
    expect(findTriggerQuery('#pe @an', 3)).toEqual({ kind: 'tag', index: 0, query: 'pe' })
  })

  it('takes the end of a pill as a word start', () => {
    // `[Zeferino]#pers`: the pill's label precedes the # in the text.
    expect(findTriggerQuery('Zeferino#pers', 13)).toBeNull()
    expect(findTriggerQuery('Zeferino#pers', 13, new Set([8]))).toEqual({ kind: 'tag', index: 8, query: 'pers' })
  })

  it('falls back to an earlier trigger that starts a word when the nearest does not', () => {
    expect(findTriggerQuery('#tag a@b', 8)).toBeNull()
    expect(findTriggerQuery('@ana x#y', 8)).toEqual({ kind: 'mention', index: 0, query: 'ana x#y' })
  })
})
