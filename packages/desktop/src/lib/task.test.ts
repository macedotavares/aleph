import { describe, expect, it } from 'vitest'
import { afterClick, afterCmdEnter, countTasks, typedTaskPrefix } from './task.js'

describe('task gestures (O8)', () => {
  it('Cmd+Enter cycles: a box, ticked, taken off', () => {
    expect(afterCmdEnter(null)).toBe('todo')
    expect(afterCmdEnter('todo')).toBe('done')
    expect(afterCmdEnter('done')).toBeNull()
  })

  it('a click ticks and unticks', () => {
    expect(afterClick('todo')).toBe('done')
    expect(afterClick('done')).toBe('todo')
  })

  it('a prefix counts only when the caret has just finished it, first on the row', () => {
    expect(typedTaskPrefix('[] ', 3)).toBe(3)
    expect(typedTaskPrefix('[ ] pack', 4)).toBe(4)
    expect(typedTaskPrefix('TODO call mom', 5)).toBe(5)
    expect(typedTaskPrefix('TODO call mom', 13)).toBe(0)
    expect(typedTaskPrefix('todo ', 5)).toBe(0)
    expect(typedTaskPrefix('see [] ', 7)).toBe(0)
  })

  it('counts the tasks directly under a row', () => {
    const rows = [{ block: { task: 'done' as const } }, { block: { task: 'todo' as const } }, { block: {} }]
    expect(countTasks(rows)).toEqual({ done: 1, total: 2 })
    expect(countTasks([])).toEqual({ done: 0, total: 0 })
  })
})
