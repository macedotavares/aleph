import { gzipSync } from 'node:zlib'
import type { LinkReleaseRefusal, RoomOpen } from '@aleph/shared'
import { sealWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import type { ReleaseAnswer } from './link-release.js'
import { nodeLinkOf } from './node-link.js'
import { answerTo, boxFor, linkDocuments, roomDocuments, TEXTS } from './room-vector-parts.js'
import { digestOf } from './shapes.js'
import { publishedBlock } from './signed-block.js'
import { at, bytesOfText, keys, nonceOf, seeds } from './vector-parties.js'

// Makes the cases of the release a link opens (docs/formats/shared-node.md, The release a link opens), for
// shared-node-vector-build.ts, which makes the whole file. It is exported from no index.

/** A release as an instance serves it, for a reader with link number 1: what the check says, and the text of each block where it passes. */
export interface LinkReleaseVector {
  name: string
  says: string
  open: RoomOpen
  answer: ReleaseAnswer
  sealed: string
  expect: 'ok' | LinkReleaseRefusal
  blocks?: string[]
}

const RELEASED = at('2026-12-27T10:00:00Z')
/** What a reader says of a release whose blocks aren't the node's. */
const STRANGE = 'wrong-node'
const SHELF = '019b4f2a-7c00-7000-8000-0000000000a1'
const MAPS = '019b4f2a-7c00-7000-8000-0000000000a2'

/** A block of Ana's as a public release would sign it, without its signature. */
const block = (id: string, content: string, children: string[] = [], author = keys.ana) =>
  publishedBlock({ id, author, content, children, createdAt: RELEASED, updatedAt: RELEASED, publishedAt: RELEASED })

/**
 * `release` compressed and sealed, the same bytes at every run: nothing is squeezed (level 0), and the tenth byte, which
 * names the system that compressed it, is 255 for none.
 */
function sealedAs(release: unknown): Uint8Array {
  const packed = gzipSync(typeof release === 'string' ? release : canonicalJson(release), { level: 0 })
  packed[9] = 255
  return sealWith(bytesOfText(TEXTS.epoch1), nonceOf('link release bytes'), packed)
}

export function linkReleaseVectors(): LinkReleaseVector[] {
  const { open } = roomDocuments()
  const { views } = linkDocuments()
  const root = block(open.node, 'Book shops', [SHELF])
  const shelf = block(SHELF, 'The shelf by the door', [MAPS])
  const maps = block(MAPS, 'Maps of the harbour')
  const of = (number: number, blocks: unknown[]) => ({ v: 1, number, released_at: '2026-12-27T10:00:00Z', blocks })
  const whole = of(1, [root, shelf, maps])
  const answerFor = (sealed: Uint8Array, number = 1): ReleaseAnswer =>
    answerTo(
      views,
      { opens: 'release', link: nodeLinkOf(seeds.bookshops, 1), release: number, digest: digestOf(sealed), box: boxFor('release', TEXTS.epoch1) },
      4,
    ) as ReleaseAnswer
  const case_ = (name: string, says: string, expect: LinkReleaseVector['expect'], sealed: Uint8Array, answer = answerFor(sealed)): LinkReleaseVector => ({
    name,
    says,
    open,
    answer,
    sealed: Buffer.from(sealed).toString('base64'),
    expect,
    ...(expect === 'ok' ? { blocks: [root, shelf, maps].map(({ content }) => content) } : {}),
  })
  const sealed = sealedAs(whole)
  const older = sealedAs(of(1, [root, shelf, block(MAPS, 'Maps of the old harbour')]))
  return [
    case_('release-opens', 'The node with its two rows.', 'ok', sealed),
    case_(
      'release-with-an-older-block',
      'The same release with a block of an older one: its bytes are not those the answer names.',
      'wrong-digest',
      older,
      answerFor(sealed),
    ),
    case_('release-under-a-live-key', 'The answer’s box is sealed as a live key’s is.', 'wrong-key', sealed, {
      ...answerFor(sealed),
      box: boxFor('live', TEXTS.epoch1),
    }),
    case_('release-of-another-key', 'The box holds the key of another release.', 'wrong-key', sealed, {
      ...answerFor(sealed),
      box: boxFor('release', TEXTS.epoch0),
    }),
    case_('release-of-no-json', 'The bytes hold text that is no JSON.', 'malformed', sealedAs('Book shops')),
    case_('release-of-no-blocks', 'A release with no block.', 'malformed', sealedAs(of(1, []))),
    case_('release-of-another-number', 'Release 1, under an answer that names number 2.', 'wrong-number', sealed, answerFor(sealed, 2)),
    case_('release-of-another-node', 'The first block isn’t the node the room’s open names.', STRANGE, sealedAs(of(1, [shelf, maps]))),
    case_(
      'release-with-a-loose-block',
      'A block that no row of the node leads to.',
      STRANGE,
      sealedAs(of(1, [root, block(SHELF, 'The shelf by the door'), maps])),
    ),
    case_('release-with-a-block-missing', 'The shelf names a row the release doesn’t hold.', STRANGE, sealedAs(of(1, [root, shelf]))),
    case_('release-with-a-block-twice', 'One block is there twice.', STRANGE, sealedAs(of(1, [root, shelf, maps, maps]))),
    case_(
      'release-with-someone-elses-block',
      'A block whose author isn’t the node’s owner.',
      STRANGE,
      sealedAs(of(1, [root, shelf, block(MAPS, 'Maps of the harbour', [], keys.bea)])),
    ),
  ]
}
