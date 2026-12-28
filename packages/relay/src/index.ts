// The relay alone (docs/plans/shared-node.md, D35): it reads its configuration, opens
// `relay.db` in `ALEPH_DATA_DIR`, listens on `PORT` and `HOST`, prints where, and closes when
// it is told to stop. Its lines go to standard output and its reason for not starting to
// standard error.

import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { now } from '@aleph/shared'
import { readStandalone } from './config.js'
import { attachRelay, openRelayStore, relayAddressOf } from './server.js'

const log = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

/** Says why the relay can't start, and ends the process. */
function giveUp(reason: string): never {
  console.error(reason)
  process.exit(1)
}

try {
  const config = readStandalone(process.env)
  const store = openRelayStore(path.join(config.dataDir, 'relay.db'))
  // The relay answers nothing over plain HTTP but its health.
  const server = createServer((request, response) => {
    response.writeHead(request.url === '/health' ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' }).end()
  })
  await new Promise<void>((done, failed) => {
    server.once('error', failed)
    server.listen(config.port, config.host, done)
  })
  const { port } = server.address() as AddressInfo
  const address = relayAddressOf(config.publicOrigin ?? `http://localhost:${port}`)
  const relay = attachRelay(server, { store, clock: now, log, config: config.relay, address: () => address })
  log(`The relay is listening on port ${port} of ${config.host}, and devices reach it at ${address}`)
  const stop = async (): Promise<void> => {
    await relay.close()
    server.close()
    store.close()
  }
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void stop())
} catch (error) {
  // why: the reason is the operator's to read, printed by `giveUp`, and the process ends with it.
  giveUp(error instanceof Error ? error.message : String(error))
}
