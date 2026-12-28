// The instance as one file, which needs no `node_modules` to run (the N3 plan's D28).
// `pnpm --dir packages/api bundle` writes `dist/instance.mjs`, or the path given as the first
// argument. The Dockerfile and `src/bundle.test.ts` run it.

import path from 'node:path'
import { build } from 'esbuild'
import { buildAssets } from '../src/pages/assets-build.ts'

const packageFolder = path.resolve(import.meta.dirname, '..')

/** The pages' files, built now and written into the bundle, which then needs no esbuild and no `page.css`. */
const assetsBuilt = {
  name: 'assets-built',
  setup(bundling) {
    bundling.onLoad({ filter: /pages[\\/]assets-build\.ts$/ }, async () => {
      const { files, ...rest } = await buildAssets()
      const written = files.map(
        ({ path: at, type, bytes }) =>
          `{ path: ${JSON.stringify(at)}, type: ${JSON.stringify(type)}, bytes: Buffer.from('${Buffer.from(bytes).toString('base64')}', 'base64') }`,
      )
      return { contents: `export const buildAssets = async () => ({ ...${JSON.stringify(rest)}, files: [${written.join(',')}] })`, loader: 'js' }
    })
  },
}

await build({
  absWorkingDir: packageFolder,
  entryPoints: ['src/index.ts'],
  outfile: path.resolve(process.argv[2] ?? path.join(packageFolder, 'dist/instance.mjs')),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  plugins: [assetsBuilt],
  // `ws`, which the relay uses (`@aleph/relay`), is CommonJS and requires Node's own modules,
  // which a bundle in ES module form can only reach through a `require` of its own.
  banner: { js: "import { createRequire as aleph_createRequire } from 'node:module'; const require = aleph_createRequire(import.meta.url);" },
})
