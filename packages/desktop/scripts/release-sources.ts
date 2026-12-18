// The source of the copyleft parts a release carries (docs/plans/test-releases.md).
// Aleph is GPL-3.0-or-later and its bundle holds two parts under licences that
// ask for their source whenever a build is handed on:
//
//   git (GPL-2.0-only), the one executable under Resources/git, built by GitHub
//   Desktop's dugite-native from Git's own source plus its patches.
//   libffmpeg.dylib (LGPL), Electron's FFmpeg, built from Chromium's fork.
//
// `fetchSources(outDir)` downloads the exact versions the build holds, from the
// pins in node_modules, and writes SOURCES.md beside them. scripts/release.ts
// attaches every file to the release. Run alone: `tsx scripts/release-sources.ts <folder>`.

import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), '..')

interface Part {
  name: string
  licence: string
  where: string
  file: string
  url: string
}

const json = (path: string): unknown => JSON.parse(readFileSync(join(DESKTOP, path), 'utf8'))

async function text(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`)
  return res.text()
}

async function download(url: string, to: string): Promise<void> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || res.body === null) throw new Error(`${url}: ${String(res.status)}`)
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(to))
}

/** The parts and where each one's source is, read from what the build holds. */
async function parts(): Promise<Part[]> {
  const embedded = (json('node_modules/dugite/script/embedded-git.json') as Record<string, { url: string }>)['darwin-arm64']
  const native = /download\/(v(\d+\.\d+\.\d+)-\d+)\//.exec(embedded?.url ?? '')
  if (native === null) throw new Error('dugite names no git build for darwin-arm64')
  const [, nativeTag = '', gitVersion = ''] = native

  const electron = (json('node_modules/electron/package.json') as { version: string }).version
  const deps = await text(`https://raw.githubusercontent.com/electron/electron/v${electron}/DEPS`)
  const chromium = /'chromium_version':\s*'([^']+)'/.exec(deps)?.[1]
  if (chromium === undefined) throw new Error(`no chromium_version in Electron ${electron}'s DEPS`)
  const chromiumDeps = Buffer.from(await text(`https://chromium.googlesource.com/chromium/src/+/refs/tags/${chromium}/DEPS?format=TEXT`), 'base64').toString(
    'utf8',
  )
  const ffmpeg = /'ffmpeg_revision':\s*'([0-9a-f]{40})'/.exec(chromiumDeps)?.[1]
  if (ffmpeg === undefined) throw new Error(`no ffmpeg_revision in Chromium ${chromium}'s DEPS`)

  return [
    {
      name: `Git ${gitVersion}`,
      licence: 'GPL-2.0-only',
      where: 'Contents/Resources/git/bin/git',
      file: `git-${gitVersion}-source.tar.gz`,
      url: `https://github.com/git/git/archive/refs/tags/v${gitVersion}.tar.gz`,
    },
    {
      name: `dugite-native ${nativeTag}: the build scripts and patches that made that git`,
      licence: 'MIT, patches to a GPL-2.0-only program',
      where: 'Contents/Resources/git/bin/git',
      file: `dugite-native-${nativeTag}-source.tar.gz`,
      url: `https://github.com/desktop/dugite-native/archive/refs/tags/${nativeTag}.tar.gz`,
    },
    {
      name: `FFmpeg, Chromium ${chromium}'s fork at ${ffmpeg.slice(0, 12)}, built into Electron ${electron}`,
      licence: 'LGPL-2.1-or-later',
      where: 'Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib',
      file: `ffmpeg-chromium-${chromium}-source.tar.gz`,
      url: `https://chromium.googlesource.com/chromium/third_party/ffmpeg/+archive/${ffmpeg}.tar.gz`,
    },
  ]
}

/** Downloads the sources into `outDir` and returns every file written, SOURCES.md included. */
export async function fetchSources(outDir: string): Promise<string[]> {
  mkdirSync(outDir, { recursive: true })
  const list = await parts()
  const files: string[] = []
  for (const p of list) {
    const to = join(outDir, p.file)
    console.log(`Source: ${p.file}`)
    await download(p.url, to)
    files.push(to)
  }
  const electron = (json('node_modules/electron/package.json') as { version: string }).version
  const readme = [
    '# Source of the copyleft parts in this Aleph release',
    '',
    "Aleph is free software under GPL-3.0-or-later. Two parts of the app are other people's programs under licences that ask for their source. Each is attached to this release, unchanged from its upstream.",
    '',
    ...list.map((p) => `- **${p.name}** (${p.licence}). In the app: \`Aleph.app/${p.where}\`. Source: \`${p.file}\`, downloaded from ${p.url}`),
    '',
    `Electron ${electron} itself is MIT. The licences of everything else Chromium holds are in \`Aleph.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Resources/LICENSES.chromium.html\`, and Electron's source is at https://github.com/electron/electron/tree/v${electron}.`,
    '',
  ].join('\n')
  const doc = join(outDir, 'SOURCES.md')
  writeFileSync(doc, readme)
  files.push(doc)
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.argv[2]
  if (target === undefined) throw new Error('usage: tsx scripts/release-sources.ts <folder>')
  console.log((await fetchSources(resolve(target))).join('\n'))
}
