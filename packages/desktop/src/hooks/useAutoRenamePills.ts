import { useContext, useEffect } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

// Keep inline-link pills in `el` in sync with their target blocks' current
// content. A pill is considered "default-labeled" when its text matches the
// target's content at first sight; auto-rename only updates such pills when
// the target is renamed. Pills whose label diverges from the target's
// content (e.g. a selection-mention link where the user kept the selected
// text as the label) are treated as custom and left alone.
export function useAutoRenamePills(ref: React.RefObject<HTMLElement | null>) {
  const { subscribe } = useContext(DataVersionContext)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let cancelled = false
    const unsubs = new Map<string, () => void>()
    // Last target content we observed for each id, after marking custom
    // pills. Used to decide which pills track which renames.
    const lastSeen = new Map<string, string>()

    const refreshPillsFor = (id: string) => {
      if (cancelled) return
      // Trash status drives the dangling-link styling, independent of the
      // rename tracking below.
      localDataService.isBlockTrashed(id).then(trashed => {
        if (cancelled) return
        el.querySelectorAll<HTMLSpanElement>(`.inline-link[data-link-id="${CSS.escape(id)}"]`)
          .forEach(pill => {
            if (trashed) pill.dataset.trashed = 'true'
            else delete pill.dataset.trashed
          })
      }).catch(() => {})
      localDataService.getBlock(id).then(block => {
        if (cancelled) return
        const newContent = block?.content ?? ''
        if (!newContent) return
        const pills = el.querySelectorAll<HTMLSpanElement>(`.inline-link[data-link-id="${CSS.escape(id)}"]`)
        const prev = lastSeen.get(id)
        lastSeen.set(id, newContent)
        // Classify any not-yet-classified pills against the live content.
        pills.forEach(pill => {
          if (pill.dataset.labelTracksTarget !== undefined) return
          pill.dataset.labelTracksTarget = pill.textContent === newContent ? 'true' : 'false'
        })
        if (prev === undefined || prev === newContent) return
        // Target was renamed — propagate to pills that track its label.
        pills.forEach(pill => {
          if (pill.dataset.labelTracksTarget === 'true') pill.textContent = newContent
        })
      }).catch(() => {})
    }

    const syncSubscriptions = () => {
      if (cancelled) return
      const pills = el.querySelectorAll<HTMLSpanElement>('.inline-link[data-link-id]')
      const currentIds = new Set<string>()
      pills.forEach(p => { if (p.dataset.linkId) currentIds.add(p.dataset.linkId) })
      for (const [id, unsub] of unsubs) {
        if (!currentIds.has(id)) { unsub(); unsubs.delete(id); lastSeen.delete(id) }
      }
      for (const id of currentIds) {
        if (!unsubs.has(id)) {
          unsubs.set(id, subscribe(`block:${id}`, () => refreshPillsFor(id)))
        }
        // Always re-run for the id so freshly-added pills pick up trash
        // status and label classification immediately.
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
