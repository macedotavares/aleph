import { describe, expect, it } from 'vitest'
import { checkAppChannelArguments, checkRegistryArguments, isCommitId, registryChecks } from './ipc-arguments.js'

const COMMIT = 'a'.repeat(40)
const refused = (channel: string, ...args: unknown[]) => checkAppChannelArguments(channel, args)

describe('a workspace folder', () => {
  for (const channel of ['aleph:open_workspace_dir', 'aleph:create_workspace']) {
    it(`${channel} takes a full path and refuses the rest`, () => {
      expect(refused(channel, '/Users/ana/Documents/notes')).toBeNull()
      expect(refused(channel, 'C:\\Users\\ana\\notes')).toBeNull()
      expect(refused(channel, 'D:/notes')).toBeNull()
      expect(refused(channel, '\\\\server\\share\\notes')).toBeNull()
      expect(refused(channel, 'notes')).toMatch(/full path/)
      expect(refused(channel, '../notes')).toMatch(/full path/)
      expect(refused(channel, '/notes\0/x')).toMatch(/cannot hold/)
      expect(refused(channel, '')).not.toBeNull()
      expect(refused(channel, 7)).not.toBeNull()
      expect(refused(channel)).not.toBeNull()
    })
  }
})

describe('an attachment path', () => {
  for (const channel of ['aleph:open_asset', 'aleph:reveal_asset']) {
    it(`${channel} takes a path under assets/`, () => {
      expect(refused(channel, 'assets/photo.png')).toBeNull()
      expect(refused(channel, 'assets/sub/photo (2).png')).toBeNull()
      expect(refused(channel, '/etc/passwd')).toMatch(/full path/)
      expect(refused(channel, 'notes/photo.png')).toMatch(/outside assets/)
      expect(refused(channel, 'assets/../home.org')).toMatch(/steps out/)
      expect(refused(channel, 'assets/a\0.png')).toMatch(/cannot hold/)
      expect(refused(channel, null)).not.toBeNull()
    })
  }

  it('aleph:rename_asset also needs a new name', () => {
    expect(refused('aleph:rename_asset', 'assets/a.png', 'b.png')).toBeNull()
    expect(refused('aleph:rename_asset', 'assets/a.png', 'b')).toBeNull()
    expect(refused('aleph:rename_asset', 'a.png', 'b.png')).not.toBeNull()
    expect(refused('aleph:rename_asset', 'assets/a.png', '')).toMatch(/new name/)
    expect(refused('aleph:rename_asset', 'assets/a.png', 'b\0')).toMatch(/new name/)
    expect(refused('aleph:rename_asset', 'assets/a.png')).toMatch(/new name/)
  })

  it('aleph:reveal_assets takes a list of them', () => {
    expect(refused('aleph:reveal_assets', ['assets/a.png', 'assets/b.pdf'])).toBeNull()
    expect(refused('aleph:reveal_assets', [])).toBeNull()
    expect(refused('aleph:reveal_assets', ['assets/a.png', '/etc/passwd'])).not.toBeNull()
    expect(refused('aleph:reveal_assets', 'assets/a.png')).toMatch(/their paths/)
  })
})

describe('the clean-up of unused attachments', () => {
  it('aleph:trash_unused_assets takes a list of plain file names', () => {
    expect(refused('aleph:trash_unused_assets', ['a.png', 'b c.pdf'])).toBeNull()
    expect(refused('aleph:trash_unused_assets', [])).toBeNull()
    expect(refused('aleph:trash_unused_assets', 'a.png')).toMatch(/names of the files/)
    expect(refused('aleph:trash_unused_assets', [''])).toMatch(/needs a name/)
    expect(refused('aleph:trash_unused_assets', [3])).toMatch(/needs a name/)
    for (const name of ['../a.png', 'assets/a.png', 'a\\b.png', '..', 'a\0.png']) {
      expect(refused('aleph:trash_unused_assets', ['ok.png', name])).toMatch(/not a file name/)
    }
  })
})

