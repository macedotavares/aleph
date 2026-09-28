import { useCallback, useEffect, useRef, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'

export interface TagSearch {
  tags: string[]
  loading: boolean
  /**
   * Enter in a tag menu: apply the highlighted tag, or create the typed one
   * when nothing is highlighted.
   *
   * The search waits 150ms after a key, so a name typed at full speed can
   * meet Enter while the menu still holds an earlier query's matches, with
   * the first of them highlighted. Then the typed query is searched first,
   * and Enter takes its first match, the one the menu highlights once it
   * catches up, or creates the name. Keys typed meanwhile into an editor wait
   * for the tag, so they don't join the query.
   */
  enter: (selectedIndex: number, apply: (tag: string) => unknown, create: () => void) => void
}

export function useSearchTags(query: string | null): TagSearch {
  // The results and the query they answer.
  const [answered, setAnswered] = useState<{ query: string | null; tags: string[] }>({ query: null, tags: [] })
  const initialized = useRef(false)

  useEffect(() => {
    if (query === null) {
      setAnswered({ query: null, tags: [] })
      return
    }
    // A reply to a query since replaced never lands.
    let live = true
    const run = () => localDataService.searchTags(query).then((tags) => { if (live) setAnswered({ query, tags }) })
    // First call: no debounce so the UI is ready immediately.
    if (!initialized.current) {
      initialized.current = true
      void run()
      return () => { live = false }
    }
    const timer = setTimeout(() => { void run() }, 150)
    return () => { live = false; clearTimeout(timer) }
  }, [query])

  const enter = useCallback((selectedIndex: number, apply: (tag: string) => unknown, create: () => void) => {
    if (query === null) return
    if (answered.query === query) {
      if (selectedIndex === -1 || answered.tags.length === 0) create()
      else {
        const tag = answered.tags[selectedIndex]
        if (tag) void apply(tag)
      }
      return
    }
    const pick = localDataService.searchTags(query)
    const act = async () => {
      const [first] = await pick
      if (first) await apply(first)
      else create()
    }
    const editor = document.activeElement
    if (editor instanceof HTMLElement && editor.isContentEditable) void typeHeldKeysInto((el) => el === editor, act)
    else void act()
  }, [query, answered])

  return { tags: answered.tags, loading: query !== null && answered.query !== query, enter }
}
