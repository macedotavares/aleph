// Calls sent and not yet answered: the window's check of what it shows
// (`lib/shown-check.ts`) reads only once none are.
let inFlight = 0

/** How many calls are waiting for their answers. */
export function callsInFlight(): number {
  return inFlight
}

/** Who waits for every call's answer (`callsLanded`). */
const untilAnswered: Array<() => void> = []

/** A call to the main process, counted until its answer (`lib/ipc.ts`). */
export function answered<T>(call: Promise<T>): Promise<T> {
  inFlight++
  return call.finally(() => {
    inFlight--
    if (inFlight > 0) return
    for (const go of untilAnswered.splice(0)) go()
  })
}

/** What an answer sets off in this turn, done. A message's turn: a hidden window holds its timers back up to a second. */
function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
}

/** Ends once every call is answered, the calls an answer sets off among them (`lib/hand-over.ts`). */
export async function callsLanded(): Promise<void> {
  await nextTurn()
  while (inFlight > 0) {
    await new Promise<void>((resolve) => {
      untilAnswered.push(resolve)
    })
    await nextTurn()
  }
}
