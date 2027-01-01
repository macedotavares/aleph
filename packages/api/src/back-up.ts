// The operator's `back-up` order (SELF-HOSTING.md, Backing it up): a sound copy of each of the
// instance's databases, made while the instance runs. This process copies `instance.db`, which
// SQLite lets it read, and asks the running relay for `relay.db`, which the relay holds alone.

import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { askForBackUp, copyDatabase, copyOf } from '@aleph/relay'
import type { InstanceConfig } from './config.js'

/** Copies the databases, each over its copy before, and answers what to print. Throws when one couldn't be copied, so the command fails. */
export async function backUp({ dataDir, relay }: Pick<InstanceConfig, 'dataDir' | 'relay'>): Promise<string> {
  const file = path.join(dataDir, 'instance.db')
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    await copyDatabase(db, copyOf(file))
  } finally {
    db.close()
  }
  const copies = [copyOf(file)]
  if (relay !== null) copies.push(await askForBackUp(dataDir))
  return copies.map((copy) => `Copied to ${copy}`).join('\n')
}
