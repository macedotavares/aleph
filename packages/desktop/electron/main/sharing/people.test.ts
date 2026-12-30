// The people this person shares with (docs/plans/network-1-people.md, steps
// 1a.3 and 1a.4): who a handle names on its instance, what is kept of the
// people met and where, and the two copies brought together. Every person and
// every handle is invented.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT } from '../../../../relay/src/test-support/relay.js'
import { handleIn, People, type PeopleHost } from './people.js'
import { testInstance, type TestHandle } from './test-instance.js'
import { TEST_INSTANCE, removeRoots } from './test-support.js'

const roots: string[] = []
afterEach(() => {
  removeRoots(roots)
})

const ELSEWHERE = 'pub.example'
const BEA: TestHandle = { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' }
const ANA: TestHandle = { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' }

/** A computer of Ana's: its app data, and the workspace's folder, which two computers can share. */
interface Computer {
  people: () => People
  dir: string
  folder: string
  told: () => number
  notes: string[]
}

function computer(instance: { fetch: typeof fetch }, options: Partial<PeopleHost> & { sharedFolder?: string } = {}): Computer {
  const root = mkdtempSync(join(tmpdir(), 'aleph-people-'))
  roots.push(root)
  const folder = options.sharedFolder ?? join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'home.org'), '')
  const dir = join(root, 'identity')
  let told = 0
  const notes: string[] = []
  const host: PeopleHost = {
    dir,
    you: ana.key,
    home: () => TEST_INSTANCE,
    fetch: instance.fetch,
    clock: () => AT,
    folder: () => folder,
    writesFiles: () => true,
    changed: () => {
      told += 1
    },
    note: (what, code) => {
      notes.push(`${what}: ${code}`)
    },
    ...options,
  }
  return { people: () => new People(host), dir, folder, told: () => told, notes }
}

const copyOf = (folder: string): string => join(folder, '.aleph', 'people.json')

describe('a handle as it is typed', () => {
  it.each([
    ['@bea', { handle: 'bea', domain: TEST_INSTANCE }],
    ['bea', { handle: 'bea', domain: TEST_INSTANCE }],
    ['  @Bea-Sousa ', { handle: 'bea-sousa', domain: TEST_INSTANCE }],
    ['@bea@pub.example', { handle: 'bea', domain: 'pub.example' }],
    ['@bea@localhost:4010', { handle: 'bea', domain: 'localhost:4010' }],
  ])('%s names someone', (typed, named) => {
    expect(handleIn(typed, TEST_INSTANCE)).toEqual(named)
  })

  it.each(['', '@', 'Bea Sousa', '@bea@', '@bea@pub.example@more', 'bea@pub.example/path', '-bea'])('“%s” names nobody', (typed) => {
    expect(handleIn(typed, TEST_INSTANCE)).toBeNull()
  })
})

