// The edited times a window heard apart from their rows (#1910, `lib/edited-times.ts`): a landing tells only those
// showing a node whose time moved, and a time said again tells no one.
import { describe, expect, it } from 'vitest'
import { editedAtOf, landEdited, subscribeEdited } from './edited-times.js'

describe('the edited times heard apart from their rows', () => {
  it('keeps each node’s time, and tells only those showing a node whose time moved', () => {
    const heard: string[] = []
    const stopA = subscribeEdited('node-a', () => heard.push('a'))
    const stopB = subscribeEdited('node-b', () => heard.push('b'))
    expect(editedAtOf('node-a')).toBeUndefined()
    landEdited(new Map([['node-a', 5000]]))
    expect(editedAtOf('node-a')).toBe(5000)
    expect(heard).toEqual(['a'])
    // The same time said again moves nothing.
    landEdited(new Map([['node-a', 5000]]))
    expect(heard).toEqual(['a'])
    stopA()
    landEdited(
      new Map([
        ['node-a', 6000],
        ['node-b', 7000],
      ]),
    )
    expect(heard).toEqual(['a', 'b'])
    expect(editedAtOf('node-a')).toBe(6000)
    stopB()
  })
})
