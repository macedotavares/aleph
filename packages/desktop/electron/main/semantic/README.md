# semantic/

Purpose: The semantic index: the vector store, the dot-product kernel, the indexer that embeds changed rows, and related-row ranking.
Exports: `runWhole`, `loadKernel`, `rankVector`, `encodeVector`, `DotKernel`, `SemanticChanges`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
