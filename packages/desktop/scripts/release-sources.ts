// The source of the copyleft parts a release carries (docs/plans/test-releases.md).
// Aleph is GPL-3.0-or-later and its bundle holds two parts under licences that
// ask for their source whenever a build is handed on:
//
//   git (GPL-2.0-only), the one executable under Resources/git, built by GitHub
//   Desktop's dugite-native from Git's own source plus its patches.
//   libffmpeg.dylib (LGPL), Electron's FFmpeg, built from Chromium's fork.
//
// The Linux bundle holds the same git build and the same FFmpeg, so SOURCES.md
// names their Linux places too. The Windows bundle holds Git for Windows'
// git.exe and two LGPL libraries beside it, whose sources the Windows runner
// downloads with `fetchWindowsSources` and lists in SOURCES-windows.md
// (docs/plans/windows-releases.md, scripts/release-installer.ts).
//
// `fetchSources(outDir)` downloads the exact versions the build holds, from the
// pins in node_modules, and writes SOURCES.md beside them. scripts/release.ts
// attaches every file to the release. Run alone: `tsx scripts/release-sources.ts <folder>`.

import { execFileSync } from 'node:child_process'
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** A copyleft part, its place in each platform's bundle, and its source. */
export interface Part {
  name: string
  licence: string
  where: { mac: string; linux: string; windows: string }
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

/** Downloads each part's source into `outDir`, returning the files written. */
async function downloadParts(list: readonly Part[], outDir: string): Promise<string[]> {
  mkdirSync(outDir, { recursive: true })
  const files: string[] = []
  for (const p of list) {
    const to = join(outDir, p.file)
    console.log(`Source: ${p.file}`)
    await download(p.url, to)
    files.push(to)
  }
  return files
}

const OPENING =
  "Aleph is free software under GPL-3.0-or-later. Some parts of the app are other people's programs under licences that ask for their source. Each is attached to this release, unchanged from its upstream."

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
      where: { mac: 'Aleph.app/Contents/Resources/git/bin/git', linux: 'resources/git/bin/git', windows: 'see Git for Windows, below' },
      file: `git-${gitVersion}-source.tar.gz`,
      url: `https://github.com/git/git/archive/refs/tags/v${gitVersion}.tar.gz`,
    },
    {
      name: `dugite-native ${nativeTag}: the build scripts and patches that made that git`,
      licence: 'MIT, patches to a GPL-2.0-only program',
      where: {
        mac: 'Aleph.app/Contents/Resources/git/bin/git',
        linux: 'resources/git/bin/git',
        windows: 'resources\\git\\bin\\git.exe (Git for Windows, below, built by these scripts)',
      },
      file: `dugite-native-${nativeTag}-source.tar.gz`,
      url: `https://github.com/desktop/dugite-native/archive/refs/tags/${nativeTag}.tar.gz`,
    },
    {
      name: `FFmpeg, Chromium ${chromium}'s fork at ${ffmpeg.slice(0, 12)}, built into Electron ${electron}`,
      licence: 'LGPL-2.1-or-later',
      where: {
        mac: 'Aleph.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib',
        linux: 'libffmpeg.so, beside the aleph executable',
        windows: 'ffmpeg.dll, beside Aleph.exe',
      },
      file: `ffmpeg-chromium-${chromium}-source.tar.gz`,
      url: `https://chromium.googlesource.com/chromium/third_party/ffmpeg/+archive/${ffmpeg}.tar.gz`,
    },
  ]
}

/** Downloads the sources into `outDir` and returns every file written, SOURCES.md included. */
export async function fetchSources(outDir: string): Promise<string[]> {
  const list = await parts()
  const files = await downloadParts(list, outDir)
  const electron = (json('node_modules/electron/package.json') as { version: string }).version
  const readme = [
    '# Source of the copyleft parts in this Aleph release',
    '',
    OPENING,
    '',
    ...list.map(
      (p) => `- **${p.name}** (${p.licence}). On the Mac: \`${p.where.mac}\`. On Linux: \`${p.where.linux}\`. Source: \`${p.file}\`, downloaded from ${p.url}`,
    ),
    '',
    `Electron ${electron} itself is MIT. The licences of everything else Chromium holds are in \`Aleph.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Resources/LICENSES.chromium.html\`, and Electron's source is at https://github.com/electron/electron/tree/v${electron}.`,
    '',
    "The Windows installer's parts are listed in SOURCES-windows.md, attached to this release.",
    '',
  ].join('\n')
  const doc = join(outDir, 'SOURCES.md')
  writeFileSync(doc, readme)
  files.push(doc)
  return files
}

