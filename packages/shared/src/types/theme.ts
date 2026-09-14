/**
 * Which appearance the user asked for.
 *
 * Three states, not two. "System" is the default and has to stay reachable: a
 * binary toggle silently opts the user out of their machine's own light/dark
 * schedule the first time they touch it, and there is then no way back to it.
 *
 * The renderer paints from this, and the main process hands the same value to
 * Electron's `nativeTheme` so the surfaces it draws — native menus, scrollbars
 * and the popup of a native `<select>` — agree with the window they sit in.
 */
export type ThemePreference = 'system' | 'light' | 'dark'

/** Menu order, and the set a stored value is validated against. */
export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark']

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value)
}
