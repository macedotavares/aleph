import { useCallback, useEffect, useMemo, useRef } from 'react'

/**
 * The one 2D colour control of Settings → Appearance
 * (docs/plans/appearance-settings.md): hue across, saturation up, the
 * lightness fixed by Aleph. The caller says what colour a (hue, sat) point
 * is, so the tint pad and the accent pad are the same control rendered at
 * their own lightnesses; the accent's saturation axis is its safe strip per
 * hue, so everything a pad shows is on offer.
 *
 * One pointer sets both dimensions; arrows move hue (Shift for a bigger
 * step) and saturation from the keyboard.
 */

/* The field is painted at this grid and scaled by CSS: hue needs no more
   than 2° per column to read as continuous, and the browser smooths it. */
const COLS = 180
const ROWS = 56

export function ColorPad({
  hue,
  sat,
  onChange,
  colorAt,
  label,
}: {
  hue: number
  sat: number
  /** Fired through a drag; the caller clamps and re-renders the thumb. */
  onChange: (hue: number, sat: number) => void
  /** sRGB 0–255 at this (hue 0–360, sat 0–1), at the pad's own lightness. */
  colorAt: (hue: number, sat: number) => [number, number, number]
  label: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const padRef = useRef<HTMLDivElement>(null)

  /* The field repaints when the palette around it changes (the pads follow
     the theme). `colorAt` is expected to be stable per render of the
     caller. */
  useEffect(() => {
    const canvas = canvasRef.current
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas?.getContext('2d') ?? null
    } catch {
      // jsdom has no canvas; the keyboard tests drive the control without it.
    }
    if (!canvas || !ctx) return
    const image = ctx.createImageData(COLS, ROWS)
    for (let x = 0; x < COLS; x++) {
      const h = (x / (COLS - 1)) * 360
      for (let y = 0; y < ROWS; y++) {
        const s = 1 - y / (ROWS - 1)
        const [r, g, b] = colorAt(h, s)
        const i = (y * COLS + x) * 4
        image.data[i] = r
        image.data[i + 1] = g
        image.data[i + 2] = b
        image.data[i + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0)
  }, [colorAt])

  const fromPoint = useCallback(
    (e: PointerEvent | React.PointerEvent): [number, number] => {
      const rect = padRef.current!.getBoundingClientRect()
      const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
      const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
      return [Math.min(359.99, x * 360), 1 - y]
    },
    [],
  )

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      padRef.current?.focus()
      padRef.current?.setPointerCapture(e.pointerId)
      onChange(...fromPoint(e))
    },
    [onChange, fromPoint],
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!padRef.current?.hasPointerCapture(e.pointerId)) return
      onChange(...fromPoint(e))
    },
    [onChange, fromPoint],
  )

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const hueStep = e.shiftKey ? 15 : 3
      let h = hue
      let s = sat
      if (e.key === 'ArrowLeft') h = (hue - hueStep + 360) % 360
      else if (e.key === 'ArrowRight') h = (hue + hueStep) % 360
      else if (e.key === 'ArrowUp') s = Math.min(1, sat + 0.05)
      else if (e.key === 'ArrowDown') s = Math.max(0, sat - 0.05)
      else return
      e.preventDefault()
      onChange(h, s)
    },
    [hue, sat, onChange],
  )

  const thumbColor = useMemo(() => {
    const [r, g, b] = colorAt(hue, sat)
    return `rgb(${r} ${g} ${b})`
  }, [colorAt, hue, sat])

  return (
    <div
      ref={padRef}
      className="color-pad"
      role="slider"
      aria-label={label}
      aria-valuetext={`hue ${Math.round(hue)} degrees, saturation ${Math.round(sat * 100)} percent`}
      aria-valuenow={Math.round(hue)}
      aria-valuemin={0}
      aria-valuemax={360}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <canvas ref={canvasRef} width={COLS} height={ROWS} className="color-pad-field" aria-hidden="true" />
      <div
        className="color-pad-thumb"
        style={{
          left: `${(hue / 360) * 100}%`,
          top: `${(1 - sat) * 100}%`,
          backgroundColor: thumbColor,
        }}
        aria-hidden="true"
      />
    </div>
  )
}
