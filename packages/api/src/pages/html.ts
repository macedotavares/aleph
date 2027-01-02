// The one way a page is written. Everything a stranger wrote is kept apart from the template
// it stands in: the server escapes it as it writes the page (`String(markup)`), and the page
// that unlocks a link puts it in as text (`readMarkup`, build.ts).

/** Who reads a template: what the template says, and the values it was given, in their order. */
export interface MarkupReader {
  written: (template: string) => void
  value: (text: string) => void
}

/**
 * Markup that `html` made. Its mark is the private field, which only this class can put on
 * an object, so nothing that arrives in a parsed document can pass for it.
 */
class Markup {
  readonly #strings: readonly string[]
  readonly #values: readonly unknown[]

  constructor(strings: readonly string[], values: readonly unknown[]) {
    this.#strings = strings
    this.#values = values
  }

  /** Reads `value` to `reader`: what `html` made by its parts, a list by its members, and anything else as a text. */
  static read(value: unknown, reader: MarkupReader): void {
    if (Array.isArray(value)) {
      for (const member of value) Markup.read(member, reader)
    } else if (typeof value === 'object' && value !== null && #strings in value) {
      for (const [at, template] of value.#strings.entries()) {
        if (at > 0) Markup.read(value.#values[at - 1], reader)
        reader.written(template)
      }
    } else reader.value(String(value))
  }

  toString(): string {
    const out: string[] = []
    const keep = (text: string) => out.push(text)
    Markup.read(this, { written: keep, value: (text) => keep(escapeHtml(text)) })
    return out.join('')
  }
}

// Only the type leaves this file, so no other file can make markup of a text it was handed.
export type { Markup as Html }

/** What `html` takes: text to escape, markup to keep, or a list of either. */
type Value = string | number | Markup | readonly Value[]

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** `text` as it is written between tags or inside a quoted attribute. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character)

/** Reads `markup` to `reader`, the template's own strings apart from the values. */
export const readMarkup = (markup: Markup, reader: MarkupReader): void => {
  Markup.read(markup, reader)
}

/** A template of markup. An attribute that takes a value is written in quotes. */
export function html(strings: TemplateStringsArray, ...values: Value[]): Markup {
  return new Markup(strings, values)
}