describe('a web address', () => {
  for (const channel of ['aleph:link_preview', 'aleph:keep_page_estimate', 'aleph:link_picture_wanted']) {
    it(`${channel} takes http and https alone`, () => {
      expect(refused(channel, 'https://example.com/a?b=1#c')).toBeNull()
      expect(refused(channel, 'http://example.com')).toBeNull()
      expect(refused(channel, 'file:///etc/passwd')).toMatch(/http or https/)
      expect(refused(channel, 'javascript:alert(1)')).toMatch(/http or https/)
      expect(refused(channel, 'ftp://example.com')).toMatch(/http or https/)
      expect(refused(channel, 'example.com')).toMatch(/not a web address/)
      expect(refused(channel, 'https://exa\0mple.com')).toMatch(/cannot hold/)
      expect(refused(channel, '')).not.toBeNull()
      expect(refused(channel, 5)).not.toBeNull()
    })
  }

  it('aleph:write_link_picture takes a card’s address and the bytes of its picture', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff])
    expect(refused('aleph:write_link_picture', 'https://example.com/a', bytes.buffer)).toBeNull()
    expect(refused('aleph:write_link_picture', 'https://example.com/a', bytes)).toBeNull()
    expect(refused('aleph:write_link_picture', 'file:///etc/passwd', bytes)).toMatch(/http or https/)
    expect(refused('aleph:write_link_picture', 'https://example.com/a', 'data:image/png;base64,AAEC')).toMatch(/its bytes/)
    expect(refused('aleph:write_link_picture', 'https://example.com/a')).toMatch(/its bytes/)
  })

  it('aleph:keep_page takes its address, title and parts', () => {
    const parts = { article: true, copy: false, picture: true, archive: false }
    expect(refused('aleph:keep_page', { url: 'https://example.com/a', title: 'A page', parts })).toBeNull()
    expect(refused('aleph:keep_page', { url: 'https://example.com/a', title: '', parts })).toBeNull()
    expect(refused('aleph:keep_page', { url: 'file:///etc/passwd', title: 'A page', parts })).toMatch(/http or https/)
    expect(refused('aleph:keep_page', { url: 'https://example.com', title: 3, parts })).toMatch(/title/)
    expect(refused('aleph:keep_page', { url: 'https://example.com', title: 'x', parts: { article: true } })).toMatch(/copy/)
    expect(refused('aleph:keep_page', { url: 'https://example.com', title: 'x' })).toMatch(/parts/)
    expect(refused('aleph:keep_page', null)).not.toBeNull()
    expect(refused('aleph:keep_page', 'https://example.com')).not.toBeNull()
  })
})

describe('a site', () => {
  it('aleph:site_icon takes a host name', () => {
    expect(refused('aleph:site_icon', 'example.com')).toBeNull()
    expect(refused('aleph:site_icon', 'news.example.co.uk')).toBeNull()
    expect(refused('aleph:site_icon', '[::1]')).toBeNull()
    expect(refused('aleph:site_icon', '192.168.0.1')).toBeNull()
    expect(refused('aleph:site_icon', 'https://example.com/')).toMatch(/host name/)
    expect(refused('aleph:site_icon', 'a b')).toMatch(/host name/)
    expect(refused('aleph:site_icon', 'a\0b')).toMatch(/host name/)
    expect(refused('aleph:site_icon', '')).not.toBeNull()
    expect(refused('aleph:site_icon', 'a'.repeat(300))).not.toBeNull()
    expect(refused('aleph:site_icon', undefined)).not.toBeNull()
  })
})

