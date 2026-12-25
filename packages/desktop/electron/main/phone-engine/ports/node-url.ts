// `node:url` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): a file
// URL's path, read by hand, as JavaScriptCore has no `URL`. The bundle's
// `import.meta.url` is a file URL `scripts/phone-engine.ts` fixes.

/** The path of a `file:` URL on this computer, as Node's `fileURLToPath` gives it. */
export function fileURLToPath(url: string | { href: string }): string {
  const href = typeof url === 'string' ? url : url.href
  const match = /^file:\/\/(localhost)?(\/[^?#]*)/i.exec(href)
  if (match === null) throw new TypeError(`The URL must be of scheme file: ${href}`)
  const path = match[2] ?? '/'
  if (/%2f/i.test(path)) throw new TypeError(`File URL path must not include encoded / characters: ${href}`)
  return decodeURIComponent(path)
}
