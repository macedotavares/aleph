// The style the Map draws (docs/plans/map-section.md, The look): the theme's
// one of the two `pnpm map:styles` builds, set for this window.
//
// - Its source reaches zoom 14 when the map may draw from the web, and stops
//   at the built-in world's 5 otherwise, past which MapLibre draws zoom 5's
//   pieces larger: coasts, borders and big cities, with nothing asked of
//   anyone.
// - Place and water names are the system's language where the tiles carry
//   it (`name:pt`: Tóquio, Mar Mediterrâneo), the style's own reading
//   otherwise. Street names stay as the street says.
// - Its colours change at once: a theme switch is one cross-fade of the
//   whole window, which the map's new picture joins.

import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import { MAP_BUILT_IN_MAX_ZOOM, MAP_WEB_MAX_ZOOM, type MapDetail } from '@aleph/shared'
import dark from '../../map/styles/dark.json'
import light from '../../map/styles/light.json'

export type MapScheme = 'light' | 'dark'

const STYLES: Record<MapScheme, StyleSpecification> = {
  light: light as unknown as StyleSpecification,
  dark: dark as unknown as StyleSpecification,
}

/** The layers whose names follow the system's language. */
const NAMED_LAYERS = new Set(['place', 'water_name', 'waterway'])

/**
 * The tiles' key for a locale's names: `pt-PT` reads `name:pt`; Chinese
 * reads its traditional or simplified names by region or script.
 */
export function nameKey(locale: string): string {
  const [language = 'en', ...rest] = locale.split(/[-_]/)
  const lang = language.toLowerCase()
  if (lang === 'zh') {
    const traditional = rest.some((part) => /^(hant|tw|hk|mo)$/i.test(part))
    return traditional ? 'name:zh-Hant' : 'name:zh-Hans'
  }
  return `name:${lang}`
}

export function mapStyle(scheme: MapScheme, detail: MapDetail, locale: string): StyleSpecification {
  const style = structuredClone(STYLES[scheme])
  const source = style.sources['openmaptiles']
  if (source !== undefined && source.type === 'vector') source.maxzoom = detail === 'web' ? MAP_WEB_MAX_ZOOM : MAP_BUILT_IN_MAX_ZOOM
  style.transition = { duration: 0, delay: 0 }
  const key = nameKey(locale)
  for (const layer of style.layers) {
    if (layer.type !== 'symbol' || !('source-layer' in layer) || !NAMED_LAYERS.has(layer['source-layer'] ?? '')) continue
    const field = layer.layout?.['text-field']
    if (field === undefined) continue
    layer.layout = { ...layer.layout, 'text-field': ['coalesce', ['get', key], field] as ExpressionSpecification }
  }
  return style
}