describe('the identity channels', () => {
  const DEVICE = 'ab'.repeat(32)

  it('the calls with no arguments take none', () => {
    for (const channel of [
      'identity:state',
      'identity:sheet',
      'identity:challenge',
      'identity:ask',
      'identity:cancel-ask',
      'identity:rejoin',
      'identity:forget-key',
    ]) {
      expect(refused(channel)).toBeNull()
      expect(refused(channel, 'x')).not.toBeNull()
    }
  })

  it('take a passphrase as text, or null where a store may already be unlocked, and refuse the rest', () => {
    expect(refused('identity:unlock', 'correct horse battery')).toBeNull()
    expect(refused('identity:unlock', null)).not.toBeNull()
    expect(refused('identity:unlock', 7)).not.toBeNull()
    expect(refused('identity:create', null)).toBeNull()
    expect(refused('identity:create', 'a passphrase')).toBeNull()
    expect(refused('identity:create', 5)).not.toBeNull()
    expect(refused('identity:create')).not.toBeNull()
    expect(refused('identity:recover', 'one two three', null, false)).toBeNull()
    expect(refused('identity:recover', 'one two three', 'a passphrase', true)).toBeNull()
    expect(refused('identity:recover', 3, null, false)).not.toBeNull()
    expect(refused('identity:recover', 'one two three', 4, false)).not.toBeNull()
    expect(refused('identity:recover', 'one two three', null)).not.toBeNull()
    expect(refused('identity:recover', 'one two three', null, 'yes')).not.toBeNull()
  })

  it('take lists of words, and a device by its key', () => {
    expect(refused('identity:confirm-sheet', ['abandon', 'ability', 'able'])).toBeNull()
    expect(refused('identity:confirm-sheet', 'abandon')).not.toBeNull()
    expect(refused('identity:confirm-sheet', ['abandon', 3])).not.toBeNull()
    expect(
      refused(
        'identity:confirm-sheet',
        Array.from({ length: 25 }, () => 'a'),
      ),
    ).not.toBeNull()
    // An approval takes the five words alone: the first names the request, so no device is sent.
    expect(refused('identity:approve', ['a', 'b', 'c', 'd', 'e'])).toBeNull()
    expect(refused('identity:approve', 'a b c d e')).not.toBeNull()
    expect(refused('identity:approve', ['a', 3])).not.toBeNull()
    expect(refused('identity:approve', DEVICE)).not.toBeNull()
    expect(refused('identity:remove', DEVICE)).toBeNull()
    expect(refused('identity:remove', 'abc')).not.toBeNull()
  })

  it('take a display name as text of at most 256 characters, or null for none', () => {
    expect(refused('identity:set-name', 'Ana Lima')).toBeNull()
    expect(refused('identity:set-name', null)).toBeNull()
    // The service holds a name to N2's rules: the channel checks its type and length alone.
    expect(refused('identity:set-name', 'ana@example')).toBeNull()
    expect(refused('identity:set-name', 'a'.repeat(256))).toBeNull()
    expect(refused('identity:set-name', 'a'.repeat(257))).not.toBeNull()
    expect(refused('identity:set-name', 7)).not.toBeNull()
    expect(refused('identity:set-name')).not.toBeNull()
  })

  it('a refusal never quotes what was typed', () => {
    const typed = 'my secret passphrase'
    expect(refused('identity:unlock', 7)).not.toContain(typed)
    expect(refused('identity:remove', typed)).not.toContain(typed)
    expect(refused('identity:confirm-sheet', [typed, 3])).not.toContain(typed)
    expect(refused('identity:recover', typed.repeat(2000), null)).not.toContain(typed)
    expect(refused('identity:set-name', typed.repeat(20))).not.toContain(typed)
  })
})

describe('a past version', () => {
  it('is named by a full commit id', () => {
    expect(isCommitId(COMMIT)).toBe(true)
    expect(isCommitId('0123456789abcdef0123456789abcdef01234567')).toBe(true)
    for (const bad of ['', 'HEAD', '--output=x', '-' + 'a'.repeat(39), 'A'.repeat(40), 'a'.repeat(39), 'a'.repeat(41), `${COMMIT}\n`, 7, null]) {
      expect(isCommitId(bad)).toBe(false)
    }
  })

  it('history_open takes the id and a block', () => {
    expect(registryChecks('history_open')).toBe(true)
    expect(registryChecks('get_block')).toBe(false)
    expect(checkRegistryArguments('history_open', { commit: COMMIT, blockId: 'v0000000-0000-4000-a000-000000000001' })).toBeNull()
    expect(checkRegistryArguments('history_open', { commit: '--output=/tmp/x', blockId: 'b' })).toMatch(/commit id/)
    expect(checkRegistryArguments('history_open', { commit: COMMIT })).toMatch(/block/)
    expect(checkRegistryArguments('history_open', { blockId: 'b' })).toMatch(/commit id/)
  })

  it('an unchecked channel passes', () => {
    expect(checkRegistryArguments('get_block', {})).toBeNull()
    expect(checkAppChannelArguments('aleph:anything', [])).toBeNull()
  })
})

describe('the publishing channels', () => {
  const ID = '019b0000-0000-7000-8000-000000000001'
  const DEVICE = 'ab'.repeat(32)
  const CHOICE = { changed: 'unpublish', elsewhere: 'unpublish' }

  it('name a node by its id, and refuse the ids an address can’t hold', () => {
    for (const channel of ['published:plan', 'published:send', 'published:unpublish-plan', 'published:unpublish', 'published:keep']) {
      expect(refused(channel, ID)).toBeNull()
      for (const bad of ['', '.', '..', 'a b', 7, null]) expect(refused(channel, bad)).not.toBeNull()
    }
  })

  it('take an address as typed, and a claim’s domain and handle by their rules', () => {
    expect(refused('published:look', 'https://Pub.alephweb.org/@ana')).toBeNull()
    expect(refused('published:look', '')).toBeNull()
    expect(refused('published:look', 7)).not.toBeNull()
    expect(refused('published:claim', 'pub.alephweb.org', 'ana')).toBeNull()
    expect(refused('published:claim', 'localhost:3001', 'ana-lima')).toBeNull()
    expect(refused('published:claim', 'https://pub.alephweb.org', 'ana')).not.toBeNull()
    expect(refused('published:claim', 'pub.alephweb.org', 'ana--lima')).not.toBeNull()
  })

  it('take a page of the list, a device by its key and a choice of two for each group', () => {
    expect(refused('published:list', 0, 20)).toBeNull()
    expect(refused('published:list', 20, 0)).not.toBeNull()
    expect(refused('published:list', -1, 20)).not.toBeNull()
    expect(refused('published:resign-plan', DEVICE)).toBeNull()
    expect(refused('published:resign-plan', 'abc')).not.toBeNull()
    expect(refused('published:resign', DEVICE, CHOICE, true)).toBeNull()
    expect(refused('published:resign', DEVICE, { changed: 'unpublish' }, true)).not.toBeNull()
    expect(refused('published:resign', DEVICE, CHOICE)).not.toBeNull()
  })

  it('the view and a cancel take no arguments', () => {
    for (const channel of ['published:state', 'published:cancel']) {
      expect(refused(channel)).toBeNull()
      expect(refused(channel, 'x')).not.toBeNull()
    }
  })
})

