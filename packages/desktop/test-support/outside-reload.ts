// A change of many headings made outside Aleph, landed in slices (EA15b
// part 4, step 7, docs/plans/ea15-the-budgets.md): the reload's own steps
// (`planReload`) through a write line, a slice a step, inside the one
// transaction the line holds open across ticks, as the session runs a reload
// of 100 headings or more. `changed` runs after each slice, as the session
// sends its change set, on an index where a heading whose rows were dropped
// is not yet written again. So what a test keeps beside the index (the kept
// searches, lists, filters, counts and graph) takes every such change set,
// and the comparison it makes after a write holds a reload in slices to it.
import type { Database } from 'better-sqlite3'
import { planReload } from '../electron/main/org-sync/reload-plan.js'
import type { Reloaded, WorkspaceTexts } from '../electron/main/org-sync/reload-types.js'
import { renderWorkspace } from '../electron/main/org-sync/sync.js'
import { renderTrash } from '../electron/main/org-sync/trash-render.js'
import { createBlock } from '../electron/main/services/block-edits.js'
import { syncTagTemplate } from '../electron/main/services/tag-blocks.js'
import type { Ctx } from '../electron/main/services/context.js'
import { positionAfterLast } from '../electron/main/services/positions.js'
import { WriteLine } from '../electron/main/services/write-line.js'
import { HOME, PERSON, PROJECT, STAMP } from './writer-workspace.js'
import { present } from '@aleph/shared'

/** `n` plain rows made in Aleph under Home, for the change outside to rewrite: their ids, in order. */
export function rowsToChange(ctx: Ctx, n = 40): string[] {
  const ids: string[] = []
  for (let i = 0; i < n; i++) ids.push(createBlock(ctx, `Kept row ${String(i).padStart(2, '0')}`, null, HOME, positionAfterLast(ctx.db, HOME)).block.id)
  return ids
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
/** The heading of `id` with its drawer, in `text`: its stars, its title, and where it sits. */
function headingOf(text: string, id: string): { at: number; end: number; stars: string; title: string; drawer: string } {
  const m = new RegExp(`^(\\*+) (.*)\\n(:PROPERTIES:\\n:ID: ${escaped(id)}\\n(?:.*\\n)*?:END:\\n)`, 'mu').exec(text)
  if (m === null) throw new Error(`no heading of ${id} in the text`)
  return { at: m.index, end: m.index + m[0].length, stars: present(m[1]), title: present(m[2]), drawer: present(m[3]) }
}

const outsideId = (i: number) => `fe200000-0000-4000-a000-${String(i).padStart(12, '0')}`

/**
 * The index's text as an editor outside Aleph leaves it, with every row of
 * `rows` changed (they are leaves under Home, as `rowsToChange` makes them):
 * of each four, one becomes an open #task, one links Ana, one takes other
 * words, and one goes, in the first half, or moves under Project, in the
 * second. Twelve rows come under Home with their ids, every third a #note,
 * every fourth linking Project.
 */
export function changedOutside(text: string, rows: readonly string[]): string {
  let out = text
  const moved: string[] = []
  rows.forEach((id, i) => {
    const h = headingOf(out, id)
    const put = (block: string) => (out = out.slice(0, h.at) + block + out.slice(h.end))
    if (i % 4 === 0) put(`${h.stars} TODO ${h.title}, outside  :task:\n${h.drawer}`)
    else if (i % 4 === 1) put(`${h.stars} ${h.title} with [[id:${PERSON}][Ana]]\n${h.drawer}`)
    else if (i % 4 === 2) put(`${h.stars} ${h.title}, outside\n${h.drawer}`)
    else {
      put('')
      if (i >= rows.length / 2) moved.push(`${h.title}, moved\n${h.drawer}`)
    }
  })
  const project = headingOf(out, PROJECT)
  out = out.slice(0, project.end) + moved.map(block => `${project.stars}* ${block}`).join('') + out.slice(project.end)
  const home = headingOf(out, HOME)
  let made = ''
  for (let i = 0; i < 12; i++) {
    const words = i % 4 === 0 ? `Outside row ${i} of [[id:${PROJECT}][Project]]` : `Outside row ${i}`
    made += `${home.stars}* ${words}${i % 3 === 0 ? '  :note:' : ''}\n:PROPERTIES:\n:ID: ${outsideId(i)}\n:CREATED: ${STAMP}\n:END:\n`
  }
  return out.slice(0, home.end) + made + out.slice(home.end)
}

/**
 * The index's files changed by `change` outside Aleph, and the reload of
 * them run as one large write of kind `outside`, a step and a slice each,
 * `changed` after every slice. It throws when the reload is refused or
 * writes nothing in steps.
 */
export async function reloadInSlices(db: Database, change: (text: string) => string, changed: () => void): Promise<{ size: number; slices: number; reloaded: Extract<Reloaded, { ok: true }> }> {
  const { text, written } = renderWorkspace(db)
  const before: WorkspaceTexts = { text, trash: renderTrash(db, written).text }
  const after: WorkspaceTexts = { text: change(text), trash: before.trash }
  const plan = planReload(db, before, after, {
    syncTagTemplate: (on: Database, tag: string, at: number) => { syncTagTemplate({ db: on, requestOrgSync: () => {} }, tag, at) },
  })
  if (!('steps' in plan)) throw new Error(plan.ok ? 'the reload found nothing changed' : `the reload was refused: ${plan.reason}`)
  let slices = 0
  const line = new WriteLine(
    {
      ready: () => true,
      begin: () => {},
      end: () => {},
      changed: () => {
        slices++
        changed()
      },
      progress: () => {},
    },
    { sliceMs: 0, pauseMs: 0 },
  )
  // Off for the reload's transaction, as the session has them: a heading read anew is deleted and inserted.
  db.pragma('foreign_keys = OFF')
  let reloaded: Reloaded
  try {
    reloaded = await line.long(db, { kind: 'outside', total: plan.size, steps: plan.steps }, fn => fn())
  } finally {
    db.pragma('foreign_keys = ON')
  }
  if (!reloaded.ok) throw new Error(`the reload was refused: ${reloaded.reason}`)
  return { size: plan.size, slices, reloaded }
}
