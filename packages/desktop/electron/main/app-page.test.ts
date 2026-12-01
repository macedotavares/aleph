// Aleph's page and what isn't it (S1, ./app-page.ts).

import { describe, expect, it } from 'vitest'
import { fromAppPage, isAppPage, navigationVerdict } from './app-page.js'

const FILE = 'file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html'
const DEV = 'http://localhost:5173/'

describe('isAppPage', () => {
  it('takes the built page at any hash, the capture window included', () => {
    expect(isAppPage(FILE, FILE)).toBe(true)
    expect(isAppPage(`${FILE}#capture`, FILE)).toBe(true)
    expect(isAppPage(`${FILE}?x=1`, FILE)).toBe(true)
  })

  it('refuses another file, the web, and a lookalike path', () => {
    expect(isAppPage('file:///etc/hosts', FILE)).toBe(false)
    expect(isAppPage('file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html.evil', FILE)).toBe(false)
    expect(isAppPage('file:///Users/someone/Downloads/index.html', FILE)).toBe(false)
    expect(isAppPage('https://example.com/', FILE)).toBe(false)
    expect(isAppPage('about:blank', FILE)).toBe(false)
    expect(isAppPage('not a url', FILE)).toBe(false)
  })

  it('takes the dev server at any path, and no other origin', () => {
    expect(isAppPage('http://localhost:5173/', DEV)).toBe(true)
    expect(isAppPage('http://localhost:5173/#capture', DEV)).toBe(true)
    expect(isAppPage('http://localhost:5174/', DEV)).toBe(false)
    expect(isAppPage('http://127.0.0.1:5173/', DEV)).toBe(false)
    expect(isAppPage('https://localhost:5173/', DEV)).toBe(false)
    expect(isAppPage('file:///etc/hosts', DEV)).toBe(false)
  })

  it('refuses everything before the page is known', () => {
    expect(isAppPage(FILE, null)).toBe(false)
  })
})

describe('navigationVerdict', () => {
  it('lets the page go on, sends the web to the browser, and refuses the rest', () => {
    expect(navigationVerdict(`${FILE}#capture`, FILE)).toBe('stay')
    expect(navigationVerdict('https://example.com/a', FILE)).toBe('browser')
    expect(navigationVerdict('http://example.com/a', FILE)).toBe('browser')
    expect(navigationVerdict('file:///etc/hosts', FILE)).toBe('refuse')
    expect(navigationVerdict('javascript:alert(1)', FILE)).toBe('refuse')
    expect(navigationVerdict('data:text/html,hi', FILE)).toBe('refuse')
  })
})

describe('fromAppPage', () => {
  it('answers the page in a top frame alone', () => {
    expect(fromAppPage({ url: FILE, parent: null }, FILE)).toBe(true)
    expect(fromAppPage({ url: `${FILE}#capture`, parent: null }, FILE)).toBe(true)
    // A frame inside the page, even one showing the page.
    expect(fromAppPage({ url: FILE, parent: {} }, FILE)).toBe(false)
    expect(fromAppPage({ url: 'https://example.com/', parent: null }, FILE)).toBe(false)
    // A frame gone before its call is read.
    expect(fromAppPage(null, FILE)).toBe(false)
    expect(fromAppPage(undefined, FILE)).toBe(false)
  })
})
