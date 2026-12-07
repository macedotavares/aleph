import { useEffect, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'

/**
 * Where a full-window view copies its frame, in the view's backdrop
 * (`host`, a layer of `.app-layout` that outlives the view; App.tsx). The
 * view fills it (`copyFrame`, lib/backdrop-mirror.ts): the Map at rest and
 * on each frame a fade draws (MapMirror.tsx), the Graph likewise from its
 * own frames (graph-view/frames.ts). Two copies: the frame as it is, under
 * the top bar, and the frame frosted as the sidebar frosts it, which stands
 * in for the sidebar's glass while views fade (outliner.css, `.backdrop-mirror`).
 */
export function BackdropMirror({ host, className, mirrorRef }: { host: string; className: string; mirrorRef: Ref<HTMLDivElement> }) {
  const [hostEl, setHostEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setHostEl(document.querySelector<HTMLElement>(host))
  }, [host])
  if (hostEl === null) return null
  return createPortal(
    <div ref={mirrorRef} className={`backdrop-mirror ${className}`} aria-hidden="true">
      <canvas className="backdrop-mirror-frame" />
      <canvas className="backdrop-mirror-frost" />
    </div>,
    hostEl,
  )
}
