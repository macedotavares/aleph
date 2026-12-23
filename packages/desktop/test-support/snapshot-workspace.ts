// The invented workspace of the phone's snapshot fixture: `snapshot.test.ts`
// (electron/main/org-sync) opens it, makes its changes, and writes
// `packages/shared/fixtures/snapshot.json` and `relations.json` from it, which
// the phone's tests decode and match. Its other tests open it too. Every
// relation group a page lists on the phone has rows in it (backlog #1801).

const STAMP = '[2026-09-30 Wed 12:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
export const LIBRARY = '00000000-0000-0000-0000-000000000002'
export const CALENDAR = '00000000-0000-0000-0000-000000000003'
export const TAGS = '00000000-0000-0000-0000-000000000004'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const FAVORITES = '00000000-0000-0000-0000-000000000006'
export const HOME = '00000000-0000-0000-0000-000000000008'
export const PROJECT = 'fd000000-0000-4000-a000-000000000001'
export const STEP = 'fd000000-0000-4000-a000-000000000002'
export const DETAIL = 'fd000000-0000-4000-a000-000000000003'
export const PERSON = 'fd000000-0000-4000-a000-000000000004'
export const MENTION = 'fd000000-0000-4000-a000-000000000005'
export const WRITE = 'fd000000-0000-4000-a000-000000000006'
export const ORPHAN = 'fd000000-0000-4000-a000-000000000007'
const CALL_NOTES = 'fd000000-0000-4000-a000-000000000021'
const BUDGET = 'fd000000-0000-4000-a000-000000000022'
export const SWEEP = 'fd000000-0000-4000-a000-000000000023'
const VISIT = 'fd000000-0000-4000-a000-000000000024'
const PLAN = 'fd000000-0000-4000-a000-000000000025'
const PARK = 'fd000000-0000-4000-a000-000000000026'
export const TASK = 'fa000000-0000-4000-a000-000000000001'
export const IDEA = 'fa000000-0000-4000-a000-000000000009'
const CHORE = 'fa000000-0000-4000-a000-000000000010'
export const STATUS = 'fb000000-0000-4000-a000-000000000001'
const TOPIC = 'fb000000-0000-4000-a000-000000000002'
const WITHIN = 'fb000000-0000-4000-a000-000000000003'
const SITE = 'fb000000-0000-4000-a000-000000000004'
const MOOD = 'fb000000-0000-4000-a000-000000000005'
const TODO = 'fc000000-0000-4000-a000-000000000001'
export const DONE = 'fc000000-0000-4000-a000-000000000003'

export const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

const toProject = `[[id:${PROJECT}][Project]]`

// A project with a step and a detail under it; a person mentioned from
// another row, with a key no definition names and a field no tag gives; a
// #task with a status field, Todo and Done; a node the Library holds alone.
// Under the project, rows that name it in fields that list them on its page
// (backlog #1801): under the field's own heading, under Parts, under the
// heading #chore gives the field and under the field's own beside it; and a
// row that says its name with no link, made at a park, a place. #chore
// extends #idea.
export const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'Project', PROJECT) +
  h(4, 'A step', STEP) +
  h(5, 'A detail', DETAIL) +
  h(4, 'Notes from the call', CALL_NOTES, `:topic: ${toProject}\n`) +
  h(4, 'Budget sheet', BUDGET, `:within: ${toProject}\n`) +
  h(4, 'Sweep the porch  :chore:', SWEEP, `:site: ${toProject}\n`) +
  h(4, 'Visit the site', VISIT, `:site: ${toProject}\n`) +
  h(4, 'Plan the Project budget', PLAN, `:MADE_AT: [[id:${PARK}]]\n`) +
  h(4, 'Riverside park', PARK, ':GEO: 38.7486,-9.1452\n:RADIUS: 1000\n') +
  h(3, 'Ana', PERSON, ':nickname: Aninhas\n') +
  h(3, `Lunch with [[id:${PERSON}][Ana]]`, MENTION, ':mood: calm\n') +
  h(3, 'TODO Write the thing  :task:', WRITE, `:status: [[id:${TODO}][Todo]]\n`) +
  h(2, 'Library', LIBRARY) +
  h(3, 'A thought filed alone', ORPHAN) +
  h(2, 'Calendar', CALENDAR) +
  h(2, 'Tags', TAGS) +
  h(3, 'task', TASK, `:COLOR: teal\n:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`) +
  h(4, 'Fields', 'fe000000-0000-4000-a000-000000000001', ':KIND: fields\n') +
  `***** [[ref:${STATUS}][status]]\n` +
  h(3, 'idea', IDEA, ':COLOR: #3a7bd5\n') +
  h(3, 'chore', CHORE, ':EXTENDS: idea\n') +
  h(4, 'Fields', 'fe000000-0000-4000-a000-000000000003', ':KIND: fields\n') +
  `***** [[ref:${SITE}][site]]\n` +
  h(2, 'Properties', PROPERTIES) +
  h(3, 'status', STATUS, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', 'fe000000-0000-4000-a000-000000000002', ':KIND: options\n') +
  h(5, 'Todo', TODO) +
  h(5, 'Done', DONE) +
  h(3, 'topic', TOPIC, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n:INVERSE: Notes on it\n') +
  h(3, 'within', WITHIN, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n:PART_OF: t\n') +
  h(3, 'site', SITE, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n:INVERSE: Sites\n:INVERSE_FOR: #chore "Chores"\n') +
  h(3, 'mood', MOOD, ':TYPE: free\n:MULTI: false\n') +
  h(2, 'Favorites', FAVORITES)
