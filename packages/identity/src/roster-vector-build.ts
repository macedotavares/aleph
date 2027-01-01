import type { NodeAudienceDoc, PublicKeyHex, Roster } from '@aleph/shared'
import { linkPartOf, nodeLinkOf } from './node-link.js'
import { digestOf } from './shapes.js'
import { makeEpoch, makeMemberGrant, makeMemberLeave, makeMemberRemoval } from './shared-node.js'
import { at, keys, removalOf, seeds } from './vector-parties.js'
import {
  FIRST_TURN,
  TEXTS,
  ROOM,
  GRANTED_AT,
  GRANTED,
  REMOVED,
  JOINED_AT,
  UPDATE,
  BEA_LAPTOP,
  beaLaptop,
  caiLaptop,
  type RosterVector,
  INSTANCE,
  AUDIENCE,
  audienceOf,
  roomDocuments,
  digestOfDoc,
  boxFor,
  answerTo,
  joinBy,
  linkDocuments,
  signedAsItStands,
  grantSignedBy,
  acceptBy,
  member,
  ANA_OWNS,
  rosterWith,
  rosterCase,
  AGAIN_AT,
  beaNamedAgain,
} from './room-vector-parts.js'

// Makes the cases of a room's roster and of its link (docs/formats/shared-node.md, The roster and The
// link), for shared-node-vector-build.ts, which makes the whole file. It is exported from no index.

/** The node's link number `number`: the text after its `#`, and the key pair its secret gives. */
export interface LinkVector {
  name: string
  says: string
  number: number
  part: string
  public: PublicKeyHex
}
/** What a link opens, read from a room's log: the number of the answer that holds, null for none, and the text whose SHA-256 its box holds for the link. */
export interface LinkAnswerVector {
  name: string
  says: string
  controls: object[]
  expect: number | null
  box_text?: string
}
/** The cases of an accept (rule 5 of the roster): when the log says a member took the node. */
function acceptRosterVectors(): RosterVector[] {
  const d = roomDocuments()
  const beaAgain = beaNamedAgain()
  const bea = (accepted: boolean) => member(keys.bea, 'edit', 1, GRANTED_AT, accepted)
  const beaAfter = (accepted: boolean) => member(keys.bea, 'view', 5, AGAIN_AT, accepted)
  return [
    rosterCase('accepted', 'Bea’s laptop accepted her grant: she took the node.', [d.open, d.beaEdits, d.beaAccepts], rosterWith(0, 1, ANA_OWNS, bea(true))),
    rosterCase(
      'accept-before-its-grant',
      'The accept arrives before the grant it names: the answer is the same in every order.',
      [d.open, d.beaAccepts, d.beaEdits],
      rosterWith(0, 1, ANA_OWNS, bea(true)),
    ),
    rosterCase(
      'accepted-then-role-changed',
      'Bea accepted grant 1 and her role changed with grant 5: the accept still counts.',
      [d.open, d.beaEdits, d.beaAccepts, beaAgain],
      rosterWith(0, 5, ANA_OWNS, beaAfter(true)),
    ),
    rosterCase(
      'accept-of-no-grant',
      'Bea’s accept names number 2, which is Cai’s grant: it counts for nothing.',
      [d.open, d.beaEdits, d.caiViews, acceptBy(beaLaptop, { grant: 2 })],
      rosterWith(0, 2, ANA_OWNS, bea(false), member(keys.cai, 'view', 2, GRANTED_AT)),
    ),
    rosterCase(
      'accepted-removed-named-again',
      'Bea accepted grant 1, was removed and is named again: she owes a new accept.',
      [d.open, d.beaEdits, d.beaAccepts, d.beaRemoved, beaAgain],
      rosterWith(0, 5, ANA_OWNS, beaAfter(false)),
    ),
    rosterCase(
      'accepted-again',
      'Named again, Bea accepts grant 5.',
      [d.open, d.beaEdits, d.beaAccepts, d.beaRemoved, beaAgain, acceptBy(beaLaptop, { grant: 5 })],
      rosterWith(0, 5, ANA_OWNS, beaAfter(true)),
    ),
    rosterCase(
      'accepted-left-named-again',
      'Bea accepted grant 1, left and is named again: she owes a new accept.',
      [d.open, d.beaEdits, d.beaAccepts, d.beaLeaves, beaAgain],
      rosterWith(0, 5, ANA_OWNS, beaAfter(false)),
    ),
    rosterCase(
      'accept-removed-device',
      'Bea’s accept is by a laptop she has removed, so it counts for nothing.',
      [d.open, d.beaEdits, d.beaAccepts],
      rosterWith(0, 1, ANA_OWNS, bea(false)),
      [removalOf('bea', BEA_LAPTOP)],
    ),
    rosterCase(
      'accept-signed-for-another',
      'Bea’s laptop accepts for Cai, which fails its check: Cai hasn’t accepted.',
      [d.open, d.caiViews, acceptBy(beaLaptop, { person: keys.cai, grant: 2 })],
      rosterWith(0, 2, ANA_OWNS, member(keys.cai, 'view', 2, GRANTED_AT)),
    ),
  ]
}

