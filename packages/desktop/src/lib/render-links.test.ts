import { afterEach, describe, expect, it } from 'vitest'
import {
  AUTO_LINK_HINT,
  contentToPlainText,
  contentToVisibleText,
  joinContent,
  fileLinksIn,
  parseSoleFileLink,
  removeFileLink,
  hasLinks,
  linkifyTextToHtml,
  normalizeAutoLinkUrl,
  parseSoleLink,
  removeAttachmentLink,
  renderLinksHTML,
  rowPreviewItems,
  splitUrlSegments,
  blockTitleText,
} from './render-links.js'
import { setFileNodes } from './file-nodes.js'

// Pull just the URL slices for compact assertions.
function urls(text: string): string[] {
  return splitUrlSegments(text).filter((s) => s.kind === 'url').map((s) => s.value)
}

describe('splitUrlSegments', () => {
  describe('scheme URLs', () => {
    it('detects http://', () => {
      expect(urls('go to http://example.com here')).toEqual(['http://example.com'])
    })

    it('detects https://', () => {
      expect(urls('https://example.org')).toEqual(['https://example.org'])
    })

    it('keeps query strings and fragments', () => {
      expect(urls('see https://x.test/path?a=1&b=2#frag')).toEqual([
        'https://x.test/path?a=1&b=2#frag',
      ])
    })

    it('keeps port numbers', () => {
      expect(urls('https://localhost:3000/api')).toEqual([
        'https://localhost:3000/api',
      ])
    })
  })

  describe('www-prefixed URLs', () => {
    it('detects bare www.host.tld', () => {
      expect(urls('check www.foo.com today')).toEqual(['www.foo.com'])
    })

    it('detects www.host.tld with path', () => {
      expect(urls('www.foo.com/bar/baz')).toEqual(['www.foo.com/bar/baz'])
    })
  })

  describe('bare domains', () => {
    it('detects host.tld for a popular TLD', () => {
      expect(urls('visit example.com today')).toEqual(['example.com'])
    })

    it('detects github.io', () => {
      expect(urls('on github.io page')).toEqual(['github.io'])
    })

    it('detects multi-segment hosts', () => {
      expect(urls('look at docs.example.org/path')).toEqual([
        'docs.example.org/path',
      ])
    })
  })

  describe('false-positive guards', () => {
    it('rejects common file extensions that conflict with TLDs', () => {
      // .md, .sh, .py are real TLDs but everyday writing means the
      // file-extension reading.
      expect(urls('README.md is markdown')).toEqual([])
      expect(urls('script.sh runs')).toEqual([])
      expect(urls('app.py is python')).toEqual([])
    })

    it('rejects non-TLD extensions', () => {
      // Not in the IANA list at all.
      expect(urls('config.json has data')).toEqual([])
      expect(urls('style.css is fine')).toEqual([])
      expect(urls('build.toml is empty')).toEqual([])
    })

    it('rejects decimal numbers', () => {
      expect(urls('about 1.5 dollars')).toEqual([])
    })

    it('rejects time strings', () => {
      expect(urls('at 12:30 sharp')).toEqual([])
    })

    it('rejects the host-half of an email address', () => {
      expect(urls('email user@example.com please')).toEqual([])
    })
  })

  describe('punctuation trimming', () => {
    it('drops a trailing period', () => {
      expect(urls('see https://example.com.')).toEqual(['https://example.com'])
    })

    it('drops a trailing closing paren', () => {
      expect(urls('(see foo.com)')).toEqual(['foo.com'])
    })

    it('drops a trailing comma', () => {
      expect(urls('foo.com, and more')).toEqual(['foo.com'])
    })

    it('drops a stack of trailing punctuation', () => {
      expect(urls('really?? foo.com!?).')).toEqual(['foo.com'])
    })
  })

  describe('multiple URLs in one string', () => {
    it('returns each url as a separate segment', () => {
      expect(urls('foo.com and bar.org')).toEqual(['foo.com', 'bar.org'])
    })

    it('preserves intervening text segments', () => {
      const segs = splitUrlSegments('a foo.com b bar.org c')
      expect(segs.map((s) => `${s.kind}:${s.value}`)).toEqual([
        'text:a ',
        'url:foo.com',
        'text: b ',
        'url:bar.org',
        'text: c',
      ])
    })
  })
})

