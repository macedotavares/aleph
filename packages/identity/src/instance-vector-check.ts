import {
  HANDLE_PURPOSE,
  INBOX_DELETE_PURPOSE,
  INBOX_READ_PURPOSE,
  NODE_RELEASE_PURPOSE,
  OPERATOR_CLAIM_PURPOSE,
  OPERATOR_ORDER_PURPOSE,
  RELEASE_PURPOSE,
  UNPUBLISH_PURPOSE,
  type DeviceRemoval,
  type DocumentCheck,
  type DocumentRefusal,
  type InboxRequestCheck,
  type InboxRequestRefusal,
} from '@aleph/shared'
import { checkInboxDelete, checkInboxRead } from './inbox-requests.js'
import { checkOperatorClaim, checkOperatorOrder } from './operator.js'
import { checkSignedHandleClaim, checkSignedHandleRelease, checkSignedNodeRelease, checkSignedTombstone } from './instance-documents.js'
import { isRecord, signingBytes } from './shapes.js'
import { differs, groupProblems, headProblems, signedProblem, type SignedVector, type VectorParty } from './vector-check.js'

// The vectors of the instance's four signed documents and of the two requests about an inbox
// (packages/shared/fixtures/instance-vectors.json): their shape, and the runner that holds an
// implementation to them, built on `vector-check.ts`'s. Every name and text is invented.

/** One case of an instance's document. One that passes also holds the exact bytes its signature covers. */
export type InstanceVector = SignedVector<DocumentRefusal> & { signing_hex?: string }

/** One case of a request about an inbox. In one that passes, `author` is whose inbox it is and `signer` the person whose device signed. */
export type InboxRequestVector = SignedVector<InboxRequestRefusal> & { signing_hex?: string }

/** The whole file (the N3 plan's section 4.13, and the requests of docs/formats/instance-api.md, The two requests). */
export interface InstanceVectors {
  v: 1
  parties: Record<string, VectorParty>
  tombstones: InstanceVector[]
  node_releases: InstanceVector[]
  claims: InstanceVector[]
  releases: InstanceVector[]
  inbox_reads: InboxRequestVector[]
  inbox_deletes: InboxRequestVector[]
  operator_claims: InboxRequestVector[]
  operator_orders: InboxRequestVector[]
}

interface Known {
  removals: readonly DeviceRemoval[]
}

/** A group of the file: the member that holds a case's body, the purpose its signature was made for, and its check. */
interface Kind {
  member: string
  purpose: string
  check: (value: unknown, known: Known) => DocumentCheck | { ok: false; reason: InboxRequestRefusal }
}

/** A request's check, answered as a document's is: the inbox's person where a document names its author. */
const asDocument =
  (check: (value: unknown, known: Known) => InboxRequestCheck): Kind['check'] =>
  (value, known) => {
    const answer = check(value, known)
    return answer.ok ? { ok: true, author: answer.person, signer: answer.signer, device: answer.device, fingerprint: answer.fingerprint } : answer
  }

const TOMBSTONES: Kind = { member: 'tombstone', purpose: UNPUBLISH_PURPOSE, check: checkSignedTombstone }
const NODE_RELEASES: Kind = { member: 'record', purpose: NODE_RELEASE_PURPOSE, check: checkSignedNodeRelease }
const CLAIMS: Kind = { member: 'claim', purpose: HANDLE_PURPOSE, check: checkSignedHandleClaim }
const RELEASES: Kind = { member: 'release', purpose: RELEASE_PURPOSE, check: checkSignedHandleRelease }
const INBOX_READS: Kind = { member: 'read', purpose: INBOX_READ_PURPOSE, check: asDocument(checkInboxRead) }
const INBOX_DELETES: Kind = { member: 'delete', purpose: INBOX_DELETE_PURPOSE, check: asDocument(checkInboxDelete) }

const OPERATOR_CLAIMS: Kind = { member: 'operator_claim', purpose: OPERATOR_CLAIM_PURPOSE, check: asDocument(checkOperatorClaim) }
const OPERATOR_ORDERS: Kind = { member: 'operator_order', purpose: OPERATOR_ORDER_PURPOSE, check: asDocument(checkOperatorOrder) }

/** One case: N2's check of a signed case, then, when it passes, the bytes its signature covers. */
function caseProblem(vector: Record<string, unknown>, { member, purpose, check }: Kind): string | null {
  // The body the check passed, which a case held as text has only once it is parsed.
  let body: unknown
  const wrong = signedProblem(vector, member, (value, known) => {
    const answer = check(value, known)
    if (answer.ok) body = (value as Record<string, unknown>)[member]
    return answer
  })
  if (wrong !== null || vector.expect !== 'ok') return wrong
  return differs('signing_hex', vector.signing_hex, Buffer.from(signingBytes(purpose, body)).toString('hex'))
}

/**
 * What is wrong between `vectors` and this code, one sentence for each case that fails and an
 * empty list when all hold. It checks each party's key, each case's verdict and, for a case that
 * passes, what the check answers about it and the bytes its signature covers. It reads no file,
 * and throws on no value of JSON's.
 */
export function instanceVectorProblems(vectors: unknown): string[] {
  if (!isRecord(vectors)) return ['the vectors are not an object']
  const {
    v,
    parties,
    tombstones,
    node_releases: nodeReleases,
    claims,
    releases,
    inbox_reads: reads,
    inbox_deletes: deletes,
    operator_claims: taken,
    operator_orders: orders,
  } = vectors
  return [
    ...headProblems(v, parties),
    ...groupProblems('tombstones', tombstones, (vector) => caseProblem(vector, TOMBSTONES)),
    ...groupProblems('node_releases', nodeReleases, (vector) => caseProblem(vector, NODE_RELEASES)),
    ...groupProblems('claims', claims, (vector) => caseProblem(vector, CLAIMS)),
    ...groupProblems('releases', releases, (vector) => caseProblem(vector, RELEASES)),
    ...groupProblems('inbox_reads', reads, (vector) => caseProblem(vector, INBOX_READS)),
    ...groupProblems('inbox_deletes', deletes, (vector) => caseProblem(vector, INBOX_DELETES)),
    ...groupProblems('operator_claims', taken, (vector) => caseProblem(vector, OPERATOR_CLAIMS)),
    ...groupProblems('operator_orders', orders, (vector) => caseProblem(vector, OPERATOR_ORDERS)),
  ]
}
