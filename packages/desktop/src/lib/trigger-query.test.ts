import { describe, expect, it } from 'vitest'
import { getCursorOffset, setCursorAt } from './editor-dom.js'
import { enterTakesTag, findTriggerQuery, firstTagIndex, formulaAtQuery, takeOutQuery } from './trigger-query.js'

describe('findTriggerQuery', () => {
  it('opens the tag menu on a # that starts a word', () => {
    expect(findTriggerQuery('#pe', 3)).toEqual({ kind: 'tag', index: 0, query: 'pe', wordStart: true })
    expect(findTriggerQuery('a note #pe', 10)).toEqual({ kind: 'tag', index: 7, query: 'pe', wordStart: true })
  })

  it('opens the mention menu on an @ that starts a word, with a query that may span words', () => {
    expect(findTriggerQuery('see @Ana Mar', 12)).toEqual({ kind: 'mention', index: 4, query: 'Ana Mar', wordStart: true })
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
    expect(findTriggerQuery('@ana #pe', 8)).toEqual({ kind: 'tag', index: 5, query: 'pe', wordStart: true })
    expect(findTriggerQuery('#pe @an', 7)).toEqual({ kind: 'mention', index: 4, query: 'an', wordStart: true })
    expect(findTriggerQuery('#pe @an', 3)).toEqual({ kind: 'tag', index: 0, query: 'pe', wordStart: true })
  })

  it('takes the end of a pill as a word start', () => {
    // `[Zeferino]#pers`: the pill's label precedes the # in the text.
    expect(findTriggerQuery('Zeferino#pers', 13, new Set([8]))).toEqual({ kind: 'tag', index: 8, query: 'pers', wordStart: true })
  })

  it('falls back to an earlier trigger when the nearest stays text', () => {
    expect(findTriggerQuery('#tag a@b', 8)).toBeNull()
    expect(findTriggerQuery('@ana x/y#z', 10)).toEqual({ kind: 'mention', index: 0, query: 'ana x/y#z', wordStart: true })
  })

  it('opens the tag menu on a # inside a word too (your answer, 2026-10-08)', () => {
    expect(findTriggerQuery('C#', 2)).toEqual({ kind: 'tag', index: 1, query: '', wordStart: false })
    expect(findTriggerQuery('in C#lang', 9)).toEqual({ kind: 'tag', index: 4, query: 'lang', wordStart: false })
    expect(findTriggerQuery('@ana x#y', 8)).toEqual({ kind: 'tag', index: 6, query: 'y', wordStart: false })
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
    expect(findTriggerQuery('#2026', 5)).toEqual({ kind: 'tag', index: 0, query: '2026', wordStart: true })
  })

  // FX3, docs/plans/fx3-picking-and-pointing.md 2.1: in a formula `/` divides, `#` starts an error's token, and `@` is the picker's.
  it('in a formula, opens no menu', () => {
    expect(findTriggerQuery('=10 /2', 6, undefined, true)).toBeNull()
    expect(findTriggerQuery('= #REF', 6, undefined, true)).toBeNull()
    expect(findTriggerQuery('=SUM(@Ren', 9, undefined, true)).toBeNull()
    expect(findTriggerQuery('=@Rent', 6, undefined, true)).toBeNull()
    expect(findTriggerQuery('= /bold', 7, undefined, true)).toBeNull()
    // Outside a formula, the same texts open the menus they always did, or none.
    expect(findTriggerQuery('=SUM(@Ren', 9)).toBeNull()
    expect(findTriggerQuery('=@Rent', 6)).toBeNull()
    expect(findTriggerQuery('= #REF', 6)).toEqual({ kind: 'tag', index: 2, query: 'REF', wordStart: true })
  })
})

