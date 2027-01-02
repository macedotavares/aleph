// Every string of looking after an instance (docs/plans/operator.md), passed through the UX
// copy guide (docs/voice-and-words.md): claiming one in Settings › Sharing, and Settings ›
// Instance. The components draw them. An instance's domain comes from the answer.

import type { Admission, KeyList, OperatorAnswer, PublishFailure } from '@aleph/shared'
import { keyInFours } from './identity-words.js'
import { failureLine, type FailureFacts } from './published-words.js'

export const CLAIM = {
  rowHelp: 'If you run an Aleph instance on a server, claim it here. Its settings then appear under Instance.',
  button: 'Claim an instance…',
  title: 'Claim your instance',
  body: 'The instance prints a code in its log when it starts, as long as nobody has claimed it. Typing that code here makes you its operator, the person who looks after it.',
  address: 'Instance',
  addressHint: 'example.org',
  code: 'Code',
  confirm: 'Claim instance',
  claiming: 'Claiming…',
  codeRule: 'A code is 32 characters, the digits 0 to 9 and the letters a to f. Copy it whole from the log.',
  done: (domain: string): string => `You now look after ${domain}`,
}

interface ListWords {
  title: string
  add: string
  addHelp: string
  empty: string
  note?: string
}

export const INSTANCE = {
  lead: (domain: string): string => `You look after ${domain}. Changes here take effect at once.`,
  none: 'You don’t look after an instance. Claim one in Settings › Sharing.',
  reading: (domain: string): string => `Reading the settings of ${domain}…`,
  tryAgain: 'Try again',
  add: 'Add',
  keyHint: 'Their key…',
  keyRule: 'A key is 64 characters, the digits 0 to 9 and the letters a to f. Ask them to send it with Copy key.',
  alreadyListed: 'That key is on the list.',
  more: 'Show 50 more',
  handlesLabel: 'Who can take a handle',
  handles: { listed: 'People you list', open: 'Anyone' } satisfies Record<Admission, string>,
  handlesHelp: {
    listed: 'The people listed below can take a handle and publish on your instance.',
    open: 'Anyone who knows the address can take a handle and publish on your instance, at your cost.',
  } satisfies Record<Admission, string>,
  roomsLabel: 'Who can share through it',
  rooms: { listed: 'People with a handle', open: 'Anyone' } satisfies Record<Admission, string>,
  roomsHelp: {
    listed: 'People with a handle on your instance can share nodes through it, and so can the people listed below.',
    open: 'Anyone who knows the address can share nodes through your instance, at your cost.',
  } satisfies Record<Admission, string>,
  limits: 'Limits for one person',
  limitsNote: 'A lower limit deletes nothing. It stops whoever is past it from adding more.',
  blocks: 'Public nodes',
  blocksHelp: 'A node someone unpublished still counts.',
  storage: 'Storage for public nodes, in MB',
  storageHelp: 'The text and pages your instance keeps for one person.',
  rooms_per_person: 'Shared nodes',
  roomsPerPersonHelp: 'How many nodes one person can share through your instance.',
  countRule: 'Type a whole number, 1 or more.',
  storageRule: 'Type a number above 0.',
}

/** What each list of keys says. */
export const LISTS: Record<KeyList, ListWords> = {
  handles: {
    title: 'Handles',
    add: 'Add a person',
    addHelp: 'Ask them for their key. Aleph shows it to them, with Copy key, when they try to take a handle here.',
    empty: 'Nobody is listed, so nobody new can take a handle.',
    note: 'Someone you take off the list keeps the handle they have.',
  },
  rooms: {
    title: 'Sharing',
    add: 'Add a person without a handle',
    addHelp: 'They can then share nodes through your instance. Their key is in Settings › Identity on their computer.',
    empty: 'Nobody else is listed.',
  },
  barred: {
    title: 'Blocked',
    add: 'Block a person',
    addHelp: 'They can no longer invite anyone here to a shared node, and the invitations they left are deleted for good.',
    empty: 'Nobody is blocked.',
    note: 'Someone you block keeps their handle and what they published.',
  },
}

/** Who a listed key is: the handle it holds there, else the start of the key. */
export const whoOf = ({ subject, name }: OperatorAnswer['lists'][KeyList][number]): string => (name === undefined ? keyInFours(subject) : `@${name}`)
/** The line under who it is: the key's start beside a handle, and nothing beside a key that stands for itself. */
export const underWho = ({ subject, name }: OperatorAnswer['lists'][KeyList][number], list: KeyList, person: string | null): string | undefined => {
  if (subject === person) return 'Your key'
  if (name !== undefined) return keyInFours(subject)
  return list === 'handles' ? 'No handle yet' : undefined
}
export const removeLabel = (who: string, list: KeyList): string => (list === 'barred' ? `Unblock ${who}` : `Take ${who} off the list`)

const CLOCK = (where: string): string => `This computer’s clock is more than 5 minutes off ${where}’s. Set the clock, then try again.`

/** The refusals that read differently to an operator than to someone who publishes. */
const OWN: Partial<Record<PublishFailure, (where: string) => string>> = {
  'not-operator': (where) => `${where} has another operator now. To take it back, make a new code on its server.`,
  'wrong-code': (where) => `That isn’t the code ${where} waits for. A code works once, and a newer one replaces it, so copy the latest from the log.`,
  'not-found': (where) => `${where} runs an older version of Aleph’s server, which can’t be claimed. Update it, then try again.`,
  expired: CLOCK,
  'ahead-of-clock': CLOCK,
}

/** The line a refused claim or order shows. */
export function operatorFailureLine(result: FailureFacts): string {
  const where = result.domain ?? 'the instance'
  return OWN[result.reason]?.(where) ?? failureLine(result) ?? `${where} refused that.`
}