describe('looking someone up by their handle', () => {
  it('answers who they are, with their handle whole, and keeps nothing until they are shared with', async () => {
    const instance = testInstance([BEA])
    const one = computer(instance)
    const people = one.people()
    expect(await people.find('@bea')).toEqual({
      ok: true,
      person: { person: bea.key, name: 'Bea Sousa', handle: 'bea', domain: TEST_INSTANCE, known: false, blocked: false },
    })
    expect(people.cardFor(bea.key)?.profile.name).toBe('Bea Sousa')
    expect(people.all()).toEqual([])
    expect(existsSync(join(one.dir, 'people.json'))).toBe(false)
    expect(existsSync(copyOf(one.folder))).toBe(false)
  })

  it('says why it found nobody', async () => {
    const people = computer(testInstance([ANA, BEA])).people()
    expect(await people.find('Bea Sousa')).toEqual({ ok: false, reason: 'bad-handle' })
    expect(await people.find('@cai')).toEqual({ ok: false, reason: 'nobody' })
    expect(await people.find('@ana')).toEqual({ ok: false, reason: 'yourself' })
    const away = computer({ fetch: () => Promise.reject(new TypeError('away')) }).people()
    expect(await away.find('@bea')).toEqual({ ok: false, reason: 'instance-away' })
  })

  it('finds someone on another instance by the instance their handle names, and nobody there by a bare handle', async () => {
    const instance = testInstance([{ ...BEA, domain: ELSEWHERE }])
    const people = computer(instance).people()
    expect(await people.find('@bea')).toEqual({ ok: false, reason: 'nobody' })
    expect(await people.find(`@bea@${ELSEWHERE}`)).toEqual({
      ok: true,
      person: { person: bea.key, name: 'Bea Sousa', handle: 'bea', domain: ELSEWHERE, known: false, blocked: false },
    })
    // Kept once this person shares with them, with the instance their inbox is on.
    people.note(bea.key, { known: true })
    expect(people.all()).toMatchObject([{ handle: 'bea', domain: ELSEWHERE }])
  })

  it('takes no handle an instance gives someone who claimed it on another', async () => {
    // The instance at pub.example answers with Bea's claim of the name on aleph.example.
    const home = testInstance([BEA])
    const lying: typeof fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input)
      url.host = TEST_INSTANCE
      return home.fetch(url.href, init)
    }
    expect(await computer({ fetch: lying }).people().find(`@bea@${ELSEWHERE}`)).toEqual({ ok: false, reason: 'nobody' })
  })

  it('finds someone by a name they had before, and shows the one they have now', async () => {
    // The instance answers a former name with the claim that held it and the name of today.
    const now = testInstance([{ ...BEA, handle: 'bea-sousa' }])
    const before = testInstance([BEA])
    const instance: typeof fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : input
      if (!new URL(url).pathname.endsWith('/handles/bea')) return now.fetch(input, init)
      return Response.json({ ...((await (await before.fetch(input, init)).json()) as object), current: 'bea-sousa' })
    }
    expect(await computer({ fetch: instance }).people().find('@bea')).toMatchObject({ ok: true, person: { person: bea.key, handle: 'bea-sousa' } })
  })

  it('takes no key the instance names for a handle that key never claimed', async () => {
    const instance = testInstance([BEA])
    const lying: typeof fetch = async (input, init) => {
      const body = (await (await instance.fetch(input, init)).json()) as object
      return Response.json({ ...body, author: cai.key })
    }
    expect(await computer({ fetch: lying }).people().find('@bea')).toEqual({ ok: false, reason: 'nobody' })
  })
})

describe('the people met', () => {
  it('are kept in app data and in the folder, and read again at the next open, with nothing asked', async () => {
    const instance = testInstance([BEA])
    const one = computer(instance)
    const people = one.people()
    await people.find('@bea')
    people.note(bea.key, { known: true })
    const kept = [{ person: bea.key, name: 'Bea Sousa', handle: 'bea', domain: TEST_INSTANCE, known: true, blocked: false }]
    expect(people.all()).toEqual(kept)
    const asked = instance.asked.length
    expect(one.people().all()).toEqual(kept)
    expect(instance.asked).toHaveLength(asked)
    // A line for each person, so a sync tool and a diff see one change.
    expect(
      readFileSync(copyOf(one.folder), 'utf8')
        .split('\n')
        .filter((line) => line.includes(bea.key)),
    ).toHaveLength(1)
  })

  it('reach another computer of this person’s by the folder', async () => {
    const instance = testInstance([BEA])
    const one = computer(instance)
    const first = one.people()
    await first.find('@bea')
    first.note(bea.key, { known: true })
    first.note(cai.key, { blocked: true })
    const other = computer(instance, { sharedFolder: one.folder }).people()
    expect(other.all().map((person) => person.handle)).toEqual([null, 'bea'])
    // A block holds on each of this person's computers.
    expect(other.of(cai.key).blocked).toBe(true)
  })

  it('hold the later of two words on one person, whichever file it is in', () => {
    const one = computer(testInstance([]))
    one.people().note(bea.key, { blocked: true })
    const later = computer(testInstance([]), { sharedFolder: one.folder, clock: () => AT + 60_000 })
    later.people().note(bea.key, { blocked: false, known: true })
    expect(one.people().of(bea.key)).toMatchObject({ blocked: false, known: true })
    // And an older copy the sync brings back changes nothing.
    const old = JSON.stringify({ v: 1, of: ana.key, people: { [bea.key]: { known: false, blocked: true, declined: [], at: AT - 1 } } })
    writeFileSync(copyOf(one.folder), old)
    expect(one.people().of(bea.key)).toMatchObject({ blocked: false, known: true })
  })

  it('stay out of the folder on a computer that doesn’t write its files', () => {
    const one = computer(testInstance([]), { writesFiles: () => false })
    const people = one.people()
    people.note(bea.key, { known: true })
    expect(existsSync(copyOf(one.folder))).toBe(false)
    expect(one.people().all()).toHaveLength(1)
  })

  it('are this person’s alone: a file that names another person, or that isn’t one, is nobody’s', () => {
    const one = computer(testInstance([]))
    mkdirSync(join(one.folder, '.aleph'), { recursive: true })
    const rows = { [bea.key]: { known: true, blocked: false, declined: [], at: AT } }
    writeFileSync(copyOf(one.folder), JSON.stringify({ v: 1, of: cai.key, people: rows }))
    expect(one.people().all()).toEqual([])
    writeFileSync(copyOf(one.folder), '{ "v": 1, "of"')
    expect(one.people().all()).toEqual([])
    expect(one.notes).toEqual(['people: unreadable-copy'])
    writeFileSync(
      copyOf(one.folder),
      JSON.stringify({ v: 1, of: ana.key, people: { 'not a key': rows[bea.key], [cai.key]: 'known', [bea.key]: { known: true } } }),
    )
    expect(one.people().all()).toEqual([])
  })

  it('write and tell nothing for what was known already', () => {
    const one = computer(testInstance([]))
    const people = one.people()
    people.note(bea.key, { known: true })
    expect(one.told()).toBe(1)
    people.note(bea.key, { known: true })
    expect(one.told()).toBe(1)
  })
})

