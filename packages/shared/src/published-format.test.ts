import { describe, expect, it } from 'vitest'
import { publishedBlockProblems, signedBlockProblems, signedChangeProblems } from './published-format.js'

type Json = Record<string, unknown>

const KEY = 'a'.repeat(64)
const SIG = 'b'.repeat(128)

/** A block's body with every field the format names, and a value of each shape. */
function block(over: Json = {}): Json {
  return {
    v: 1,
    id: 'reading-list',
    author: KEY,
    content: 'Books for the ferry',
    kind: 'quote',
    children: ['book-one', 'book-two'],
    properties: [
      {
        name: 'rating',
        values: [
          { type: 'number', raw: '4.5' },
          { type: 'free', raw: 'A shelf', refBlockId: 'shelf' },
        ],
      },
    ],
    created_at: '2026-12-10T09:00:00Z',
    updated_at: '2026-12-10T09:30:00Z',
    published_at: '2026-12-23T10:15:00Z',
    ...over,
  }
}

const signer = (over: Json = {}): Json => ({ device: KEY, statement: { purpose: 'device' }, ...over })
const signedBlock = (over: Json = {}): Json => ({ block: block(), sig: SIG, signer: signer(), grant: { purpose: 'publish-grant' }, ...over })
const change = (over: Json = {}): Json => ({ v: 1, room: 'trip-plan-0123', author: KEY, digest: 'c'.repeat(64), ...over })
const signedChange = (over: Json = {}): Json => ({ change: change(), sig: SIG, signer: signer(), ...over })

/** A copy of `object` with one member gone. */
const without = (object: Json, name: string): Json => Object.fromEntries(Object.entries(object).filter(([key]) => key !== name))

/** The field each sentence names, which is its first word. */
const fields = (problems: string[]): string[] => problems.map((problem) => problem.split(' ')[0] ?? '')
const blockFields = (over: Json): string[] => fields(publishedBlockProblems(block(over)))

/** A block with one field of one property holding one value. */
const withValue = (value: unknown): Json => ({ properties: [{ name: 'rating', values: [value] }] })

