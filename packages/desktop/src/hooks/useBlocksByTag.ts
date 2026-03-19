import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

export function useBlocksByTag(tag: string) {
  const [blocks, setBlocks] = useState<BlockWithPlacement[]>([])
  const { version } = useDataVersion()

  useEffect(() => {
    localDataService.getBlocksByTag(tag).then(setBlocks)
  }, [tag, version])

  return { blocks }
}