describe('someone named by their key alone', () => {
  it('is asked about once a run, and shown by their handle and their card’s name', async () => {
    const instance = testInstance([BEA])
    const one = computer(instance)
    const people = one.people()
    people.learn(bea.key)
    people.learn(bea.key)
    await people.answered()
    people.learn(bea.key)
    expect(people.of(bea.key)).toMatchObject({ name: 'Bea Sousa', handle: 'bea', known: false })
    expect(instance.asked).toHaveLength(1)
    expect(one.told()).toBe(1)
    // Someone in a node is not someone this person shared with: nothing is kept of them.
    expect(existsSync(join(one.dir, 'people.json'))).toBe(false)
  })

  it('is asked about at the instance an invitation of theirs states, and shown by a handle only once their own claim of it there is read', async () => {
    const instance = testInstance([{ ...BEA, domain: ELSEWHERE }])
    const people = computer(instance).people()
    people.states(bea.key, ELSEWHERE)
    // Stated, and checked by nobody yet.
    expect(people.of(bea.key)).toMatchObject({ handle: null, domain: null })
    people.learn(bea.key)
    await people.answered()
    expect(people.of(bea.key)).toMatchObject({ name: 'Bea Sousa', handle: 'bea', domain: ELSEWHERE })
    // Someone who states an instance where they hold no handle is shown by none.
    people.states(cai.key, ELSEWHERE)
    people.learn(cai.key)
    await people.answered()
    expect(people.of(cai.key)).toMatchObject({ handle: null, domain: null })
    expect(instance.asked).toEqual([`/v1/authors/${bea.key}`, `/v1/authors/${cai.key}`])
  })

  it('answers this person’s own handle from their instance, asked once, and none while they hold none', async () => {
    const instance = testInstance([ANA])
    const people = computer(instance).people()
    expect(await people.self()).toEqual({ handle: 'ana', domain: TEST_INSTANCE })
    expect(await people.self()).toEqual({ handle: 'ana', domain: TEST_INSTANCE })
    expect(instance.asked).toEqual([`/v1/authors/${ana.key}`])
    expect(
      await computer(testInstance([BEA]))
        .people()
        .self(),
    ).toBeNull()
  })

  it('loses a handle that isn’t theirs any more', async () => {
    const handles = [BEA]
    const one = computer(testInstance(handles))
    const people = one.people()
    await people.find('@bea')
    people.note(bea.key, { known: true })
    handles.splice(0, 1, { handle: 'bea', person: cai, device: caiLaptop, name: 'Cai Rocha' })
    // The key answers for nobody now, and the instance's word is not taken for silence.
    const next = one.people()
    next.learn(bea.key)
    await next.answered()
    expect(next.of(bea.key)).toMatchObject({ name: 'Bea Sousa', handle: null, domain: null, known: true })
  })

  it('is asked about again a minute after their instance was away', async () => {
    let [now, tries] = [AT, 0]
    const instance = testInstance([BEA])
    const away: typeof fetch = (input, init) => {
      tries += 1
      return tries === 1 ? Promise.reject(new TypeError('away')) : instance.fetch(input, init)
    }
    const people = computer({ fetch: away }, { clock: () => now }).people()
    people.learn(bea.key)
    await people.answered()
    people.learn(bea.key)
    await people.answered()
    expect(tries).toBe(1)
    now += 60_001
    people.learn(bea.key)
    await people.answered()
    expect(people.of(bea.key).handle).toBe('bea')
  })
})