describe('publishedBlockProblems', () => {
  it('passes a well-formed block', () => {
    expect(publishedBlockProblems(block())).toEqual([])
  })

  it('passes a block with none of the optional fields', () => {
    expect(publishedBlockProblems(without(without(without(block(), 'kind'), 'children'), 'properties'))).toEqual([])
  })

  it.each([null, 'a block', [block()], 7])('gives one problem for %j, and does not throw', (value) => {
    expect(publishedBlockProblems(value)).toHaveLength(1)
  })

  it.each([2, 0, '1'])('refuses v %j, which is not the integer 1', (v) => {
    expect(blockFields({ v })).toContain('v')
  })

  it('refuses a block with no v', () => {
    expect(fields(publishedBlockProblems(without(block(), 'v')))).toEqual(['v'])
  })

  it.each(['two words', '', 'x'.repeat(129), 'a/b', 'id\n', 12])('refuses the id %j', (id) => {
    expect(blockFields({ id })).toContain('id')
  })

  it.each(['x', 'x'.repeat(128), 'Az09._:-', '20261223T101500.123456'])('passes the id %j', (id) => {
    expect(blockFields({ id })).toEqual([])
  })

  it.each(['A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), `${KEY}\n`])('refuses the author %j', (author) => {
    expect(blockFields({ author })).toEqual(['author'])
  })

  it.each(['id', 'author', 'content'])('refuses a block with no %s', (name) => {
    expect(fields(publishedBlockProblems(without(block(), name)))).toEqual([name])
  })

  it.each([['a', 'list'], { text: 'a' }, false])('refuses content %j, which is not a string', (content) => {
    expect(blockFields({ content })).toEqual(['content'])
  })

  it('passes empty content', () => {
    expect(blockFields({ content: '' })).toEqual([])
  })

  it.each(['', 'Code', '1st', 'two words', `k${'x'.repeat(32)}`])('refuses the kind %j', (kind) => {
    expect(blockFields({ kind })).toEqual(['kind'])
  })

  it.each(['code', `k${'x'.repeat(31)}`, 'a-kind-2'])('passes the kind %j', (kind) => {
    expect(blockFields({ kind })).toEqual([])
  })

  it('refuses children that are not a list', () => {
    expect(blockFields({ children: 'book-one' })).toEqual(['children'])
  })

  it('refuses an empty list of children', () => {
    expect(blockFields({ children: [] })).toEqual(['children'])
  })

  it.each(['two words', '', 5, null])('refuses the child %j, which is no id', (child) => {
    expect(blockFields({ children: ['book-one', child] })).toContain('children[1]')
  })

  it('refuses a child listed twice', () => {
    expect(blockFields({ children: ['book-one', 'book-two', 'book-one'] })).toEqual(['children[2]'])
  })

  it('refuses a list of children with a hole in it', () => {
    const children = ['book-one', 'book-two']
    children.length = 3
    expect(blockFields({ children })).toEqual(['children[2]'])
  })

  it('refuses properties that are not a list', () => {
    expect(blockFields({ properties: { rating: '4' } })).toEqual(['properties'])
  })

  it('refuses an empty list of properties', () => {
    expect(blockFields({ properties: [] })).toEqual(['properties'])
  })

  it.each([null, 'rating', []])('refuses the property %j, which is not an object', (property) => {
    expect(blockFields({ properties: [property] })).toEqual(['properties[0]'])
  })

  it.each([undefined, '', 4, null])('refuses a property named %j', (name) => {
    expect(blockFields({ properties: [{ name, values: [{ type: 'free', raw: 'a' }] }] })).toEqual(['properties[0].name'])
  })

  it.each([undefined, null, 'a', { type: 'free', raw: 'a' }])('refuses values %j, which are not a list', (values) => {
    expect(blockFields({ properties: [{ name: 'rating', values }] })).toEqual(['properties[0].values'])
  })

  it('refuses a property with an empty list of values', () => {
    expect(blockFields({ properties: [{ name: 'rating', values: [] }] })).toEqual(['properties[0].values'])
  })

  it.each([null, '4.5', []])('refuses the value %j, which is not an object', (value) => {
    expect(blockFields(withValue(value))).toEqual(['properties[0].values[0]'])
  })

  it.each([undefined, '', 'Number', 'x'.repeat(33), null])('refuses a value of type %j', (type) => {
    expect(blockFields(withValue({ type, raw: '1' }))).toEqual(['properties[0].values[0].type'])
  })

  it('passes a value of a type this version does not know, with a raw it cannot read', () => {
    expect(blockFields(withValue({ type: 'colour', raw: 'not a colour' }))).toEqual([])
  })

  it.each([undefined, 4, null])('refuses a value whose raw is %j', (raw) => {
    expect(blockFields(withValue({ type: 'number', raw }))).toEqual(['properties[0].values[0].raw'])
  })

  it.each(['two words', '', null, 3])('refuses a value whose refBlockId is %j', (refBlockId) => {
    expect(blockFields(withValue({ type: 'free', raw: 'a', refBlockId }))).toEqual(['properties[0].values[0].refBlockId'])
  })

  it.each(['created_at', 'updated_at', 'published_at'])('refuses a block with no %s', (name) => {
    expect(fields(publishedBlockProblems(without(block(), name)))).toEqual([name])
  })

  const WRONG_FORM = [
    '2026-12-23T10:15:00.000Z',
    '2026-12-23T10:15:00+00:00',
    '2026-12-23T10:15:00',
    '2026-12-23T10:15Z',
    '2026-12-23 10:15:00Z',
    '2026-12-23',
    '+002026-12-23T10:15:00Z',
    // A year past 9999 and one before 0 come back unchanged from `Date`, so the pattern alone refuses them.
    '+010000-01-01T00:00:00Z',
    '-000001-01-01T00:00:00Z',
  ]

  describe.each(['created_at', 'updated_at', 'published_at'])('%s', (name) => {
    it.each(WRONG_FORM)('refuses the form %j', (time) => {
      expect(blockFields({ [name]: time })).toEqual([name])
    })

    it.each(['2026-02-30T10:00:00Z', '2027-02-29T10:00:00Z', '2026-13-01T10:00:00Z', '2026-12-23T24:00:00Z', '2026-12-23T10:60:00Z'])(
      'refuses %j, which no calendar holds',
      (time) => {
        expect(blockFields({ [name]: time })).toEqual([name])
      },
    )

    it('passes the 29th of February of a leap year', () => {
      expect(blockFields({ [name]: '2028-02-29T23:59:59Z' })).toEqual([])
    })
  })

  it.each(['v', 'id', 'author', 'content', 'kind', 'children', 'properties', 'created_at', 'updated_at', 'published_at'])('refuses a %s of null', (name) => {
    expect(blockFields({ [name]: null })).toContain(name)
  })

  it.each([0.5, -1, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY])('refuses the number %j in a field it does not know', (number) => {
    expect(blockFields({ mood: number })).toEqual(['mood'])
  })

  it.each([0, 7, Number.MAX_SAFE_INTEGER])('passes the number %j in a field it does not know', (number) => {
    expect(blockFields({ mood: number })).toEqual([])
  })

  it('refuses a fraction however deep it sits', () => {
    expect(blockFields({ mood: { days: [1, { share: 0.5 }] } })).toEqual(['mood.days[1].share'])
  })

  it('refuses a fraction in a member of a value it does not know', () => {
    expect(blockFields(withValue({ type: 'number', raw: '1', weight: 1.5 }))).toEqual(['properties[0].values[0].weight'])
  })

  it('walks a value nested a hundred thousand deep without throwing', () => {
    let deep: unknown = 0.5
    for (let i = 0; i < 100_000; i++) deep = [deep]
    expect(publishedBlockProblems(block({ mood: deep }))).toHaveLength(1)
  })

  it('lets a field it does not know through, in the body, a property and a value', () => {
    const properties = [{ name: 'rating', note: 'new', values: [{ type: 'free', raw: 'a', weight: 2 }] }]
    expect(publishedBlockProblems(block({ mood: 'calm', extra: { nested: [true, null, 'a'] }, properties }))).toEqual([])
  })
})

