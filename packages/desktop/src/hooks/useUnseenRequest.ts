// Whether a request arrived since the sidebar was last open (docs/plans/
// network.md, rule 22): the accent dot on the top bar's sidebar button. The
// count beside Network is in the sidebar, so with the sidebar hidden nothing
// else tells of one. Opening the sidebar is seeing it. What was seen is kept
// on this computer, so a request that arrives while Aleph is closed has its
// dot as Aleph opens.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { strangers } from './useNetwork.js'

const KEY = 'aleph.requestsSeen'

function kept(): string[] {
  try {
    const rooms: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(rooms) ? rooms.filter((room) => typeof room === 'string') : []
  } catch {
    // why: a list that can't be read counts as none seen, and the dot shows once more.
    return []
  }
}

export function useUnseenRequest(sidebarOpen: boolean): boolean {
  const store = windowSharedNodes()
  const requests = useSyncExternalStore(store.subscribe, () => store.requests())
  const [seen, setSeen] = useState(kept)
  const rooms = useMemo(() => strangers(requests).map(({ room }) => room), [requests])
  const unseen = rooms.some((room) => !seen.includes(room))
  useEffect(() => {
    if (!sidebarOpen || !unseen) return
    localStorage.setItem(KEY, JSON.stringify(rooms))
    setSeen(rooms)
  }, [sidebarOpen, unseen, rooms])
  return unseen && !sidebarOpen
}
