# ports/

Purpose: What the phone gives the engine in place of better-sqlite3, loro-crdt and Node's built-ins, over the host's `__sqlite`, `__fs` and `__host`, which `host-interface.ts` declares once for the Swift host and the reference host.
Exports: the host's interface (`host-interface.ts`), better-sqlite3's `Database` (`sqlite.ts`), one `node-<name>.ts` for each built-in the engine reaches, and the globals JavaScriptCore lacks (`globals.ts`).
Must not import: `packages/desktop/electron/main/db`, `packages/desktop/electron/main/document`, `packages/desktop/electron/main/services`.
