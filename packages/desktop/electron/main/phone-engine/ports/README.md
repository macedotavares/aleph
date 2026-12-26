# ports/

Purpose: What the phone gives the engine for better-sqlite3, loro-crdt and Node's built-ins, over the host's `__sqlite`, `__fs`, `__host` and `__loro`, declared once in `host-interface.ts`.
Exports: the host's interface (`host-interface.ts`), `Database` (`sqlite.ts`), `LoroDoc` and its containers (`loro.ts`), a `node-<name>.ts` per built-in reached, the globals JavaScriptCore lacks (`globals.ts`).
Must not import: `packages/desktop/electron/main/db`, `packages/desktop/electron/main/document`, `packages/desktop/electron/main/services`.