/** What the roster says of the audience `doc`, which holds: `people` in place of one whose link a reset ended. */
const standing = (doc: NodeAudienceDoc, lastLink = doc.link?.number ?? 0, audience = doc.audience): Pick<Roster, 'audience' | 'everyone'> => ({
  ...(doc.domain === undefined ? {} : { everyone: { domain: doc.domain } }),
  audience: {
    turn: doc.turn,
    seq: doc.seq,
    audience,
    digest: digestOfDoc(doc),
    keeps: doc.keeps,
    ...(doc.link === undefined || audience === 'people' ? {} : { link: doc.link }),
    last_link: lastLink,
  },
})

/** The cases of who can open the node beside its members (rule 8 of the roster). */
function audienceRosterVectors(): RosterVector[] {
  const d = roomDocuments()
  const bea = member(keys.bea, 'edit', 1, GRANTED_AT)
  const forged = signedAsItStands(beaLaptop.seed, AUDIENCE, { seq: 9, ...FIRST_TURN, audience: 'everyone', domain: INSTANCE })
  const sameTurn = audienceOf({ audience: 'people' }, 1, 5)
  return [
    rosterCase('everyone', 'Ana made the node public.', [d.open, d.beaEdits, d.everyone], { ...rosterWith(0, 6, ANA_OWNS, bea), ...standing(d.everyone) }),
    rosterCase('everyone-then-people', 'Ana made the node public and took its page down, in either order.', [d.open, d.beaEdits, d.peopleAlone, d.everyone], {
      ...rosterWith(0, 7, ANA_OWNS, bea),
      ...standing(d.peopleAlone),
    }),
    rosterCase(
      'tie-audience',
      'Two of Ana’s computers say one thing each at one turn: the narrower audience holds, whatever the numbers.',
      [d.open, d.beaEdits, sameTurn, d.everyone],
      { ...rosterWith(0, 6, ANA_OWNS, bea), ...standing(sameTurn) },
    ),
    rosterCase(
      'forged-audience',
      'Bea’s laptop says everyone can view the node: it counts for nothing.',
      [d.open, d.beaEdits, forged],
      rosterWith(0, 1, ANA_OWNS, bea),
    ),
  ]
}

