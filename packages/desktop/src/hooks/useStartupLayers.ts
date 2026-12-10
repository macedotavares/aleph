import { useCallback, useEffect, useRef, useState } from 'react'
import type { WorkspaceStatus } from '@aleph/shared'
import { nextStartupLayers, withoutStartupLayer, type StartupLayer } from '../lib/startup-layers.js'

/**
 * The startup screens' layers for the workspace's status (#1380): the screen
 * shown now, and those fading out over it or over the workspace. `gone`
 * takes a leaving layer away once its fade has ended.
 */
export function useStartupLayers(status: WorkspaceStatus | null): { layers: StartupLayer[]; gone: (key: number) => void } {
  const nextKey = useRef(1)
  const seen = useRef(status)
  const [layers, setLayers] = useState<StartupLayer[]>(() => nextStartupLayers([], status, 0))
  useEffect(() => {
    if (seen.current === status) return
    seen.current = status
    const key = nextKey.current++
    setLayers((ls) => nextStartupLayers(ls, status, key))
  }, [status])
  const gone = useCallback((key: number) => {
    setLayers((ls) => withoutStartupLayer(ls, key))
  }, [])
  return { layers, gone }
}
