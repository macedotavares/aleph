import { describe, expect, it } from 'vitest'
import { announceTagAdded, onTagAdded } from './tag-added-signal.js'
import { tagWaveDuration } from '../lib/tag-wave.js'

describe('the tag-added signal', () => {
  it('reaches the views of that block alone, until they leave', () => {
    const heard: string[] = []
    const offA = onTagAdded('a', (tag) => heard.push(`a:${tag}`))
    const offB = onTagAdded('b', (tag) => heard.push(`b:${tag}`))
    announceTagAdded('a', 'trip')
    offA()
    announceTagAdded('a', 'again')
    announceTagAdded('b', 'pessoa')
    offB()
    expect(heard).toEqual(['a:trip', 'b:pessoa'])
  })
})

describe('the wave', () => {
  it('is brief on a short row and a little longer across a wide block', () => {
    expect(tagWaveDuration(80)).toBe(600)
    expect(tagWaveDuration(400)).toBe(740)
    expect(tagWaveDuration(2000)).toBe(1000)
  })
})
