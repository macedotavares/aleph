import { useCallback, useEffect, useRef, useState } from 'react'
import { PUBLISHED_PAGE, type PublishedList } from '@aleph/shared'
import { publishedCalls } from './usePublished.js'

/** The most rows one `published:list` answers (`ipc-arguments.ts`). */
const MOST_A_CALL = 1000

/** The first `shown` rows of Settings' list, read in as many calls as they take. A failed ask answers null. */
async function read(shown: number): Promise<PublishedList | null> {
  const entries: PublishedList['entries'] = []
  let total: number
  do {
    const page = await publishedCalls.list(entries.length, Math.min(shown - entries.length, MOST_A_CALL))
    if (!('entries' in page)) return null
    entries.push(...page.entries)
    total = page.total
    if (page.entries.length === 0) break
  } while (entries.length < Math.min(shown, total))
  return { entries, total }
}

/**
 * Settings' list of published nodes (docs/plans/n4-publish.md, 4.12): a page of
 * `PUBLISHED_PAGE` rows, read again each time publishing says it changed, and a
 * page more at each `more`. Network's By me asks for the whole list, one call
 * for a thousand nodes. Null until the first answer.
 */
export function usePublishedList(page = PUBLISHED_PAGE): { list: PublishedList | null; more: () => void } {
  const [shown, setShown] = useState(page)
  const [list, setList] = useState<PublishedList | null>(null)
  // A newer read makes an older one's answer moot.
  const turn = useRef(0)
  const reload = useCallback(async () => {
    const mine = ++turn.current
    const answer = await read(shown)
    if (mine === turn.current && answer !== null) setList(answer)
  }, [shown])
  useEffect(() => {
    void reload()
    return publishedCalls.onChanged(() => void reload())
  }, [reload])
  const more = useCallback(() => {
    setShown((n) => n + page)
  }, [page])
  return { list, more }
}
