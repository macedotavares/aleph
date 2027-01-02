import type { KeptLinkAnswer, LinkAnswer, LinkReadAnswer, PublicKeyHex, SignedProfile } from '@aleph/shared'
import type { ReadingRefusal } from './browser/open-reading.js'
import { signChange } from './change.js'
import { nodeLinkOf } from './node-link.js'
import { makeProfile, signProfile } from './profile.js'
import {
  anaDesktop,
  answerTo,
  beaLaptop,
  blockBy,
  boxFor,
  by,
  caiLaptop,
  GRANTED,
  linkDocuments,
  MAPS,
  NODE,
  packedAs,
  RELAY,
  ROOM,
  roomDocuments,
  SHELF,
  TEXTS,
} from './room-vector-parts.js'
import { sealReading } from './sealed-change.js'
import { bytesOfText, keys, nonceOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// Makes the cases of the copy a page reads through a link that lets people edit (docs/formats/shared-node.md, The
// reading copy), for shared-node-vector-build.ts, which makes the whole file. It is exported from no index.

/** What a relay hands over, for a reader with link number 1 whom the instance answered `kept`: what the check says, and where it passes, the name on the card and the text of each block. */
export interface LinkReadingVector {
  name: string
  says: string
  kept: KeptLinkAnswer
  given: LinkReadAnswer
  expect: 'ok' | ReadingRefusal
  card_name?: string | null
  blocks?: string[]
}

type Device = ReturnType<typeof by>
const MADE_AT = '2026-12-27T14:05:00Z'
const ROWS = ['Book shops', 'The shelf by the door', 'Maps of the harbour']

/** The node with its two rows, as the Aleph of `author` would copy it. */
const rowsBy = (author: PublicKeyHex): object[] => [
  blockBy(author, NODE, ROWS[0] ?? '', [SHELF]),
  blockBy(author, SHELF, ROWS[1] ?? '', [MAPS]),
  blockBy(author, MAPS, ROWS[2] ?? ''),
]
const cardOf = (person: PartyName, name: string, device: Device): SignedProfile =>
  signProfile(makeProfile({ author: keys[person], name, issuedAt: GRANTED }), device.seed, device.proof)

/** A copy sealed by `device` for `person` under the content key `text` stands for, of `epoch`. */
function sealedBy(
  person: PartyName,
  device: Device,
  value: unknown,
  { epoch = 0, text = TEXTS.epoch0, room = ROOM }: { epoch?: number; text?: string; room?: PublicKeyHex } = {},
) {
  const input = { room, author: keys[person], epoch, bytes: packedAs(value) }
  const { signed, sealed } = sealReading(input, bytesOfText(text), device.seed, device.proof, nonceOf('link reading bytes'))
  return { envelope: signed, bytes: Buffer.from(sealed).toString('base64') }
}

export function linkReadingVectors(): LinkReadingVector[] {
  const { open, beaEdits, caiViews, beaRemoved, epoch1 } = roomDocuments()
  const { edits, live, caiJoins, reset } = linkDocuments()
  const log = [open, beaEdits, edits, live, caiJoins]
  const copy = (author: PartyName, card?: SignedProfile) => ({ v: 1, made_at: MADE_AT, blocks: rowsBy(keys[author]), ...(card === undefined ? {} : { card }) })
  const beaCard = cardOf('bea', 'Bea Lima', beaLaptop)
  const bea = copy('bea', beaCard)
  const beas = sealedBy('bea', beaLaptop, bea)
  const made = (
    name: string,
    says: string,
    expect: LinkReadingVector['expect'],
    over: Partial<LinkReadAnswer>,
    answer: LinkAnswer = live,
  ): LinkReadingVector => ({
    name,
    says,
    kept: { open, answer },
    given: { controls: log, removals: [], reading: beas, ...over },
    expect,
  })
  const passes = (name: string, says: string, over: Partial<LinkReadAnswer>, card: string | null): LinkReadingVector => ({
    ...made(name, says, 'ok', over),
    card_name: card,
    blocks: ROWS,
  })
  const underEpoch1 = answerTo(edits, { opens: 'live', link: nodeLinkOf(seeds.bookshops, 1), relay: RELAY, epoch: 1, box: boxFor('live', TEXTS.epoch1) }, 5)
  const notMade = signChange({ room: ROOM, author: keys.bea, bytes: packedAs(bea), epoch: 0, kind: 'update', peer: '1' }, beaLaptop.seed, beaLaptop.proof)
  return [
    passes('reading-by-a-member', 'The copy Bea’s Aleph left, with her card.', {}, 'Bea Lima'),
    passes('reading-by-the-link', 'The copy of someone who came by the link and gave no name.', { reading: sealedBy('cai', caiLaptop, copy('cai')) }, null),
    passes(
      'reading-by-a-viewer-raised',
      'Cai is named to view, and while whoever has the link may edit, they may too.',
      { controls: [open, caiViews, edits, live], reading: sealedBy('cai', caiLaptop, copy('cai')) },
      null,
    ),
    made('reading-of-none', 'The relay holds no copy.', 'none', { reading: null }),
    made('reading-of-no-list', 'An answer whose log is no list.', 'malformed', { controls: {} as never }),
    made('reading-with-another-log', 'A log that begins with no open of the room.', 'wrong-room', { controls: log.slice(1) }),
    made('reading-after-a-reset', 'The log holds an audience after the one the link’s answer is for.', 'wrong-answer', { controls: [...log, reset] }),
    made('reading-before-the-epoch', 'The link’s answer has the key of an epoch the log hasn’t started.', 'wrong-answer', {}, underEpoch1),
    made('reading-by-a-stranger', 'A copy by someone the log doesn’t name.', 'not-member', {
      controls: [open, beaEdits, edits, live],
      reading: sealedBy('cai', caiLaptop, copy('cai')),
    }),
    made('reading-by-someone-removed', 'Bea was removed, and her copy is from before.', 'not-member', { controls: [...log, beaRemoved] }),
    made(
      'reading-of-an-older-epoch',
      'A copy under the key from before the room changed it.',
      'stale-epoch',
      { controls: [...log, epoch1], reading: sealedBy('ana', anaDesktop, copy('ana')) },
      underEpoch1,
    ),
    made('reading-of-another-room', 'A copy made for another room.', 'wrong-room', { reading: sealedBy('bea', beaLaptop, bea, { room: keys.cai }) }),
    made('reading-by-a-removed-device', 'Ana removed the computer that made it.', 'bad-signature', {
      reading: sealedBy('ana', anaDesktop, copy('ana')),
      removals: [removalOf('ana', 'ana-desktop')],
    }),
    made('reading-in-anothers-name', 'Bea’s computer signs a copy as Ana’s.', 'bad-signature', {
      reading: { ...beas, envelope: { ...beas.envelope, change: { ...beas.envelope.change, author: keys.ana } } },
    }),
    made('reading-of-a-record', 'A record’s envelope in the place of a copy’s.', 'malformed', { reading: { ...beas, envelope: notMade } }),
    made('reading-with-other-bytes', 'The bytes of another copy.', 'bad-digest', {
      reading: { ...beas, bytes: sealedBy('bea', beaLaptop, copy('bea')).bytes },
    }),
    made('reading-under-another-key', 'A copy sealed under a key the link’s answer doesn’t hold.', 'wrong-key', {
      reading: sealedBy('bea', beaLaptop, bea, { text: TEXTS.epoch1 }),
    }),
    made('reading-of-another-node', 'The first block isn’t the node.', 'wrong-node', {
      reading: sealedBy('bea', beaLaptop, { ...bea, blocks: bea.blocks.slice(1) }),
    }),
    made('reading-of-anothers-blocks', 'The blocks are by Ana’s key, and Bea’s Aleph made the copy.', 'wrong-node', {
      reading: sealedBy('bea', beaLaptop, { ...bea, blocks: rowsBy(keys.ana) }),
    }),
    made('reading-with-anothers-card', 'Bea’s copy carries Ana’s card.', 'bad-card', {
      reading: sealedBy('bea', beaLaptop, copy('bea', cardOf('ana', 'Ana Lima', anaDesktop))),
    }),
    made('reading-with-a-changed-card', 'The name on the card was changed after it was signed.', 'bad-card', {
      reading: sealedBy('bea', beaLaptop, copy('bea', { ...beaCard, profile: { ...beaCard.profile, name: 'Ana Lima' } })),
    }),
  ]
}
