# org-sync/

Purpose: Keeping the org files and the index in step: loading a folder into the index, writing the files from it and what its triggers watch, the phone's snapshot and a page's relations in it, reload plans and a load's repairs.
Exports: `loadWorkspace`, `OrgWriter`, `buildSnapshot`, `LOAD_VERSION`, `renderFiles`, `convertSoleLinkWrappers`, `returningRows` (the rows a returning file brings back).
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
