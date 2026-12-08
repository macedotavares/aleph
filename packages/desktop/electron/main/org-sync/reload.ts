// A reload by heading (EA11, docs/plans/ea11-a-reload-that-takes-what-changed.md, §1).
//
// The index holds what a load of `before` builds (P1's guarantee). A reload
// brings it to what a load of `after` builds by writing only what differs:
// both texts are read by the load's own walks (`./load.ts`), each with the
// trash file grafted in as the load reads it, and compared heading by
// heading. A heading whose own rows read differently is written again; the
// places under a parent whose list reads differently are written again,
// each keeping the id it had (the windows key rows by it); a heading gone
// takes its rows with it. The load's repair passes then run, and the
// session's triggers record every write: the next save writes back what the
// passes changed, and the windows hear a change set naming what changed.
//
// A text it can't make exactly returns a reason, and the caller rebuilds.
// `reload.test.ts` holds the result equal to a full load of `after`, over
// random edits.
//
// By file (EA12a, docs/plans/ea12-the-folder-of-org-files.md, §2): the
// texts are the changed files alone, with the files of the nodes above them
// (`reloadByFiles`), joined; what the other files hold is the index's, which
// `IndexFiles` reads. Where the comparison would read a file it doesn't hold
// (a heading copied in from one, a block placed there as well, a trash entry
// with places there, a field renamed, which every file's drawers read), it
// writes nothing and names the files, and the reload runs again with them.
//
// In part (EA15b part 4, docs/plans/ea15-the-budgets.md): each changed file
// is cut down to the headings that differ and the ones above them
// (`textsInPart`, `@aleph/org`'s `readInPart`). A heading kept with children
// left out is `ajar`: the comparison holds it to be one heading under one
// parent in both texts and writes no list of it. Where it would read what a
// part leaves out (a heading the index holds there, a place of a block
// placed again, a text linking a stub, a row a trash entry names), it asks
// for the file, which is read whole from then on.
//
// By window (EA15b part 4c): a list whose children changed at one end is
// read without the alike children at its start and its end, but for the
// neighbour on each side (`windowed`). It is written between those two, as
// any list is; where the index gives no keys between them, its file is read
// whole, since written whole it would drop the children left out. And what
// the comparison needs of a file it can name by heading it asks by heading
// (`NeedFiles`' headings): a row a trash entry names, a place a block
// placed again holds in a file the read leaves out, a text linking a
// heading gone. That file, changed or not, is cut down to those headings
// and the ones above them. A try asks for everything the index can name at
// once (step 4): the Trash's asks are followed to their end, a row asked
// for counting as held, and where they are by heading alone the comparison
// runs beside them and its asks join theirs.
//
// In slices (EA15b part 4, step 7): the comparison and the writes are apart
// (`planReload`). The writes are steps, a generator with no transaction of
// its own, which a reload in one go drives to its end inside one
// (`reloadByHeading`), and the session's write line a slice a tick when
// they are many (`reloadByFilesLong`, `services/write-line.ts`).
//
// In turns (EA15b part 4b, steps 6 and 7): what a try needs of the files it
// left out it asks before its first write, so a try that needs more files
// has written nothing. A reload by file whose try asks for more files,
// reads texts past a million characters or plans many headings goes on in
// turns (`readTries`' `Turn`, `reloadByFilesLong`): each try is a task of
// its own, the session's write line held from the first turn to the landing.
import type { Database } from 'better-sqlite3'
import { ANCHOR_FILE, CALENDAR_DIR, DAYS_BLOCK_ID, LIBRARY_DIR, LIBRARY_BLOCK_ID, yearFile } from '@aleph/org'
import { addToSet, present } from '@aleph/shared'
import { IndexFiles } from './file-scope.js'
import { type Reloaded, type ReloadPlan, type ReloadOptions, type ReadScope, type Headings, NeedFiles, type FilesTexts } from './reload-types.js'
import { trashRead } from './reload-trash.js'
import { runPlan, planReloadSteps } from './reload-plan.js'

// ---------------------------------------------------------------------------
// By file (EA12a)
// ---------------------------------------------------------------------------

/** What a reload by file reads from: the session's files, its copies and its trash. */
export interface FilesReload {
  /** The files changed outside Aleph since it last wrote them, by path: what was found of each, null for one gone. The paths alone are read here. */
  changed: ReadonlyMap<string, unknown>
  /** Every file of the folder, recorded or found: reading them all is EA11's whole reload. */
  all: ReadonlySet<string>
  /**
   * The files at `paths`, joined, as the index holds them and as they load:
   * those of `whole` in full, the others in part where they can be, each
   * file of `keep` cut down to what differs and the headings `keep` names
   * (EA15b part 4c), the headings `open` names with their rows (part 4d).
   */
  texts(paths: ReadonlySet<string>, whole: ReadonlySet<string>, keep: Headings, open: Headings): FilesTexts
  /** The trash file's text as the index holds it, and as it loads. */
  trash: { before: string; after: string }
}

