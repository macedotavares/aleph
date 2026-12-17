import { useEffect, useState } from 'react'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { viewPictureFieldIds } from '../services/node-looks.js'

const NONE: ReadonlySet<string> = new Set()

/**
 * The fields View… › Picture offers a list under Cards
 * (docs/plans/page-icons-and-covers.md, part 4): those holding an image on
 * at least one of its rows, read again as its rows or its search change.
 * None while the list isn't laid out as cards, when nothing is read.
 */
export function useCardPictureFields(blockId: string, cards: boolean): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(NONE)
  const childrenVersion = useTopicVersion(`children:${blockId}`)
  const searchVersion = useTopicVersion(`search:${blockId}`)
  useEffect(() => {
    if (!cards) return
    let cancelled = false
    void viewPictureFieldIds(blockId).then((list) => {
      if (!cancelled) setIds(new Set(list))
    })
    return () => {
      cancelled = true
    }
  }, [blockId, cards, childrenVersion, searchVersion])
  return cards ? ids : NONE
}
