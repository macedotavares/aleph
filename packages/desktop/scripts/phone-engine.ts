// Builds the phone's engine (M6, docs/plans/m6-phone-peer.md, step 4): the
// Mac's engine files, from `electron/main/phone-engine/entry.ts`, in one
// script JavaScriptCore evaluates, with the phone's ports
// (`electron/main/phone-engine/ports/`) in place of better-sqlite3, loro-crdt
// and each Node built-in. A built-in with no port file is left out of the
// bundle, which then can't run on the phone: the build fails on it, and
// `phone-engine/bundle.test.ts` holds the boundary.
//
//   pnpm phone:engine     writes out/phone-engine/engine.js and meta.json (esbuild's list of the inputs)
//
// It has no TypeScript Node can't strip, so `node scripts/phone-engine.ts` runs it too.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, type Metafile, type Plugin } from 'esbuild'

const DESKTOP = resolve(import.meta.dirname, '..')

/** The folder of the ports, one file a built-in: `node-<name>.ts`, a `/` or `_` in the name as `-`. */
export const PORTS_DIR = join(DESKTOP, 'electron/main/phone-engine/ports')

const ENTRY = join(DESKTOP, 'electron/main/phone-engine/entry.ts')
const OUT = join(DESKTOP, 'out/phone-engine')

/** What the bundle's `import.meta.url` reads: the phone has no file the engine could read its own bytes from. */
const BUNDLE_URL = 'file:///aleph/phone-engine/engine.js'

const BUILTINS = new Set(builtinModules)

/** A Node built-in's name without its `node:` mark, or null for anything else. */
function builtinOf(spec: string): string | null {
  const bare = spec.replace(/^node:/, '')
  return spec.startsWith('node:') || BUILTINS.has(bare) ? bare : null
}

/** The libraries' and the built-ins' ports in their place; a built-in without a port file is left outside the bundle, for the check to name. */
const ports: Plugin = {
  name: 'phone-ports',
  setup(b) {
    b.onResolve({ filter: /^better-sqlite3$/ }, () => ({ path: join(PORTS_DIR, 'sqlite.ts') }))
    b.onResolve({ filter: /^loro-crdt$/ }, () => ({ path: join(PORTS_DIR, 'loro.ts') }))
    b.onResolve({ filter: /.*/ }, (args) => {
      const name = builtinOf(args.path)
      if (name === null) return undefined
      const file = join(PORTS_DIR, `node-${name.replace(/[/_]/g, '-')}.ts`)
      return existsSync(file) ? { path: file } : { path: args.path, external: true }
    })
  },
}

export interface PhoneEngine {
  code: string
  metafile: Metafile
}

/** The bundle, built in memory; from `entry`, a script of the engine's or a probe's, with the same ports. */
export async function buildPhoneEngine(entry: string = ENTRY): Promise<PhoneEngine> {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'neutral',
    target: 'es2022',
    mainFields: ['module', 'main'],
    conditions: ['import', 'default'],
    define: { 'import.meta.url': JSON.stringify(BUNDLE_URL) },
    plugins: [ports],
    metafile: true,
    absWorkingDir: DESKTOP,
    logLevel: 'silent',
  })
  const [out] = result.outputFiles
  if (out === undefined) throw new Error('esbuild wrote no bundle')
  return { code: out.text, metafile: result.metafile }
}

/** The imports the bundle leaves outside it: each module that a file of the bundle imports and no file is. */
export function leftOutside(metafile: Metafile): string[] {
  const left = new Set<string>()
  // A relative import marked outside is one esbuild dropped as types alone (`import { type Ctx } from …`).
  for (const input of Object.values(metafile.inputs)) for (const i of input.imports) if (i.external && !i.path.startsWith('.')) left.add(i.path)
  return [...left].sort()
}

async function main(): Promise<void> {
  const { code, metafile } = await buildPhoneEngine()
  const left = leftOutside(metafile)
  if (left.length > 0) {
    console.error(`phone engine: no port for ${left.join(', ')}; add one under ${relative(DESKTOP, PORTS_DIR)}/`)
    process.exit(1)
  }
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, 'engine.js'), code)
  writeFileSync(join(OUT, 'meta.json'), `${JSON.stringify(metafile)}\n`)
  const kb = Math.round(Buffer.byteLength(code) / 1024)
  console.log(`phone engine: ${String(kb)} KB from ${String(Object.keys(metafile.inputs).length)} files, in ${relative(DESKTOP, OUT)}/engine.js`)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
