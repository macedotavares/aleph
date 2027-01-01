// No key, secret or invitation link reaches a file in the workspace's folder
// or a log (docs/plans/shared-node.md, D31): a node is shared, invited
// to, joined and typed in with the console captured, and then every file of
// both computers and every captured line is read for each secret, as raw
// bytes and in each text form it could take.
//
// The secrets: both people's keys and both devices' keys, the node's key,
// the content key, the invitation's secret, and the link itself. In app data
// they may stand sealed (`keys.sealed`) and nowhere in the clear. In the
// workspace's folder they may not stand at all, sealed or not.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { format } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseInviteLink } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay | null = null
let members: Member[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  for (const one of members) await one.close()
  members = []
  await relay?.close()
  relay = null
  removeRoots(roots)
})

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

interface Secret {
  name: string
  raw: Buffer
  texts: string[]
}

/** A secret of 32 bytes, as raw bytes and in each text form it could take. */
function secretOf(name: string, bytes: Uint8Array): Secret {
  const raw = Buffer.from(bytes)
  return {
    name,
    raw,
    texts: [raw.toString('hex'), raw.toString('hex').toUpperCase(), raw.toString('base64'), raw.toString('base64url'), raw.toString('latin1')],
  }
}

/** The secrets `bytes` gives away, by name. */
function leaksIn(bytes: Buffer, secrets: readonly Secret[], link: string): string[] {
  const text = bytes.toString('utf8')
  const found = secrets.filter((secret) => bytes.includes(secret.raw) || secret.texts.some((form) => text.includes(form))).map((secret) => secret.name)
  if (text.includes(link) || text.includes('aleph://join')) found.push('the invitation link')
  return found
}

describe('what leaves a shared node’s key store', () => {
  it('no key, secret or link reaches a file in the folder or a log, and none stands in the clear in app data', async () => {
    const lines: string[] = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(format(...args))
      })
    }
    relay = await startTestRelay()
    const address = relay.address
    const make = (who: 'ana' | 'bea', text: string): Member => {
      const actor = who === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
      const made = member({ actor, relay: address, text, clock: () => AT, roots, toConsole: true })
      members.push(made)
      return made
    }
    const a = make('ana', TRIP_WORKSPACE)
    const b = make('bea', EMPTY_WORKSPACE)

    // The whole life of a shared node in SN1: shared, invited to twice, one invitation cancelled, joined, typed in both ways.
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const cancelled = await a.service.invite(TRIP)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok || !cancelled.ok) throw new Error('an invitation was refused')
    expect(await a.service.cancelInvite(TRIP, cancelled.invitation.id)).toEqual({ ok: true })
    // What a person might paste by mistake is refused without a note of it.
    expect(await b.service.join(invited.link.slice(0, -1))).toEqual({ ok: false, reason: 'bad-link' })
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    // It lands in Network alone (docs/plans/network.md, rule 13): Bea places it, so her folder holds its file and manifest.
    b.place(TRIP)
    await b.service.settle()
    const wa = a.window(TRIP)
    const wb = b.window(TRIP)
    wa.type(FERRY, 0, 'Today: ')
    wb.type(MAPS, 0, 'Fold ')
    await until('each index holds the other’s words', () => b.text(FERRY) === 'Today: Book the ferry' && a.text(MAPS) === 'Fold The harbour map')
    // A window that sends what isn't its own is refused, which the service notes.
    b.service.update(TRIP, 1, new Uint8Array([1, 2, 3]))
    await b.service.idle()

    // The secrets, read from memory before the services wipe them at their stop.
    const keys = a.service.peek(TRIP)?.keys
    const epochKey = keys?.epochs.get(0)
    const link = parseInviteLink(invited.link)
    const other = parseInviteLink(cancelled.link)
    if (keys?.node == null || epochKey === undefined || link === null || other === null) throw new Error('the owner holds no keys of the node')
    const secrets = [
      secretOf('Ana’s key', ana.seed),
      secretOf('Bea’s key', bea.seed),
      secretOf('Ana’s device key', anaDesktop.seed),
      secretOf('Bea’s device key', beaLaptop.seed),
      secretOf('the node’s key', new Uint8Array(keys.node)),
      secretOf('the content key', new Uint8Array(epochKey)),
      secretOf('the invitation’s secret', Buffer.from(link.secret, 'hex')),
      secretOf('the cancelled invitation’s secret', Buffer.from(other.secret, 'hex')),
    ]
    expect(new Uint8Array(b.service.peek(TRIP)?.keys.epochs.get(0) ?? [])).toEqual(new Uint8Array(epochKey))

    // Both folders as a save leaves them, then everything stopped, so every file holds its last state.
    a.saveFiles()
    b.saveFiles()
    for (const one of members) await one.close()
    members = []

    for (const one of [a, b]) {
      const folderFiles = filesUnder(one.folder).map((path) => relative(one.folder, path))
      // The folder holds the node's file and its manifest, and the manifest holds five public facts.
      expect(folderFiles).toContain(join('shared', `${TRIP}.org`))
      expect(folderFiles).toContain(join('.aleph', 'shared', `${TRIP}.json`))
      const manifest = JSON.parse(readFileSync(join(one.folder, '.aleph', 'shared', `${TRIP}.json`), 'utf8')) as Record<string, unknown>
      expect(Object.keys(manifest).sort()).toEqual(['node', 'opened_at', 'relay', 'stay', 'v'])
      expect(manifest['node']).toBe(link.node)
      // The folder holds none of the files that hold keys, sealed or not.
      expect(folderFiles.filter((path) => /keys\.sealed|state\.json|joins\.json|doc\.db/u.test(path))).toEqual([])
      // And no file of this computer, in the folder or in app data, holds a secret in the clear.
      for (const path of filesUnder(one.root))
        expect({ path: relative(one.root, path), leaks: leaksIn(readFileSync(path), secrets, invited.link) }).toEqual({
          path: relative(one.root, path),
          leaks: [],
        })
      // The sealed file is there, in app data alone.
      expect(existsSync(join(one.indexDir, 'shared', TRIP, 'keys.sealed'))).toBe(true)
    }

    // The service did note something, so the search of the log is not a search of nothing.
    expect(lines.some((line) => line.includes('[sharing] update: refused'))).toBe(true)
    expect(leaksIn(Buffer.from(lines.join('\n'), 'utf8'), secrets, invited.link)).toEqual([])
    for (const one of [a, b]) for (const event of one.events) expect(leaksIn(Buffer.from(JSON.stringify(event), 'utf8'), secrets, invited.link)).toEqual([])
  }, 60_000)

  it('finds a secret where one is, so the search above can fail', () => {
    const secret = secretOf('a key', new Uint8Array(32).fill(0xab))
    for (const form of secret.texts) expect(leaksIn(Buffer.from(`{"key":"${form}"}`, 'utf8'), [secret], 'aleph://join/x')).toEqual(['a key'])
    expect(leaksIn(Buffer.concat([Buffer.from([0, 1]), secret.raw]), [secret], 'aleph://join/x')).toEqual(['a key'])
    expect(leaksIn(Buffer.from('see aleph://join/x', 'utf8'), [secret], 'aleph://join/x')).toEqual(['the invitation link'])
    expect(leaksIn(Buffer.from('nothing here', 'utf8'), [secret], 'aleph://join/x')).toEqual([])
  })
})
