// The document your devices keep in step (EA13a), opened on the index.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { WorkspaceDocument } from '../document/document.js'
import { DocumentTriggers, nameDropped } from '../document/triggers.js'
import { type SessionOpen } from './context.js'

export function installDocument(s: SessionOpen): void {
  // And for the document your devices keep in step (EA13a,
  // docs/plans/ea13-devices-in-sync.md): its own triggers, its buckets in
  // app data, and its log and base in the folder. It takes each write once
  // the call has answered the window.
  s.document = null
  try {
    s.document = new WorkspaceDocument(s.db, { dir: s.dir, folder: s.folder, zone: s.zone, writes: () => s.role.writing })
    // An index built again from files that may lack this computer's edits
    // takes them from the document (EA13b); one that held an edit the
    // files lacked at a crash is read whole into it. One the jobs process
    // built is a rebuild too (part 8a), whatever path this open took; the
    // document work the job already did (a join, `intoIndex`) is done (8b).
    s.document.open({
      intoIndex:
        s.builtByJob?.documentDone !== true &&
        (s.opened.path === 'rebuilt' || s.builtByJob !== null) &&
        (s.anotherWrites || s.opened.heldBack === true || s.builtByJob?.heldBack === true),
      whole: s.opened.path === 'recovered',
    })
    // What a rebuild built the index without, of what the old one left out of the files (#2016): the record drops it too.
    const dropped = s.opened.dropped ?? s.builtByJob?.dropped
    if (dropped !== undefined) nameDropped(s.db, dropped)
    // What the open wrote into the index before the session (#114, `openWorkspaceIndex`): read now.
    s.document.changed()
  } catch (err) {
    console.error('[document] the document could not open; the session goes on without it:', err)
    s.document = null
    // The triggers the open installed name nothing for no one.
    new DocumentTriggers(s.db).uninstall()
  }
}
