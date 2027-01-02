// One instance, from its database to its port: what `index.ts` runs, and what a test talks to.

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { answerBackUps, attachRelay, openRelayStore, relayAddressOf, type RelayStore } from '@aleph/relay'
import type { DeviceRemoval } from '@aleph/shared'
import type { InstanceConfig } from './config.js'
import { openDatabase } from './db/open.js'
import { makeStore, type Store } from './db/store.js'
import { makeRequestHandler } from './http/adapter.js'
import { makePages } from './pages/block-page.js'
import { makeHandlers } from './routers/index.js'
import { makeBlockTree } from './services/block-tree.js'
import { documentIn } from './services/documents.js'
import { currentOf, makeHandles } from './services/handles.js'
import { makeInbox } from './services/inbox.js'
import { makeNodeLinks } from './services/node-links.js'
import { makeOperator, newOperatorCode } from './services/operator.js'
import { makePublishedBlocks } from './services/published-blocks.js'
import { relayRulesOver, settingsOver } from './services/rules.js'
import { makeSigners } from './services/signers.js'
import { makeTakedowns } from './services/takedowns.js'

/** How long a sender has to send the whole of a request. */
const REQUEST_TIMEOUT_MS = 30_000

interface Options {
  config: InstanceConfig
  /** The database file, or `:memory:`. */
  databasePath: string
  /** The time now, in milliseconds. */
  clock: () => number
  log: (line: string) => void
  /** Runs on the store before the instance answers anyone, for a test that sets its rules. */
  prepare?: (store: Store) => void
}

/** Where a server listens, as the address a client on this machine reaches it at. */
function originOf(server: Server): string {
  const { address, family, port } = server.address() as AddressInfo
  return `http://${family === 'IPv6' ? `[${address}]` : address}:${port}`
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((done, failed) => {
    server.once('error', failed)
    server.listen(port, host, () => {
      server.off('error', failed)
      done()
    })
  })
}

/**
 * The relay of shared nodes on the instance's server, when the configuration turns it on: its
 * own `relay.db` beside `instance.db`, its address from the instance's, and the instance's
 * names and removals for its rules. The two databases stay apart, as their roles do.
 */
async function relayOn(server: Server, { config, databasePath, clock, log }: Options, store: Store) {
  if (config.relay === null) return null
  const file = databasePath === ':memory:' ? null : path.join(path.dirname(databasePath), 'relay.db')
  const relayStore: RelayStore = openRelayStore(file ?? ':memory:')
  const address = relayAddressOf(config.publicOrigin)
  const instance = {
    holdsName: (person: string) => currentOf(store, person) !== undefined,
    removalsOf: (person: string) => store.removalsOf(person).map((bytes) => documentIn(bytes) as DeviceRemoval),
  }
  const relay = attachRelay(server, { store: relayStore, clock, log, config: relayRulesOver(store, config.relay), address: () => address, instance })
  const backUps = file === null ? null : await answerBackUps(file, relayStore.copyTo, log)
  return {
    answers: relay.answers,
    async close(): Promise<void> {
      await backUps?.close()
      await relay.close()
      relayStore.close()
    },
  }
}

/** Starts an instance and answers where it listens. `close` ends its connections and closes its database. */
export async function startInstance(options: Options): Promise<{ origin: string; close: () => Promise<void> }> {
  const { config, databasePath, clock, log } = options
  const store = makeStore(openDatabase(databasePath))
  options.prepare?.(store)
  const settings = settingsOver(store, config.settings)
  const signers = makeSigners(store, settings.limits)
  const services = {
    signers,
    names: makeHandles(store, signers, settings),
    blocks: makePublishedBlocks(store, signers, settings),
    tree: makeBlockTree(store, signers),
    takedowns: makeTakedowns(store),
    inbox: makeInbox(store, signers, settings),
    links: makeNodeLinks(store, signers, settings),
    operator: makeOperator(store, signers, settings.domain),
    clock,
  }
  const pages = makePages(services, settings)
  let relay: Awaited<ReturnType<typeof relayOn>> = null
  const answer = makeRequestHandler(makeHandlers(services, { settings, sourceUrl: config.sourceUrl }), pages.answer, {
    requestBytes: settings.limits.request_bytes,
    log,
  })
  const server = createServer((request, response) => {
    // A page that reads a node by its link asks the relay, at the instance's own address.
    if (relay?.answers(request, response) !== true) answer(request, response)
  })
  server.requestTimeout = REQUEST_TIMEOUT_MS
  try {
    relay = await relayOn(server, options, store)
    await listen(server, config.port, config.host)
    if (store.operator() === undefined) {
      log(`Nobody runs this instance yet. Claim it in Aleph, Settings › Sharing, with the code ${newOperatorCode(store, clock())}. It works once.`)
    }
  } catch (error) {
    await relay?.close()
    store.close()
    throw error
  }
  return {
    origin: originOf(server),
    async close(): Promise<void> {
      const closed = new Promise<void>((done) => {
        server.close(() => {
          done()
        })
      })
      await relay?.close()
      server.closeAllConnections()
      await closed
      store.close()
    },
  }
}
