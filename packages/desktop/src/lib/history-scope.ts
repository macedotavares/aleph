// The version a node's history has in view (H2, docs/plans/history.md).
//
// While it is set, every call to the main process carries it (`lib/ipc.ts`),
// so what the view reads answers from that version's scratch index and any
// write is refused there: the outline draws a past page through the same
// rows and hooks as a live one, none of them knowing which they read. The
// history view sets it and clears it, and bumps every list each time, so no
// cache carries a past row into the live outline or back.

let scope: string | null = null

export function historyScope(): string | null {
  return scope
}

export function setHistoryScope(next: string | null): void {
  scope = next
}
