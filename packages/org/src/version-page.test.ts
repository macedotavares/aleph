import { describe, expect, it } from 'vitest'
import { scanSections } from './sections.js'
import { versionPage } from './version-page.js'
import { present } from '@aleph/shared'

// H2 (docs/plans/history.md, "Marks"): a page at a version, the rows it
// removed put back as ghosts where they were, and what it added or changed.

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:END:\n`
const BEFORE = `* Root
${drawer('root')}** Project
${drawer('project')}*** Kickoff
${drawer('kickoff')}**** Agenda
${drawer('agenda')}*** Budget
${drawer('budget')}*** [[id:ana][Ana]]
** People
${drawer('people')}*** Ana
${drawer('ana')}`

describe('versionPage', () => {
  it('marks nothing for the first version', () => {
    expect(versionPage(BEFORE, null, 'project')).toEqual({ text: BEFORE, marks: { added: [], changed: [], removed: [] } })
  })

  it('marks a row added and a row changed', () => {
    const after = BEFORE.replace('*** Budget\n', '*** Budget for Q4\n').replace(
      `** People\n`,
      `*** Risks\n${drawer('risks')}** People\n`,
    )
    const { text, marks } = versionPage(after, BEFORE, 'project')
    expect(text).toBe(after)
    expect(marks.added).toEqual(['project>risks'])
    expect(marks.changed).toEqual(['budget'])
    expect(marks.removed).toEqual([])
  })

  it('puts a removed row back where it was, as a ghost with its subtree', () => {
    const after = BEFORE.replace(`*** Kickoff\n${drawer('kickoff')}**** Agenda\n${drawer('agenda')}`, '')
    const { text, marks } = versionPage(after, BEFORE, 'project')
    expect(marks.removed).toEqual(['project>ghost-kickoff'])
    const scan = scanSections(text)
    // First under Project, as it was, with its child.
    expect(present(scan.byId.get('project')).children).toEqual(['ghost-kickoff', 'budget', 'ana'])
    expect(present(scan.byId.get('ghost-kickoff')).children).toEqual(['ghost-agenda'])
    // The real node is untouched elsewhere.
    expect(scan.byId.has('kickoff')).toBe(false)
  })

  it('puts a removed clone back as its link line, after the sibling before it', () => {
    const after = BEFORE.replace('*** [[id:ana][Ana]]\n', '')
    const { text, marks } = versionPage(after, BEFORE, 'project')
    expect(marks.removed).toEqual(['project>ana'])
    expect(present(scanSections(text).byId.get('project')).children).toEqual(['kickoff', 'budget', 'ana'])
  })

  it('a row moved out of the page is a ghost here, and stays itself where it went', () => {
    const after = BEFORE.replace(`*** Budget\n${drawer('budget')}`, '') + `*** Budget\n${drawer('budget')}`
    const { text, marks } = versionPage(after, BEFORE, 'project')
    expect(marks.removed).toEqual(['project>ghost-budget'])
    const scan = scanSections(text)
    expect(present(scan.byId.get('people')).children).toEqual(['ana', 'budget'])
    expect(present(scan.byId.get('project')).children).toEqual(['kickoff', 'ghost-budget', 'ana'])
  })

  it('a ghost at the end of the file keeps the file well formed', () => {
    const before = `* Root\n${drawer('root')}** Project\n${drawer('project')}*** Last\n${drawer('last')}`
    const after = `* Root\n${drawer('root')}** Project\n${drawer('project')}`
    const { text, marks } = versionPage(after, before, 'project')
    expect(marks.removed).toEqual(['project>ghost-last'])
    expect(text).toBe(`* Root\n${drawer('root')}** Project\n${drawer('project')}*** Last\n${drawer('ghost-last')}`)
  })
})
