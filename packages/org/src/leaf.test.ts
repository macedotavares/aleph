// The Org format's small helpers: a time written and read in a zone, a field's slug and the drawer key it takes (a
// short id beside a name that collides or is reserved), a heading that is one link, a label with its links flattened,
// the position keys, a heading's tags at their edges, and the drawer values' scanners. The snake_case titles are
// those of the Rust app's tests the cases were ported from, which went on 2026-09-22 with packages/desktop/src-tauri
// (a118e778); the cases hold the TypeScript as it is (O12, docs/test-audit.md).

import { describe, it, expect } from 'vitest'
import { hostTimeZone } from '@aleph/shared'
import { formatOrgTimestamp, parseCreatedValue } from './timestamp.js'
import {
  slugifyPropertyName,
  buildPropertySlugIndex,
  propertyDrawerKey,
  resolveDrawerKey,
} from './slugify.js'
import { escapeOrgLabel, parseOrgLink, flattenOrgLabel, parseSolePlacementHeading, unescapeOrgLabel } from './links.js'
import { indexToKey } from './position.js'
import { parseHeadingTags } from './heading-tags.js'
import { extractInlineLinks, parsePropertyValues } from './property-values.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()

describe('timestamp', () => {
  it('round_trip_org_timestamp', () => {
    // Local time, as Emacs writes it (docs/plans/row-ids-and-times.md).
    const ms = new Date(2025, 5, 1, 0, 0).getTime()
    const formatted = formatOrgTimestamp(ms, ZONE)
    expect(formatted).toBe('[2025-06-01 Sun 00:00]')
    expect(parseCreatedValue(formatted, ZONE)).toBe(ms)
  })

  it('parses_iso_8601', () => {
    expect(parseCreatedValue('2025-06-01T00:00:00Z', ZONE)).toBe(1748736000000)
  })

  it('parses_org_timestamp_without_time', () => {
    expect(parseCreatedValue('[2025-06-01 Sun]', ZONE)).toBe(new Date(2025, 5, 1).getTime())
  })

  it('rejects_garbage', () => {
    expect(parseCreatedValue('not a date', ZONE)).toBeNull()
    expect(parseCreatedValue('[]', ZONE)).toBeNull()
  })
})

describe('slugify', () => {
  it('simple_lowercase_names_pass_through', () => {
    expect(slugifyPropertyName('role')).toBe('role')
    expect(slugifyPropertyName('org')).toBe('org')
  })

  it('spaces_become_underscores', () => {
    expect(slugifyPropertyName('Date of Birth')).toBe('date_of_birth')
  })

  it('punctuation_collapses', () => {
    expect(slugifyPropertyName('Phone #')).toBe('phone')
    expect(slugifyPropertyName('foo / bar')).toBe('foo_bar')
  })

  it('empty_or_unmappable_returns_none', () => {
    expect(slugifyPropertyName('')).toBeNull()
    expect(slugifyPropertyName('   ')).toBeNull()
    expect(slugifyPropertyName('日付')).toBeNull()
  })

  it('hyphens_preserved', () => {
    expect(slugifyPropertyName('end-date')).toBe('end-date')
  })
})

