// No write of the person's hand puts an invitation link into their files
// (backlog #2413): a row's text, a tag's name, a field's name and a field's
// value holding one are refused in words that say why, through the services
// and through a connection's tools alike. A row that already held a link
// keeps it and takes edits, a load keeps what the files hold, and the writes
// that carry someone else's text (the shared node's, another device's) pass.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, INVITATION_NOT_WRITTEN, ROOT_BLOCK_ID, canonicalTagName, formatInviteLink, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderFolder } from '../org-sync/sync.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { runTool } from './connection-tools.js'
import type { Ctx } from './context.js'
import { createPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { asSharing } from './shared-guard.js'
import { addTag, renameTag } from './tag-edits.js'
import { fieldRowId } from './tag-fields.js'
import { keepOtherDeviceText } from './text-copy.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000b001'
const FERRY = '019b5a10-0000-7000-8000-00000000b002'
const SENT = '019b5a10-0000-7000-8000-00000000b003'

// Invented invitations: a relay on this computer, and keys of hex.
const SECRET = 'c'.repeat(64)
const INVITE = 'b'.repeat(32)
const LINK = formatInviteLink({ relay: 'ws://localhost:4010/v1/relay', node: 'a'.repeat(64), invite: INVITE, secret: SECRET })
const OLD_SECRET = 'e'.repeat(64)
const OLD = formatInviteLink({ relay: 'ws://localhost:4010/v1/relay', node: 'd'.repeat(64), invite: 'f'.repeat(32), secret: OLD_SECRET })

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/** A trip plan under Home, and a row an older build wrote with a link in it. */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) + h(2, 'Home', HOME_BLOCK_ID) + h(3, 'Trip plan', TRIP) + h(4, 'Book the ferry', FERRY) + h(3, `Ana sent ${OLD}`, SENT)

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-invitation-guard-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const text = (id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
/** Every file the folder would hold, in one text. */
const files = () => [...renderFolder(db).files.values()].join('\n')
/** Whether the index or any file holds any part of the new link. */
const leaked = () => {
  const all = files() + JSON.stringify(db.prepare('SELECT content FROM blocks').pluck().all())
  return all.includes(SECRET) || all.includes(INVITE)
}

describe('a write holding an invitation link (#2413)', () => {
  it('refuses a row made or written with one, alone or in a sentence, and no file holds it', () => {
    expect(() => createBlock(ctx, LINK, null, TRIP, 'a5')).toThrow(INVITATION_NOT_WRITTEN)
    expect(() => createBlock(ctx, `Join here: ${LINK}.`, null, TRIP, 'a5')).toThrow(INVITATION_NOT_WRITTEN)
    expect(() => updateBlock(ctx, FERRY, `Book the ferry [[${LINK}][with Bea]]`, null)).toThrow(INVITATION_NOT_WRITTEN)
    expect(text(FERRY)).toBe('Book the ferry')
    expect(leaked()).toBe(false)
  })

  it('refuses a tag or a field named with one, and a field’s value holding one', () => {
    expect(() => addTag(ctx, FERRY, LINK)).toThrow(INVITATION_NOT_WRITTEN)
    // As the tag picker names it: the link's marks made `_`, its secret still in it.
    expect(() => addTag(ctx, FERRY, canonicalTagName(LINK))).toThrow(INVITATION_NOT_WRITTEN)
    addTag(ctx, FERRY, 'trip')
    expect(() => {
      renameTag(ctx, 'trip', LINK)
    }).toThrow(INVITATION_NOT_WRITTEN)
    expect(() => createPropertyDefinition(ctx, LINK, 'text', false)).toThrow(INVITATION_NOT_WRITTEN)
    const port = createPropertyDefinition(ctx, 'Port', 'text', false).id
    expect(() => updatePropertyDefinition(ctx, port, { name: `Port ${LINK}` })).toThrow(INVITATION_NOT_WRITTEN)
    expect(() => addPropertyValue(ctx, { id: fieldRowId(FERRY, port), blockId: FERRY, propertyId: port }, `See ${LINK}`, null)).toThrow(INVITATION_NOT_WRITTEN)
    expect(leaked()).toBe(false)
  })

  it('keeps a link the files held, and lets its row take an edit of its other words', () => {
    expect(text(SENT)).toBe(`Ana sent ${OLD}`)
    updateBlock(ctx, SENT, `Bea sent ${OLD}`, null)
    expect(text(SENT)).toBe(`Bea sent ${OLD}`)
    expect(files()).toContain(OLD_SECRET)
    // A second link is still a new one.
    expect(() => updateBlock(ctx, SENT, `Bea sent ${OLD} and ${LINK}`, null)).toThrow(INVITATION_NOT_WRITTEN)
  })

  it('passes the shared node’s own writes and another device’s text kept beside a row', () => {
    asSharing(db, () => updateBlock(ctx, FERRY, `Book the ferry ${LINK}`, null))
    expect(text(FERRY)).toBe(`Book the ferry ${LINK}`)
    expect(keepOtherDeviceText(ctx, TRIP, `Trip plan ${OLD}`)).not.toBeNull()
  })
})

describe('a connection writing an invitation link (#2413)', () => {
  const call = (name: string, args: Record<string, unknown>) => runTool(ctx, 'Claude', name, args)

  it('refuses add_nodes, edit_node, tag and set_property in the refusal’s words, and writes nothing', async () => {
    await expect(call('add_nodes', { parent: TRIP, nodes: [{ text: `Join: ${LINK}` }] })).rejects.toThrow(INVITATION_NOT_WRITTEN)
    await expect(call('edit_node', { id: FERRY, text: LINK })).rejects.toThrow(INVITATION_NOT_WRITTEN)
    await expect(call('tag', { id: FERRY, tag: LINK })).rejects.toThrow(INVITATION_NOT_WRITTEN)
    await expect(call('set_property', { id: FERRY, property: 'Port', value: LINK })).rejects.toThrow(INVITATION_NOT_WRITTEN)
    expect(text(FERRY)).toBe('Book the ferry')
    expect(leaked()).toBe(false)
  })
})
