import { useEffect, useSyncExternalStore } from 'react'
import type { PreviewSites } from '@aleph/shared'
import { getPreviewSites, setPreviewSite } from './ipc.js'

// Each site's answer to "Show previews from …?" (MD3,
// docs/plans/media-figures.md), read once from app data and shared by every
// row and Settings › Previews, so an answer anywhere shows everywhere.

let sites: PreviewSites = {}
let loaded = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(l => l())

function load(): void {
  if (loaded) return
  loaded = true
  void getPreviewSites().then(s => {
    sites = s
    changed()
  })
}

export function usePreviewSites(): PreviewSites {
  useEffect(load, [])
  return useSyncExternalStore(
    l => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => sites,
  )
}

/** Keeps an answer, or forgets it (`null`), and asks again next time. */
export async function answerPreviewSite(site: string, answer: boolean | null): Promise<void> {
  const next = { ...sites }
  if (answer === null) delete next[site]
  else next[site] = answer
  sites = next
  changed()
  await setPreviewSite(site, answer)
}
