import { describe, expect, it } from 'vitest'
import { figureKindOf, formatOrgFileLink, hasFigure, isImageFileName, pastedAssetName } from './assets.js'

describe('an attachment’s name and link', () => {
  it('writes a file link with its label escaped as Org does', () => {
    expect(formatOrgFileLink('assets/menu.pdf', 'Menu')).toBe('[[file:assets/menu.pdf][Menu]]')
    // A closing bracket that would end the link early gets a zero-width space after it.
    expect(formatOrgFileLink('assets/menu.pdf', 'Menu [v2]')).toBe('[[file:assets/menu.pdf][Menu [v2]\u200B]]')
  })

  it('names a pasted file by its moment to the second and the type’s extension', () => {
    const at = new Date(2026, 0, 5, 7, 8, 9)
    expect(pastedAssetName('png', at)).toBe('pasted-2026-01-05-07-08-09.png')
    expect(pastedAssetName('.png', at)).toBe('pasted-2026-01-05-07-08-09.png')
    expect(pastedAssetName('', at)).toBe('pasted-2026-01-05-07-08-09')
    expect(pastedAssetName('jpg')).toMatch(/^pasted-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.jpg$/u)
  })
})

describe('what a file’s name draws under its row', () => {
  it('draws an image in place for each image extension, in any case', () => {
    for (const name of ['a.png', 'a.JPG', 'a.jpeg', 'a.gif', 'a.webp', 'a.svg', 'a.heic', 'a.avif']) {
      expect(isImageFileName(name)).toBe(true)
      expect(figureKindOf(name)).toBe('image')
    }
    expect(isImageFileName('a.pdf')).toBe(false)
    expect(isImageFileName('png')).toBe(false)
  })

  it('draws a PDF, audio and video as their own figures', () => {
    expect(figureKindOf('menu.PDF')).toBe('pdf')
    for (const name of ['a.mp3', 'a.m4a', 'a.wav', 'a.ogg', 'a.oga', 'a.flac', 'a.aac', 'a.opus']) expect(figureKindOf(name)).toBe('audio')
    for (const name of ['a.mp4', 'a.m4v', 'a.webm', 'a.MOV', 'a.ogv']) expect(figureKindOf(name)).toBe('video')
  })

  it('draws nothing for a name with no extension or one that is a chip', () => {
    expect(figureKindOf('notes')).toBeNull()
    expect(figureKindOf('notes.txt')).toBeNull()
    expect(hasFigure('notes.txt')).toBe(false)
    expect(hasFigure('notes')).toBe(false)
    expect(hasFigure('a.pdf')).toBe(true)
    expect(hasFigure('a.mov')).toBe(true)
  })
})
