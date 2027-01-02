// The operator's orders typed on the server, as words after the instance's own file
// (SELF-HOSTING.md, The operator). The instance may run meanwhile: it reads its rules at each
// request. They do what the operator does from Aleph, before there is one.

import { INSTANCE_RULES, KEY_LISTS, operatorOrderProblems, type OperatorAnswer, type OperatorOrder, type RuleName } from '@aleph/shared'
import { applyHere, newOperatorCode } from './services/operator.js'
import type { ServiceResult } from './services/result.js'
import { takedownOrder, type Ground } from './takedown-orders.js'

const ORDERS_USAGE = `The orders you can give:

  claim-code                     Prints a code that makes whoever claims this instance in Aleph its operator.
  rules                          Prints the rules, and how many keys each list holds.
  set <rule> <value>             Sets handles or rooms to listed or open, or a limit to a number:
                                 blocks_per_author, bytes_per_author, rooms_per_person.
  list <list> <key> [<key>…]     Adds keys to a list: handles, rooms or barred.
  unlist <list> <key> [<key>…]   Takes keys off a list.
  free-name <name>               Lets someone else take a handle whose holder has nothing published and no
                                 link that opens a node.
  takedown <address> --reason "…" [--note "…"]
                                 Takes a node down, with every node under it. Its author reads
                                 the reason, and anyone can through the instance's API. Only you
                                 can read the note.
  let-back <address>             Puts a node that was taken down back on its address.
  takedowns                      Lists what is down.
  back-up                        Copies the databases into the folder backup, beside them.

<address> is the address of the node's page.`

/** The rules in words. It says how many keys a list holds and never the keys, so that it can be run where others read. */
const stateLines = ({ rules, lists }: OperatorAnswer): string =>
  [
    ...(Object.keys(INSTANCE_RULES) as RuleName[]).map((rule) => `${rule}: ${rules[rule]}`),
    ...KEY_LISTS.map((list) => `keys listed for ${list}: ${lists[list].length}`),
  ].join('\n')

/** The orders that `words` make, not checked yet. */
function ordersIn([word, first = '', ...rest]: readonly string[]): unknown[] | null {
  if (word === 'rules') return [{ do: 'read' }]
  if (word === 'set') return [{ do: 'set', rule: first, value: INSTANCE_RULES[first as RuleName] === 'count' ? Number(rest[0]) : rest[0] }]
  if (word === 'free-name') return [{ do: 'free-name', name: first }]
  if ((word === 'list' || word === 'unlist') && rest.length > 0) return rest.map((subject) => ({ do: word, list: first, subject }))
  return null
}

/** Does the order in `words`, and answers what to print and whether it was done. Every key of a list is checked before the first is added. */
export function orderHere(words: readonly string[], ground: Ground): { ok: boolean; said: string } {
  const { store, at } = ground
  const takedown = takedownOrder(words, ground)
  if (takedown !== null) return takedown
  if (words[0] === 'claim-code') {
    return { ok: true, said: `Claim this instance in Aleph, Settings › Sharing, with the code ${newOperatorCode(store, at)}. It works once.` }
  }
  const orders = ordersIn(words)
  if (orders === null) return { ok: false, said: ORDERS_USAGE }
  const problems = orders.flatMap(operatorOrderProblems)
  if (problems.length > 0) return { ok: false, said: `${[...new Set(problems)].join('\n')}\n\n${ORDERS_USAGE}` }
  let done: ServiceResult<OperatorAnswer> | undefined
  for (const order of orders as OperatorOrder[]) done = applyHere(store, order, at)
  if (done?.ok === true) return { ok: true, said: stateLines(done.value) }
  return {
    ok: false,
    said:
      done?.error.code === 'conflict'
        ? 'Whoever holds that handle has nodes here that others can open. Nothing was changed.'
        : 'Nobody here ever took that handle.',
  }
}
