// The instance's entry: it checks the Node it runs on, reads its configuration, starts, and
// closes when it is told to stop. With words after it, it does that order of
// the operator's (`operator-orders.ts`, and `back-up.ts` for a copy of the databases) and ends.

import path from 'node:path'
import { now } from '@aleph/shared'
import { backUp } from './back-up.js'
import { movedProblems, readConfig, type InstanceConfig } from './config.js'
import { openDatabase } from './db/open.js'
import { makeStore } from './db/store.js'
import { orderHere } from './operator-orders.js'
import { runtimeProblems } from './runtime.js'
import { startInstance } from './server.js'

/** Says why the instance can't start, and ends the process. */
function giveUp(reason: string): never {
  console.error(reason)
  process.exit(1)
}

async function serve(config: InstanceConfig, databasePath: string): Promise<void> {
  const instance = await startInstance({ config, databasePath, clock: now, log: console.info })
  console.info(`The instance for ${config.settings.domain} is listening at ${instance.origin}`)
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void instance.close())
}

/** Does one order typed on the server, and ends the process with 1 when it is refused. */
function order(words: readonly string[], config: InstanceConfig, databasePath: string): void {
  const store = makeStore(openDatabase(databasePath))
  const done = orderHere(words, { store, domain: config.settings.domain, at: now() })
  store.close()
  if (!done.ok) giveUp(done.said)
  console.info(done.said)
}

const problems = runtimeProblems(process.versions)
if (problems.length > 0) giveUp(problems.join('\n'))

try {
  const config = readConfig(process.env)
  const databasePath = path.join(config.dataDir, 'instance.db')
  const words = process.argv.slice(2)
  if (words[0] === 'back-up') console.info(await backUp(config))
  else if (words.length > 0) order(words, config, databasePath)
  else {
    const moved = movedProblems(process.env)
    if (moved.length > 0) giveUp(`The instance can't start:\n${moved.join('\n')}`)
    await serve(config, databasePath)
  }
} catch (error) {
  // why: the reason is the operator's to read, printed by `giveUp`, and the process ends with it.
  giveUp(error instanceof Error ? error.message : String(error))
}
