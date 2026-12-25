# services/

Purpose: The server's business logic, called by the routers.
Exports: `blocksService`, `makeSigners`, `makeHandles`, `makePublishedBlocks`, `makeBlockTree`, `InstanceSettings`, `ServiceResult`.
Must not import: `packages/api/src/routers`.
