// Names inside sentences (backlog #2185): a name of any length leaves the
// line that holds it readable, in the sharing and publishing windows' titles
// and in their toasts.

import { describe, expect, it } from 'vitest'
import { cutName, initialOf, namesInWords } from './name-words.js'
import { joinedToast } from './sharing-words.js'
import { DIALOG, TOASTS, UNPUBLISH } from './published-words.js'

const LONG = 'Trip plan '.repeat(50).trim()

describe('a name in a sentence', () => {
  it('stays whole up to 60 characters, and is cut past them', () => {
    expect(cutName('a'.repeat(60))).toBe('a'.repeat(60))
    expect(cutName('a'.repeat(61))).toBe(`${'a'.repeat(60)}…`)
    expect(cutName(`${'a'.repeat(59)} and more`)).toBe(`${'a'.repeat(59)}…`)
  })

  it('is never cut inside an emoji', () => {
    expect(cutName('🧭'.repeat(61))).toBe(`${'🧭'.repeat(60)}…`)
  })

  it('leaves every line that names a node short, whatever the node is called', () => {
    for (const line of [
      joinedToast(LONG, 'Ana Lima'),
      TOASTS.published(LONG),
      TOASTS.publishedChanges(LONG),
      TOASTS.unpublished(LONG),
      TOASTS.stillPublished(LONG),
      DIALOG.title(LONG),
      DIALOG.changesTitle(LONG),
      DIALOG.publishedTitle(LONG),
      UNPUBLISH.title(LONG),
    ]) {
      expect(line).toContain('…')
      expect(line.length).toBeLessThan(120)
    }
  })

  it('says where a node joined by its link is: in Network, with who shares it', () => {
    expect(joinedToast('Trip plan', 'Ana Lima')).toBe('Joined Trip plan from Ana Lima. It’s in Network.')
    expect(joinedToast(LONG, 'Ana Lima')).toBe(`Joined ${cutName(LONG)} from Ana Lima. It’s in Network.`)
    expect(joinedToast('', 'Ana Lima')).toBe('Joined a shared node from Ana Lima. It’s in Network.')
    expect(joinedToast('Trip plan', undefined)).toBe('Joined Trip plan. It’s in Network.')
  })

  it('is one of up to three in a list, and counted past them', () => {
    expect(namesInWords(['Ana'])).toBe('Ana')
    expect(namesInWords(['Ana', 'Bea', 'Cai'])).toBe('Ana, Bea and Cai')
    expect(namesInWords(['Ana', 'Bea', 'Cai', 'Dan'])).toBe('Ana, Bea and 2 more')
    expect(namesInWords([LONG])).toBe('Trip plan Trip plan Trip…')
  })
})

describe('the initial on a person’s disc', () => {
  it.each([
    ['Bea Sousa', 'B'],
    ['  ana', 'A'],
    ['@bea@pub.example', 'B'],
    ['', '?'],
    ['🙂 Cai', '🙂'],
  ])('is the first letter of %j, as a capital', (name, initial) => {
    expect(initialOf(name)).toBe(initial)
  })
})
