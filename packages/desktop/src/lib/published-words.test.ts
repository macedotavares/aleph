import { describe, expect, it } from 'vitest'
import type { InstanceLimits, PublishFailure } from '@aleph/shared'
import * as words from './published-words.js'

// The publishing words (docs/plans/n4-publish.md, step 11): the sentences that
// hold counts, the guide's rule for a list, the words no string holds, and a
// line for every refusal.

const LIMITS: InstanceLimits = {
  block_bytes: 1024 * 1024,
  request_bytes: 8 * 1024 * 1024,
  blocks_per_author: 100_000,
  bytes_per_author: 512 * 1024 * 1024,
  names_per_author: 5,
  items_per_write: 1000,
  removals_per_person: 100,
  invitation_bytes: 8192,
  invitations_per_inbox: 200,
  invitations_per_sender: 100,
}

const REASONS: Record<PublishFailure, true> = {
  off: true,
  'no-workspace': true,
  'no-identity': true,
  locked: true,
  'sheet-unconfirmed': true,
  'removed-here': true,
  'no-account': true,
  'not-publishable': true,
  'not-published': true,
  busy: true,
  cancelled: true,
  'changed-while-reading': true,
  'bad-address': true,
  'not-an-instance': true,
  'newer-protocol': true,
  unreachable: true,
  'bad-answer': true,
  malformed: true,
  'unknown-version': true,
  'bad-statement': true,
  'wrong-device': true,
  'bad-signature': true,
  removed: true,
  'no-grant': true,
  'bad-grant': true,
  'wrong-author': true,
  'address-mismatch': true,
  'wrong-domain': true,
  'ahead-of-clock': true,
  'not-registered': true,
  'registration-closed': true,
  'over-quota': true,
  'name-reserved': true,
  'too-many-names': true,
  stale: true,
  conflict: true,
  'name-taken': true,
  withheld: true,
  'taken-down': true,
  unpublished: true,
  released: true,
  'not-found': true,
  'method-not-allowed': true,
  'unsupported-media-type': true,
  'too-large': true,
  internal: true,
  unavailable: true,
  'wrong-person': true,
  barred: true,
  'inbox-full': true,
  replayed: true,
  expired: true,
  'not-operator': true,
  'wrong-code': true,
}

