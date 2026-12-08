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

/** Vite plugin: the production build's page carries no websocket source. */
export function packagedCspPlugin(): Plugin {
  return {
    name: 'aleph-packaged-csp',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: withoutWebsocketSource },
  }
}