describe('formulaAtQuery (FX3 2.1)', () => {
  it('finds the @ after anything but a letter or a digit, with what follows it', () => {
    expect(formulaAtQuery('=@', 2, ';')).toEqual({ index: 1, query: '' })
    expect(formulaAtQuery('=SUM(@Gro', 9, ';')).toEqual({ index: 5, query: 'Gro' })
    expect(formulaAtQuery('=1*@8.15', 8, ';')).toEqual({ index: 3, query: '8.15' })
    expect(formulaAtQuery('=1 + @Groceries for', 19, ';')).toEqual({ index: 5, query: 'Groceries for' })
    expect(formulaAtQuery('=[[id:a][A]]+@Re', 16, ';')).toEqual({ index: 13, query: 'Re' })
  })

  it('finds a # the same way, marked for the tags alone (#1576)', () => {
    expect(formulaAtQuery('=ANCESTOR(#mee', 14, ';', '#')).toEqual({ index: 10, query: 'mee', tags: true })
    expect(formulaAtQuery('=C#', 3, ';', '#')).toBeNull()
    expect(formulaAtQuery('=ANCESTOR(#mee)', 15, ';', '#')).toBeNull()
  })

  it('reads up to the caret', () => {
    expect(formulaAtQuery('=SUM(@Gro)', 9, ';')).toEqual({ index: 5, query: 'Gro' })
    expect(formulaAtQuery('=SUM(@Gro)', 5, ';')).toBeNull()
  })

  it('finds none after a letter or a digit, or past a separator, a parenthesis, a quote or a bracket', () => {
    expect(formulaAtQuery('a@b', 3, ';')).toBeNull()
    expect(formulaAtQuery('=A@b', 4, ';')).toBeNull()
    expect(formulaAtQuery('=2@b', 4, ';')).toBeNull()
    expect(formulaAtQuery('=@Rent; x', 9, ';')).toBeNull()
    expect(formulaAtQuery('=@Rent, x', 9, ',')).toBeNull()
    expect(formulaAtQuery('=@Rent, x', 9, ';')).toEqual({ index: 1, query: 'Rent, x' })
    expect(formulaAtQuery('=@Rent)', 7, ';')).toBeNull()
    expect(formulaAtQuery('=@Re(', 5, ';')).toBeNull()
    expect(formulaAtQuery('=@"a', 4, ';')).toBeNull()
    expect(formulaAtQuery('=@a[', 4, ';')).toBeNull()
    expect(formulaAtQuery('=1+2', 4, ';')).toBeNull()
  })
})

describe('the / that opens the row’s actions (K1)', () => {
  it('opens where a word starts, with a query that may span words', () => {
    expect(findTriggerQuery('/turn into', 10)).toEqual({ kind: 'slash', index: 0, query: 'turn into', wordStart: true })
    expect(findTriggerQuery('note /bold', 10)).toEqual({ kind: 'slash', index: 5, query: 'bold', wordStart: true })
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

describe("the tag menu's Enter (your answer, 2026-11-22)", () => {
  it('a # at a word start highlights the first tag, inside a word none while nothing is typed', () => {
    expect(findTriggerQuery('a row #', 7)).toMatchObject({ kind: 'tag', query: '', wordStart: true })
    expect(findTriggerQuery('a row#', 6)).toMatchObject({ kind: 'tag', query: '', wordStart: false })
    expect(firstTagIndex(5, '', true)).toBe(0)
    expect(firstTagIndex(5, '', false)).toBe(-1)
    expect(firstTagIndex(5, 'pe', false)).toBe(0)
    expect(firstTagIndex(0, '', true)).toBe(-1)
  })

  it('Enter takes a highlighted tag with nothing typed, and the typed name or pick otherwise', () => {
    expect(enterTakesTag('', 0)).toBe(true)
    expect(enterTakesTag('', -1)).toBe(false)
    expect(enterTakesTag('pe', -1)).toBe(true)
    expect(enterTakesTag('  ', -1)).toBe(false)
  })
})

describe('takeOutQuery', () => {
  const editor = (text: string, caret: number) => {
    const el = document.createElement('div')
    el.contentEditable = 'true'
    el.textContent = text
    document.body.appendChild(el)
    setCursorAt(el, caret)
    return el
  }

  it('takes the typed query out, its space with it at the end, the caret where it began', () => {
    const el = editor('plan #wor', 9)
    expect(takeOutQuery(el, 5)).toBe(true)
    expect(el.textContent).toBe('plan')
    expect(getCursorOffset(el)).toBe(4)
    el.remove()
  })

  it('leaves the text as it is with no query open', () => {
    const el = editor('plan #wor', 9)
    expect(takeOutQuery(el, -1)).toBe(false)
    expect(el.textContent).toBe('plan #wor')
    el.remove()
  })
})