/** How many times a reload reads more files before it reads them all. */
const MOST_READS = 6

/** What a reload by file read: the headings changed on both sides of a merge, the files read, those read in full, and the reads it took. */
interface FilesRead {
  conflicts: number
  read: number
  whole: number
  tries: number
}

/** A reload by file's result, with what it read. */
export type FilesReloaded = Reloaded & FilesRead

/** One try's writes, still to make, with what the try read. */
export type FilesPlan = ReloadPlan & FilesRead

/** What became of a try's plan: its result, or the files it found it needs. */
type Outcome = Reloaded | NeedFiles

/**
 * A place a reload by file may end its task and go on in the next (EA15b
 * part 4b, step 7): `try`, a try asked for more files, and the next one
 * reads them; `plan`, a try read texts of `PLAN_TURN_CHARS` or more, and
 * its comparison follows, or a try's Trash asked by heading alone, and the
 * comparison run beside its asks follows (part 4d); `part`, a piece of a
 * comparison ended (the plan in pieces, step 7b).
 */
export interface Turn {
  turn: 'try' | 'plan' | 'part'
}

/** The characters of a try's two texts from which its read and its comparison are tasks apart. */
const PLAN_TURN_CHARS = 1 << 20

/**
 * The tries of a reload by file, one loop for a reload in one go and one in
 * turns: each try reads its files, compares, and yields its plan for the
 * caller to run, which sends back what became of it. A try that needs more
 * files, before its plan or from it, is followed by one that reads them: a
 * file asked for whole in full, one asked for by heading cut down to the
 * headings asked of it so far (EA15b part 4c), those asked for with their
 * rows among them (`opened`, part 4d). A try whose Trash asks by
 * heading alone runs its comparison too, for what it asks, and sets its
 * plan aside (`trashRead`). Between the two, and between
 * a long read and its comparison, it yields a `Turn`, which its caller
 * passes over or ends its task at; a turn is answered with nothing. Returns
 * the reload's result.
 */