describe('signedBlockProblems', () => {
  it('passes a well-formed signed block, with a grant and without one', () => {
    expect(signedBlockProblems(signedBlock())).toEqual([])
    expect(signedBlockProblems(without(signedBlock(), 'grant'))).toEqual([])
  })

  it.each([null, 'a signed block', [signedBlock()], 7])('gives one problem for %j, and does not throw', (value) => {
    expect(signedBlockProblems(value)).toHaveLength(1)
  })

  it.each([undefined, null, 'a block', []])('refuses the block %j', (body) => {
    expect(fields(signedBlockProblems(signedBlock({ block: body })))).toEqual(['block'])
  })

  it('holds the block to the rules of a body, and names its field', () => {
    const body = block({ id: 'two words', published_at: '2026-12-23', mood: 0.5 })
    expect(fields(signedBlockProblems(signedBlock({ block: body })))).toEqual(['block.id', 'block.published_at', 'block.mood'])
  })

  it.each([undefined, null, 'B'.repeat(128), 'b'.repeat(127), 'b'.repeat(129), `${SIG}\n`])('refuses the sig %j', (sig) => {
    expect(fields(signedBlockProblems(signedBlock({ sig })))).toEqual(['sig'])
  })

  it.each([undefined, null, 'ana', []])('refuses the signer %j', (value) => {
    expect(fields(signedBlockProblems(signedBlock({ signer: value })))).toEqual(['signer'])
  })

  it.each([undefined, null, 'A'.repeat(64), 'a'.repeat(63)])('refuses the signer device %j', (device) => {
    expect(fields(signedBlockProblems(signedBlock({ signer: signer({ device }) })))).toEqual(['signer.device'])
  })

  it.each([undefined, null, 'a statement', []])('refuses the signer statement %j', (statement) => {
    expect(fields(signedBlockProblems(signedBlock({ signer: signer({ statement }) })))).toEqual(['signer.statement'])
  })

  it.each([null, 'a grant', [], 1])('refuses the grant %j', (grant) => {
    expect(fields(signedBlockProblems(signedBlock({ grant })))).toEqual(['grant'])
  })

  it('leaves the inside of a statement and of a grant to the identity package', () => {
    const inside = { v: 0.5, purpose: null }
    expect(signedBlockProblems(signedBlock({ signer: signer({ statement: inside }), grant: inside }))).toEqual([])
  })

  it('lets a member it does not know through beside the body', () => {
    expect(signedBlockProblems(signedBlock({ note: 'new' }))).toEqual([])
  })
})

