// Code blocks (C3, docs/plans/code-and-type.md): the languages the app
// colours, how a block's header names one, and the name a block goes by.
//
// The file holds Org's language names (`#+begin_src emacs-lisp`), which pick
// the major mode in Emacs; highlight.js names its grammars its own way. Each
// language here has one Org name the app writes, and the names it reads,
// matched without case: Org's own (`C`, `C++`, `sh`) and the usual others.

/** A language the app colours. `id` is its highlight.js grammar. */
export interface CodeLanguage {
  id: string
  label: string
  /** The Org name written when the language is picked from the menu. */
  org: string
  /** The Org names read as this language, lower case. */
  names: readonly string[]
}

/** The bundled languages, in the menu's order. */
export const CODE_LANGUAGES: readonly CodeLanguage[] = [
  { id: 'bash', label: 'Shell', org: 'sh', names: ['sh', 'shell', 'bash', 'zsh'] },
  { id: 'c', label: 'C', org: 'C', names: ['c'] },
  { id: 'cpp', label: 'C++', org: 'C++', names: ['c++', 'cpp'] },
  { id: 'css', label: 'CSS', org: 'css', names: ['css'] },
  { id: 'lisp', label: 'Emacs Lisp', org: 'emacs-lisp', names: ['emacs-lisp', 'elisp', 'lisp'] },
  { id: 'go', label: 'Go', org: 'go', names: ['go', 'golang'] },
  { id: 'xml', label: 'HTML', org: 'html', names: ['html', 'xml', 'nxml', 'mhtml', 'svg'] },
  { id: 'java', label: 'Java', org: 'java', names: ['java'] },
  { id: 'javascript', label: 'JavaScript', org: 'js', names: ['js', 'javascript', 'jsx', 'node'] },
  { id: 'json', label: 'JSON', org: 'json', names: ['json'] },
  { id: 'markdown', label: 'Markdown', org: 'markdown', names: ['markdown', 'md'] },
  { id: 'python', label: 'Python', org: 'python', names: ['python', 'py', 'python3'] },
  { id: 'rust', label: 'Rust', org: 'rust', names: ['rust', 'rs'] },
  { id: 'sql', label: 'SQL', org: 'sql', names: ['sql', 'sqlite', 'postgresql', 'mysql'] },
  { id: 'typescript', label: 'TypeScript', org: 'typescript', names: ['typescript', 'ts', 'tsx'] },
  { id: 'yaml', label: 'YAML', org: 'yaml', names: ['yaml', 'yml'] },
]

/** The language word of a header: its first word, or null when it has none. */
export function headerLanguage(header: string | null | undefined): string | null {
  const word = (header ?? '').trim().split(/\s+/u)[0] ?? ''
  return word === '' ? null : word
}

/** The bundled language an Org name reads as, or null for one the app doesn't colour. */
export function codeLanguageByName(name: string | null | undefined): CodeLanguage | null {
  if (name === null || name === undefined) return null
  const key = name.toLowerCase()
  return CODE_LANGUAGES.find(l => l.names.includes(key)) ?? null
}

/**
 * The header with its language set to `org`; the switches and header
 * arguments after the language stay as they were. Null for no language:
 * the rest goes with it, since Org reads the first word as the language.
 */
export function withHeaderLanguage(header: string | null | undefined, org: string | null): string | null {
  if (org === null) return null
  const rest = (header ?? '').trim().split(/\s+/u).slice(1).join(' ')
  return rest === '' ? org : `${org} ${rest}`
}

/**
 * The name a code block goes by where one line names it (a pill's label, a
 * breadcrumb, a link's label in the file): its first line that holds text,
 * trimmed. Empty when the code is.
 */
export function codeTitle(code: string): string {
  for (const line of code.split('\n')) {
    const t = line.trim()
    if (t !== '') return t
  }
  return ''
}
