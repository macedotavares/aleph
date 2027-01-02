// The relay alone (docs/plans/shared-node.md, D35): it reads its configuration, opens
// `relay.db` in `ALEPH_DATA_DIR`, listens on `PORT` and `HOST`, prints where, and closes when
// it is told to stop. With `back-up` after it, it asks the relay running on that folder for a
// copy of its database and ends. Its lines go to standard output and its reason for not
// starting to standard error.

import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { now } from '@aleph/shared'
import { readStandalone, type StandaloneConfig } from './config.js'
import { answerBackUps, askForBackUp, attachRelay, openRelayStore, relayAddressOf, type Relay } from './server.js'

const log = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

/** Says why the relay can't start, and ends the process. */
function giveUp(reason: string): never {
  console.error(reason)
  process.exit(1)
}

async function serve(config: StandaloneConfig): Promise<void> {
  const file = path.join(config.dataDir, 'relay.db')
  const store = openRelayStore(file)
  // The relay answers two things over plain HTTP: its health, and a page that reads a node by its link.
  let relay: Relay | null = null
  const server = createServer((request, response) => {
    if (relay?.answers(request, response) === true) return
    response.writeHead(request.url === '/health' ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' }).end()
  })
  await new Promise<void>((done, failed) => {
    server.once('error', failed)
    server.listen(config.port, config.host, done)
  })
  const { port } = server.address() as AddressInfo
  const address = relayAddressOf(config.publicOrigin ?? `http://localhost:${port}`)
  const attached = (relay = attachRelay(server, { store, clock: now, log, config: config.relay, address: () => address }))
  log(`The relay is listening on port ${port} of ${config.host}, and devices reach it at ${address}`)
  const backUps = await answerBackUps(file, store.copyTo, log)
  const stop = async (): Promise<void> => {
    await backUps.close()
    await attached.close()
    server.close()
    store.close()
  }
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void stop())
}

try {
  const config = readStandalone(process.env)
  const [order] = process.argv.slice(2)
  if (order === undefined) await serve(config)
  else if (order === 'back-up') log(`Copied to ${await askForBackUp(config.dataDir)}`)
  else giveUp(`The relay knows one order, back-up, and was given ${order}.`)
} catch (error) {
  // why: the reason is the operator's to read, printed by `giveUp`, and the process ends with it.
  giveUp(error instanceof Error ? error.message : String(error))
}
