import { describe, expect, it } from 'vitest'
import { CODE_LANGUAGES, codeLanguageByName, codeTitle, headerLanguage, withHeaderLanguage } from './code-block.js'

describe('code blocks (C3)', () => {
  it('reads Org names as the bundled languages, without case', () => {
    expect(codeLanguageByName('python')?.id).toBe('python')
    expect(codeLanguageByName('C')?.id).toBe('c')
    expect(codeLanguageByName('C++')?.id).toBe('cpp')
    expect(codeLanguageByName('emacs-lisp')?.id).toBe('lisp')
    expect(codeLanguageByName('elisp')?.id).toBe('lisp')
    expect(codeLanguageByName('sh')?.id).toBe('bash')
    expect(codeLanguageByName('JS')?.id).toBe('javascript')
    expect(codeLanguageByName('haskell')).toBeNull()
    expect(codeLanguageByName(null)).toBeNull()
  })

  it('writes each language under a name it reads back', () => {
    for (const lang of CODE_LANGUAGES) expect(codeLanguageByName(lang.org)).toBe(lang)
  })

  it('takes the language from a header, and sets it keeping the rest', () => {
    expect(headerLanguage('python :results output')).toBe('python')
    expect(headerLanguage('  ')).toBeNull()
    expect(headerLanguage(undefined)).toBeNull()
    expect(withHeaderLanguage('python :results output', 'sh')).toBe('sh :results output')
    expect(withHeaderLanguage(null, 'sql')).toBe('sql')
    expect(withHeaderLanguage('python -n', null)).toBeNull()
  })

  it('names a block by its first line with text', () => {
    expect(codeTitle('\n   \n  def f():  \n    pass')).toBe('def f():')
    expect(codeTitle('')).toBe('')
    expect(codeTitle('\n\n')).toBe('')
  })
})
