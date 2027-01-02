// Another person's block as the reader's window draws it (the N5 plan's §4.6
// and §4.10): every text cut to a limit of the reader's own, in the main process,
// before it is sent anywhere (D33). The text keeps a web link and a link to the
// author's own node, and nothing in it can start anything (D24, D36). A block's
// `kind` and `code_header` are not passed on, so a search, a formula or a code
// block of the author's draws as a plain row with its text.

import {
  FIELD_NAME_MOST,
  FIELDS_MOST,
  formatOrgWebLink,
  NAME_MOST,
  NOTE_MOST,
  referenceAddress,
  remoteContent,
  remoteText,
  ROW_TEXT_MOST,
  TAG_MOST,
  TAGS_MOST,
  VALUE_MOST,
  VALUES_MOST,
  type PrimitiveType,
  type PublishedValue,
  type RemoteField,
  type RemoteReference,
  type RemoteRow,
  type SignedBlock,
} from '@aleph/shared'

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
/** A character that makes an emoji: a pictograph, a flag's half, or a keycap's mark. */
const EMOJI_PART = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u

/** The icon when it is one emoji, which is all an icon draws. Anything else is left out. */
function oneEmoji(icon: string | undefined): string | null {
  if (icon === undefined || !EMOJI_PART.test(icon)) return null
  let count = 0
  for (const _ of graphemes.segment(icon)) if (++count > 1) return null
  return count === 1 ? icon : null
}

/** The tags a row draws: the first `TAGS_MOST`, each on one line of at most `TAG_MOST` characters, and how many more there were. */
function tagsOf(tags: readonly string[] | undefined): { tags: string[]; moreTags: number } {
  const all = tags ?? []
  const drawn = all
    .slice(0, TAGS_MOST)
    .map((tag) => remoteText(tag, TAG_MOST))
    .filter((tag) => tag !== '')
  return { tags: drawn, moreTags: Math.max(0, all.length - TAGS_MOST) }
}

/** The row `signed` draws under `reference`, its id the block's own. Only a block that passed its check is given here. */
export function rowOf(signed: SignedBlock, reference: RemoteReference): RemoteRow {
  const { block } = signed
  const text = remoteContent(block.content, reference.domain, reference.author, ROW_TEXT_MOST)
  const note = block.note === undefined ? null : remoteText(block.note, NOTE_MOST)
  // A note held to its limit is told from one that fits by cleaning it with no limit.
  const noteCut = block.note !== undefined && note !== remoteText(block.note, Number.MAX_SAFE_INTEGER)
  return {
    id: block.id,
    content: text.content,
    ...(text.cut ? { cut: true } : {}),
    note,
    ...(noteCut ? { noteCut: true } : {}),
    task: block.task ?? null,
    ...tagsOf(block.tags),
    icon: oneEmoji(block.icon),
    rows: block.children?.length ?? 0,
    fields: Math.min(block.properties?.length ?? 0, FIELDS_MOST),
  }
}

/**
 * One value as Org inline text: a value naming another block of the author's
 * becomes a reference to it, named with its words cut as a name is. The block
 * passed the format's shape check, which holds `refBlockId` to a block id's form.
 */
function valueOf(value: PublishedValue, reference: RemoteReference): string {
  const { domain, author } = reference
  const id = value.refBlockId
  const text = id === undefined ? value.raw : formatOrgWebLink(referenceAddress({ domain, author, id }), remoteText(value.raw, NAME_MOST))
  return remoteContent(text, domain, author, VALUE_MOST).content
}

/** A property with the type its first value has. */
export interface TypedField extends RemoteField {
  type: PrimitiveType
}

const TYPES: ReadonlySet<string> = new Set<PrimitiveType>(['number', 'date', 'boolean'])

/** The properties of `signed`, held to the reader's limits: the first `FIELDS_MOST`, each with its first `VALUES_MOST` values. One of a type this Aleph doesn't know is text. */
export function typedFieldsOf(signed: SignedBlock, reference: RemoteReference): TypedField[] {
  return (signed.block.properties ?? []).slice(0, FIELDS_MOST).map((property) => {
    const type = property.values[0]?.type ?? ''
    return {
      name: remoteText(property.name, FIELD_NAME_MOST),
      type: TYPES.has(type) ? (type as PrimitiveType) : 'free',
      values: property.values.slice(0, VALUES_MOST).map((value) => valueOf(value, reference)),
    }
  })
}

/** The properties of `signed` as read-only rows draw them. */
export const fieldsOf = (signed: SignedBlock, reference: RemoteReference): RemoteField[] =>
  typedFieldsOf(signed, reference).map(({ name, values }) => ({ name, values }))
