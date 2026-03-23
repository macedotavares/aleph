import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

export function useChildren(parentId: string | null) {
  const topic = `children:${parentId ?? 'null'}`
  const version = useTopicVersion(topic)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    localDataService.getChildren(parentId).then((children) => {
      setItems(children)
      setLoading(false)
    })
  }, [parentId, version])

  return { items, loading }
}
