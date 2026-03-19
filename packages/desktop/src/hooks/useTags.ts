import { useCallback, useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'

function sanitizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function useTags(blockId: string) {
  const [tags, setTags] = useState<string[]>([])
  const [tagsLoaded, setTagsLoaded] = useState(false)

  useEffect(() => {
    setTagsLoaded(false)
    localDataService.getBlockTags(blockId).then((ts) => {
      setTags(ts.map((t) => t.tag))
      setTagsLoaded(true)
    })
  }, [blockId])

  const addTag = useCallback(
    async (raw: string) => {
      const tag = sanitizeTag(raw)
      if (!tag) return
      await localDataService.addTag(blockId, tag)
      setTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]))
    },
    [blockId],
  )

  const removeTag = useCallback(
    async (tag: string) => {
      await localDataService.removeTag(blockId, tag)
      setTags((prev) => prev.filter((t) => t !== tag))
    },
    [blockId],
  )

  return { tags, tagsLoaded, addTag, removeTag }
}
