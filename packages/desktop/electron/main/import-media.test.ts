import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { fetchMedia } from './import-media.js'

let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'aleph-import-media-'))
  writeFileSync(join(folder, 'home.org'), '')
})
afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

it('saves each file under its own name, and leaves one it can’t have as a link', async () => {
  const get: typeof fetch = (address) => {
    const url = address instanceof Request ? address.url : String(address)
    if (url.endsWith('gone.png')) return Promise.resolve(new Response('', { status: 404 }))
    return Promise.resolve(new Response('bytes', { headers: { 'content-type': 'image/png; charset=x' } }))
  }
  const stored = 'https://storage.example.com/o/notes%2Fuploads%2Fpond.png?alt=media&token=t'
  const { saved, failed } = await fetchMedia(folder, [stored, 'https://example.com/x/17', 'https://example.com/gone.png'], get)
  expect(Object.fromEntries(saved)).toEqual({ [stored]: 'assets/pond.png', 'https://example.com/x/17': 'assets/17.png' })
  expect(readFileSync(join(folder, 'assets/pond.png'), 'utf8')).toBe('bytes')
  expect([...failed]).toEqual([['https://example.com/gone.png', 'the server answered 404']])
})
