import { describe, expect, it } from 'vitest'
import { hostTimeZone } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { parseTaskKeyword, taskKeywordPrefix } from './task-keyword.js'
import { ROOT_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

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
    const data = emptySerializeData(ZONE)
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

  it('carries the keyword on its heading, and its drawer like every row', () => {
    expect(write('Buy milk', 'done')).toMatch(/\n\*\* DONE Buy milk\n:PROPERTIES:\n:ID: t\n/)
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

describe("a done task's CLOSED line (O8b)", () => {
  it('reads it directly under the heading, in local time', () => {
    const [, task] = parse('* Root\n** DONE Call the plumber\nCLOSED: [2026-09-26 Sat 14:05]\nbring the key\n')
    expect(task?.closedAt).toBe(new Date(2026, 8, 26, 14, 5).getTime())
    expect(task?.note).toBe('bring the key')
  })

  it('accepts a localised day name or no time; anything else stays note', () => {
    const [, a] = parse('* Root\n** DONE x\nCLOSED: [2026-09-26 sáb]\n')
    expect(a?.closedAt).toBe(new Date(2026, 8, 26).getTime())
    const [, b] = parse('* Root\n** DONE x\nCLOSED: [2026-09-26 Sat 14:05] and more\n')
    expect(b?.closedAt).toBeNull()
    expect(b?.note).toBe('CLOSED: [2026-09-26 Sat 14:05] and more')
    const [, c] = parse('* Root\n** DONE x\nfirst\nCLOSED: [2026-09-26 Sat 14:05]\n')
    expect(c?.closedAt).toBeNull()
  })

  // Emacs's own planning keywords, on the same line or alone: kept for its
  // agenda, beside a done time Aleph owns.
  it('keeps SCHEDULED and DEADLINE on the planning line', () => {
    const [, a] = parse('* Root\n** DONE x\nCLOSED: [2026-09-26 Sat 14:05] SCHEDULED: <2026-09-25>\n')
    expect(a).toMatchObject({ closedAt: new Date(2026, 8, 26, 14, 5).getTime(), planning: 'SCHEDULED: <2026-09-25>', note: '' })
    const [, b] = parse('* Root\n** TODO y\nDEADLINE: <2026-10-01 Thu> SCHEDULED: <2026-09-28 Mon +1w>\nthe note\n')
    expect(b).toMatchObject({ closedAt: null, planning: 'DEADLINE: <2026-10-01 Thu> SCHEDULED: <2026-09-28 Mon +1w>', note: 'the note' })
    const [, c] = parse('* Root\n** z\nfirst\nSCHEDULED: <2026-09-28 Mon>\n')
    expect(c).toMatchObject({ planning: null, note: 'first\nSCHEDULED: <2026-09-28 Mon>' })
  })

  it('writes the planning line before the drawer, CLOSED first', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 8, 26, 14, 5).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
    data.blocks.set('t', ['Call the plumber', 0])
    data.children.set(ROOT_BLOCK_ID, ['t'])
    data.taskStates.set('t', 'done')
    data.closedAt.set('t', at)
    data.planning.set('t', 'SCHEDULED: <2026-09-25 Fri>')
    data.tags.set('t', ['home'])
    const text = serialize(data)
    expect(text).toContain('** DONE Call the plumber  :home:\nCLOSED: [2026-09-26 Sat 14:05] SCHEDULED: <2026-09-25 Fri>\n:PROPERTIES:\n')
    const [, back] = parse(text)
    expect(back).toMatchObject({ closedAt: at, planning: 'SCHEDULED: <2026-09-25 Fri>' })
    // Unticked, the done time goes and the schedule stays.
    data.taskStates.set('t', 'todo')
    data.closedAt.delete('t')
    expect(serialize(data)).toContain('** TODO Call the plumber  :home:\nSCHEDULED: <2026-09-25 Fri>\n:PROPERTIES:\n')
  })

  it('writes it under the heading and before the drawer, and reads it back', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 8, 26, 14, 5).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
    data.blocks.set('t', ['Call the plumber', 0])
    data.children.set(ROOT_BLOCK_ID, ['t'])
    data.taskStates.set('t', 'done')
    data.closedAt.set('t', at)
    data.tags.set('t', ['home'])
    const text = serialize(data)
    expect(text).toContain('** DONE Call the plumber  :home:\nCLOSED: [2026-09-26 Sat 14:05]\n:PROPERTIES:\n')
    const [, back] = parse(text)
    expect(back).toMatchObject({ task: 'done', closedAt: at, tags: ['home'] })
  })

  it('escapes a note line that would read as one', () => {
    const data = emptySerializeData(ZONE)
    data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
    data.blocks.set('t', ['plain', 0])
    data.children.set(ROOT_BLOCK_ID, ['t'])
    data.notes.set('t', 'CLOSED: [2026-09-26 Sat 14:05]')
    const text = serialize(data)
    expect(text).toMatch(/\*\* plain\n:PROPERTIES:\n[\s\S]*?:END:\n,CLOSED: \[2026-09-26 Sat 14:05\]\n/)
    const [, back] = parse(text)
    expect(back).toMatchObject({ closedAt: null, note: 'CLOSED: [2026-09-26 Sat 14:05]' })
  })
})