describe('drawer keys', () => {
  const def = (id: string, name: string) => ({ id, name })

  it('unique_name_writes_plain_slug', () => {
    const defs = [def('aaaaaaaa-...', 'Role')]
    const idx = buildPropertySlugIndex(defs)
    expect(propertyDrawerKey('aaaaaaaa-...', 'Role', idx)).toBe('role')
  })

  it('colliding_names_get_shortid_suffix', () => {
    const defs = [
      def('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'role'),
      def('11111111-2222-3333-4444-555555555555', 'Role'),
    ]
    const idx = buildPropertySlugIndex(defs)
    expect(propertyDrawerKey('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'role', idx)).toBe('role@aaaaaaaa')
    expect(propertyDrawerKey('11111111-2222-3333-4444-555555555555', 'Role', idx)).toBe('role@11111111')
  })

  // Ids made within a minute of each other start alike (UUIDv7): each key
  // takes as much of its id as tells it from the others', and reads back.
  it('colliding_ids_that_start_alike_take_more_of_the_id', () => {
    const defs = [
      def('01a1b347-1ecf-7bf3-9a90-1cff680fe23f', 'Status'),
      def('01a1b347-1e9c-7606-bc92-885fa177763f', 'status'),
      def('01a1b347-1e9c-7606-bc92-885fa1777640', 'status!'),
      def('99999999-0000-0000-0000-000000000000', 'country'),
    ]
    const idx = buildPropertySlugIndex(defs)
    const keys = defs.slice(0, 3).map(d => propertyDrawerKey(d.id, d.name, idx))
    expect(keys).toEqual(['status@01a1b347-1ec', 'status@01a1b347-1e9c-7606-bc92-885fa177763', 'status@01a1b347-1e9c-7606-bc92-885fa177764'])
    const ids = new Set(defs.map(d => d.id))
    expect(keys.map(k => resolveDrawerKey(k, ids, idx))).toEqual(defs.slice(0, 3).map(d => d.id))
  })

  // Change 7 (docs/plans/emacs-org-file.md): Org compares keys without
  // case, so a slug that is Org's or Aleph's own key takes the id suffix.
  it('reserved_name_in_any_case_gets_shortid_suffix', () => {
    const defs = [
      def('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'Priority'),
      def('bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee', 'type'),
      def('cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee', 'Effort'),
      def('dddddddd-bbbb-cccc-dddd-eeeeeeeeeeee', 'Custom ID'),
      def('eeeeeeee-bbbb-cccc-dddd-eeeeeeeeeeee', 'Status'),
    ]
    const idx = buildPropertySlugIndex(defs)
    expect(propertyDrawerKey('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'Priority', idx)).toBe('priority@aaaaaaaa')
    expect(propertyDrawerKey('bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee', 'type', idx)).toBe('type@bbbbbbbb')
    expect(propertyDrawerKey('cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee', 'Effort', idx)).toBe('effort@cccccccc')
    expect(propertyDrawerKey('dddddddd-bbbb-cccc-dddd-eeeeeeeeeeee', 'Custom ID', idx)).toBe('custom_id@dddddddd')
    expect(propertyDrawerKey('eeeeeeee-bbbb-cccc-dddd-eeeeeeeeeeee', 'Status', idx)).toBe('status')
    // Both forms read back: the new one, and a file's plain key from before.
    const ids = new Set(defs.map(d => d.id))
    expect(resolveDrawerKey('priority@aaaaaaaa', ids, idx)).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
    expect(resolveDrawerKey('priority', ids, idx)).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
  })

  it('unmappable_name_falls_back_to_legacy_form', () => {
    const defs = [def('aaaaaaaa-...', '日付')]
    const idx = buildPropertySlugIndex(defs)
    expect(propertyDrawerKey('aaaaaaaa-...', '日付', idx)).toBe('prop@aaaaaaaa-...')
  })

  it('resolve_handles_all_three_forms', () => {
    const defs = [
      def('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'role'),
      def('11111111-2222-3333-4444-555555555555', 'Role'),
      def('99999999-0000-0000-0000-000000000000', 'country'),
    ]
    const idx = buildPropertySlugIndex(defs)
    const ids = new Set(defs.map(d => d.id))

    // Plain slug, unique -> resolves
    expect(resolveDrawerKey('country', ids, idx)).toBe('99999999-0000-0000-0000-000000000000')
    // Plain slug, ambiguous -> null
    expect(resolveDrawerKey('role', ids, idx)).toBeNull()
    // Disambiguated form -> the specific id
    expect(resolveDrawerKey('role@aaaaaaaa', ids, idx)).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
    // Legacy prop@uuid form
    expect(resolveDrawerKey('prop@99999999-0000-0000-0000-000000000000', ids, idx))
      .toBe('99999999-0000-0000-0000-000000000000')
    // Unknown
    expect(resolveDrawerKey('nonexistent', ids, idx)).toBeNull()
    expect(resolveDrawerKey('prop@deadbeef-...', ids, idx)).toBeNull()
  })
})

describe('parse_org_link', () => {
  it('pure_link_is_accepted', () => {
    const r = parseOrgLink('[[id:abc-123][Tomás Ribeiro]]')
    expect(r).not.toBeNull()
    expect(r!.uuid).toBe('abc-123')
    expect(r!.label).toBe('Tomás Ribeiro')
  })

  it('surrounding_whitespace_is_trimmed', () => {
    const r = parseOrgLink('  [[id:abc-123][L]]  ')
    expect(r).not.toBeNull()
    expect(r!.uuid).toBe('abc-123')
  })

  it('trailing_prose_is_rejected', () => {
    // A heading like "***** [[id:UUID][Name]] sent me a recording" must NOT be
    // treated as a clone-link placement. Accepting it deletes the heading and
    // every child it has.
    expect(parseOrgLink('[[id:abc-123][Name]] sent me a recording')).toBeNull()
  })

  it('missing_outer_close_is_rejected', () => {
    expect(parseOrgLink('[[id:abc-123][Name]')).toBeNull()
  })

  it('non_link_returns_none', () => {
    expect(parseOrgLink('plain heading')).toBeNull()
    expect(parseOrgLink('')).toBeNull()
  })

  it('nested_label_is_flattened', () => {
    const r = parseOrgLink('[[id:outer-1][1:1 with [[id:inner-2][Bruno Dutra]]]]')
    expect(r).not.toBeNull()
    expect(r!.uuid).toBe('outer-1')
    expect(r!.label).toBe('1:1 with Bruno Dutra')
  })
})

describe('flatten_org_label', () => {
  it('plain_text_is_unchanged', () => {
    expect(flattenOrgLabel('hello world')).toBe('hello world')
  })

  it('single_link_collapses_to_label', () => {
    expect(flattenOrgLabel('[[id:abc][Bruno]]')).toBe('Bruno')
  })

  it('nested_links_recurse', () => {
    expect(flattenOrgLabel('[[id:outer][1:1 with [[id:inner][Bruno]]]]')).toBe('1:1 with Bruno')
  })

  it('surrounding_text_is_preserved', () => {
    expect(flattenOrgLabel('before [[id:abc][mid]] after')).toBe('before mid after')
  })

  it('unbalanced_input_is_returned_verbatim', () => {
    const s = '[[id:abc][unclosed'
    expect(flattenOrgLabel(s)).toBe(s)
  })
})

describe('index_to_key', () => {
  it('boundaries', () => {
    expect(indexToKey(0)).toBe('a0')
    expect(indexToKey(9)).toBe('a9')
    expect(indexToKey(10)).toBe('b00')
    expect(indexToKey(15)).toBe('b05')
    expect(indexToKey(109)).toBe('b99')
    expect(indexToKey(110)).toBe('c000')
    expect(indexToKey(1109)).toBe('c999')
    expect(indexToKey(1110)).toBe('d0000')
  })

  it('strictly_sorted', () => {
    let prev = indexToKey(0)
    for (let n = 1; n < 1500; n++) {
      const k = indexToKey(n)
      expect(prev < k).toBe(true)
      prev = k
    }
  })
})

// Not a ported Rust test — these guard the byte-vs-UTF-16 trap and the
// two-space tag rule, both of which are silent-corruption paths in a JS port.
describe('port-specific guards', () => {
  it('multibyte labels survive link walking', () => {
    const r = parseOrgLink('[[id:x][Reunião sobre coisas]]')
    expect(r!.label).toBe('Reunião sobre coisas')
    expect(flattenOrgLabel('antes [[id:y][Reflexão]] depois')).toBe('antes Reflexão depois')
  })

  it('one space before a colon run is content, not tags', () => {
    expect(parseHeadingTags('Note :see this:')).toEqual({ content: 'Note :see this:', tags: [] })
    expect(parseHeadingTags('Note  :see this:')).toEqual({ content: 'Note  :see this:', tags: [] })
    expect(parseHeadingTags('Marta Chen  :person:')).toEqual({ content: 'Marta Chen', tags: ['person'] })
    expect(parseHeadingTags('X  :person:vip:')).toEqual({ content: 'X', tags: ['person', 'vip'] })
  })

  it('unicode tags are valid, matching Rust char::is_alphanumeric', () => {
    expect(parseHeadingTags('Ideia  :reunião:')).toEqual({ content: 'Ideia', tags: ['reunião'] })
  })

  it('ref: placement headings are detected separately from id:', () => {
    expect(parseSolePlacementHeading('[[id:a][L]]')).toEqual({ uuid: 'a', label: 'L', isReference: false })
    expect(parseSolePlacementHeading('[[ref:a][L]]')).toEqual({ uuid: 'a', label: 'L', isReference: true })
    expect(parseSolePlacementHeading('[[ref:a][L]] trailing')).toBeNull()
  })
})

describe('drawer-value scanners', () => {
  it('multi_ref_property_roundtrip_preserves_position_and_labels', () => {
    // Current shape: one value per drawer line. Each parses to one pair.
    expect(parsePropertyValues('[[id:a][Alpha]]')).toEqual([['Alpha', 'a']])
    expect(parsePropertyValues('[[id:b][Beta]]')).toEqual([['Beta', 'b']])
  })

  it('legacy_space_joined_refs_still_parse', () => {
    // Pre-2026-05-11 shape: every value on one line, joined by spaces.
    // Parsing only the first would drop the rest permanently on next save.
    expect(parsePropertyValues('[[id:a][Alpha]] [[id:b][Beta]] [[id:c][Gamma]]')).toEqual([
      ['Alpha', 'a'],
      ['Beta', 'b'],
      ['Gamma', 'c'],
    ])
  })

  it('multi_text_property_with_spaces_roundtrip', () => {
    // Free text is taken whole — splitting on whitespace would turn
    // "In Progress" into two values.
    expect(parsePropertyValues('In Progress')).toEqual([['In Progress', null]])
  })

  it('empty labels are preserved', () => {
    expect(parsePropertyValues('[[id:a][]]')).toEqual([['', 'a']])
  })

  it('a malformed link keeps the remainder as free text', () => {
    expect(parsePropertyValues('[[id:a][unclosed')).toEqual([['[[id:a][unclosed', null]])
  })

  it('extractInlineLinks finds every link in content', () => {
    expect(extractInlineLinks('see [[id:x][One]] and [[id:y][Two]] ok')).toEqual([
      ['x', 'One'],
      ['y', 'Two'],
    ])
    expect(extractInlineLinks('none here')).toEqual([])
  })

  it('extractInlineLinks survives multibyte labels', () => {
    expect(extractInlineLinks('a [[id:x][Reunião]] b')).toEqual([['x', 'Reunião']])
  })

  // O5 (docs/plans/o5-value-serialization.md). Not ported from Rust.
  it('a line holding text beside a pill is one value, whole', () => {
    expect(parsePropertyValues('Directed by [[id:x][Chen Ka-wing]]')).toEqual([
      ['Directed by [[id:x][Chen Ka-wing]]', null],
    ])
    expect(parsePropertyValues('[[id:x][Chen Ka-wing]], restored')).toEqual([
      ['[[id:x][Chen Ka-wing]], restored', null],
    ])
  })

  it('a label ending in ] survives, escaped as Org escapes it', () => {
    expect(parsePropertyValues(`[[id:w][${escapeOrgLabel('Q1 [draft]')}]]`)).toEqual([['Q1 [draft]', 'w']])
    expect(extractInlineLinks(`see [[id:w][${escapeOrgLabel('a]]b')}]] ok`)).toEqual([['w', 'a]]b']])
  })
})

describe('escapeOrgLabel', () => {
  it('breaks every ]] and a trailing ] the way Org does, and back', () => {
    expect(escapeOrgLabel('Q1 [draft]')).toBe('Q1 [draft]​')
    expect(escapeOrgLabel('a]]b')).toBe('a]​]b')
    expect(escapeOrgLabel(']]]')).toBe(']​]​]​')
    expect(escapeOrgLabel('plain [text] here')).toBe('plain [text] here')
    for (const label of ['Q1 [draft]', 'a]]b', ']]]', 'plain']) {
      expect(unescapeOrgLabel(escapeOrgLabel(label))).toBe(label)
    }
  })
})
