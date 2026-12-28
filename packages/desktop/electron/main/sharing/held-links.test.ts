// The links to a shared node this person's rows hold, once the node is here:
// ordinary links to it, with nothing left that opens it (held-links.ts).

import { describe, expect, it } from 'vitest'
import { CARD, LIST, NOTES, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import type { Ctx } from '../services/context.js'
import { linkHeldNode } from './held-links.js'

const ROOM = 'c'.repeat(64)
const LINK = `https://pub.example/@cai/${CARD}#r=wss%3A%2F%2Frelay.example&n=${ROOM}&i=${'d'.repeat(32)}&s=${'e'.repeat(64)}`
const [ROW = '', OTHER = '', CODE = ''] = NOTES
const write = (ctx: Ctx, id: string, content: string) => ctx.db.prepare('UPDATE blocks SET content = ?, updated_at = 7 WHERE id = ?').run(content, id)
const read = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT content, updated_at FROM blocks WHERE id = ?').get(id)

describe('the links to a node that is here now', () => {
  it('are links to the node, by its name, in every row that held one, whose time stays', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      write(ctx, ROW, `Read [[${LINK}][@cai’s node]] first`)
      write(ctx, OTHER, `Ask Cai about [[${LINK}][the card]]`)
      write(ctx, CODE, `open ${LINK}`)
      expect(linkHeldNode(ctx, ROOM, CARD, 'Library card')).toBe(2)
      expect(read(ctx, ROW)).toEqual({ content: `Read [[id:${CARD}][Library card]] first`, updated_at: 7 })
      expect(read(ctx, OTHER)).toEqual({ content: `Ask Cai about [[id:${CARD}][the card]]`, updated_at: 7 })
      expect(read(ctx, CODE)).toEqual({ content: `open ${LINK}`, updated_at: 7 })
    })
  })

  it('stay as they were given in a row inside a shared node', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      ctx.db.prepare('INSERT INTO shared_nodes (node_id) VALUES (?)').run(LIST)
      ctx.db.prepare('INSERT OR IGNORE INTO shared_blocks (block_id, node_id) VALUES (?, ?)').run(ROW, LIST)
      const text = `Read [[${LINK}][@cai’s node]] first`
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(text, ROW)
      expect(linkHeldNode(ctx, ROOM, CARD, 'Library card')).toBe(0)
      expect(read(ctx, ROW)).toMatchObject({ content: text })
    })
  })
})
