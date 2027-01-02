// The pages' stylesheet and faces, built by esbuild from `page.css` and the app's look
// (docs/plans/published-page.md, step 4), and the one script, which unlocks a private link (`unlock/`). Each file's name holds a fingerprint of what is in
// it, so a browser may keep it for good. The instance's bundle holds the answer of this file
// in its place (`scripts/bundle.mjs`), and with it no esbuild.

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

interface AssetFile {
  path: string
  type: string
  bytes: Uint8Array
}

export interface Assets {
  /** The stylesheet's address. */
  stylesheet: string
  /** The script's address. */
  script: string
  /** The addresses of the faces most pages need. */
  preload: string[]
  files: AssetFile[]
}

const PRELOADED = ['geist-latin-wght-normal', 'source-serif-4-latin-opsz-normal']

const TYPES: Record<string, string> = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2' }

export async function buildAssets(): Promise<Assets> {
  const { outputFiles: scripts } = await build({
    entryPoints: [fileURLToPath(import.meta.resolve('./unlock/index.ts'))],
    bundle: true,
    minify: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    outdir: '/assets',
    entryNames: 'unlock-[hash]',
    logLevel: 'error',
  })
  const { outputFiles } = await build({
    entryPoints: [path.join(import.meta.dirname, 'page.css')],
    bundle: true,
    minify: true,
    write: false,
    outdir: '/assets',
    entryNames: 'page-[hash]',
    assetNames: '[name]-[hash]',
    publicPath: '/assets',
    loader: { '.woff2': 'file' },
    logLevel: 'error',
  })
  const files = [...outputFiles, ...scripts].map((file) => {
    const name = path.basename(file.path)
    return { path: `/assets/${name}`, type: TYPES[path.extname(name)] ?? 'application/octet-stream', bytes: file.contents }
  })
  const paths = files.map((file) => file.path)
  return {
    stylesheet: paths.find((name) => name.endsWith('.css')) ?? '',
    script: paths.find((name) => name.endsWith('.js')) ?? '',
    preload: PRELOADED.flatMap((face) => paths.find((name) => name.startsWith(`/assets/${face}-`)) ?? []),
    files,
  }
}
