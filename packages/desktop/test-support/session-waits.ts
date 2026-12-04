// The waits the session tests share (live-reload, found-reload, writer-role, phone-captures, graph-places,
// workspace-files, workspace-trash, reload-rebuild): a session runs its watch, its saves and its reloads on the real clock.

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits until `check` holds, looking every `every` ms, and throws once `ms` have passed. */
export async function waitUntil(check: () => boolean, ms = 4000, every = 25): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await sleep(every)
  }
}