describe('linkifyTextToHtml', () => {
  it('draws detected URLs as `.auto-link` pills, their text as written', () => {
    const html = linkifyTextToHtml('visit example.com today')
    expect(html).toContain('<span class="auto-link" contenteditable="false" data-href="https://example.com" data-site="example.com"')
    expect(html).toContain(`title="https://example.com\n${AUTO_LINK_HINT}"><span class="web-link-label">example.com</span></span>`)
  })

  it('escapes HTML in non-URL text', () => {
    const html = linkifyTextToHtml('1 < 2 see foo.com')
    expect(html).toContain('1 &lt; 2 see')
    expect(html).toContain('<span class="web-link-label">foo.com</span>')
  })

  it('escapes HTML inside URL text too', () => {
    // Realistically URLs don't contain `<`, but the escape should still
    // run so a stray angle-bracket can't break out of attribute context.
    const html = linkifyTextToHtml('see https://x.com/a&b')
    expect(html).toContain('https://x.com/a&amp;b')
  })

  it('produces no link wrapping for plain text', () => {
    expect(linkifyTextToHtml('just plain text')).toBe('just plain text')
  })

  it('marks an address of another person\'s node `data-remote`, so its pill takes a person\'s mark (docs/plans/n5-remote-nodes.md, 4.6)', () => {
    const address = `http://localhost:4400/@${'d'.repeat(64)}/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b`
    expect(linkifyTextToHtml(`read ${address}`)).toContain(`data-href="${address}" data-remote=""`)
    expect(linkifyTextToHtml('visit example.com today')).not.toContain('data-remote')
  })

  it('gives a reference no site, so no icon is asked of its instance, with a yes or without one (D18)', () => {
    const address = `https://pub.example.org/@${'d'.repeat(64)}/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b`
    for (const html of [linkifyTextToHtml(`read ${address}`), renderLinksHTML(`[[${address}][Reading list]]`)]) {
      expect(html).toContain('data-remote=""')
      expect(html).not.toContain('data-site')
    }
    // Another page of the same domain is a web link like any other.
    expect(renderLinksHTML('[[https://pub.example.org/about][About]]')).toContain('data-site="pub.example.org"')
  })
})

describe('normalizeAutoLinkUrl', () => {
  it('passes scheme URLs through unchanged', () => {
    expect(normalizeAutoLinkUrl('https://x.com')).toBe('https://x.com')
    expect(normalizeAutoLinkUrl('http://x.com/path')).toBe('http://x.com/path')
  })

  it('prepends https:// when the input lacks a scheme', () => {
    expect(normalizeAutoLinkUrl('example.com')).toBe('https://example.com')
    expect(normalizeAutoLinkUrl('www.example.com/x')).toBe(
      'https://www.example.com/x',
    )
  })

  it('treats scheme detection case-insensitively', () => {
    expect(normalizeAutoLinkUrl('HTTPS://X.COM')).toBe('HTTPS://X.COM')
  })

  it('trims surrounding whitespace before deciding', () => {
    expect(normalizeAutoLinkUrl('  example.com  ')).toBe('https://example.com')
  })
})

// docs/plans/link-label-escaping.md
describe('a link label that holds a ]', () => {
  const escaped = '[[id:W][Q1 [draft]\u200B]]'

  it('reads as the whole label in plain text', () => {
    expect(contentToPlainText(`Read ${escaped} now`)).toBe('Read Q1 [draft] now')
  })

  it('is one sole link, with its label whole', () => {
    expect(parseSoleLink(escaped)).toEqual({ id: 'W', label: 'Q1 [draft]' })
  })
})

