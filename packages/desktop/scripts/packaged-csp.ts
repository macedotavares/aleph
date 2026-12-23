// The window's Content-Security-Policy for the packaged app (security finding
// S8, docs/quality/security-findings.md). index.html names `ws:` in
// `connect-src` because the development server's hot reload opens a websocket
// to it. A production build has no such server, so this plugin
// (electron.vite.config.ts) takes the `ws:` source out of the policy as it
// writes the page. The development build keeps the page as it is.

import type { Plugin } from 'vite'

/** The page's HTML with the `ws:` source removed from every `connect-src`. */
export function withoutWebsocketSource(html: string): string {
  return html.replace(/(connect-src)((?:\s+[^\s;"]+)*)/g, (_whole, name: string, sources: string) => name + sources.replace(/\s+wss?:(?=\s|$)/g, ''))
}

/** The page's HTML with `'wasm-unsafe-eval'` added to its `script-src`, so the window can compile WebAssembly. */
export function withWasm(html: string): string {
  return html.replace(/(script-src)((?:\s+[^\s;"]+)*)/g, (_whole, name: string, sources: string) => `${name}${sources} 'wasm-unsafe-eval'`)
}

/**
 * Vite plugin: the production build's page carries no websocket source. With `wasm` (the Aleph Server build alone)
 * its `script-src` also allows WebAssembly.
 */
export function packagedCspPlugin(wasm: boolean): Plugin {
  return {
    name: 'aleph-packaged-csp',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: (html: string) => (wasm ? withWasm(withoutWebsocketSource(html)) : withoutWebsocketSource(html)) },
  }
}
