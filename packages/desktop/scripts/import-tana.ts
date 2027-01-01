#!/usr/bin/env -S npx tsx
// Brings a Tana workspace into Aleph (docs/plans/tana-import.md).
//
// In Tana: the home node's ⋯ menu › Export workspace as JSON › Tana
// Intermediate Format 2.1. The same menu's Tana JSON is the only export that
// says what each search looks for and when each node was made; name it with
// --full to keep both.
//
//   pnpm import:tana <export.tif.json>… --new <folder>          into a new workspace
//   pnpm import:tana <export.tif.json>… --workspace <folder>    into one you have, under one node of its Notebook
//     --full <tana.json>    the searches and when each node was made, from Tana's full JSON export
//     --media               saves the pictures and films in the workspace's assets/
//     --dry-run             says what it would do, and writes nothing
//
// Quit Aleph first, or let it be: it reloads what this writes, and its
// History keeps the version before.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, resolve } from 'node:path'
import { mediaAddresses, readTanaFull, type TanaSource } from '@aleph/import'
import { hostTimeZone, type ImportNoteKind } from '@aleph/shared'
import { fetchMedia } from '../electron/main/import-media.js'
import { emptyWorkspace, importTanaInto, type ImportResult } from '../electron/main/import-workspace.js'
import { readFiles, same, writeFiles, type FolderRead } from '../electron/main/outside-write.js'
import { holdsHome } from '../electron/main/workspace-folder.js'
import { homeTimeZone } from '../electron/main/workspace-settings.js'

const NOTES: Record<ImportNoteKind, string> = {
  search: 'searches came as plain nodes that say so (only Tana’s full JSON, with --full, says what each looks for)',
  'search-part': 'searches came without a condition Aleph can’t ask; the note on each names it',
  'search-group': 'searches hold an All or Any inside another: they run, but their Search panel doesn’t show it, and a change made there drops it',
  section: 'sections came as plain nodes',
  chat: 'chats came as nodes, one for each message',
  'media-linked': 'pictures and films still link to Tana’s servers (--media saves them)',
  'outside-link': 'links to nodes in other Tana workspaces came as words',
  'left-out': 'nodes Tana left out of its export',
  'code-cut': 'code blocks Tana cut short in its export',
  computed: 'values Tana worked out came as text',
  'tag-merged': 'tags of the same name became one',
  'tag-renamed': 'tags took a name Aleph can write',
  'field-merged': 'properties of the same name became one',
  'field-renamed': 'properties took another name, because one of theirs holds another type of value',
  period: 'weeks, months and years came as a node on their first day',
  alias: 'places that showed a node under other words show its own name',
  'default-dropped': 'properties lost the value their tag fills in',
}

const expand = (path: string): string => resolve(path.replace(/^~(?=\/|$)/u, homedir()))

interface Args {
  exports: string[]
  folder: string
  isNew: boolean
  full: string | null
  media: boolean
  dryRun: boolean
}

const USAGE = 'pnpm import:tana <export.tif.json>… (--new <folder> | --workspace <folder>) [--full <tana.json>] [--media] [--dry-run]'

function readArgs(argv: readonly string[]): Args {
  const valued = new Map<string, string>()
  const exports: string[] = []
  const switches = new Set<string>()
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i] ?? ''
    if (['--new', '--workspace', '--full'].includes(word)) valued.set(word, argv[++i] ?? '')
    else if (['--media', '--dry-run'].includes(word)) switches.add(word)
    else if (word.startsWith('--')) throw new Error(`${word} is no option of this.\n${USAGE}`)
    else exports.push(expand(word))
  }
  const fresh = valued.get('--new') ?? ''
  const own = valued.get('--workspace') ?? ''
  if (exports.length === 0 || (fresh === '') === (own === '')) throw new Error(USAGE)
  const full = valued.get('--full')
  return {
    exports,
    folder: expand(fresh === '' ? own : fresh),
    isNew: fresh !== '',
    full: full === undefined ? null : expand(full),
    media: switches.has('--media'),
    dryRun: switches.has('--dry-run'),
  }
}

function readSource(path: string): TanaSource {
  const text = readFileSync(path, 'utf8')
  return { name: basename(path), text, key: createHash('sha1').update(text).digest('hex') }
}

function report({ imported, nodes }: ImportResult): void {
  const days = [...imported.days.values()].filter((d) => d.children.length + d.fields.length + d.tags.length > 0).length
  console.log(
    `${String(nodes)} nodes, ${String(imported.tags.length)} new tags, ${String(imported.fields.length)} new properties, ${String(days)} days of the Calendar`,
  )
  for (const { kind, count, examples } of imported.notes) {
    console.log(`  ${String(count)} ${NOTES[kind]}${examples.length === 0 ? '' : `: ${examples.join('; ')}${count > examples.length ? '…' : ''}`}`)
  }
}

/** Makes the folder of a new workspace, with Aleph's own headings in it. */
function makeWorkspace(folder: string): void {
  const zone = hostTimeZone()
  mkdirSync(folder, { recursive: true })
  writeFiles(folder, { org: new Map(), marks: new Map(), trash: '', zone }, emptyWorkspace(zone))
  homeTimeZone(folder, zone)
}

/** Saves the files the export links, and says which couldn't be. */
async function saveMedia(folder: string, addresses: readonly string[]): Promise<Map<string, string>> {
  const { saved, failed } = await fetchMedia(folder, addresses)
  console.log(`${String(saved.size)} of ${String(addresses.length)} pictures and films saved in assets/`)
  for (const [address, why] of failed) console.log(`  not saved: ${address} (${why})`)
  return saved
}

function checkFolder({ folder, isNew }: Args): void {
  if (isNew && existsSync(folder) && readdirSync(folder).length > 0) throw new Error(`${folder} isn’t empty. Name a folder that isn’t there yet.`)
  if (!isNew && !holdsHome(folder)) throw new Error(`${folder} holds no home.org, so it isn’t a workspace.`)
}

async function main(): Promise<void> {
  const args = readArgs(process.argv.slice(2))
  checkFolder(args)
  const { folder, isNew } = args
  const sources = args.exports.map(readSource)
  const options = {
    asHome: isNew,
    ...(args.full === null ? {} : { full: readTanaFull(basename(args.full), readFileSync(args.full, 'utf8')) }),
  }
  const addresses = args.media ? mediaAddresses(sources) : []
  // The whole import, before a byte is written or fetched.
  let before: FolderRead = isNew ? { ...emptyWorkspace(hostTimeZone()), marks: new Map() } : readFiles(folder)
  let result = importTanaInto(before, sources, options)
  if (args.dryRun) {
    report(result)
    if (args.media) console.log(`${String(addresses.length)} pictures and films to save`)
    console.log('dry run: nothing written')
    return
  }
  if (isNew) {
    makeWorkspace(folder)
    before = readFiles(folder)
  }
  if (addresses.length > 0) result = importTanaInto(before, sources, { ...options, media: await saveMedia(folder, addresses) })
  if (!same(readFiles(folder), before)) throw new Error(`A file in ${folder} changed while this ran. Nothing was imported: run it again.`)
  const written = writeFiles(folder, before, result.files)
  report(result)
  console.log(`written in ${folder}: ${String(written.length)} files`)
}

try {
  await main()
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
}
