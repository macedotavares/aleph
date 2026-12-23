// S8: the packaged page's policy names no websocket source, and the rest of
// the policy is untouched. The development build never runs the plugin
// (`apply: 'build'`), so its page keeps `ws:` for the reload.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { packagedCspPlugin, withoutWebsocketSource, withWasm } from '../scripts/packaged-csp'

const PAGE = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

describe('the packaged page policy', () => {
  it('names ws: in the source page, for the development reload', () => {
    expect(PAGE).toMatch(/connect-src 'self' ws: /)
  })

  it('drops ws: from connect-src and keeps its other sources', () => {
    const out = withoutWebsocketSource(PAGE)
    expect(out).toContain("connect-src 'self' aleph-asset: aleph-map:;")
    expect(out).not.toMatch(/\bwss?:/)
  })

  it('changes nothing else in the page', () => {
    expect(withoutWebsocketSource(PAGE).replace(' ws:', '')).toBe(PAGE.replace(' ws:', ''))
    expect(withoutWebsocketSource('<p>no policy</p>')).toBe('<p>no policy</p>')
  })

  it('runs for a production build alone', () => {
    expect(packagedCspPlugin().apply).toBe('build')
  })

  it("adds 'wasm-unsafe-eval' to script-src and leaves every other directive alone", () => {
    expect(PAGE).toMatch(/script-src 'self';/)
    const out = withWasm(PAGE)
    expect(out).toContain("script-src 'self' 'wasm-unsafe-eval';")
    expect(out.replace(" 'wasm-unsafe-eval'", '')).toBe(PAGE)
  })

  it('leaves script-src as it is without the flag', () => {
    const plugin = packagedCspPlugin(false)
    const handler = (plugin.transformIndexHtml as { handler: (html: string) => string }).handler
    expect(handler(PAGE)).toContain("script-src 'self';")
    expect(handler(PAGE)).not.toContain('wasm-unsafe-eval')
    const withFlag = (packagedCspPlugin(true).transformIndexHtml as { handler: (html: string) => string }).handler
    expect(withFlag(PAGE)).toContain("script-src 'self' 'wasm-unsafe-eval';")
  })
})
