import { useCallback, useEffect, useState } from 'react'
import type { Block } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export function useBlock(id: string) {
  const [block, setBlock] = useState<Block | null>(null)

  const load = useCallback(() => {
    localDataService.getBlock(id).then(setBlock).catch(() => setBlock(null))
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  return { block, reload: load }
}
