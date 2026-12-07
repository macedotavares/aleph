import { describe, expect, it } from 'vitest'
import { changedSections, FILE_ROOT, scanSections } from './sections.js'
import { present } from '@aleph/shared'

// H1 (docs/plans/history.md, "Which blocks changed"): a version names the
// blocks whose own lines or child list changed, and the pages above them.

const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-08 Thu 09:00]\n${extra}:END:\n`
const FILE = `* Root
${drawer('root')}** Home
${drawer('home')}*** Project
${drawer('project')}A note on the project.
**** Kickoff
${drawer('kickoff')}**** Budget
${drawer('budget', ':status: open\n')}*** People
${drawer('people')}**** Ana
${drawer('ana')}**** [[id:kickoff][Kickoff]]
`

const changes = (before: string, after: string) => {
  const c = changedSections(scanSections(before), scanSections(after))
  return { blocks: [...c.blocks].sort(), pages: [...c.pages].sort() }
}

describe('scanSections', () => {
  it('reads own lines without stars, children in order, and every place', () => {
    const s = scanSections(FILE)
    expect(present(s.byId.get('project')).own).toBe(`Project\n${drawer('project')}A note on the project.`)
    expect(present(s.byId.get('project')).children).toEqual(['kickoff', 'budget'])
    // A clone's link line is a child of the page that holds it, and a place.
    expect(present(s.byId.get('people')).children).toEqual(['ana', 'kickoff'])
    expect(s.places.get('kickoff')).toEqual(['project', 'people'])
    expect(present(s.byId.get(FILE_ROOT)).children).toEqual(['root'])
  })

  it('finds the id under a planning line and an indented drawer', () => {
    const s = scanSections(`* Task\nSCHEDULED: <2026-10-09 Fri>\n  :PROPERTIES:\n  :ID: t1\n  :END:\n`)
    expect([...s.byId.keys()]).toContain('t1')
  })

  it('reads a link line with no label as a place, as one with its label', () => {
    const s = scanSections(FILE.replace('**** [[id:kickoff][Kickoff]]', '**** [[id:kickoff]]'))
    expect(present(s.byId.get('people')).children).toEqual(['ana', 'kickoff'])
    expect(s.places.get('kickoff')).toEqual(['project', 'people'])
  })

  it('counts a heading with no id in its parent', () => {
    const s = scanSections(`* A\n${drawer('a')}** typed in Emacs\n`)
    expect(present(s.byId.get('a')).children).toEqual(['text:typed in Emacs'])
  })
})

describe('changedSections', () => {
  it('names nothing for the same text', () => {
    expect(changes(FILE, FILE)).toEqual({ blocks: [], pages: [] })
  })

  it('a block whose text changed, and every page above it', () => {
    const after = FILE.replace('**** Budget\n', '**** Budget for Q4\n')
    expect(changes(FILE, after)).toEqual({ blocks: ['budget'], pages: ['home', 'project', 'root'] })
  })

  it('a field, or a note, is the block\'s own', () => {
    expect(changes(FILE, FILE.replace(':status: open', ':status: done')).blocks).toEqual(['budget'])
    expect(changes(FILE, FILE.replace('A note on the project.', 'Another note.')).blocks).toEqual(['project'])
  })

  it('a clone that changed reaches the pages of each of its places', () => {
    const after = FILE.replace('**** Kickoff\n', '**** Kickoff meeting\n')
    expect(changes(FILE, after)).toEqual({ blocks: ['kickoff'], pages: ['home', 'people', 'project', 'root'] })
  })

  it('a move changes the two parents, and leaves the moved block alone', () => {
    // Ana moves from People to Project; her heading gains a star.
    const after = FILE.replace(`**** Ana\n${drawer('ana')}`, '').replace(
      `**** Budget\n`,
      `**** Ana\n${drawer('ana')}**** Budget\n`,
    )
    const c = changes(FILE, after)
    expect(c.blocks).toEqual(['people', 'project'])
    expect(c.pages).toEqual(['home', 'root'])
  })

  it('a block added and a block gone are named, with their parents', () => {
    const added = FILE.replace(`*** People\n`, `**** Risks\n${drawer('risks')}*** People\n`)
    expect(changes(FILE, added).blocks).toEqual(['project', 'risks'])
    const gone = FILE.replace(`**** Ana\n${drawer('ana')}`, '')
    expect(changes(FILE, gone)).toEqual({ blocks: ['ana', 'people'], pages: ['home', 'people', 'root'] })
  })

  it('a reorder changes the parent only', () => {
    const after = FILE.replace(
      `**** Kickoff\n${drawer('kickoff')}**** Budget\n${drawer('budget', ':status: open\n')}`,
      `**** Budget\n${drawer('budget', ':status: open\n')}**** Kickoff\n${drawer('kickoff')}`,
    )
    expect(changes(FILE, after).blocks).toEqual(['project'])
  })
})
