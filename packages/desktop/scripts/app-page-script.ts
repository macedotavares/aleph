// The script the app's window starts with (#2317): the page's entry chunk and
// every chunk it imports statically. It is minified with every name kept, it
// holds none of pdf.js (which `src/lib/pdf-load.ts` imports when a PDF is
// drawn), and no source map goes into the package. This plugin fails a
// production build where any of that no longer holds, so `pnpm package` and
// the release stop on it.

import type { Plugin, Rollup } from 'vite'

/** A chunk of the written bundle, as much of it as the check reads. */
export type BuiltChunk = Pick<Rollup.OutputChunk, 'fileName' | 'isEntry' | 'imports' | 'moduleIds' | 'code'>

/** The most of its size before minification that a minified script keeps. Whitespace alone is a quarter of it. */
const MINIFIED = 0.9
/** The least of the names declared before minification that the written script still declares. */
const NAMES_KEPT = 0.95

const DECLARED = /\b(?:function\b\s*\*?|class\b)\s*([A-Za-z_$][\w$]*)/g
/** A component named by the function expression a wrapper takes, which syntax minification drops. */
const WRAPPED = /\b(?:forwardRef|memo)\(\s*function\s+([A-Za-z_$][\w$]*)/g
const PDFJS = '/node_modules/pdfjs-dist/'

/** The names `code` declares by `function` or `class`. */
export function declaredNames(code: string): Set<string> {
  return new Set(Array.from(code.matchAll(DECLARED), (m) => m[1] ?? ''))
}

/** The entry chunk and every chunk it imports statically, however far down. */
export function startupChunks(chunks: readonly BuiltChunk[]): BuiltChunk[] {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
  const found = new Set(chunks.filter((chunk) => chunk.isEntry))
  // A set takes what is added to it as it is walked.
  for (const chunk of found) {
    for (const name of chunk.imports) {
      const imported = byName.get(name)
      if (imported !== undefined) found.add(imported)
    }
  }
  return [...found]
}

/**
 * What is wrong with the app page's startup script, or null. `before` is the
 * entry chunk's code as it was before minification, and `files` every file the
 * build wrote.
 */
export function appPageScriptProblem(chunks: readonly BuiltChunk[], before: string, files: readonly string[]): string | null {
  const startup = startupChunks(chunks)
  const entry = startup.find((chunk) => chunk.isEntry)
  if (entry === undefined) return 'the renderer build wrote no entry chunk, so its startup script could not be checked'
  const pdfjs = startup.flatMap((chunk) => chunk.moduleIds).find((id) => id.replaceAll('\\', '/').includes(PDFJS))
  if (pdfjs !== undefined) {
    return (
      `the startup script holds pdf.js (${pdfjs.slice(pdfjs.lastIndexOf(PDFJS) + 1)}). Something it imports statically reaches ` +
      'pdfjs-dist: import `src/lib/pdf-load.ts`, which reads pdf.js when a PDF is drawn, and types alone from pdfjs-dist.'
    )
  }
  if (entry.code.length > before.length * MINIFIED) {
    return `the startup script is not minified (${entry.code.length} characters of ${before.length}): see build.minify in electron.vite.config.ts`
  }
  const written = declaredNames(entry.code)
  const names = [...declaredNames(before)]
  const lost = names.filter((name) => !written.has(name))
  if (lost.length > names.length * (1 - NAMES_KEPT)) {
    return (
      `minification lost ${lost.length} of the startup script's ${names.length} function and class names (${lost.slice(0, 5).join(', ')}, …), ` +
      'which the audit counts renders by and a stack in the logs names: see esbuild.minifyIdentifiers in electron.vite.config.ts'
    )
  }
  const unnamed = Array.from(before.matchAll(WRAPPED), (m) => m[1] ?? '').filter((name) => !written.has(name))
  if (unnamed.length > 0) {
    return (
      `minification dropped the name of ${unnamed.length} wrapped components (${unnamed.slice(0, 5).join(', ')}), which the audit ` +
      'would count as ForwardRef or ?: see esbuild.minifySyntax in electron.vite.config.ts'
    )
  }
  const map = files.find((file) => file.endsWith('.map')) ?? (/\/\/# sourceMappingURL=\S+\s*$/.test(entry.code) ? entry.fileName : undefined)
  if (map !== undefined) return `the renderer build wrote a source map (${map}), which the package must not carry`
  return null
}

/** Vite plugin: a production build fails when the app page's startup script is not as `appPageScriptProblem` asks. */
export function appPageScriptGuard(): Plugin {
  let before = ''
  return {
    name: 'aleph-app-page-script',
    apply: 'build',
    // Vite minifies after every plugin's `renderChunk` but its own.
    renderChunk(code, chunk) {
      if (chunk.isEntry) before = code
      return null
    },
    writeBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((output) => output.type === 'chunk')
      const problem = appPageScriptProblem(chunks, before, Object.keys(bundle))
      if (problem !== null) this.error(problem)
    },
  }
}
