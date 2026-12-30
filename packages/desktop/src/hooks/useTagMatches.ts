import { useCallback, useEffect, useState } from 'react'
import { firstTagIndex } from '../lib/trigger-query.js'
import { useSearchTags } from './useSearchTags.js'

/**
 * The `#` menu's matches and the one highlighted, for a row's menu
 * (`useMentionTagPopups`) and the hoisted title's (`useTitleTagMenu`). The
 * first highlight hangs on where the `#` sits (`firstTagIndex`): after a `#`
 * inside a word with nothing typed, none.
 */
export function useTagMatches(tagQuery: string | null, tagWordStart: boolean) {
  const { tags: tagResults, answeredFor } = useSearchTags(tagQuery)
  // Whether the menu still lists an earlier query's matches: Enter waits
  // (`useHeldPick`). With nothing typed it takes the row as before.
  const tagsBehind = tagQuery !== null && tagQuery !== '' && answeredFor !== tagQuery
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  useEffect(() => {
    setSelectedTagIndex(firstTagIndex(tagResults.length, tagQuery, tagWordStart))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the query's own changes reach here as new results
  }, [tagResults, tagWordStart])
  // Enter's pick: the highlighted tag, or the typed name made.
  const enterTag = useCallback(
    (apply: (tag: string) => unknown, create: () => void): unknown => {
      const tag = tagResults[selectedTagIndex]
      if (tag !== undefined) return apply(tag)
      create()
      return undefined
    },
    [tagResults, selectedTagIndex],
  )
  return { tagResults, tagsBehind, enterTag, selectedTagIndex, setSelectedTagIndex }
}
