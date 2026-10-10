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
    expect(findTriggerQuery('Zeferino#pers', 13, new Set([8]))).toEqual({ kind: 'tag', index: 8, query: 'pers' })
  })

  it('falls back to an earlier trigger when the nearest stays text', () => {
    expect(findTriggerQuery('#tag a@b', 8)).toBeNull()
    expect(findTriggerQuery('@ana x/y#z', 10)).toEqual({ kind: 'mention', index: 0, query: 'ana x/y#z' })
  })

  it('opens the tag menu on a # inside a word too (your answer, 2026-10-08)', () => {
    expect(findTriggerQuery('C#', 2)).toEqual({ kind: 'tag', index: 1, query: '' })
    expect(findTriggerQuery('in C#lang', 9)).toEqual({ kind: 'tag', index: 4, query: 'lang' })
    expect(findTriggerQuery('@ana x#y', 8)).toEqual({ kind: 'tag', index: 6, query: 'y' })
    // The space closes it, as at a word start.
    expect(findTriggerQuery('C# and', 6)).toBeNull()
  })

  it('keeps a # before a digit, in a URL and in a path as text', () => {
    expect(findTriggerQuery('issue#42', 8)).toBeNull()
    expect(findTriggerQuery('issue#4', 7)).toBeNull()
    expect(findTriggerQuery('https://x.com/a#b', 17)).toBeNull()
    expect(findTriggerQuery('see docs/plans/x.md#anchor', 26)).toBeNull()
    expect(findTriggerQuery('file:a#b', 8)).toBeNull()
    // A # at a word start keeps opening before a digit: a tag can be a year.
    expect(findTriggerQuery('#2026', 5)).toEqual({ kind: 'tag', index: 0, query: '2026' })
  })
})

describe('the / that opens the row’s actions (K1)', () => {
  it('opens where a word starts, with a query that may span words', () => {
    expect(findTriggerQuery('/turn into', 10)).toEqual({ kind: 'slash', index: 0, query: 'turn into' })
    expect(findTriggerQuery('note /bold', 10)).toEqual({ kind: 'slash', index: 5, query: 'bold' })
  })

  it('stays text inside a word, a date, a URL or a path', () => {
    for (const text of ['and/or', '9/10', 'https://x.com', '/etc/hosts', 'a / b']) {
      expect(findTriggerQuery(text, text.length), text).toBeNull()
    }
  })

  it('gives way to an @ or a # typed after it', () => {
    expect(findTriggerQuery('/x @ana', 7)?.kind).toBe('mention')
    expect(findTriggerQuery('/x #tag', 7)?.kind).toBe('tag')
  })
})
