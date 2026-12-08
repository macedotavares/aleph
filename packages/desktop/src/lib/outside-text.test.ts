import { describe, it, expect } from 'vitest'
import { outsideTextAction, type OutsideAction, type OutsideSource } from './outside-text.js'

describe('outsideTextAction', () => {
  const base = { dom: 'alpha', seen: 'alpha', text: 'alpha!', lastStored: null as string | null, busy: false, source: 'window' as OutsideSource }
  const cases: Array<[string, Partial<typeof base>, OutsideAction]> = [
    ['the editor already shows the text', { text: 'alpha' }, 'agree'],
    ['busy, this window', { busy: true }, 'skip'],
    ['busy, the file', { busy: true, source: 'file' }, 'skip'],
    ['busy, another device', { busy: true, source: 'device' }, 'keep-copy'],
    ['the DOM moved since the read, this window', { dom: 'alphab' }, 'skip'],
    ['the DOM moved since the read, another device', { dom: 'alphab', source: 'device' }, 'keep-copy'],
    ['the text is what its own save stored, this window', { lastStored: 'alpha!' }, 'skip'],
    ['the text is what its own save stored, the file', { lastStored: 'alpha!', source: 'file' }, 'take'],
    ['nothing stored yet', { lastStored: null }, 'take'],
  ]
  for (const [name, over, want] of cases) {
    it(name, () => {
      expect(outsideTextAction({ ...base, ...over })).toBe(want)
    })
  }
})
