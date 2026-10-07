import { useCallback } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { setTagJoinsTrails } from '../services/trail.js'
import { useWriteFresh } from './useTagExtends.js'

// A tag's "New trails" row (TR1, docs/plans/trails.md): whether every new
// trail takes the tag. Refreshed on every write, like the Extends row; `set`
// is one undo step, the trails it tags included (`setTagJoinsTrails`).

const loadTrails = (id: string) => localDataService.getTagTrails(id)

export function useTagTrails(tagId: string | null, tag: string | null): { on: boolean; set: (on: boolean) => Promise<void> } {
  const on = useWriteFresh(tagId, false, loadTrails)
  const set = useCallback(
    async (next: boolean) => {
      if (tagId !== null && tag !== null) await setTagJoinsTrails(tagId, tag, next)
    },
    [tagId, tag],
  )
  return { on, set }
}
