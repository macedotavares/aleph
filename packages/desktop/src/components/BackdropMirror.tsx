import { useEffect, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'

/**
 * The canvas a full-window view copies its frame into, drawn in the view's
 * backdrop (`host`, a layer of `.app-layout` that outlives the view, and
 * fades with it; App.tsx). The view fills it (`copyFrame`,
 * lib/backdrop-mirror.ts): the Map at rest and on each frame a fade draws
 * (MapMirror.tsx), the Graph likewise from its own frames
 * (graph-view/frames.ts). At rest the view covers it; while views fade, it
 * is what the bars show, frosted and cut to them (`.backdrop-mirror`,
 * outliner.css).
 */
export function BackdropMirror({ host, className, canvasRef }: { host: string; className: string; canvasRef: Ref<HTMLCanvasElement> }) {
  const [hostEl, setHostEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setHostEl(document.querySelector<HTMLElement>(host))
  }, [host])
  if (hostEl === null) return null
  return createPortal(<canvas ref={canvasRef} className={`backdrop-mirror ${className}`} aria-hidden="true" />, hostEl)
}