/** The tag of Git for Windows a `git --version` line names: `git version 2.53.0.windows.4` gives `v2.53.0.windows.4`. */
export function gitForWindowsTag(versionLine: string): string {
  const version = /git version (\S+\.windows\.\S+)/.exec(versionLine.trim())?.[1]
  if (version === undefined) throw new Error(`not a Git for Windows version: ${versionLine.trim()}`)
  return `v${version}`
}

/** The version MinGit's etc/package-versions.txt gives the MSYS2 package `mingw-w64-x86_64-<name>`. */
export function mingwVersion(packageVersions: string, name: string): string {
  const prefix = `mingw-w64-x86_64-${name} `
  const line = packageVersions.split(/\r?\n/).find((l) => l.startsWith(prefix))
  const version = line?.slice(prefix.length).trim()
  if (version === undefined || version === '') throw new Error(`MinGit's package list names no mingw-w64-x86_64-${name}`)
  return version
}

/** The copyleft parts only the Windows bundle holds: Git for Windows' git.exe and the two LGPL libraries it loads. */
export function windowsParts(gitTag: string, libiconv: string, gettext: string): Part[] {
  const elsewhere = { mac: 'not in this build', linux: 'not in this build' }
  return [
    {
      name: `Git for Windows ${gitTag.slice(1)}`,
      licence: 'GPL-2.0-only',
      where: { ...elsewhere, windows: 'resources\\git\\bin\\git.exe' },
      file: `git-for-windows-${gitTag.slice(1)}-source.tar.gz`,
      url: `https://github.com/git-for-windows/git/archive/refs/tags/${gitTag}.tar.gz`,
    },
    {
      name: `libiconv ${libiconv}, as MSYS2 builds it`,
      licence: 'LGPL-2.1-or-later',
      where: { ...elsewhere, windows: 'resources\\git\\bin\\libiconv-2.dll' },
      file: `mingw-w64-libiconv-${libiconv}.src.tar.zst`,
      url: `https://repo.msys2.org/mingw/sources/mingw-w64-libiconv-${libiconv}.src.tar.zst`,
    },
    {
      name: `gettext's runtime ${gettext}, as MSYS2 builds it`,
      licence: 'LGPL-2.1-or-later',
      where: { ...elsewhere, windows: 'resources\\git\\bin\\libintl-8.dll' },
      file: `mingw-w64-gettext-${gettext}.src.tar.zst`,
      url: `https://repo.msys2.org/mingw/sources/mingw-w64-gettext-${gettext}.src.tar.zst`,
    },
  ]
}

/** SOURCES-windows.md: the Windows bundle's own parts, then the parts whose source the Mac's build attaches. */
export function windowsSourcesDoc(own: readonly Part[], shared: readonly Part[]): string {
  return [
    '# Source of the copyleft parts in Aleph for Windows',
    '',
    OPENING,
    '',
    ...own.map((p) => `- **${p.name}** (${p.licence}). In the installer: \`${p.where.windows}\`. Source: \`${p.file}\`, downloaded from ${p.url}`),
    ...shared.map(
      (p) => `- **${p.name}** (${p.licence}). In the installer: \`${p.where.windows}\`. Source: \`${p.file}\`, attached to this release by the Mac's build.`,
    ),
    '',
    'The licences of the permissive libraries beside git (pcre2, zlib and winpthread), with those of libiconv, gettext and Git, are in `resources\\git\\licenses`.',
    '',
  ].join('\n')
}

/**
 * Run on the Windows runner: downloads the source of Git for Windows and of the
 * two LGPL libraries beside it into `outDir`, the versions read from the bundle's
 * own git and MinGit's package list, and writes SOURCES-windows.md. The shared
 * parts' sources are the Mac's build's to attach, so none is downloaded here.
 */
export async function fetchWindowsSources(outDir: string, gitBinary: string): Promise<string[]> {
  const gitTag = gitForWindowsTag(execFileSync(gitBinary, ['--version'], { encoding: 'utf8', windowsHide: true }))
  const packageVersions = readFileSync(join(DESKTOP, 'node_modules/dugite/git/etc/package-versions.txt'), 'utf8')
  const own = windowsParts(gitTag, mingwVersion(packageVersions, 'libiconv'), mingwVersion(packageVersions, 'gettext-runtime'))
  const files = await downloadParts(own, outDir)
  // Upstream Git's own source is attached too, but the Windows bundle holds Git for Windows' build of it, listed above.
  const shared = (await parts()).filter((p) => !p.where.windows.startsWith('see '))
  const doc = join(outDir, 'SOURCES-windows.md')
  writeFileSync(doc, windowsSourcesDoc(own, shared))
  files.push(doc)
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.argv[2]
  if (target === undefined) throw new Error('usage: tsx scripts/release-sources.ts <folder>')
  console.log((await fetchSources(resolve(target))).join('\n'))
}
