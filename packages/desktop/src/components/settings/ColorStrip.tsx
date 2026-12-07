import { useCallback, useEffect, useMemo, useRef } from 'react'
import { present } from '@aleph/shared'

/**
 * One colour control of Settings → Appearance
 * (docs/plans/appearance-settings.md, Five strips): a bar painted with the
 * colours its values give, and a round thumb in the colour at the value.
 * The caller says what colour a value is, so a hue, a vividness and a depth
 * are the same control. Every value a strip shows is on offer: the floors
 * live in the mapping (`lib/appearance-color.ts`), so the strips never
 * constrain each other.
 *
 * The pointer sets the value, dragged or pressed; the arrows step it (Shift
 * for a bigger step), Home and End take its ends. The thumb follows with no
 * tween: direct manipulation. A press or drag commits when it lets go, a key
 * step at once.
 */

/* The bar is painted at this many columns and scaled by CSS: a hue needs no
   more than 2° a column to read as continuous, and the browser smooths it. */
const COLS = 180

/* The thumb travels inside the bar's rounded ends: half its width in from
   each, as a fraction of the bar (16px of 240px, primitives.css). The bar is
   painted on the same scale, so the colour under the thumb is its own. */
const INSET = 8 / 240

const valueAt = (fraction: number) => Math.min(1, Math.max(0, (fraction - INSET) / (1 - 2 * INSET)))

/** The value each column of a strip paints, left to right. */
export const STRIP_VALUES: readonly number[] = Array.from({ length: COLS }, (_, x) => valueAt(x / (COLS - 1)))

export function ColorStrip({
  value,
  onChange,
  onCommit,
  colorAt,
  label,
  valueText,
}: {
  /** 0 to 1 along the strip. */
  value: number
  /** Fired through a drag; the caller re-renders the thumb. */
  onChange: (value: number) => void
  /** Fired when a press or drag lets go, and after each key step. */
  onCommit?: () => void
  /** sRGB 0–255 at this value. */
  colorAt: (value: number) => [number, number, number]
  label: string
  /** What a screen reader says the value is: "272°", "40%". */
  valueText: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)

  // The bar repaints when its colours change (another strip moved, the
  // theme turned). `colorAt` is expected to be stable per render of the
  // caller.
  useEffect(() => {
    const canvas = canvasRef.current
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas?.getContext('2d') ?? null
    } catch {
      // why: jsdom has no canvas; the keyboard tests drive the control without it.
    }
    if (!canvas || !ctx) return
    const image = ctx.createImageData(COLS, 1)
    for (let x = 0; x < COLS; x++) {
      const [r, g, b] = colorAt(valueAt(x / (COLS - 1)))
      image.data[x * 4] = r
      image.data[x * 4 + 1] = g
      image.data[x * 4 + 2] = b
      image.data[x * 4 + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
  }, [colorAt])

  const fromPoint = useCallback((e: React.PointerEvent): number => {
    const rect = present(stripRef.current).getBoundingClientRect()
    return valueAt((e.clientX - rect.left) / rect.width)
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      stripRef.current?.focus()
      stripRef.current?.setPointerCapture(e.pointerId)
      onChange(fromPoint(e))
    },
    [onChange, fromPoint],
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!stripRef.current?.hasPointerCapture(e.pointerId)) return
      onChange(fromPoint(e))
    },
    [onChange, fromPoint],
  )

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 0.05 : 0.01
      let next: number
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - step
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + step
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = 1
      else return
      e.preventDefault()
      onChange(Math.min(1, Math.max(0, Math.round(next * 1000) / 1000)))
      onCommit?.()
    },
    [value, onChange, onCommit],
  )

  const thumbColor = useMemo(() => {
    const [r, g, b] = colorAt(value)
    return `rgb(${r} ${g} ${b})`
  }, [colorAt, value])

  return (
    <div
      ref={stripRef}
      className="color-strip"
      role="slider"
      aria-label={label}
      aria-valuetext={valueText}
      aria-valuenow={Math.round(value * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      // A pointer up or cancel lets the capture go, as does losing it.
      onLostPointerCapture={onCommit}
      onKeyDown={onKeyDown}
    >
      <canvas ref={canvasRef} width={COLS} height={1} className="color-strip-field" aria-hidden="true" />
      <div
        className="color-strip-thumb"
        style={{ left: `${(INSET + value * (1 - 2 * INSET)) * 100}%`, backgroundColor: thumbColor }}
        aria-hidden="true"
      />
    </div>
  )
}
