import { useCallback } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useWriteFresh } from './useTagExtends.js'

// A tag's "New trails" row (TR1, docs/plans/trails.md): whether every new
// trail takes the tag. Refreshed on every write, like the Extends row; `set`
// is one undo step (`RecordedLocalDataService.setTagTrails`).

const loadTrails = (id: string) => localDataService.getTagTrails(id)

export function useTagTrails(tagId: string | null): { on: boolean; set: (on: boolean) => Promise<void> } {
  const on = useWriteFresh(tagId, false, loadTrails)
  const set = useCallback(
    async (next: boolean) => {
      if (tagId !== null) await localDataService.setTagTrails(tagId, next)
    },
    [tagId],
  )
  return { on, set }
}