function* readTries(db: Database, reload: FilesReload, opts: Omit<ReloadOptions, 'scope'>): Generator<FilesPlan | Turn, FilesReloaded, Outcome | undefined> {
  let read = withNodes(reload.changed.keys(), reload.all)
  /** The files a read asked for whole: each is read whole from then on. */
  const asked = new Set<string>()
  /** The headings the reads asked for, by file: each file is read in part with them kept, until it is asked for whole. */
  const wanted = new Map<string, Set<string>>()
  /** The headings of `wanted` asked for with their rows. */
  const opened = new Map<string, Set<string>>()
  const ask = (need: string[] | 'all', headings: Headings, open: Headings = new Map()) => {
    for (const path of need === 'all' ? reload.changed.keys() : need) asked.add(path)
    if (need === 'all') wanted.clear()
    else {
      for (const [path, ids] of headings) {
        if (asked.has(path)) continue
        const has = wanted.get(path)
        const rows = open.get(path) ?? new Set<string>()
        const hasRows = opened.get(path)
        // Asked again for headings its part was cut to keep: the cut can't
        // show them (a text that holds no such heading), so the file is
        // read whole, and every ask reads something more.
        if (has !== undefined && [...ids].every((id) => has.has(id)) && [...rows].every((id) => hasRows?.has(id) === true)) asked.add(path)
        else {
          wanted.set(path, new Set([...(has ?? []), ...ids]))
          if (rows.size > 0) opened.set(path, new Set([...(hasRows ?? []), ...rows]))
        }
      }
    }
    for (const path of asked) {
      wanted.delete(path)
      opened.delete(path)
    }
    if (need === 'all') opened.clear()
    read = need === 'all' ? new Set(reload.all) : withNodes([...read, ...need, ...headings.keys()], reload.all)
  }
  for (let tries = 0; ; tries++) {
    // Everything, as one text with no scope: once every file is read,
    // every changed one was asked for whole, and none is read by the
    // headings asked of it.
    const whole =
      tries >= MOST_READS ||
      (wanted.size === 0 && [...reload.all].every((path) => read.has(path)) && [...reload.changed.keys()].every((path) => asked.has(path)))
    if (whole) read = new Set([...reload.all, ...read])
    const texts = reload.texts(read, whole ? read : asked, wanted, opened)
    // Long texts: the files' read was a task, and the Trash's read with the comparison is the next.
    if (texts.before.length + texts.after.length >= PLAN_TURN_CHARS) yield { turn: 'plan' }
    const took: FilesRead = {
      conflicts: texts.conflicts,
      read: read.size,
      whole: whole ? read.size : read.size - (texts.parts?.size ?? 0),
      tries: tries + 1,
    }
    let trash = reload.trash
    let scope: ReadScope | undefined
    if (!whole) {
      const where = new IndexFiles(db)
      const kept = trashRead(read, texts, reload.trash, where, opened)
      trash = kept
      scope = {
        files: read,
        where,
        ...(texts.parts === undefined ? {} : { parts: texts.parts }),
        ...(texts.ajar === undefined ? {} : { ajar: texts.ajar }),
        ...(texts.windowed === undefined ? {} : { windowed: texts.windowed }),
      }
      if (kept.need !== null || kept.headings.size > 0) {
        const headings = new Map([...kept.headings].map(([path, ids]) => [path, new Set(ids)]))
        // The Trash asks by heading alone: the comparison runs beside it,
        // on the entries that touch what the texts hold and ask for
        // nothing, and the headings it asks for are read in the same try
        // (part 4c, step 4). A plan it returns is set aside, and so is an
        // ask for a file whole or for every file, which texts without the
        // rows the Trash asked for can make where the next try's won't:
        // the next try finds any of them again if it still holds.
        if (kept.need === null) {
          // A task of its own: the files' read and the Trash's were this one's (part 4d).
          yield { turn: 'plan' }
          try {
            yield* asTurns(planReloadSteps(db, { text: texts.before, trash: trash.before }, { text: texts.after, trash: trash.after }, { ...opts, scope }))
          } catch (err) {
            if (!(err instanceof NeedFiles)) throw err
            for (const [path, ids] of err.headings) for (const id of ids) addToSet(headings, path, id)
          }
        }
        ask(kept.need ?? [], headings, kept.open)
        yield { turn: 'try' }
        continue
      }
    }
    let planned: Reloaded | ReloadPlan | NeedFiles
    try {
      planned = yield* asTurns(
        planReloadSteps(
          db,
          { text: texts.before, trash: trash.before },
          { text: texts.after, trash: trash.after },
          scope === undefined ? opts : { ...opts, scope },
        ),
      )
    } catch (err) {
      if (!(err instanceof NeedFiles)) throw err
      planned = err
    }
    let outcome: Outcome
    if (planned instanceof NeedFiles || !('steps' in planned)) outcome = planned
    else {
      const answer = yield { ...planned, ...took }
      if (answer === undefined) throw new Error('a reload by file: a plan was passed over as a turn is')
      outcome = answer
    }
    if (outcome instanceof NeedFiles) {
      // With every file read there is no more to ask for: the caller rebuilds.
      if (whole) return { ok: false, reason: `the files read leave out ${outcome.message}`, need: outcome.need, ...took }
      ask(outcome.need, outcome.headings)
      yield { turn: 'try' }
      continue
    }
    return { ...outcome, ...took }
  }
}

/** A comparison's pieces as the turns of a reload by file: each piece's end is a `part`. */
function* asTurns<T>(steps: Generator<void, T, void>): Generator<Turn, T, Outcome | undefined> {
  let at = steps.next()
  while (at.done !== true) {
    yield { turn: 'part' }
    at = steps.next()
  }
  return at.value
}

/** A plan run by `run`: its result, or the files it threw for, the transaction rolled back. */
function outcomeOf(run: () => Reloaded): Outcome {
  try {
    return run()
  } catch (err) {
    if (err instanceof NeedFiles) return err
    throw err
  }
}

/**
 * The tries `reloadByFiles` stopped at, by the reload it was given, with
 * the plan or the turn they stand at: `reloadByFilesLong` goes on from
 * there, where it would read and compare the same files again.
 */
const paused = new WeakMap<FilesReload, { tries: ReturnType<typeof readTries>; at: IteratorResult<FilesPlan | Turn, FilesReloaded> }>()

/**
 * Bring the index to the folder `reload` finds (EA12a): the changed files
 * are read, in part (EA15b part 4), with the files of the nodes above them;
 * the comparison asks for any other it needs, and for a file read in part
 * that it needs whole, and after a few asks every file is read. `whole` is
 * how many of the files read were read in full, `tries` how many reads it
 * took.
 *
 * With `long`, the reload writes nothing once it would go in turns (EA15b
 * part 4b, decision 18): a try asked for more files, a try's texts pass
 * `PLAN_TURN_CHARS`, or a try would write `long` headings or more. The
 * answer is then `{ ok: false, reason: 'long', long }`, the plan's size or
 * 0 at a turn, and `reloadByFilesLong`, given the same `reload`, goes on
 * from there. Without `long` every turn is passed over: one go, one task.
 */
