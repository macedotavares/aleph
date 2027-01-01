// The pages' stylesheet and faces, built by esbuild from `page.css` and the app's look
// (docs/plans/published-page.md, step 4). Each file's name holds a fingerprint of what is in
// it, so a browser may keep it for good. The instance's bundle holds the answer of this file
// in its place (`scripts/bundle.mjs`), and with it no esbuild.

import path from 'node:path'
import { build } from 'esbuild'

interface AssetFile {
  path: string
  type: string
  bytes: Uint8Array
}

export interface Assets {
  /** The stylesheet's address. */
  stylesheet: string
  /** The addresses of the faces most pages need. */
  preload: string[]
  files: AssetFile[]
}

const PRELOADED = ['geist-latin-wght-normal', 'source-serif-4-latin-opsz-normal']

export async function buildAssets(): Promise<Assets> {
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
  const files = outputFiles.map((file) => {
    const name = path.basename(file.path)
    return { path: `/assets/${name}`, type: name.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2', bytes: file.contents }
  })
  const paths = files.map((file) => file.path)
  return {
    stylesheet: paths.find((name) => name.endsWith('.css')) ?? '',
    preload: PRELOADED.flatMap((face) => paths.find((name) => name.startsWith(`/assets/${face}-`)) ?? []),
    files,
  }
}