// Attachments (A1, docs/plans/attachments.md): `[[file:assets/…][label]]`
// tokens draw as chips and read as their labels.
describe('file links', () => {
  const content = 'before [[file:assets/shot.png][shot.png]] after'

  it('are found, in order, with path and label', () => {
    expect(fileLinksIn(content)).toEqual([{ path: 'assets/shot.png', label: 'shot.png' }])
    expect(fileLinksIn('a [[file:assets/a.pdf][a.pdf]] b [[file:assets/b.png][b]]')).toEqual([
      { path: 'assets/a.pdf', label: 'a.pdf' },
      { path: 'assets/b.png', label: 'b' },
    ])
  })

  it('count as links and read as their label in plain text', () => {
    expect(hasLinks(content)).toBe(true)
    expect(contentToPlainText(content)).toBe('before shot.png after')
  })

  it('render as a chip that starts with its kind: a picture, a first page, a frame, or a mark', () => {
    const html = renderLinksHTML(content)
    expect(html).toContain('class="file-chip"')
    expect(html).toContain('data-file-path="assets/shot.png"')
    expect(html).toContain('<img class="file-chip-thumb" src="aleph-asset://workspace/assets/shot.png"')
    const pdf = renderLinksHTML('[[file:assets/report.pdf][report.pdf]]')
    expect(pdf).toContain('file-chip-thumb--pdf" data-thumb-for="assets/report.pdf"')
    const video = renderLinksHTML('[[file:assets/clip.mp4][clip.mp4]]')
    expect(video).toContain('<video src="aleph-asset://workspace/assets/clip.mp4#t=0.1"')
    expect(renderLinksHTML('[[file:assets/tone.wav][tone.wav]]')).toContain('file-chip-mark--audio')
    expect(renderLinksHTML('[[file:assets/notes.txt][notes.txt]]')).toContain('file-chip-mark--file')
    // None of it is text: a chip's text is its label, which the row saves.
    for (const [chip, label] of [[pdf, 'report.pdf'], [video, 'clip.mp4']] as const) {
      const holder = document.createElement('div')
      holder.innerHTML = chip
      expect(holder.textContent).toBe(label)
    }
  })

  it('are no sole-link pill: a row holding only a file link stays a row', () => {
    expect(parseSoleLink('[[file:assets/shot.png][shot.png]]')).toBeNull()
  })

  it('removes one link, folds the gap, and leaves the rest alone', () => {
    expect(removeFileLink('a [[file:assets/x.png][x.png]] b', 'assets/x.png')).toBe('a b')
    expect(removeFileLink('[[file:assets/x.png][x.png]]', 'assets/x.png')).toBe('')
    expect(removeFileLink('a [[file:assets/x.png][x]] [[file:assets/y.png][y]]', 'assets/y.png')).toBe(
      'a [[file:assets/x.png][x]]',
    )
    expect(removeFileLink('nothing here', 'assets/x.png')).toBe('nothing here')
  })

  it('a sole file link is found, and anything beside it is none', () => {
    expect(parseSoleFileLink(' [[file:assets/shot.png][shot.png]] ')).toEqual({
      path: 'assets/shot.png',
      label: 'shot.png',
    })
    expect(parseSoleFileLink('x [[file:assets/shot.png][shot.png]]')).toBeNull()
    expect(parseSoleFileLink('[[id:00000000-0000-0000-0000-000000000001][a]]')).toBeNull()
  })
})

describe("blockTitleText for a Date value's block", () => {
  it('reads the stamp as the cell shows it', () => {
    expect(blockTitleText({ content: '<2026-10-08 Thu>', kind: null })).toBe('Thursday, 8 October')
    expect(blockTitleText({ content: '<2026-10-08 Thu 14:00-15:30>' })).toBe('Thursday, 8 October, 14:00–15:30')
    // A stamp among text is text, as before.
    expect(blockTitleText({ content: 'Call <2026-10-08 Thu>', kind: null })).toBe('Call <2026-10-08 Thu>')
  })
})

describe('blockTitleText for kinds that name themselves', () => {
  it('names an empty search node by its kind, and nothing else', () => {
    expect(blockTitleText({ content: '', kind: 'search' })).toBe('Untitled search')
    expect(blockTitleText({ content: '  ', kind: 'search' })).toBe('Untitled search')
    expect(blockTitleText({ content: 'Reading', kind: 'search' })).toBe('Reading')
    expect(blockTitleText({ content: '', kind: null })).toBe('')
  })
})

// docs/plans/web-link-pill.md: what shows under a row, in the order its text names it.
describe('a row\'s previews', () => {
  it('lists its figures and its web links in the text\'s order, each once', () => {
    const content = 'see [[file:assets/pic.png][pic.png]] then www.x.org, [[https://y.org/a][Y]], [[file:assets/notes.txt][notes]] and [[id:00000000-0000-0000-0000-000000000001][Plan]] and https://y.org/a again'
    expect(rowPreviewItems(content)).toEqual([
      { kind: 'file', path: 'assets/pic.png', label: 'pic.png' },
      { kind: 'link', href: 'https://www.x.org' },
      { kind: 'link', href: 'https://y.org/a' },
    ])
    expect(rowPreviewItems('plain words')).toEqual([])
  })
})

