// The instance's entry: it checks the Node it runs on, reads its configuration, starts, and
// closes when it is told to stop. With `back-up` after it, it copies the databases of the
// instance that runs (`back-up.ts`) and ends.

import path from 'node:path'
import { now } from '@aleph/shared'
import { backUp } from './back-up.js'
import { readConfig, type InstanceConfig } from './config.js'
import { runtimeProblems } from './runtime.js'
import { startInstance } from './server.js'

/** Says why the instance can't start, and ends the process. */
function giveUp(reason: string): never {
  console.error(reason)
  process.exit(1)
}

const problems = runtimeProblems(process.versions)
if (problems.length > 0) giveUp(problems.join('\n'))

async function serve(config: InstanceConfig): Promise<void> {
  const instance = await startInstance({ config, databasePath: path.join(config.dataDir, 'instance.db'), clock: now, log: console.info })
  console.info(`The instance for ${config.settings.domain} is listening at ${instance.origin}`)
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void instance.close())
}

try {
  const config = readConfig(process.env)
  const [order] = process.argv.slice(2)
  if (order === undefined) await serve(config)
  else if (order === 'back-up') console.info(await backUp(config))
  else giveUp(`The instance knows one order, back-up, and was given ${order}.`)
} catch (error) {
  // why: the reason is the operator's to read, printed by `giveUp`, and the process ends with it.
  giveUp(error instanceof Error ? error.message : String(error))
}