/** The cases of who comes by the link (rule 9 of the roster). */
function linkRosterVectors(): RosterVector[] {
  const { open } = roomDocuments()
  const { edits, views, reset, resetAlone, closed, caiJoins } = linkDocuments()
  const ana = ANA_OWNS
  const cai: Roster['members'][number] = { ...member(keys.cai, 'edit', 3, JOINED_AT, true), by_link: true }
  const beaViews = makeMemberGrant(seeds.bookshops, { person: keys.bea, role: 'view', seq: 1, at: GRANTED })
  const caiNamed = makeMemberGrant(seeds.bookshops, { person: keys.cai, role: 'view', seq: 6, at: at(AGAIN_AT), changes: 3 })
  const late = audienceOf({ audience: 'link-edit', link: nodeLinkOf(seeds.bookshops, 1) }, 3, 7)
  return [
    rosterCase('joined', 'Cai joins by the link, and can edit at the number of the audience it opened under.', [open, edits, caiJoins], {
      ...rosterWith(0, 3, ana, cai),
      ...standing(edits),
    }),
    rosterCase('joined-first', 'The join arrives before the audience that lets it in: the answer is the same.', [open, caiJoins, edits], {
      ...rosterWith(0, 3, ana, cai),
      ...standing(edits),
    }),
    rosterCase('joined-to-view', 'The link only views, so a join by it counts for nothing.', [open, views, caiJoins], {
      ...rosterWith(0, 3, ana),
      ...standing(views),
    }),
    rosterCase(
      'joined-by-another-link',
      'Cai joins with link 2’s key while link 1 opens the node: it counts for nothing.',
      [open, edits, joinBy(caiLaptop, 1, 2)],
      {
        ...rosterWith(0, 3, ana),
        ...standing(edits),
      },
    ),
    rosterCase('closed', 'Ana closes the link and keeps nobody: Cai is out.', [open, edits, caiJoins, closed], {
      ...rosterWith(0, 5, ana),
      ...standing(closed, 1),
    }),
    rosterCase('reset-kept', 'Ana resets the link and keeps Cai, whose number stays.', [open, edits, caiJoins, reset], {
      ...rosterWith(0, 5, ana, cai),
      ...standing(reset),
    }),
    rosterCase('reset-not-kept', 'Ana resets the link and doesn’t keep Cai.', [open, edits, caiJoins, resetAlone], {
      ...rosterWith(0, 5, ana),
      ...standing(resetAlone),
    }),
    rosterCase(
      'old-link-again',
      'A later audience opens the node by link 1, which a reset had ended: it counts as its people alone, with the people it keeps.',
      [open, edits, reset, late],
      {
        ...rosterWith(0, 7, ana),
        ...standing(late, 2, 'people'),
      },
    ),
    rosterCase(
      'joined-then-removed',
      'Cai joined and was removed.',
      [open, edits, caiJoins, makeMemberRemoval(seeds.bookshops, { person: keys.cai, seq: 4, at: REMOVED })],
      {
        ...rosterWith(0, 4, ana),
        ...standing(edits),
      },
    ),
    rosterCase(
      'joined-then-left',
      'Cai joined and left, naming the number of the audience.',
      [open, edits, caiJoins, makeMemberLeave({ room: ROOM, grant: 3, at: at(AGAIN_AT) }, caiLaptop.seed, caiLaptop.proof)],
      { ...rosterWith(0, 3, ana), ...standing(edits) },
    ),
    rosterCase(
      'joined-then-named',
      'Cai joined, was named with view by a grant that changes the join, and the link closed: Cai needs no accept.',
      [open, edits, caiJoins, closed, caiNamed],
      {
        ...rosterWith(0, 6, ana, member(keys.cai, 'view', 6, AGAIN_AT, true)),
        ...standing(closed, 1),
      },
    ),
    rosterCase('raised', 'Bea was named with view, and whoever has the link may edit: so may she, at her own number.', [open, beaViews, edits], {
      ...rosterWith(0, 3, ana, { ...member(keys.bea, 'edit', 1, GRANTED_AT), raised: true }),
      ...standing(edits),
    }),
  ]
}

/** The node's first two links. */
export const linkVectors = (): LinkVector[] =>
  [1, 2].map((number) => ({
    name: `link-${number}`,
    says: number === 1 ? 'The node’s first link.' : 'The link a reset gives.',
    number,
    part: linkPartOf(seeds.bookshops, number),
    public: nodeLinkOf(seeds.bookshops, number).public,
  }))

export function linkAnswerVectors(): LinkAnswerVector[] {
  const { open } = roomDocuments()
  const { edits, views, live, release, closed } = linkDocuments()
  const epoch1 = makeEpoch(seeds.bookshops, { epoch: 1, seq: 5, at: REMOVED })
  const case_ = (name: string, says: string, controls: object[], expect: number | null, boxText?: string): LinkAnswerVector => ({
    name,
    says,
    controls,
    expect,
    ...(boxText === undefined ? {} : { box_text: boxText }),
  })
  return [
    case_('opens-live', 'The link opens the live node.', [open, edits, live], 4, TEXTS.epoch0),
    case_('opens-release', 'The link opens release 1.', [open, views, release], 4, TEXTS.epoch1),
    case_('opens-nothing', 'A later answer closes the link.', [open, edits, live, answerTo(edits, { opens: 'nothing' }, 5)], 5),
    case_('answer-of-an-old-epoch', 'The room’s key changed since, so the answer holds no more.', [open, edits, live, epoch1], null),
    case_('answer-of-an-old-audience', 'The link closed since, so the answer holds no more.', [open, edits, live, closed], null),
    case_(
      'answer-of-the-other-kind',
      'An answer that opens a release, where whoever has the link may edit.',
      [
        open,
        edits,
        answerTo(
          edits,
          { opens: 'release', link: nodeLinkOf(seeds.bookshops, 1), release: 1, digest: digestOf(UPDATE), box: boxFor('release', TEXTS.epoch1) },
          4,
        ),
      ],
      null,
    ),
  ]
}

