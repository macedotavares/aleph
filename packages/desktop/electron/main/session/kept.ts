// The kept views: the search nodes' results, the long lists, the holders, the Unlinked mentions,
// the Calendar's days and the filtered lists, each change set taken into them, and the search
// nodes whose answers turn with the clock.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { takeGraphDelta } from '../services/graph-kept.js'
import { changeSeq, sendLists, sendSearchResults, setChangeSource } from '../ipc/graph-changed.js'
import { ChangeSets } from '../change-sets.js'
import { SearchKeeper } from '../services/search-kept.js'
import { ListKeeper } from '../services/list-kept.js'
import { HolderKeeper } from '../services/holders-kept.js'
import { UnlinkedKeeper } from '../services/unlinked-kept.js'
import { DaysKeeper } from '../services/days-kept.js'
import { ListFilters } from '../services/list-filter.js'
import { type SessionOpen } from './context.js'

/** After the last change set, how long before the search nodes no re-test keeps are named (EA8). */
const SEARCHES_SETTLE_MS = 1000

export function installKept(s: SessionOpen): void {
  const { searchRuns } = s
  // And kept in every search node's results, before any window hears of
  // them (EA8, docs/plans/ea8-search-kept-current.md).
  s.searches = new SearchKeeper({ runs: searchRuns === null ? null : (filter, limit, meaning) => searchRuns.run(filter, limit, meaning) })
  // And in the order of each long sorted list a window shows, sorted on
  // the same thread, and in the Library's orphans (EA10,
  // docs/plans/ea10-long-lists-by-window.md, §2).
  s.lists = new ListKeeper({ orders: searchRuns === null ? null : (parentId, view, only) => searchRuns.order(parentId, view, only) })
  // And the holders of each node many values name a window lists, read
  // and sorted on the same thread (EA15b part 9).
  s.holders = new HolderKeeper({ build: searchRuns === null ? null : (id) => searchRuns.holders(id) })
  // And the Unlinked mentions of each page whose names many rows say,
  // read on the same thread (EA15b part 10).
  s.unlinked = new UnlinkedKeeper({ build: searchRuns === null ? null : (id, rule) => searchRuns.unlinked(id, rule) })
  // And the Calendar's days, read first on the same thread (E110).
  s.days = new DaysKeeper({ read: searchRuns === null ? null : () => searchRuns.days(), verifyLog: s.changesLog })
  // And the rows each filtered list shows (docs/plans/view-filter.md):
  // a change set names the lists whose shown rows it changed. The
  // Library's is built on the same thread (docs/plans/library-filter.md).
  s.filters = new ListFilters(sendLists, { runs: searchRuns === null ? null : (filter, limit, meaning) => searchRuns.run(filter, limit, meaning) })
  // Each change set names the search nodes whose results changed, and
  // the phone's snapshot hears them; a node whose query no re-test keeps
  // is named once writing pauses, in a change set of its own.
  s.later = new Set<string>()
  s.laterTimer = null
  // And a query that reads the clock changes at local midnight with
  // nothing written: its nodes are named then.
  s.midnightTimer = null
  s.armMidnight = () => {
    if (s.midnightTimer !== null) clearTimeout(s.midnightTimer)
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    s.midnightTimer = setTimeout(
      () => {
        s.midnightTimer = null
        if (s.current !== null) {
          const nodes = s.searches.midnight()
          s.snapshots.searchesChanged(nodes)
          sendSearchResults(nodes)
        }
        s.armMidnight()
      },
      next.getTime() - now.getTime() + 1000,
    )
  }
  s.keeping = (from: ChangeSets) => ({
    drain: () => {
      s.document?.changed()
      let body = from.drain()
      // What they changed of the kept graph goes with them, and alone
      // when they changed nothing else: a node's place (EA14b).
      // It goes out in the next change set, whose number it keeps for
      // the slots it gave to another node (EA14d, part 3).
      const graph = s.current === null ? null : takeGraphDelta(s.current.ctx.db, changeSeq() + 1)
      if (body === null) {
        if (graph === null) return body
        body = { blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [], globals: [] }
      }
      if (graph !== null) body.graph = graph
      // What a document reads goes to the semantic index, `renamed` with
      // it, which no window hears (EA9).
      s.semantic?.changed(body)
      delete body.renamed
      // The holders a node's name settled names are the kept searches'
      // to leave out (EA15b part 2); a window reads them as any.
      const { followers, daysIn } = body
      delete body.followers
      delete body.daysIn
      if (s.current === null) return body
      if (s.taking) {
        // A large take lands in ticks (part 8c): the kept searches and
        // lists are cleared whole at its end, and no slice is re-tested
        // meanwhile. The windows still hear what changed.
        body.results = []
        return body
      }
      s.filters.take(s.current.ctx, body)
      s.lists.take(s.current.ctx, body)
      s.holders.take(s.current.ctx, body, followers ?? [])
      s.unlinked.take(s.current.ctx, body)
      s.days.take(s.current.ctx.db, body, daysIn)
      const named = s.searches.take(s.current.ctx, followers === undefined ? body : { ...body, followers })
      body.results = named.now
      s.snapshots.searchesChanged([...named.now, ...named.later])
      for (const id of named.later) s.later.add(id)
      if (s.later.size > 0) {
        if (s.laterTimer !== null) clearTimeout(s.laterTimer)
        s.laterTimer = setTimeout(() => {
          s.laterTimer = null
          const nodes = [...s.later]
          s.later = new Set()
          if (s.current !== null) sendSearchResults(nodes)
        }, SEARCHES_SETTLE_MS)
      }
      return body
    },
  })
  setChangeSource(s.keeping(s.changes))
  // The kept views read everything again: the index built again, a large write rolled back, or a take landed.
  s.clearKept = () => {
    for (const kept of [s.searches, s.lists, s.holders, s.unlinked, s.days, s.filters]) kept.clear()
    s.snapshots.searchesChanged('all')
  }
}