describe('the sharing channels', () => {
  const NODE = '019b5a10-0000-7000-8000-00000000b001'
  const KEY = 'ab'.repeat(32)
  const INVITATION = 'cd'.repeat(16)

  it('the calls with no arguments take none', () => {
    for (const channel of ['sharing:profile']) {
      expect(refused(channel)).toBeNull()
      expect(refused(channel, 'x')).not.toBeNull()
    }
  })

  it('take a node by its id, and refuse anything else', () => {
    for (const channel of ['sharing:share', 'sharing:invite', 'sharing:open', 'sharing:close']) {
      expect(refused(channel, NODE)).toBeNull()
      expect(refused(channel, '../../etc')).not.toBeNull()
      expect(refused(channel, NODE.toUpperCase())).not.toBeNull()
      expect(refused(channel)).not.toBeNull()
    }
    expect(refused('sharing:cancel-invite', NODE, INVITATION)).toBeNull()
    expect(refused('sharing:cancel-invite', NODE, 'the first one')).not.toBeNull()
    expect(refused('sharing:dismiss-join', KEY)).toBeNull()
    expect(refused('sharing:dismiss-join', NODE)).not.toBeNull()
  })

  it('take a change and a presence as bytes of a size a relay would take', () => {
    for (const channel of ['sharing:update', 'sharing:presence']) {
      expect(refused(channel, NODE, new Uint8Array([1, 2, 3]))).toBeNull()
      expect(refused(channel, NODE, new Uint8Array([1, 2, 3]).buffer)).toBeNull()
      expect(refused(channel, NODE, [1, 2, 3])).not.toBeNull()
      expect(refused(channel, NODE, 'AQID')).not.toBeNull()
      expect(refused(channel, 'a node', new Uint8Array([1]))).not.toBeNull()
      expect(refused(channel, NODE, new Uint8Array(16 * 1024 * 1024 + 1))).not.toBeNull()
    }
  })

  it('take a version and a step’s rows to ask who changed them since (D45)', () => {
    expect(refused('sharing:later', NODE, new Uint8Array([1, 2]), [NODE])).toBeNull()
    expect(refused('sharing:later', NODE, new Uint8Array([1, 2]), [])).toBeNull()
    expect(refused('sharing:later', NODE, 'AQID', [NODE])).not.toBeNull()
    expect(refused('sharing:later', NODE, new Uint8Array([1, 2]), NODE)).not.toBeNull()
    expect(refused('sharing:later', NODE, new Uint8Array([1, 2]), [7])).not.toBeNull()
    expect(refused('sharing:later', 'a node', new Uint8Array([1, 2]), [NODE])).not.toBeNull()
  })

  it('take a name and a link as text of a sensible length', () => {
    expect(refused('sharing:set-name', 'Ana Lima')).toBeNull()
    expect(refused('sharing:set-name', 'a'.repeat(201))).not.toBeNull()
    expect(refused('sharing:set-name', 7)).not.toBeNull()
    expect(refused('sharing:join', 'aleph://join?r=wss%3A%2F%2Frelay.example&n=1&i=2&s=3')).toBeNull()
    expect(refused('sharing:join', 'a'.repeat(2049))).not.toBeNull()
    expect(refused('sharing:join', null)).not.toBeNull()
  })

  it('take what Network asks by its name, with the fields it needs', () => {
    for (const action of [
      { do: 'find', typed: '@bea' },
      { do: 'share', node: NODE, person: KEY, role: 'view' },
      { do: 'role', node: NODE, person: KEY, role: 'edit' },
      { do: 'accept', room: KEY, from: KEY },
      { do: 'decline', room: KEY, from: KEY },
      { do: 'block', room: KEY, from: KEY },
      { do: 'unblock', person: KEY },
      { do: 'look' },
      { do: 'remove', node: NODE, person: KEY },
      { do: 'leave', node: NODE },
      { do: 'stop', node: NODE },
      { do: 'stop', node: NODE, trash: true },
      { do: 'stop', node: NODE, trash: true, hold: true },
      { do: 'release-stop', node: NODE },
      { do: 'take-back-stop', node: NODE },
    ])
      expect(refused('sharing:network', action)).toBeNull()
    for (const action of [
      undefined,
      'find',
      { do: 'forget', node: NODE },
      { do: 'remove', node: NODE },
      { do: 'remove', node: NODE, person: '@bea' },
      { do: 'leave' },
      { do: 'stop', node: '../../etc' },
      { do: 'stop', node: NODE, trash: 'yes' },
      { do: 'stop', node: NODE, hold: 'yes' },
      { do: 'release-stop' },
      { do: 'take-back-stop', node: '../../etc' },
      { do: 'find' },
      { do: 'find', typed: 'a'.repeat(321) },
      { do: 'share', node: NODE, person: KEY, role: 'own' },
      { do: 'role', node: NODE, person: KEY },
      { do: 'role', person: KEY, role: 'view' },
      { do: 'share', node: NODE, person: '@bea', role: 'edit' },
      { do: 'share', node: '../../etc', person: KEY, role: 'edit' },
      { do: 'accept', room: NODE, from: KEY },
      { do: 'accept', room: KEY },
      { do: 'decline', room: KEY, from: '@ana' },
      { do: 'unblock' },
    ])
      expect(refused('sharing:network', action)).not.toBeNull()
  })

  it('a refusal never quotes what was sent, since a link is a secret', () => {
    const link = `aleph://join?s=${'ef'.repeat(32)}&${'x'.repeat(2048)}`
    expect(refused('sharing:join', link)).not.toContain('efef')
    expect(refused('sharing:share', 'ef'.repeat(32))).not.toContain('efef')
    expect(refused('sharing:cancel-invite', NODE, 'ef'.repeat(40))).not.toContain('efef')
  })
})