describe('a figure deleted where the file is a node', () => {
  const ID_X = '00000000-0000-4000-a000-0000000000a1'
  const ID_Y = '00000000-0000-4000-a000-0000000000a2'
  afterEach(() => { setFileNodes([]) })

  it('takes out the mention of the file node that holds the file, folds the gap and leaves the others', () => {
    setFileNodes([
      { id: ID_X, path: 'assets/x.png', label: 'x.png' },
      { id: ID_Y, path: 'assets/y.png', label: 'y.png' },
    ])
    expect(removeAttachmentLink(`a [[id:${ID_X}][x.png]] b`, 'assets/x.png')).toBe('a b')
    expect(removeAttachmentLink(`[[id:${ID_X}][x.png]] [[id:${ID_Y}][y.png]]`, 'assets/y.png')).toBe(`[[id:${ID_X}][x.png]]`)
  })

  it('leaves the text as it is when no mention names a node holding the file', () => {
    setFileNodes([{ id: ID_X, path: 'assets/x.png', label: 'x.png' }])
    const content = `a [[id:${ID_X}][x.png]] and [[id:${ID_Y}][a note]]`
    expect(removeAttachmentLink(content, 'assets/y.png')).toBe(content)
    const spaced = ` a  [[id:${ID_Y}][a note]]  b `
    expect(removeAttachmentLink(spaced, 'assets/x.png')).toBe(spaced)
    expect(removeAttachmentLink('plain words', 'assets/x.png')).toBe('plain words')
  })

  it('takes out a file link written in the text first, whatever nodes there are', () => {
    setFileNodes([{ id: ID_X, path: 'assets/x.png', label: 'x.png' }])
    expect(removeAttachmentLink(`a [[file:assets/x.png][x.png]] b [[id:${ID_X}][x.png]]`, 'assets/x.png')).toBe(`a b [[id:${ID_X}][x.png]]`)
  })
})

describe('a formula in a sentence (FX5)', () => {
  const ID_LEFT = 'fd000000-0000-4000-a000-0000000000f5'
  const row = `we have {=[[id:${ID_LEFT}][Left]]*2} left`

  it('draws as its chip and counts as the chip’s text, its links by their labels', () => {
    expect(renderLinksHTML(row)).toBe(
      `we have <span class="inline-formula" contenteditable="false"><span class="formula-mark" contenteditable="false">{=</span><span class="formula-body">\u200b<span class="inline-link" contenteditable="false" data-link-id="${ID_LEFT}">Left</span>*2</span><span class="formula-mark" contenteditable="false">}</span></span> left`,
    )
    expect(contentToVisibleText(row)).toBe('we have {=\u200bLeft*2} left')
    expect(contentToPlainText(row)).toBe('we have {=Left*2} left')
    // Its link is the formula's: the row is no sole link, and holds no pill.
    expect(parseSoleLink(`{=[[id:${ID_LEFT}][Left]]}`)).toBeNull()
  })

  it('stays whole when two rows are joined, with the escape the joined text needs', () => {
    expect(joinContent('say =b ', `{=[[id:${ID_LEFT}][Left]]} more`)).toBe(`say =\u200bb {=[[id:${ID_LEFT}][Left]]} more`)
  })
})

describe('a link to a node someone shares', () => {
  const secret = 'e'.repeat(64)
  const link = `https://pub.example/@ana/7c000000-0000-4000-8000-000000000001#r=wss%3A%2F%2Frelay.example&n=${'c'.repeat(64)}&i=${'d'.repeat(32)}&s=${secret}`
  const pill = (content: string) => new DOMParser().parseFromString(renderLinksHTML(content), 'text/html').querySelector<HTMLElement>('[data-href]')

  it('says whose node it is over a label that is its address, and hides what opens it in its tooltip', () => {
    for (const content of [link, `[[${link}]]`, `[[${link}][@ana’s node]]`]) {
      expect(pill(content)?.dataset['sharedNode']).toBe('@ana’s node')
      expect(pill(content)?.title).not.toContain(secret)
    }
  })

  it('keeps a label the person wrote', () => {
    expect(pill(`[[${link}][our plan]]`)?.dataset['sharedNode']).toBeUndefined()
    expect(pill(`[[${link}][our plan]]`)?.textContent).toBe('our plan')
  })
})
