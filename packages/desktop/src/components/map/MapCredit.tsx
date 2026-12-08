import { useEffect, useRef, useState } from 'react'
import { openUrl } from '../../lib/ipc.js'

/** The tiles' own credit, as OpenFreeMap's index gives it, one link per source. */
const SOURCES = [
  { label: 'OpenFreeMap', href: 'https://openfreemap.org' },
  { label: '© OpenMapTiles', href: 'https://www.openmaptiles.org/' },
  { label: '© OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' },
]

/**
 * The map's credit (docs/plans/map-section.md, The look), which
 * OpenStreetMap's licence asks for, the built-in world's included: "©
 * OpenStreetMap" in the map's bottom corner, small and faint, unfolding to
 * the full line at a click; a click anywhere else folds it. Both change at
 * once (motion rule 6: a press is ambient). Each source opens in the browser.
 */
export function MapCredit({ offline = false }: { /** The web out of reach while the map draws from it (part 5): said before the credit, at once. */ offline?: boolean }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const fold = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', fold)
    return () => { document.removeEventListener('pointerdown', fold) }
  }, [open])

  return (
    <div ref={root} className="map-credit" data-open={open ? 'true' : 'false'}>
      {offline && <span className="map-credit-offline">Offline</span>}
      {open ? (
        SOURCES.map(({ label, href }) => (
          <a
            key={href}
            href={href}
            className="map-credit-link"
            onClick={(e) => {
              e.preventDefault()
              void openUrl(href)
            }}
          >
            {label}
          </a>
        ))
      ) : (
        <button type="button" className="map-credit-link" aria-expanded={false} aria-label="Map data © OpenStreetMap. Show every credit" onClick={() => { setOpen(true) }}>
          © OpenStreetMap
        </button>
      )}
    </div>
  )
}
