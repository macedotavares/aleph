import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { DataVersionContext, useTopicVersion } from '../contexts/DataVersion.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { keepUnchangedRows } from '../lib/keep-rows.js'
import { useShownCheck } from '../lib/shown-check.js'

interface CachedChildren {
  parentId: string | null
  items: BlockWithPlacement[]
}

/**
 * A parent's rows, read and kept current. `enabled: false` reads nothing and
 * registers nothing: a closed row its list brought draws its bullet from its
 * facts (EA6), and reads its rows when it opens.
 */
export function useChildren(parentId: string | null, enabled = true) {
  const key = parentId ?? 'null'
  const version = useTopicVersion(enabled ? `children:${key}` : IDLE_TOPIC)
  const { readChildren, keptChildren, registerChildrenList, showChildren, isRefreshing, readList } = useContext(DataVersionContext)
  // Items are tagged with the parentId they belong to so a render where
  // `parentId` has just changed doesn't leak the previous parent's
  // children for one frame. That stale frame caused the hoist morph to
  // briefly mount the same block both as a row (in the old view's
  // children) and as a title — two motion participants with the same
  // `hoist:<id>` layoutId, which motion resolved by teleporting the
  // morph and overlapping rows visibly.
  const [cached, setCached] = useState<CachedChildren>({ parentId: null, items: [] })

  // On screen, so a landing that names it, or one of its rows, reads it.
  useEffect(() => (enabled ? registerChildrenList(key) : undefined), [key, registerChildrenList, enabled])

  // A bump fetches the lists it touches before notifying them, and a hoist
  // primes the list it opens (`DataVersion`). Read here, in the render the
  // notification causes, every list a structural edit touched shows its rows
  // in the same React commit; the effect below keeps them.
  const stashed = enabled ? readChildren(key, version) : undefined

  useEffect(() => {
    if (!enabled) return
    if (stashed !== undefined) {
      setCached({ parentId, items: stashed })
      keptChildren(key)
      return
    }
    // A bump is fetching this list with the others it touched; its
    // notification runs this effect again, with the rows.
    if (isRefreshing(key)) return
    // A fetch overtaken by a newer version, or by a stash, is dropped: it may
    // have been read before the write that bumped this list. An edit made at
    // the key while it read is applied to it (P4, `readList`).
    let current = true
    readList(parentId).then((children) => {
      if (current) setCached({ parentId, items: children })
    })
    return () => { current = false }
    // `stashed` is read for `version`, so the two change together.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, parentId, version, keptChildren, isRefreshing, enabled, readList])

  const isCurrent = enabled && (stashed !== undefined || cached.parentId === parentId)
  const fetched = stashed ?? (isCurrent ? cached.items : NONE)
  // A row as it was keeps the object it had, so the memoized rows that
  // didn't change render nothing again (`lib/keep-rows.ts`).
  const last = useRef<BlockWithPlacement[]>(NONE)
  const items = useMemo(() => keepUnchangedRows(last.current, fetched), [fetched])
  last.current = items
  // A row opening around this list grows once its rows are here.
  useHoldReveal(enabled && !isCurrent)
  // What the list shows, for the next edit to tell the rows it brings and
  // takes away (`lib/row-presence.ts`), and for a change set naming one of
  // its rows' blocks to read it again. A list still loading shows nothing
  // yet, and says nothing.
  useLayoutEffect(() => {
    if (isCurrent) showChildren(key, items)
  }, [key, items, isCurrent, showChildren])
  useShownCheck(isCurrent ? `the rows under ${key}` : null, () => localDataService.getChildren(parentId), items)
  return { items, loading: enabled && !isCurrent }
}

const NONE: BlockWithPlacement[] = []

/** Notified by nothing: a list reading nothing listens to nothing. */
const IDLE_TOPIC = 'children-idle'
