# phone-engine/

Purpose: The Mac's engine as the phone runs it in JavaScriptCore (M6): the bundle's entry, the calls Swift makes, the session behind them. The host drains promise jobs after each call; the bundle's `turn()` runs immediates and due timers.
Exports: `call`, `REACHABLE` (`calls.ts`); `PhoneSession` (`session.ts`); `entry.ts` sets `globalThis.alephEngine` (`pnpm phone:engine`); `conformance.ts` calls Loro as the document does (`pnpm phone:host-test`).
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