describe('the sentences with counts', () => {
  it('counts the node and the nodes under it', () => {
    expect(words.EVERYONE.opens(1)).toBe('Press Share to make this node public.')
    expect(words.EVERYONE.opens(2)).toBe('Press Share to make this node and the node under it public.')
    expect(words.EVERYONE.opens(1201)).toBe('Press Share to make this node and the 1,200 nodes under it public.')
    expect(words.TAKE_DOWN.press(1, 'Done')).toMatch(/^Press Done and this node stops being public\./)
    expect(words.TAKE_DOWN.press(40, 'Done')).toMatch(/^Press Done and this node and the 39 nodes under it stop being public\./)
    expect(words.TAKE_DOWN.body(1)).toMatch(/^It stops being public\./)
    expect(words.TAKE_DOWN.body(40)).toMatch(/^It and the 39 nodes under it stop being public\./)
  })

  it('leaves a count of zero out of the changes, and gives the noun to the first', () => {
    const said = (changed: number, fresh: number, gone: number) => words.EVERYONE.changes({ changed, fresh, gone })
    expect(said(0, 0, 0)).toBeNull()
    expect(said(1, 0, 0)).toBe('Since your last release, 1 node changed.')
    expect(said(2, 1, 1)).toBe('Since your last release, 2 nodes changed, 1 is new and 1 is no longer under it, so it stops being public.')
    expect(said(0, 2, 0)).toBe('Since your last release, 2 nodes are new.')
    expect(said(0, 0, 1200)).toBe('Since your last release, 1,200 nodes are no longer under it, so they stop being public.')
    expect(said(1200, 0, 0)).toBe('Since your last release, 1,200 nodes changed.')
  })

  it('says which mentions became links, and which lead nowhere', () => {
    const { opened, closed } = words.EVERYONE
    expect([opened({ count: 0, labels: [] }), closed({ count: 0, labels: [] })]).toEqual([null, null])
    expect(opened({ count: 2, labels: ['Kimchi', 'Sourdough'] })).toBe('Kimchi and Sourdough are public now, so their mentions become links when you release.')
    expect(closed({ count: 4, labels: ['Kimchi', 'Sourdough', 'Salt'] })).toBe(
      'Kimchi, Sourdough and 2 more are no longer public, so their links lead nowhere until you release.',
    )
  })

  it('names up to three, and past three names two and counts the rest', () => {
    const said = (count: number, labels: string[]) => words.EVERYONE.mentions({ count, labels })
    expect(said(0, [])).toBeNull()
    expect(said(1, ['Bea'])).toBe('1 mention points to a node that stays private, so it’ll read as plain text: Bea.')
    expect(said(2, ['Bea', 'Porto trip'])).toMatch(/: Bea and Porto trip\.$/)
    expect(said(3, ['Bea', 'Porto trip', 'Budget'])).toMatch(/: Bea, Porto trip and Budget\.$/)
    expect(said(5, ['Bea', 'Porto trip', 'Budget'])).toMatch(/: Bea, Porto trip and 3 more\.$/)
    expect(said(1200, ['Bea', 'Porto trip', 'Budget'])).toMatch(/^1,200 mentions .*: Bea, Porto trip and 1,198 more\.$/)
    expect(words.REMOVE.changed({ count: 3, titles: ['Budget', 'Trip', 'Notes'] })).toBe('3 have changed since: Budget, Trip and Notes.')
  })

  it('says which files stay on this computer, by the labels readers see in their place', () => {
    const said = (count: number, labels: string[]) => words.EVERYONE.files({ count, labels })
    expect(said(0, [])).toBeNull()
    expect(said(1, ['lease'])).toBe('1 file stays on this computer, so readers see only its label: lease.')
    expect(said(4, ['lease', 'the view', 'floor plan'])).toBe('4 files stay on this computer, so readers see only their labels: lease, the view and 2 more.')
  })

  it('says which nodes under it are shared separately and left out', () => {
    const said = (count: number, labels: string[]) => words.EVERYONE.apart({ count, labels })
    expect(said(0, [])).toBeNull()
    expect(said(1, ['Trip'])).toBe('1 node under it is shared separately, so readers won’t see it: Trip.')
    expect(said(4, ['Trip', 'Budget', 'Menu'])).toBe('4 nodes under it are shared separately, so readers won’t see them: Trip, Budget and 2 more.')
  })

  it('writes what another public node keeps', () => {
    const kept = (n: number) => words.TAKE_DOWN.kept({ nodes: 40, kept: n, keptBy: 'Books' })
    expect(kept(0)).toBeNull()
    expect(kept(1)).toBe('1 of them stays public as part of “Books”.')
    expect(kept(12)).toBe('12 of them stay public as part of “Books”.')
    expect(kept(40)).toMatch(/^It stays public as part of “Books”, which everyone can view\./)
  })

  it('writes the counts of Remove and of a release that runs', () => {
    expect(words.REMOVE.published('Old laptop', 25, 22)).toBe(
      'Old laptop released 25 nodes. 22 match your notes here, so this computer signs them again and they stay public.',
    )
    expect(words.REMOVE.published('Old laptop', 1, 1)).toBe(
      'Old laptop released 1 node. It matches your notes here, so this computer signs it again and it stays public.',
    )
    expect(words.REMOVE.published('Old laptop', 2, 0)).toBe('Old laptop released 2 nodes.')
    expect(words.REMOVE.elsewhere(1)).toBe('1 isn’t in this workspace.')
    expect(words.REMOVE.elsewhere(2)).toBe('2 aren’t in this workspace.')
    expect(words.REMOVE.signing(1200)).toBe('Signing 1,200 nodes again…')
    expect(words.EVERYONE.sending(1200, 3400)).toBe('Releasing 1,200 of 3,400 nodes…')
  })

  it('shows an address without its scheme, a long id cut', () => {
    expect(words.shortAddress('https://instance.test/@ana/019b1234-5678')).toBe('instance.test/@ana/019b…')
    expect(words.EVERYONE.readAt(2, 'https://instance.test/@ana/019b1234-5678')).toBe('Anyone can read them at instance.test/@ana/019b…')
    expect(words.EVERYONE.readAt(1, 'http://localhost:3001/@ana/abc')).toBe('Anyone can read it at localhost:3001/@ana/abc.')
  })
})

describe('the fixed words', () => {
  it('names the two choices, the mark’s two states and the name’s rule', () => {
    expect([words.EVERYONE.noOne, words.EVERYONE.canView]).toEqual(['No one', 'Everyone can view'])
    expect([words.BUTTONS.release, words.BUTTONS.releaseQuietly]).toEqual(['Release changes', 'Release quietly'])
    expect(words.MARK.changed).toBe('Everyone can view this. Readers don’t have your latest changes yet. Press to see and release them.')
    expect(words.handleLine('ana', 'instance.test')).toBe('@ana@instance.test')
    expect(words.NAME_RULE).toBe('A name is 1 to 64 characters, with no @ and no line breaks.')
    expect(words.PARTIAL_LINE).toContain('Release it again')
  })
})

