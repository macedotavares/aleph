import { FLUENT_ICONS } from '../assets/icons/fluent-icons.js'

// Every UI icon in the app: Fluent UI System Icons, from the committed set
// `scripts/build-icons.mjs` generates (design-system D31). Outliner bullets
// are not icons; `BulletShape` draws them.

export type IconName = keyof typeof FLUENT_ICONS

interface IconProps<N extends IconName> {
  name: N
  /**
   * Which of Fluent's drawings to use. Fluent draws each icon per size, so
   * take the one nearest the pixels the CSS gives the icon: it draws at 1em,
   * the surrounding font-size, as the icon font did.
   */
  size: keyof (typeof FLUENT_ICONS)[N]
  /** The filled variant, where the manifest has one. */
  filled?: boolean
  className?: string
}

export function Icon<N extends IconName>({ name, size, filled = false, className }: IconProps<N>) {
  const drawing = FLUENT_ICONS[name][size] as { regular: readonly string[]; filled?: readonly string[] }
  const paths = filled && drawing.filled !== undefined ? drawing.filled : drawing.regular
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width="1em"
      height="1em"
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d) => <path key={d} d={d} />)}
    </svg>
  )
}
