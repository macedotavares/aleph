// The open from kept places: the main process reads the kept graph and sends
// it in chunks; the window notes when each lands and what its thread spent.
import { longTasks, mainTest, params, result } from './common.js'
declare const require: (m: string) => any
const { ipcRenderer } = require('electron')

export async function open(_g: unknown, size: string): Promise<void> {
  const arrivals: Array<{ kind: string; c?: number; lagMs: number; atMs: number }> = []
  let sendStart = 0
  const { value: main, long } = await longTasks(async () => {
    const got = new Promise<void>(resolve => {
      ipcRenderer.on('graph-chunk', (_e: unknown, d: any) => {
        const now = Date.now()
        if (d.kind === 'end') { sendStart = d.sendStart; resolve(); return }
        arrivals.push({ kind: d.kind, c: d.c, lagMs: now - d.sentAt, atMs: now })
      })
    })
    const r = await mainTest('open', { size, layout: params['layout'] })
    await got
    return r
  })
  const firstNodes = arrivals.find(a => a.kind === 'nodes')
  const last = arrivals[arrivals.length - 1]
  result({
    test: 'open', main,
    firstNodesMs: firstNodes ? firstNodes.atMs - sendStart : null,
    allMs: last ? last.atMs - sendStart : null,
    chunks: arrivals.length, worstLagMs: Math.max(...arrivals.map(a => a.lagMs)),
    windowLongTasks: long.length, windowLongestMs: long.length ? Math.max(...long) : 0,
  })
}

export async function places(_g: unknown, size: string): Promise<void> {
  result({ test: 'places', ...(await mainTest('places', { size })) })
}