describe('the channels of other people’s published nodes', () => {
  const reference = { domain: 'pub.alephweb.org', author: 'a'.repeat(64), id: '0190b7a2-4c1e-7d3a-9f10-2b6c8e1d5a44' }

  it('takes no argument for the state', () => {
    expect(refused('remote:state')).toBeNull()
    expect(refused('remote:state', reference)).not.toBeNull()
  })

  it('reads an address as text of a sensible length', () => {
    expect(refused('remote:resolve', '@ana@pub.alephweb.org/abc')).toBeNull()
    expect(refused('remote:resolve', 'x'.repeat(2_049))).toMatch(/sensible length/)
    expect(refused('remote:resolve', 7)).not.toBeNull()
  })

  it('names a node by its instance, its author’s key and its id', () => {
    expect(refused('remote:head', reference)).toBeNull()
    expect(refused('remote:check', reference)).toBeNull()
    for (const bad of [null, 'a node', { ...reference, domain: 'https://pub.alephweb.org' }, { ...reference, author: 'ana' }, { ...reference, id: '..' }]) {
      expect(refused('remote:head', bad)).toMatch(/instance, its author/)
      expect(refused('remote:check', bad)).toMatch(/instance, its author/)
      expect(refused('remote:under', bad, reference.id, 0)).toMatch(/instance, its author/)
    }
  })

  it('reads the rows under a node from a place', () => {
    expect(refused('remote:under', reference, reference.id, 0)).toBeNull()
    expect(refused('remote:under', reference, reference.id, 200)).toBeNull()
    expect(refused('remote:under', reference, 'a b', 0)).toMatch(/by its id/)
    expect(refused('remote:under', reference, reference.id, -1)).toMatch(/from a place/)
    expect(refused('remote:under', reference, reference.id, 1.5)).toMatch(/from a place/)
  })

  it('takes a yes or a no for an instance', () => {
    expect(refused('remote:allow', 'pub.alephweb.org', true)).toBeNull()
    expect(refused('remote:allow', 'localhost:4400', false)).toBeNull()
    expect(refused('remote:allow', 'https://pub.alephweb.org', true)).not.toBeNull()
    expect(refused('remote:allow', 'pub.alephweb.org', 'yes')).toMatch(/yes or no/)
  })
})
