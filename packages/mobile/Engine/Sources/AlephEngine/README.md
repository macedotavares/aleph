# AlephEngine/

Purpose: The phone's engine host: the engine's JavaScript bundle in JavaScriptCore on a thread of its own, with the ports it calls as `__sqlite`, `__fs`, `__host` and `__loro` (Loro, over loro-swift).
Exports: `EngineHost` (`start`, `call`, `close`), `ScriptError`, `EngineError` and `EngineLog`.
Must not import: none.
