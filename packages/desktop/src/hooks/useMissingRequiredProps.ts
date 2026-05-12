import { useEffect, useState } from 'react'
import type { MissingRequiredProp } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

// Stage 6: aggregate the block's required-but-unfilled property defs
// across every tag the block carries. Returns a flat list deduped by
// propertyId (a property required on two tags shows up once). The
// inline RequiredFieldsPrompt renders one row per entry; the row
// indicator shows `missing.length`.
//
// Refreshes on the global data version — any tag add/remove, property-
// value write, or required-flag toggle bumps that signal and re-runs
// the resolver. Cheap to recompute (one getBlockTags + one
// getMissingRequiredProps per tag).
export function useMissingRequiredProps(blockId: string) {
  const { version } = useDataVersion()
  const [missing, setMissing] = useState<MissingRequiredProp[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const tags = await localDataService.getBlockTags(blockId)
        if (tags.length === 0) {
          if (!cancelled) {
            setMissing([])
            setLoading(false)
          }
          return
        }
        const seen = new Set<string>()
        const all: MissingRequiredProp[] = []
        for (const t of tags) {
          const items = await localDataService.getMissingRequiredProps(blockId, t.tag)
          for (const item of items) {
            if (seen.has(item.propertyId)) continue
            seen.add(item.propertyId)
            all.push(item)
          }
        }
        if (!cancelled) {
          setMissing(all)
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('[required-fields] resolve failed', err)
          setMissing([])
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [blockId, version])

  return { missing, loading }
}
