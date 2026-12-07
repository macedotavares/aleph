import { describe, expect, it } from 'vitest'
import { unified } from 'unified'
import uniorgParse from 'uniorg-parse'
import { hostTimeZone, present } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { escapeSrcLine, readSrcBegin, srcBlockLines, unescapeSrcLine } from './src-block.js'
import { ROOT_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

// Code blocks (C3, docs/plans/code-and-type.md): a `:KIND: code` heading with
// no text, its code an Org source block after the drawer.

function write(
  code: string,
  extra: (d: ReturnType<typeof emptySerializeData>) => void = () => {},
): string {
  const data = emptySerializeData(ZONE)
  data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
  data.blocks.set('c', [code, 0])
  data.blockKinds.set('c', 'code')
  data.children.set(ROOT_BLOCK_ID, ['c'])
  extra(data)
  return serialize(data)
}

function readBack(text: string) {
  const block = parse(text).find(b => b.id === 'c')
  if (!block) throw new Error('no block c')
  return block
}

describe('the comma escape (org-escape-code-in-string)', () => {
  it('escapes a line whose first text is * or #+, after any commas', () => {
    expect(escapeSrcLine('* heading')).toBe(',* heading')
    expect(escapeSrcLine('*')).toBe(',*')
    expect(escapeSrcLine('**bold')).toBe(',**bold')
    expect(escapeSrcLine('#+end_src')).toBe(',#+end_src')
    expect(escapeSrcLine('  #+begin_src')).toBe('  ,#+begin_src')
    expect(escapeSrcLine('\t* item')).toBe('\t,* item')
    expect(escapeSrcLine(',* already')).toBe(',,* already')
    expect(escapeSrcLine(',,#+x')).toBe(',,,#+x')
    for (const line of ['', 'plain', '# comment', ',plain', 'a * b', ':PROPERTIES:', ':END:', '  return x']) {
      expect(escapeSrcLine(line)).toBe(line)
    }
  })

  it('unescapes what it escaped, and nothing else', () => {
    for (const line of ['* h', '*', '#+end_src', '  #+x', ',* a', ',,#+b', '', 'plain', ',plain', ', * a', '# c']) {
      expect(unescapeSrcLine(escapeSrcLine(line))).toBe(line)
    }
  })

  it('reads a begin line in any case and indent, with its header', () => {
    expect(readSrcBegin('#+begin_src python')).toEqual({ indent: '', header: 'python' })
    expect(readSrcBegin('  #+BEGIN_SRC emacs-lisp :results silent')).toEqual({ indent: '  ', header: 'emacs-lisp :results silent' })
    expect(readSrcBegin('#+begin_src')).toEqual({ indent: '', header: null })
    expect(readSrcBegin('#+begin_srcpython')).toBeNull()
    expect(readSrcBegin('#+begin_example')).toBeNull()
  })

  it('writes empty code as no lines between the markers', () => {
    expect(srcBlockLines('', null)).toEqual(['#+begin_src', '#+end_src'])
    expect(srcBlockLines('x', 'sh')).toEqual(['#+begin_src sh', 'x', '#+end_src'])
  })
})

describe('a code block through the writer and back', () => {
  it('writes an empty heading, the drawer, then the source block', () => {
    const text = write('def greet(name):\n    return name', d => d.codeHeaders.set('c', 'python'))
    expect(text).toMatch(
      /\n\*\* \n:PROPERTIES:\n:ID: c\n:CREATED: [^\n]*\n:KIND: code\n:END:\n#\+begin_src python\ndef greet\(name\):\n {4}return name\n#\+end_src\n$/u,
    )
    expect(readBack(text)).toMatchObject({ kind: 'code', content: 'def greet(name):\n    return name', codeHeader: 'python', note: '' })
  })

  it('round-trips code that would read as structure, byte for byte', () => {
    const codes = [
      '',
      '\n',
      'x\n',
      '\nx',
      'a\n\n\nb',
      '* not a heading\n** nor this\n#+end_src\n#+begin_src\n,* escaped already',
      ':PROPERTIES:\n:ID: nope\n:END:',
      'CLOSED: [2026-10-06 Tue 10:00]',
      '  trailing spaces   \n\ttab\t',
      '#+title: not the preamble',
      '[[id:aaaaaaaa-0000-4000-a000-000000000001][a link]] stays text',
      'Reunião — “quotes” ✓ 𝔘',
    ]
    for (const code of codes) {
      const text = write(code, d => d.codeHeaders.set('c', 'sh'))
      const block = readBack(text)
      expect(block.content, JSON.stringify(code)).toBe(code)
      expect(block.kind).toBe('code')
      expect(block.codeHeader).toBe('sh')
      expect(write(block.content, d => d.codeHeaders.set('c', 'sh'))).toBe(text)
    }
  })

  it('keeps a header with no language out, and one with arguments whole', () => {
    expect(write('x')).toContain(':END:\n#+begin_src\nx\n#+end_src\n')
    expect(readBack(write('x')).codeHeader).toBeNull()
    const text = write('x', d => d.codeHeaders.set('c', 'python :results output'))
    expect(readBack(text).codeHeader).toBe('python :results output')
  })

  it('round-trips tags, a task keyword and a note', () => {
    const text = write('SELECT 1;', (d) => {
      d.codeHeaders.set('c', 'sql')
      d.tags.set('c', ['query'])
      d.notes.set('c', 'the smallest query\n* that reads as structure')
    })
    expect(text).toContain('\n**   :query:\n:PROPERTIES:\n')
    expect(text).toContain('#+begin_src sql\nSELECT 1;\n#+end_src\nthe smallest query\n,* that reads as structure\n')
    expect(readBack(text)).toMatchObject({
      content: 'SELECT 1;',
      tags: ['query'],
      note: 'the smallest query\n* that reads as structure',
    })
  })

  it('reads its first line as a clone placement\'s label', () => {
    const data = emptySerializeData(ZONE)
    data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
    data.blocks.set('h', ['Home', 0])
    data.blocks.set('c', ['\n  first line  \nsecond', 0])
    data.blockKinds.set('c', 'code')
    data.children.set(ROOT_BLOCK_ID, ['h', 'c'])
    data.children.set('h', ['c'])
    data.clonedCanonical.set('c', ROOT_BLOCK_ID)
    expect(serialize(data)).toContain('\n*** [[id:c][first line]]\n')
  })
})

describe('what Emacs writes under a code heading', () => {
  const drawer = ':PROPERTIES:\n:ID: c\n:KIND: code\n:END:\n'

  it('reads BEGIN_SRC in capitals, and an indented block without its indent', () => {
    const block = readBack(`* Root\n** \n${drawer}  #+BEGIN_SRC python\n  def f():\n      pass\n\n  #+END_SRC\n`)
    expect(block.content).toBe('def f():\n    pass\n')
    expect(block.codeHeader).toBe('python')
  })

  it('keeps heading text and other body lines as the note', () => {
    const block = readBack(`* Root\n** A caption\n${drawer}before\n#+begin_src sh\nls\n#+end_src\nafter\n`)
    expect(block).toMatchObject({ content: 'ls', note: 'A caption\nbefore\nafter' })
  })

  it('reads only the first source block as the code', () => {
    const block = readBack(`* Root\n** \n${drawer}#+begin_src sh\none\n#+end_src\n#+begin_src sh\ntwo\n#+end_src\n`)
    expect(block).toMatchObject({ content: 'one', note: '#+begin_src sh\ntwo\n#+end_src' })
  })

  it('keeps a code heading with no source block as its heading text', () => {
    expect(readBack(`* Root\n** echo hi\n${drawer}`)).toMatchObject({ kind: 'code', content: 'echo hi', codeHeader: null })
  })

  it('ends an unclosed block at the next heading', () => {
    const blocks = parse(`* Root\n** \n${drawer}#+begin_src sh\nls\n** Next\n`)
    expect(blocks.find(b => b.id === 'c')?.content).toBe('ls')
    expect(blocks.at(-1)?.content).toBe('Next')
  })

  it('leaves a source block under any other heading as note text', () => {
    const [, plain] = parse('* Root\n** Plain\n:PROPERTIES:\n:ID: p\n:END:\n#+begin_src sh\nls\n#+end_src\n')
    expect(plain).toMatchObject({ content: 'Plain', note: '#+begin_src sh\nls\n#+end_src', codeHeader: null })
  })
})

describe('a heading with no text and tags', () => {
  it('reads the tags, as Org does', () => {
    const [, block] = parse('* Root\n**   :work:home:\n')
    expect(block).toMatchObject({ content: '', tags: ['work', 'home'] })
    const [, task] = parse('* Root\n** TODO   :work:\n')
    expect(task).toMatchObject({ content: '', task: 'todo', tags: ['work'] })
  })
})

describe('uniorg reads the block as Org source', () => {
  it('agrees on the language and the code, escapes undone', () => {
    const code = 'def f():\n    return 1\n* star\n#+end_src'
    const text = write(code, d => d.codeHeaders.set('c', 'python'))
    const ast = unified().use(uniorgParse).parse(text) as unknown as Record<string, unknown>
    const found: Array<Record<string, unknown>> = []
    const walk = (node: Record<string, unknown>): void => {
      if (node['type'] === 'src-block') found.push(node)
      for (const child of (node['children'] as Array<Record<string, unknown>> | undefined) ?? []) walk(child)
    }
    walk(ast)
    expect(found).toHaveLength(1)
    expect(present(found[0])['language']).toBe('python')
    expect(String(present(found[0])['value']).replace(/\n$/u, '')).toBe(code)
  })
})

describe('the comma escape, at a line’s start alone', () => {
  it('leaves a comma and a star or `#+` in the middle of a line as they are, both ways', () => {
    for (const line of ['f(a,*b)', 'x = ",#+"', 'a ,* b', 'print(1) #+ note']) {
      expect(escapeSrcLine(line), line).toBe(line)
      expect(unescapeSrcLine(line), line).toBe(line)
    }
  })

  it('escapes a line that starts with a star or `#+`, after an indent and commas, and reads it back', () => {
    for (const line of ['* x', '  #+x', ',* x', ' ,,#+ x']) expect(unescapeSrcLine(escapeSrcLine(line)), line).toBe(line)
    expect(escapeSrcLine('  ,*x')).toBe('  ,,*x')
    expect(unescapeSrcLine('  ,,*x')).toBe('  ,*x')
  })
})

