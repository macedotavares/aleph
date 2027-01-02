// Every channel answers Aleph's own page alone (S1, ../app-page.ts): a call
// from any other page, or from a frame inside the page, is refused before
// its handler runs. Every channel is registered through these two; a test
// (guard.test.ts) holds that nothing calls `ipcMain.handle` or `ipcMain.on`
// past them.

import { ipcMain } from 'electron'
import { checkAppChannelArguments, namesRemoteId } from '@aleph/shared'
import { fromAppPage } from '../app-page.js'
import { AppError } from '../services/context.js'

type InvokeListener = Parameters<typeof ipcMain.handle>[1]
type MessageListener = Parameters<typeof ipcMain.on>[1]

/** The refusal a call from outside Aleph's page gets. */
function refusal(channel: string): Error {
  return new Error(`${channel} answers Aleph's own page alone`)
}

/**
 * The channels that decide for themselves what a call about another person's
 * node may do (`node-calls.ts`), and the report of what a window showed
 * wrongly, which changes nothing. Every other channel refuses a call that
 * names such a node, since each works on the reader's own (docs/plans/network-2-links.md,
 * section 8). The reading channels (`remote-ipc.ts`) take no id of this kind.
 */
const TAKES_REMOTE_IDS: ReadonlySet<string> = new Set(['aleph:invoke', 'aleph:invoke_many', 'aleph:copy-rows-sync', 'aleph:change_miss'])

const namesNode = (channel: string, args: unknown[]): boolean => !TAKES_REMOTE_IDS.has(channel) && namesRemoteId(args)

/**
 * `ipcMain.handle`, for Aleph's page alone. A channel that takes a folder, a
 * path or an address has its arguments checked before its handler runs (S5,
 * `@aleph/shared`'s `ipc-arguments.ts`).
 */
export function handleFromApp(channel: string, listener: InvokeListener): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => {
    if (!fromAppPage(event.senderFrame)) throw refusal(channel)
    const problem = checkAppChannelArguments(channel, args)
    if (problem !== null) throw AppError.invalidInput(problem)
    if (namesNode(channel, args)) throw AppError.invalidInput(`Another person’s node is read-only: ${channel}`)
    const answer: unknown = listener(event, ...args)
    return answer
  })
}

/** `ipcMain.on`, for Aleph's page alone: a refused synchronous call gets `null` back. */
export function onFromApp(channel: string, listener: MessageListener): void {
  ipcMain.on(channel, (event, ...args: unknown[]) => {
    if (!fromAppPage(event.senderFrame)) {
      console.error(`[ipc] ${channel} refused a call from outside Aleph's page`)
      event.returnValue = null
      return
    }
    if (namesNode(channel, args)) {
      console.error(`[ipc] ${channel} refused a call about another person's node`)
      event.returnValue = null
      return
    }
    listener(event, ...args)
  })
}
