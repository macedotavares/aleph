import { useContext, useEffect } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

// Keep inline-link pills in `el` in sync with their target blocks' current
// content. When a target is renamed elsewhere, its `block:${id}` topic
// bumps, we look up the new content, and update the pill's textContent in
// place. Subscriptions follow the pills as they're added or removed (the
// editor mutates the DOM during typing, paste, autocomplete, etc.).
export function useAutoRenamePills(ref: React.RefObject<HTMLElement | null>) {
  const { subscribe } = useContext(DataVersionContext)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let cancelled = false
    const unsubs = new Map<string, () => void>()

    const refreshPillsFor = (id: string) => {
      if (cancelled) return
      localDataService.getBlock(id).then(block => {
        if (cancelled) return
        const label = block?.content ?? ''
        if (!label) return
        el.querySelectorAll<HTMLSpanElement>(`.inline-link[data-link-id="${CSS.escape(id)}"]`)
          .forEach(pill => {
            if (pill.textContent !== label) pill.textContent = label
          })
      }).catch(() => {})
    }

    const syncSubscriptions = () => {
      if (cancelled) return
      const pills = el.querySelectorAll<HTMLSpanElement>('.inline-link[data-link-id]')
      const currentIds = new Set<string>()
      pills.forEach(p => { if (p.dataset.linkId) currentIds.add(p.dataset.linkId) })
      // Drop subscriptions whose pill is gone.
      for (const [id, unsub] of unsubs) {
        if (!currentIds.has(id)) { unsub(); unsubs.delete(id) }
      }
      // Subscribe new ids and refresh their pills.
      for (const id of currentIds) {
        if (unsubs.has(id)) continue
        unsubs.set(id, subscribe(`block:${id}`, () => refreshPillsFor(id)))
        refreshPillsFor(id)
      }
    }

    syncSubscriptions()
    const observer = new MutationObserver(syncSubscriptions)
    observer.observe(el, { childList: true, subtree: true })

    return () => {
      cancelled = true
      observer.disconnect()
      for (const unsub of unsubs.values()) unsub()
      unsubs.clear()
    }
  }, [ref, subscribe])
}
