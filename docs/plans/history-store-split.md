# history-store split: `applyCommand` as a table of handlers (CH3 lint burn-down, backlog 78)

Goal: the frozen `complexity` (176), `max-lines-per-function` (442 lines), `sonarjs/cognitive-complexity`
(257) and `max-depth` findings of `applyCommand` in `services/history/history-store.ts` fall, with
behaviour, undo-step order and data service calls identical.

## What it does today

`applyCommand(svc, cmd, dir)` is one `switch` over the 49 kinds of `Command` (`types.ts`). Each case
reads `dir` (`undo` or `redo`), makes the data service calls that reverse or repeat the command, and
for redo often stores a fresh receipt back on the command (so the next undo reverses what is on disk).
Four cases also write the DOM (`setBlockDomContent`, `setNoteDomContent`) and three mirror texts
(`mirrorBlockTexts`, with `historyStore.rebaseText`). The caller, `replay`, awaits it once per command.

## Design

- `history/dom-writes.ts` (seam 1): the held-writes list, `setBlockDomContent`, `setNoteDomContent`,
  `cssEscape`, `mirrorBlockTexts`, moved verbatim from `history-store.ts`, with `holdDomWrites` and
  `releaseDomWrites` for the one place that sets the list. This breaks the cycle a sibling module
  would otherwise make with `history-store.ts`.
- `history/apply-command.ts` (seam 2): `type Handlers = { [K in Command['kind']]: (svc, cmd:
  Extract<Command, { kind: K }>, dir, rebase) => Promise<void> }`. A missing or extra kind is a type
  error, which is the exhaustiveness check. `applyCommand` is a plain function that looks the handler
  up and returns its promise, so no await and no microtask hop is added to the typing, Enter or Tab
  undo paths (the old function was async and returned after its own body; the new one returns the
  handler's promise).
- `rebase` (`historyStore.rebaseText`) is passed in, so the module never imports `history-store.ts`.
- A handler with many branches splits into a `undo` and a `redo` function (`addTag`, `removeTag`,
  `updateBlock`, `movePlacement`) so each stays under the complexity, depth and cognitive limits.
- Handler bodies are copied exactly from the switch cases, comments included.

## Verification, per commit

eslint with an empty suppression file on each touched file, `pnpm lint:prune`, `tsc --noEmit` for the
desktop programs and shared, `pnpm check:ratchet`, `check:readmes`, `check:dependencies`, then
`pnpm test:guarded` on the history tests and every test whose source imports `history-store` or
`history/index`. E2E is not run here; a Mac e2e of undo and redo is listed in the report.
