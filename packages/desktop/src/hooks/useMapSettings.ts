import { useCallback, useEffect, useState } from 'react'
import type { MapSettings } from '@aleph/shared'
import { getMapSettings, onMapSettingsChanged, setMapSettings } from '../lib/ipc.js'

/**
 * The Map's switch for the web's detail (docs/plans/map-section.md), this
 * computer's: null until read. A change made anywhere, the map's card or
 * Settings › Places, in any window, reaches every holder.
 */
export function useMapSettings(): [MapSettings | null, (patch: Partial<MapSettings>) => Promise<void>] {
  const [settings, setSettings] = useState<MapSettings | null>(null)
  useEffect(() => {
    let live = true
    void getMapSettings().then((s) => {
      if (live) setSettings(s)
    })
    const off = onMapSettingsChanged((s) => {
      setSettings(s)
    })
    return () => {
      live = false
      off()
    }
  }, [])
  const set = useCallback(async (patch: Partial<MapSettings>) => {
    setSettings(await setMapSettings(patch))
  }, [])
  return [settings, set]
}