export function reloadByFiles(db: Database, reload: FilesReload, opts: Omit<ReloadOptions, 'scope'> & { long?: number } = {}): FilesReloaded {
  const { long, ...rest } = opts
  const tries = readTries(db, reload, rest)
  let at = tries.next()
  while (at.done !== true) {
    const value = at.value
    if ('turn' in value) {
      if (long !== undefined && value.turn !== 'part') {
        paused.set(reload, { tries, at })
        return { ok: false, reason: 'long', long: 0, conflicts: 0, read: 0, whole: 0, tries: 0 }
      }
      at = tries.next(undefined)
      continue
    }
    if (long !== undefined && value.size >= long) {
      paused.set(reload, { tries, at })
      return { ok: false, reason: 'long', long: value.size, conflicts: value.conflicts, read: value.read, whole: value.whole, tries: value.tries }
    }
    at = tries.next(outcomeOf(() => runPlan(db, value)))
  }
  return at.value
}

/**
 * `reloadByFiles` for a reload in turns (EA15b part 4b, step 7): the same
 * loop, gone on with from where `reloadByFiles` stopped for the same
 * `reload`, or started from the first try. At a turn it waits for `pause`,
 * which takes the turn it stands at and ends the task, and goes on in the
 * next: each try is a task of its own. A plan of `opts.long` headings or
 * more is handed to `run`, which
 * runs its steps in a transaction of its own, the foreign keys off, as slow
 * as it likes (the session's write line, a slice a tick), and answers with
 * what the steps returned; a `run` that rejects with a file a step needed
 * has rolled back, and the next try reads that file. A shorter plan runs in
 * one go, in the task it was made in. Nothing else may write the index
 * between two turns: the caller holds the line (`WriteLine.reserve`).
 */
export async function reloadByFilesLong(
  db: Database,
  reload: FilesReload,
  opts: Omit<ReloadOptions, 'scope'> & { long: number },
  run: (plan: FilesPlan) => Promise<Reloaded>,
  pause: (turn: Turn) => Promise<void>,
): Promise<FilesReloaded> {
  const { long, ...rest } = opts
  const from = paused.get(reload)
  paused.delete(reload)
  const tries = from?.tries ?? readTries(db, reload, rest)
  let at = from?.at ?? tries.next()
  while (at.done !== true) {
    const value = at.value
    if ('turn' in value) {
      await pause(value)
      at = tries.next(undefined)
      continue
    }
    if (value.size < long) {
      at = tries.next(outcomeOf(() => runPlan(db, value)))
      continue
    }
    let outcome: Outcome
    try {
      outcome = await run(value)
    } catch (err) {
      if (!(err instanceof NeedFiles)) throw err
      outcome = err
    }
    at = tries.next(outcome)
  }
  return at.value
}

/**
 * `paths` with the files of the nodes above them: a load reads a month's
 * year and the Calendar, a page's Library, from theirs. A year with no file
 * of its own (EA12c) is made by the join from a month of it, so asking for
 * the year reads its first month, of the folder's files `all`.
 */
function withNodes(paths: Iterable<string>, all: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  // A node's file the folder doesn't hold says nothing, which the join makes.
  const node = (path: string) => {
    if (all.has(path)) out.add(path)
  }
  for (const path of paths) {
    out.add(path)
    if (path.startsWith(`${LIBRARY_DIR}/`)) node(present(ANCHOR_FILE.get(LIBRARY_BLOCK_ID)))
    if (path.startsWith(`${CALENDAR_DIR}/`)) node(present(ANCHOR_FILE.get(DAYS_BLOCK_ID)))
    const month = /^calendar\/(\d{4})-\d{2}\.org$/u.exec(path)
    if (month !== null) node(yearFile(Number(month[1])))
    const year = /^calendar\/(\d{4})\.org$/u.exec(path)
    if (year !== null && !all.has(path)) {
      const first = [...all].filter((p) => p.startsWith(`${CALENDAR_DIR}/${String(year[1])}-`)).sort()[0]
      if (first !== undefined) out.add(first)
    }
  }
  return out
}

// Held importers (docs/plans/split-reload.md, seam 1): session/reload.ts takes `Reloaded` and session/swap.ts `WorkspaceTexts` from here until the last step.
export type { Reloaded, WorkspaceTexts } from './reload-types.js'

// Held importers (docs/plans/split-reload.md, seam 2): session/watch.ts takes NEVER_IN_PART, session/outside.ts partStands and session/reload.ts textsInPart from here until the last step.
export { NEVER_IN_PART, partStands, textsInPart } from './reload-parts.js'

// Held importer (docs/plans/split-reload.md, seam 6): session/swap.ts takes reloadByHeading from here until the last step.
export { reloadByHeading } from './reload-plan.js'
