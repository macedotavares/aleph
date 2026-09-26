import { describe, expect, it } from 'vitest'
import { parse } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { parseTaskKeyword, taskKeywordPrefix } from './task-keyword.js'
import { ROOT_BLOCK_ID } from './types.js'

describe('the task keyword (O8)', () => {
  it('reads TODO and DONE first on the heading, and nothing else', () => {
    expect(parseTaskKeyword('TODO Buy milk')).toEqual({ task: 'todo', content: 'Buy milk' })
    expect(parseTaskKeyword('DONE Call the plumber')).toEqual({ task: 'done', content: 'Call the plumber' })
    expect(parseTaskKeyword('TODO')).toEqual({ task: 'todo', content: '' })
    // Exactly one space is the keyword's; more are the text's.
    expect(parseTaskKeyword('TODO  indented')).toEqual({ task: 'todo', content: ' indented' })
    for (const text of ['todo Buy milk', 'Todo Buy milk', 'NEXT thing', 'Buy milk TODO', 'TODOs for today', 'DONE:']) {
      expect(parseTaskKeyword(text)).toEqual({ task: null, content: text })
    }
  })

  it('writes the keyword and its space', () => {
    expect(taskKeywordPrefix('todo')).toBe('TODO ')
    expect(taskKeywordPrefix('done')).toBe('DONE ')
    expect(taskKeywordPrefix(null)).toBe('')
    expect(taskKeywordPrefix(undefined)).toBe('')
  })

  it('parses a task heading with tags and a note', () => {
    const [root, task] = parse('* Root\n** DONE Call the plumber  :home:\nbring the key\n')
    expect(root?.task).toBeNull()
    expect(task).toMatchObject({ task: 'done', content: 'Call the plumber', tags: ['home'], note: 'bring the key' })
  })
})

describe('a task through the writer (O8)', () => {
  function write(content: string, task: 'todo' | 'done' | null, extra: (d: ReturnType<typeof emptySerializeData>) => void = () => {}) {
    const data = emptySerializeData()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
    data.blocks.set('t', [content, 0])
    data.children.set(ROOT_BLOCK_ID, ['t'])
    if (task !== null) data.taskStates.set('t', task)
    extra(data)
    return serialize(data)
  }

  it('puts the keyword between the stars and the text, before the tags', () => {
    const text = write('Buy milk', 'todo', d => d.tags.set('t', ['errand']))
    expect(text).toContain('\n** TODO Buy milk  :errand:\n')
  })

  it('earns no drawer of its own', () => {
    expect(write('Buy milk', 'done')).toMatch(/\n\*\* DONE Buy milk\n$/)
  })

  it('keeps a drawer on a task whose text is a sole link, so it stays a block', () => {
    const text = write('[[id:aaaaaaaa-0000-4000-a000-000000000001][Plato]]', 'todo')
    expect(text).toContain('** TODO [[id:aaaaaaaa-0000-4000-a000-000000000001][Plato]]\n:PROPERTIES:\n:ID: t\n')
  })

  it('round-trips an empty task byte for byte', () => {
    const text = write('', 'todo')
    expect(text).toContain('\n** TODO \n')
    const [, back] = parse(text)
    expect(back).toMatchObject({ task: 'todo', content: '' })
  })
})
