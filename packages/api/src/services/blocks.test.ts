import { describe, expect, it } from 'vitest'
import { blocksService } from './blocks.js'

describe('blocksService', () => {
  it('reports healthy', async () => {
    await expect(blocksService.health()).resolves.toEqual({ ok: true })
  })
})