describe('signedChangeProblems', () => {
  const changeFields = (over: Json): string[] => fields(signedChangeProblems(signedChange({ change: change(over) })))

  it('passes a well-formed signed change', () => {
    expect(signedChangeProblems(signedChange())).toEqual([])
  })

  it.each([null, 'a change', [signedChange()], 7])('gives one problem for %j, and does not throw', (value) => {
    expect(signedChangeProblems(value)).toHaveLength(1)
  })

  it.each([undefined, null, 'bytes', []])('refuses the change %j', (body) => {
    expect(fields(signedChangeProblems(signedChange({ change: body })))).toEqual(['change'])
  })

  it.each([undefined, null, 2, '1'])('refuses a change of v %j', (v) => {
    expect(changeFields({ v })).toEqual(['change.v'])
  })

  it.each([undefined, null, '', 'trip/plan', 'trip plan', 'trip_plan', 'r'.repeat(81), 'room\n'])('refuses the room %j', (room) => {
    expect(changeFields({ room })).toEqual(['change.room'])
  })

  it.each(['r', 'r'.repeat(80), 'Trip-Plan-09'])('passes the room %j', (room) => {
    expect(changeFields({ room })).toEqual([])
  })

  it.each(['author', 'digest'])('refuses a %s that is not 64 lowercase hex characters', (name) => {
    for (const value of [undefined, null, 'A'.repeat(64), 'a'.repeat(63)]) expect(changeFields({ [name]: value })).toEqual([`change.${name}`])
  })

  it.each([0.5, -1, Number.MAX_SAFE_INTEGER + 1])('refuses the number %j in a field of a change it does not know', (number) => {
    expect(changeFields({ size: number })).toEqual(['change.size'])
  })

  it('lets a field it does not know through', () => {
    expect(changeFields({ size: 89, kind: 'loro' })).toEqual([])
  })

  it.each([undefined, 'b'.repeat(127)])('refuses the sig %j', (sig) => {
    expect(fields(signedChangeProblems(signedChange({ sig })))).toEqual(['sig'])
  })

  it('holds the signer to the rules a block has', () => {
    const problems = (value: unknown) => fields(signedChangeProblems(signedChange({ signer: value })))
    expect(problems(undefined)).toEqual(['signer'])
    expect(problems(signer({ device: 'a' }))).toEqual(['signer.device'])
    expect(problems(signer({ statement: null }))).toEqual(['signer.statement'])
  })
})

describe('a value that refers to itself', () => {
  it('gives publishedBlockProblems one problem naming where it was met, and returns', () => {
    const mood: Json = {}
    mood['again'] = mood
    expect(publishedBlockProblems(block({ mood }))).toEqual(['mood.again refers to itself'])
  })

  it('gives signedBlockProblems one problem for a list that leads back to the body', () => {
    const body = block()
    body['extra'] = [body]
    expect(signedBlockProblems(signedBlock({ block: body }))).toEqual(['block.extra[0] refers to itself'])
  })

  it('gives signedChangeProblems one problem, however many ways lead back', () => {
    const body = change()
    body['first'] = body
    body['second'] = body
    expect(signedChangeProblems(signedChange({ change: body }))).toEqual([expect.stringMatching(/^change\.(first|second) refers to itself$/)])
  })

  it('passes a value that two branches share, which leads back to nothing', () => {
    const shared = { days: [1, 2] }
    const value = { type: 'free', raw: 'a', weight: shared }
    const properties = [
      { name: 'one', values: [value, value] },
      { name: 'two', values: [value] },
    ]
    expect(publishedBlockProblems(block({ properties, one: shared, two: shared, three: [shared, shared] }))).toEqual([])
    expect(signedChangeProblems(signedChange({ change: change({ one: shared, two: shared }) }))).toEqual([])
  })
})
