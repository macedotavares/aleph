import { useSyncExternalStore } from 'react'
import { FEATURES_DEFAULT, readFeatures, type Features } from '@aleph/shared'
import { getFeatures, onFeaturesChanged, setFeatures } from './ipc.js'

// Settings › Features in the window (your answers of 2026-11-18, backlog
// 01a1ee41): the Graph and the Map, this computer's. The main process keeps
// them; the window keeps a copy it reads at its first frame, so a section
// turned off never shows for a frame before the main process answers, and
// takes the main process's word once it comes, and every change after.

const CACHE = 'aleph.features'

function cached(): Features {
  try {
    const raw = localStorage.getItem(CACHE)
    return raw === null ? FEATURES_DEFAULT : readFeatures(JSON.parse(raw))
  } catch {
    // why: an unreadable cache starts from the defaults.
    return FEATURES_DEFAULT
  }
}

let current: Features = cached()
const listeners = new Set<() => void>()

function take(next: Features): void {
  if (next.graph === current.graph && next.map === current.map) return
  current = next
  try {
    localStorage.setItem(CACHE, JSON.stringify(next))
  } catch {
    // why: a window with no storage keeps the copy in memory.
  }
  for (const l of listeners) l()
}

let started = false
function start(): void {
  if (started) return
  started = true
  void getFeatures().then(take, () => {})
  onFeaturesChanged(take)
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The features as this window knows them, read without a render. */
export function features(): Features {
  start()
  return current
}

/** The features, kept current in every window. */
export function useFeatures(): Features {
  return useSyncExternalStore(subscribe, features)
}

/**
 * Turns one on or off, every window with it; the Graph turned on is built
 * again before the answer comes.
 */
export async function setFeature(name: keyof Features, on: boolean): Promise<void> {
  take(await setFeatures({ [name]: on }))
}