export function rosterVectors(): RosterVector[] {
  const d = roomDocuments()
  const node = seeds.bookshops
  const roster = rosterWith
  const ana = ANA_OWNS
  const vector = rosterCase
  const beaAgain = beaNamedAgain()
  const beaViewsAtOne = makeMemberGrant(node, { person: keys.bea, role: 'view', seq: 1, at: GRANTED })
  const beaEditsAtThree = makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 3, at: REMOVED })
  // Two changes of Bea's role signed in the second of her first grant.
  const beaViewsSix = makeMemberGrant(node, { person: keys.bea, role: 'view', seq: 6, at: GRANTED })
  const beaEditsSeven = makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 7, at: GRANTED })
  const bea = (role: 'edit' | 'view', seq: number, since: string) => member(keys.bea, role, seq, since)
  return [
    vector('open-only', 'A room with its open alone: Ana, who can edit.', [d.open], roster(0, 0, ana)),
    vector(
      'grants',
      'Bea can edit and Cai can view.',
      [d.open, d.beaEdits, d.caiViews],
      roster(0, 2, ana, bea('edit', 1, GRANTED_AT), member(keys.cai, 'view', 2, GRANTED_AT)),
    ),
    vector('removed', 'Bea is removed and a new epoch starts.', [d.open, d.beaEdits, d.beaRemoved, d.epoch1], roster(1, 4, ana)),
    vector(
      'removal-before-grant',
      'The removal arrives before the grant it takes back: the higher number holds.',
      [d.open, d.beaRemoved, d.beaEdits],
      roster(0, 3, ana),
    ),
    vector(
      'granted-again',
      'Bea is removed and named again, with view. A device that follows the room meets the removal first, and reads this roster once the relay says caught-up.',
      [d.open, d.beaEdits, d.beaRemoved, beaAgain],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector('tie-removal', 'A grant and a removal with one number: the removal holds.', [d.open, beaEditsAtThree, d.beaRemoved], roster(0, 3, ana)),
    vector(
      'tie-roles',
      'An edit and a view grant with one number, as two of the owner’s computers sign before either hears the other: view holds.',
      [d.open, d.beaEdits, beaViewsAtOne],
      roster(0, 1, ana, bea('view', 1, GRANTED_AT)),
    ),
    vector(
      'one-second',
      'Three statements about Bea signed in one second, arriving out of order: number 7 holds, and she can edit.',
      [d.open, beaEditsSeven, d.beaEdits, beaViewsSix],
      roster(0, 7, ana, bea('edit', 7, GRANTED_AT)),
    ),
    vector(
      'number-over-time',
      'Bea’s removal is number 3 and carries a later time than her view grant, which is number 5: the grant holds, because no time is compared.',
      [d.open, beaAgain, d.beaEdits, makeMemberRemoval(node, { person: keys.bea, seq: 3, at: at('2026-12-26T09:00:00Z') })],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector('left', 'Bea leaves after her grant, and her leave names it.', [d.open, d.beaEdits, d.beaLeaves], roster(0, 1, ana)),
    vector(
      'left-then-granted',
      'Bea leaves and is named again with a higher number: she is a member.',
      [d.open, d.beaEdits, d.beaLeaves, beaAgain],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector(
      'leave-of-an-earlier-grant',
      'Bea’s leave gives up grant 1 and arrives after grant 5 named her again: she is a member under 5.',
      [d.open, d.beaEdits, beaAgain, d.beaLeaves],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector(
      'leave-removed-device',
      'Bea’s leave is by a laptop she has removed, so it counts for nothing.',
      [d.open, d.beaEdits, d.beaLeaves],
      roster(0, 1, ana, bea('edit', 1, GRANTED_AT)),
      [removalOf('bea', BEA_LAPTOP)],
    ),
    vector('forged-grant', 'A grant signed by Ana’s desktop counts for nothing.', [d.open, grantSignedBy(seeds['ana-desktop'], {})], roster(0, 0, ana)),
    vector(
      'unnumbered-grant',
      'A grant with no number, signed by the node’s key, counts for nothing.',
      [d.open, grantSignedBy(seeds.bookshops, { seq: undefined })],
      roster(0, 0, ana),
    ),
    vector('no-open', 'A log whose first document is a grant opens no room.', [d.beaEdits, d.open], null),
    ...acceptRosterVectors(),
    ...audienceRosterVectors(),
    ...linkRosterVectors(),
  ]
}
