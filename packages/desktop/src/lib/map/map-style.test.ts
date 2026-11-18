import { describe, expect, it } from 'vitest'
import { MAP_BUILT_IN_MAX_ZOOM, MAP_SCHEME, MAP_WEB_MAX_ZOOM } from '@aleph/shared'
import { mapStyle, nameKey } from './map-style.js'

describe('mapStyle', () => {
  it('reaches no web address: every piece is asked of the main process', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const text = JSON.stringify(mapStyle(scheme, 'web', 'en'))
      expect(text).not.toMatch(/https?:\/\//)
      expect(text).toContain(`${MAP_SCHEME}://tiles/{z}/{x}/{y}.pbf`)
    }
  })

  it('draws past the built-in world only on a yes', () => {
    const maxzoom = (detail: 'unasked' | 'web' | 'offline') => {
      const source = mapStyle('light', detail, 'en').sources['openmaptiles']
      return source?.type === 'vector' ? source.maxzoom : null
    }
    expect(maxzoom('web')).toBe(MAP_WEB_MAX_ZOOM)
    expect(maxzoom('unasked')).toBe(MAP_BUILT_IN_MAX_ZOOM)
    expect(maxzoom('offline')).toBe(MAP_BUILT_IN_MAX_ZOOM)
  })

  it('names places in the system language first, and leaves street names alone', () => {
    const style = mapStyle('dark', 'web', 'pt-PT')
    const field = (id: string) => {
      const layer = style.layers.find((l) => l.id === id)
      return layer?.type === 'symbol' ? layer.layout?.['text-field'] : undefined
    }
    expect(field('label_city')).toEqual(['coalesce', ['get', 'name:pt'], expect.anything()])
    expect(field('water_name_point_label')).toEqual(['coalesce', ['get', 'name:pt'], expect.anything()])
    expect(JSON.stringify(field('highway-name-major'))).not.toContain('name:pt')
  })

  it('changes colours at once, inside the window cross-fade', () => {
    expect(mapStyle('light', 'unasked', 'en').transition).toEqual({ duration: 0, delay: 0 })
  })
})

describe('nameKey', () => {
  it('reads a locale as the tiles name their languages', () => {
    expect(nameKey('pt-PT')).toBe('name:pt')
    expect(nameKey('en')).toBe('name:en')
    expect(nameKey('zh-TW')).toBe('name:zh-Hant')
    expect(nameKey('zh-Hant-HK')).toBe('name:zh-Hant')
    expect(nameKey('zh-CN')).toBe('name:zh-Hans')
  })
})
