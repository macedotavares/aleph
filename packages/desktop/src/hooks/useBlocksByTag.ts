import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

export function useBlocksByTag(tag: string) {
  const version = useTopicVersion(`blocks-by-tag:${tag}`)
  const [blocks, setBlocks] = useState<BlockWithPlacement[]>([])

  useEffect(() => {
    localDataService.getBlocksByTag(tag).then(setBlocks)
  }, [tag, version])

  return { blocks }
}
