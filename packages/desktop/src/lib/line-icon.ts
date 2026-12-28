import type { FLUENT_ICONS } from '../assets/icons/fluent-icons.js'

type Icons = typeof FLUENT_ICONS

/** An icon with a 16 drawing: the one a menu's entry or a floating toolbar's button takes, beside a line of text. */
export type LineIcon = { [K in keyof Icons]: 16 extends keyof Icons[K] ? K : never }[keyof Icons]

/**
 * Where the middle of an icon's ink stands down its 16 drawing, for those
 * Fluent draws off the box's own middle, 8: a badge at the corner hangs
 * below, a chain or lines of text sit above. A menu's entry lifts or lowers
 * the icon by the difference, so its ink is centred on the label. Read from
 * the outlines, and held to them by `row-menu-icons.spec.ts`.
 */
export const INK_MIDDLE: Partial<Record<LineIcon, number>> = {
  calendar_arrow_right: 9,
  folder_arrow_right: 9,
  globe_sync: 9,
  link: 7.5,
  link_dismiss: 9.5,
  search: 8.5,
  share: 7.5,
  square_dismiss: 8.5,
  text_align_left: 7.5,
}
