import { useEffect, useRef, useState, type AnimationEvent } from 'react'
import type { WorkspaceStatus } from '@aleph/shared'
import { useStartupLayers } from '../hooks/useStartupLayers.js'
import type { StartupLayer } from '../lib/startup-layers.js'
import { WorkspaceOpening } from './WorkspaceOpening.js'
import { WorkspaceSetup } from './WorkspaceSetup.js'

/**
 * What a leaving screen waits for before it fades: the workspace's main pane,
 * or the screen that follows it, drawn under it. Fading before then would
 * show the window's bare ground (on the Mac, its material) for a few frames.
 */
const DRAWN_UNDER = '.app-main, .startup-layer:not(.is-leaving)'

/** The longest a leaving screen waits for that before it fades all the same. */
const UNDER_WAIT_MS = 2000

/** Past its wait and its fade (`slow`), a leaving screen goes even if the window heard no end of it: a hidden window runs no frame. */
const LEAVE_FALLBACK_MS = UNDER_WAIT_MS + 1000

/**
 * Every screen the window shows before the workspace (#1380,
 * docs/plans/startup-screens.md): the ground alone before any status, the
 * opening wait, and the setup screens. Each stands alone in the middle of the
 * window, and each fades out when it leaves: over the workspace, or over the
 * screen that follows it.
 *
 * States and motion. Shown: the screen, as its own component says (the
 * opening wait keeps D145's clock). Leaving, when the workspace opens or a
 * screen of another kind follows: it keeps its words as they were and stays
 * whole until what came is drawn under it (2 s at most), then fades out over
 * `slow`, above it. What came takes the keys and the pointer from the start:
 * the leaving screen is inert, lets the pointer through, and the window
 * doesn't drag from it. Gone: removed at the end of its fade. A screen of the same kind takes a new status in place, with no
 * motion. Reduced motion: `slow` falls to `quick`, and the fade stays.
 */
export function StartupScreens({ status }: { status: WorkspaceStatus | null }) {
  const { layers, gone } = useStartupLayers(status)
  return (
    <>
      {layers.map((layer) => (
        <StartupScreen key={layer.key} layer={layer} onGone={gone} />
      ))}
    </>
  )
}

function StartupScreen({ layer, onGone }: { layer: StartupLayer; onGone: (key: number) => void }) {
  const { key, kind, status, leaving } = layer
  const root = useRef<HTMLDivElement>(null)
  const [fading, setFading] = useState(false)
  // Leaving, the screen stays whole until what comes is drawn under it.
  useEffect(() => {
    if (!leaving) return
    const started = performance.now()
    let frame = 0
    const look = () => {
      if (document.querySelector(DRAWN_UNDER) !== null || performance.now() - started > UNDER_WAIT_MS) setFading(true)
      else frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [leaving])
  // A leaving screen takes no focus and no key: `inert`, set on the element.
  useEffect(() => {
    root.current?.toggleAttribute('inert', leaving)
  }, [leaving])
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => {
      onGone(key)
    }, LEAVE_FALLBACK_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [leaving, key, onGone])
  const ended = (e: AnimationEvent<HTMLDivElement>) => {
    if (leaving && e.target === e.currentTarget) onGone(key)
  }
  return (
    <div ref={root} className={leaving ? `startup-layer is-leaving${fading ? ' is-fading' : ''}` : 'startup-layer'} onAnimationEnd={ended}>
      {kind === 'ground' || status === null ? (
        <div className="workspace-setup" />
      ) : kind === 'opening' ? (
        <WorkspaceOpening status={status} />
      ) : (
        <WorkspaceSetup status={status} />
      )}
    </div>
  )
}
