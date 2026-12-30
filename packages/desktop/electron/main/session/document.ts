// The document your devices keep in step (EA13a), opened on the index.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { now as clockNow } from '@aleph/shared'
import { WorkspaceDocument } from '../document/document.js'
import { followRebuild } from '../document/missed-rows.js'
import { DocumentTriggers, type Dropped } from '../document/triggers.js'
import { type SessionOpen } from './context.js'

/** The document opened on the index; gives the rows a rebuild brought back from the record, which the next save writes (#2050). */
export function installDocument(s: SessionOpen): number {
  let back = 0
  // And for the document your devices keep in step (EA13a,
  // docs/plans/ea13-devices-in-sync.md): its own triggers, its buckets in
  // app data, and its log and base in the folder. It takes each write once
  // the call has answered the window.
  s.document = null
  try {
    s.document = new WorkspaceDocument(s.db, { dir: s.dir, folder: s.folder, zone: s.zone, writes: () => s.role.writing })
    // Read before the open, which may seed or join it.
    const seeded = s.document.store.meta('seeded') === '1'
    // An index built again from files that may lack this computer's edits
    // takes them from the document (EA13b); one that held an edit the
    // files lacked at a crash is read whole into it. One the jobs process
    // built is a rebuild too (part 8a), whatever path this open took; the
    // document work the job already did (a join, `intoIndex`) is done (8b).
    const intoIndex =
      s.builtByJob?.documentDone !== true &&
      (s.opened.path === 'rebuilt' || s.builtByJob !== null) &&
      (s.anotherWrites || s.opened.heldBack === true || s.builtByJob?.heldBack === true)
    s.document.open({ intoIndex, whole: s.opened.path === 'recovered' })
    // What a rebuild dropped goes from the record, and what the files missed comes back from it, where the document reads the rebuilt index (#2031, #2050); the jobs process's document work (a join, `intoIndex`) read the document into it.
    back = settleRebuilt(s, s.opened.dropped ?? s.builtByJob?.dropped, seeded && !intoIndex && s.builtByJob?.documentDone !== true)
    // What the open wrote into the index before the session (#114, `openWorkspaceIndex`): read now.
    s.document.changed()
  } catch (err) {
    console.error('[document] the document could not open; the session goes on without it:', err)
    s.document = null
    // The triggers the open installed name nothing for no one.
    new DocumentTriggers(s.db).uninstall()
  }
  return back
}

/**
 * The record follows a rebuild (#2016, #2031, #2050), once the document reads
 * the rebuilt index as the side ahead (`readsIndex`): what the files missed
 * comes back into the index from the record, and what the rebuild dropped goes
 * from the record (`followRebuild`), nothing while a block waits for its place
 * (#2100). Never after the document was read into the index (`intoIndex`, a
 * join, a seed's start), which brought back everything it holds, and never
 * into a document still seeding. Gives the rows brought back, which the next
 * save writes.
 */
export function settleRebuilt(s: SessionOpen, dropped: Dropped | undefined, readsIndex: boolean): number {
  if (s.document === null || dropped === undefined || !readsIndex || s.document.store.meta('seeded') !== '1') return 0
  const back = followRebuild(s.db, s.document.store, dropped, clockNow())
  s.document.changed()
  return back.length
}
