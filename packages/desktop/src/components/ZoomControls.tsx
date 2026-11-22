import { Icon } from './Icon.js'
import { Button } from './buttons/Button.js'

// The zoom's three controls, one set for every viewer (the PDF viewer's
// toolbar, MD2; the image viewer's bar, 2026-11-17): Zoom out, the scale as a
// percentage that fits again on a click, Zoom in.
interface ZoomControlsProps {
  /** The scale, 1 being 100%; null while nothing has loaded. */
  scale: number | null
  onZoomOut: () => void
  onZoomIn: () => void
  onFit: () => void
  /** What a click on the percentage fits to, in its tooltip. */
  fitTitle: string
}

export function ZoomControls({ scale, onZoomOut, onZoomIn, onFit, fitTitle }: ZoomControlsProps) {
  return (
    <div className="zoom-controls">
      <Button variant="ghost" className="zoom-controls-btn" title="Zoom out" aria-label="Zoom out" onClick={onZoomOut}>
        <Icon name="zoom_out" size={16} />
      </Button>
      <Button variant="ghost" className="zoom-controls-value" title={fitTitle} onClick={onFit}>
        {scale === null ? '' : `${Math.round(scale * 100)}%`}
      </Button>
      <Button variant="ghost" className="zoom-controls-btn" title="Zoom in" aria-label="Zoom in" onClick={onZoomIn}>
        <Icon name="zoom_in" size={16} />
      </Button>
    </div>
  )
}
