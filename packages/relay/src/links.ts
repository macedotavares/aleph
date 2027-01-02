// The relay's rules for a node opened by a link (docs/plans/network-2-links.md, The link's keys and documents): which
// audience may follow the one that holds, who comes in by the link, and which answer the log takes. Each answers a
// refusal's code and sentence, or null. Who is a member stays the roster's to say, so a join is judged by what the
// roster makes of it.

import { answerFits, joinHasLink, joinIsValid, rosterOf, type PassedChecks } from '@aleph/identity'
import type { LinkAnswer, LinkJoin, NodeAudienceDoc, RelayErrorCode, RelayLimits, RoomControl, Roster } from '@aleph/shared'

export type LinkRefusal = readonly [code: RelayErrorCode, message: string]

/** What the rules read of a room: its roster, its log's documents, and the limits. */
export interface LinkRoom {
  roster: Roster | null
  docs: () => readonly RoomControl[]
  limits: RelayLimits
  /** The signatures of the log that passed before. */
  passed: PassedChecks
}

export const isJoin = (doc: unknown): doc is LinkJoin => typeof doc === 'object' && doc !== null && 'join' in doc

const isMember = (roster: Roster | null, person: string): boolean => roster?.members.some((member) => member.person === person) === true

/** The joins ever put in one opening, those that ended among them, so that coming and going can't fill a room. */
const joinsIn = (docs: readonly RoomControl[], turn: number): number => docs.filter((doc) => isJoin(doc) && doc.join.turn === turn).length

/**
 * An audience follows the one that holds, so of two of the owner's computers that decide at the same moment the first
 * holds, and one that was behind undoes nothing. `heard` is how many joins the computer that signed it knew of: the
 * people of any it hadn't heard of would go unseen.
 */
export function audienceRefusal({ roster, docs }: LinkRoom, doc: NodeAudienceDoc, heard: number | undefined): LinkRefusal | null {
  if (doc.after !== (roster?.audience?.turn ?? 0)) return ['stale-turn', 'Another audience holds here than the one this follows.']
  if (heard !== undefined && docs().filter(isJoin).length > heard) return ['more-joined', 'Someone joined by the link since this was signed.']
  return null
}

/** Someone joins with the link that lets whoever has it edit now, who is no member and whom this opening hasn't lost already. */
export function joinRefusal({ roster, docs, limits, passed }: LinkRoom, doc: LinkJoin): LinkRefusal | null {
  const { person, turn } = doc.join
  const audience = roster?.audience
  if (isMember(roster, person)) return ['already-member', 'The person is a member already.']
  if (audience?.audience !== 'link-edit' || audience.link === undefined) return ['not-allowed', 'No link opens this node for editing now.']
  if (audience.turn !== turn) return ['stale-turn', 'The link was opened anew since this was signed.']
  if (!joinHasLink(doc, audience.link.public)) return ['bad-document', 'The link’s signature fails.']
  const log = docs()
  if (joinsIn(log, turn) >= limits.joined) return ['too-many-joined', `At most ${limits.joined} people join by one link here.`]
  const after = rosterOf(doc.join.room, [...log, doc], { removals: [] }, passed)
  return isMember(after, person) ? null : ['not-allowed', 'The person’s place by this link has ended.']
}

/** An answer is for the audience that holds, by its link and under the room's own key. */
export const answerRefusal = ({ roster }: LinkRoom, doc: LinkAnswer): LinkRefusal | null =>
  roster !== null && answerFits(doc, roster) ? null : ['stale-turn', 'The answer is for another audience, link or key than the room’s.']

/**
 * Whether a room takes back a link's document its log lacks, after the relay was put back to an older copy. An audience
 * comes back whatever its turn, since the roster orders them by it. A join comes back while an audience here makes it valid,
 * also when its person has gone since: a grant may name it.
 */
export function takesLinkBack({ roster, docs, limits }: LinkRoom, doc: NodeAudienceDoc | LinkAnswer | LinkJoin): boolean {
  if (isJoin(doc)) return joinIsValid(docs(), doc) && joinsIn(docs(), doc.join.turn) < limits.joined
  return doc.purpose === 'node-audience' || (roster !== null && answerFits(doc, roster))
}
