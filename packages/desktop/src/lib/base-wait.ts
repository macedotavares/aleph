// The opening card's skip of the wait for the workspace's base (backlog #1378, `electron/main/base-wait.ts`).

/** The workspace opens now, without the base: it joins the base once it arrives. */
export function skipBaseWait(): Promise<void> {
  return window.aleph.skipBaseWait()
}