describe('the refusals', () => {
  it('fills the domain, the title and the limit in', () => {
    expect(words.failureLine({ reason: 'unreachable', domain: 'instance.test' })).toBe(
      'Can’t reach instance.test. Check your connection, then try again. Nothing was released.',
    )
    expect(words.failureLine({ reason: 'unreachable', domain: 'instance.test', sharing: true })).toBe(
      'Can’t reach instance.test. Check your connection, then try again.',
    )
    expect(words.failureLine({ reason: 'too-large', domain: 'instance.test', title: 'Reading list', limit: 1024 * 1024 })).toBe(
      '“Reading list” is too large for instance.test, which takes nodes up to 1 MB.',
    )
    expect(words.failureLine({ reason: 'name-taken', domain: 'instance.test', handle: 'ana' })).toBe('@ana is taken on instance.test. Try another handle.')
    expect(words.failureLine({ reason: 'over-quota', domain: 'instance.test' }, LIMITS)).toBe(
      'This would take you past what instance.test holds for one person: 100,000 nodes, counting the ones that are no longer public, or 512 MB. Its operator can raise the limit.',
    )
    expect(words.removeFailureLine({ reason: 'over-quota', domain: 'instance.test', limit: 100 })).toBe(
      'instance.test already holds 100 removed computers for you, the most it allows.',
    )
    expect(words.failureLine({ reason: 'bad-signature', domain: 'instance.test' })).toContain('(bad-signature)')
  })

  it('has a line for every reason but the two that open the set-up', () => {
    const silent = (Object.keys(REASONS) as PublishFailure[]).filter((reason) => !words.failureLine({ reason, domain: 'instance.test' }))
    expect(silent).toEqual(['no-account', 'not-registered'])
  })
})

/** Every string the module can say: the constants, and each sentence's function on stand-in values. */
function everyString(): string[] {
  const out: string[] = []
  const take = (value: unknown): void => {
    if (typeof value === 'string') out.push(value)
    else if (typeof value === 'object' && value !== null) Object.values(value).forEach(take)
  }
  take({ ...words })
  out.push(
    ...Object.values(words.TOASTS).map((say) => say('Reading list')),
    words.SETUP.handleBody('instance.test'),
    words.SETUP.alreadyTitle('ana', 'instance.test'),
    words.SETUP.alreadyBody('instance.test'),
    words.SETUP.closedTitle('instance.test'),
    words.identityLine('Ana Lima', 'ana', 'instance.test'),
    words.EVERYONE.opens(3),
    words.EVERYONE.readAt(3, 'https://instance.test/@ana/a'),
    words.EVERYONE.signedBy(null, 'ana', 'instance.test'),
    words.EVERYONE.mentions({ count: 5, labels: ['Bea', 'Trip', 'Budget'] }) ?? '',
    words.EVERYONE.files({ count: 4, labels: ['lease', 'the view', 'floor plan'] }) ?? '',
    words.EVERYONE.apart({ count: 2, labels: ['Trip', 'Budget'] }) ?? '',
    words.EVERYONE.within('Books'),
    words.EVERYONE.changes({ changed: 2, fresh: 2, gone: 2 }) ?? '',
    words.EVERYONE.opened({ count: 1, labels: ['Kimchi'] }) ?? '',
    words.EVERYONE.closed({ count: 1, labels: ['Kimchi'] }) ?? '',
    words.EVERYONE.outOfDate('instance.test'),
    words.EVERYONE.sending(1, 2),
    words.TAKE_DOWN.title('Reading list'),
    words.TAKE_DOWN.body(3),
    words.TAKE_DOWN.press(3, 'Done'),
    words.TAKE_DOWN.kept({ nodes: 3, kept: 3, keptBy: 'Books' }) ?? '',
    words.REMOVE.reading('Old laptop'),
    words.REMOVE.published('Old laptop', 3, 2),
    words.REMOVE.changed({ count: 2, titles: ['Budget', 'Trip'] }),
    words.REMOVE.elsewhere(2),
    words.REMOVE.leave(2),
    words.REMOVE.elsewhereHelp(1),
    words.REMOVE.elsewhereHelp(2),
    words.REMOVE.unreachable(['instance.test'], 'Old laptop'),
    words.REMOVE.signing(2),
    ...(Object.keys(REASONS) as PublishFailure[]).map((reason) => words.failureLine({ reason, domain: 'instance.test' }, LIMITS) ?? ''),
    words.removeFailureLine({ reason: 'over-quota', domain: 'instance.test' }) ?? '',
  )
  return out
}

describe('the words', () => {
  it('holds no publish, no code word, no OK and no straight quote, and names no instance of its own', () => {
    const all = everyString()
    expect(all.length).toBeGreaterThan(100)
    for (const said of all) {
      // A refusal nobody can act on ends with the instance's own code for it.
      const line = said.replace(/ \([a-z-]+\)$/, '')
      expect(line).not.toMatch(/publish|block|update|\bOK\b|\bfields?\b|['"]|aleph\.so/)
    }
  })
})
