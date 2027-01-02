// A node's private link as text: what the page hands to Aleph, what a person pastes, and what is no such link.

import { describe, expect, it } from 'vitest'
import { alephLinkTo, formatLinkFragment, formatLinkPart, parseLinkPart, parsePrivateLink } from './node-link.js'

const NODE = '019b5a10-0000-7000-8000-00000000d001'
const ROW = '019b5a10-0000-7000-8000-00000000d002'
const PART = formatLinkPart({ secret: new Uint8Array(32).fill(7), fingerprint: new Uint8Array(16).fill(8) })
const ADDRESS = `https://notes.example/@ana/${NODE}#${PART}`

describe('a private link', () => {
  it('reads as whose node it is and the part, pasted as it is or as the page hands it over', () => {
    const link = { domain: 'notes.example', handle: 'ana', node: NODE, part: parseLinkPart(PART), address: ADDRESS }
    expect(parsePrivateLink(ADDRESS)).toEqual(link)
    expect(parsePrivateLink(`  ${ADDRESS}\n`)).toEqual(link)
    expect(parsePrivateLink(alephLinkTo(ADDRESS))).toEqual(link)
    expect(parsePrivateLink(alephLinkTo(ADDRESS).replace('aleph://link', 'aleph://Link/'))).toEqual(link)
  })

  it('drops the place in the node that stands after the part', () => {
    const at = `https://notes.example/@ana/${NODE}#${formatLinkFragment(PART, ROW, 40)}`
    expect(parsePrivateLink(at)?.address).toBe(ADDRESS)
    expect(parsePrivateLink(alephLinkTo(at))?.address).toBe(ADDRESS)
  })

  it('names an instance on this computer over http, and any other over https', () => {
    expect(parsePrivateLink(`http://localhost:4321/@ana/${NODE}#${PART}`)).toMatchObject({
      domain: 'localhost:4321',
      address: `http://localhost:4321/@ana/${NODE}#${PART}`,
    })
    expect(parsePrivateLink(ADDRESS.replace('https', 'http'))?.address).toBe(ADDRESS)
  })

  it('is nothing else', () => {
    const others = [
      '',
      'a sentence',
      `See ${ADDRESS}`,
      `${ADDRESS}/${ROW} is the plan`,
      `${ADDRESS}\n${ADDRESS}`,
      `https://notes.example/@ana/${NODE}`,
      `https://notes.example/@ana/${NODE}#${PART.slice(1)}`,
      `https://notes.example/@ana/${NODE}?a=1#${PART}`,
      `https://ana:word@notes.example/@ana/${NODE}#${PART}`,
      `https://notes.example/@Ana!/${NODE}#${PART}`,
      `https://notes.example/ana/${NODE}#${PART}`,
      `https://notes.example/@ana/plan#${PART}`,
      `ftp://notes.example/@ana/${NODE}#${PART}`,
      `aleph://link?to=${encodeURIComponent(alephLinkTo(ADDRESS))}`,
      `${alephLinkTo(ADDRESS)}&to=x`,
      `aleph://link/more?to=${encodeURIComponent(ADDRESS)}`,
      'aleph://link',
      alephLinkTo(ADDRESS).replace('link', 'join'),
      `${ADDRESS}/${'a'.repeat(3000)}`,
    ]
    for (const text of others) expect(parsePrivateLink(text), text).toBeNull()
  })
})
