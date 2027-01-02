// Which addresses have a preview card (`link-card-rule.ts`): a reference has
// none, whatever the previews' settings say, and a page address of the same
// instance follows them as any web link does.

import { referenceAddress, type SiteSettings } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { cardOpensItself, hasLinkCard } from './link-card-rule.js'

const reference = referenceAddress({ domain: 'pub.example.org', author: 'a'.repeat(64), id: '019b4f2a-7c00-7000-8000-000000000001' })
const page = 'https://pub.example.org/@ana/019b4f2a-7c00-7000-8000-000000000001'
const on: SiteSettings = { on: true, sites: {} }

describe('a link’s preview card', () => {
  it('never opens for a reference address, and follows the settings for a page address of the same instance', () => {
    expect(cardOpensItself(on, reference)).toBe(false)
    expect(cardOpensItself(on, page)).toBe(true)
    expect(cardOpensItself({ on: false, sites: {} }, page)).toBe(false)
    expect(cardOpensItself({ on: true, sites: { 'pub.example.org': false } }, page)).toBe(false)
  })

  it('is never offered for a reference, and is for any other web link', () => {
    expect(hasLinkCard(reference)).toBe(false)
    expect(hasLinkCard(page)).toBe(true)
  })
})
