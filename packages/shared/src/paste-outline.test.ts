import { describe, expect, it } from 'vitest'
import { parseOutlineText, pasteHasStructure, pasteIsOrg, type OutlineNode } from './paste-outline.js'
import { present } from './present.js'

function shape(nodes: OutlineNode[]): unknown[] {
  return nodes.map(n => (n.children.length === 0 ? n.text : [n.text, shape(n.children)]))
}

describe('pasteHasStructure', () => {
  it('says no to one line, and to lines with no depth or marks', () => {
    expect(pasteHasStructure('    indented line')).toBe(false)
    expect(pasteHasStructure('one\ntwo\nthree')).toBe(false)
    expect(pasteHasStructure('one\n\ntwo\n')).toBe(false)
    // A first line alone indented carries on a sentence; lines indented alike are flat.
    expect(pasteHasStructure(' 1\ntwo\nthree')).toBe(false)
    expect(pasteHasStructure('  a\n  b')).toBe(false)
  })

  it('says yes to indentation, list items, Markdown headings and Org headings', () => {
    expect(pasteHasStructure('one\n  two')).toBe(true)
    expect(pasteHasStructure('  a\n    b')).toBe(true)
    expect(pasteHasStructure('- one\n- two')).toBe(true)
    expect(pasteHasStructure('1. one\n2. two')).toBe(true)
    expect(pasteHasStructure('# Title\ntext')).toBe(true)
    expect(pasteHasStructure('* one\n** two')).toBe(true)
  })
})

describe('pasteIsOrg', () => {
  it('reads a drawer, a deeper heading, or nothing but headings as Org', () => {
    expect(pasteIsOrg('* a\n:PROPERTIES:\n:ID: x\n:END:')).toBe(true)
    expect(pasteIsOrg('* a\n** b')).toBe(true)
    expect(pasteIsOrg('* a\n* b  :tag:')).toBe(true)
  })

  it('leaves an indented Markdown list to the outline reader', () => {
    expect(pasteIsOrg('* a\n  * b')).toBe(false)
    expect(pasteIsOrg('- a\n- b')).toBe(false)
  })
})

describe('parseOutlineText', () => {
  it('nests a line under the nearest line above it with less indent', () => {
    expect(shape(parseOutlineText('one\n  two\n    three\n  four\nfive'))).toEqual([
      ['one', [['two', ['three']], 'four']],
      'five',
    ])
  })

  it('reads tabs as indent, and any width', () => {
    expect(shape(parseOutlineText('one\n\ttwo\n\t\tthree'))).toEqual([['one', [['two', ['three']]]]])
    expect(shape(parseOutlineText('one\n   two\n   three'))).toEqual([['one', ['two', 'three']]])
  })

  it('takes off list markers and reads task boxes', () => {
    const roots = parseOutlineText('- [ ] buy milk\n  - [x] call Ana\n* plain\n1. first\n2) second')
    expect(shape(roots)).toEqual([['buy milk', ['call Ana']], 'plain', 'first', 'second'])
    expect(present(roots[0]).task).toBe('todo')
    expect(present(present(roots[0]).children[0]).task).toBe('done')
    expect(present(roots[1]).task).toBeNull()
  })

  it('nests what follows a Markdown heading under it', () => {
    expect(shape(parseOutlineText('# Plan\n- one\n  - two\n## Part\n- three\n# Next\nfour'))).toEqual([
      ['Plan', [['one', ['two']], ['Part', ['three']]]],
      ['Next', ['four']],
    ])
  })

  it('drops blank lines', () => {
    expect(shape(parseOutlineText('one\n\n  two\n   \n\tthree\n'))).toEqual([['one', [['two', ['three']]]]])
  })
})
