# phone-engine/

Purpose: The Mac's engine as the phone runs it in JavaScriptCore (M6): the bundle's entry, the calls Swift makes of it, and the test that holds its boundary.
Exports: `call` and `REACHABLE` (`calls.ts`); `entry.ts` sets `globalThis.alephEngine`, and `pnpm phone:engine` bundles it.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
