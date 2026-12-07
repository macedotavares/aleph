# src/

Purpose: The Org format contract: reading org text into blocks and writing blocks back to org files, with the folder layout, the drawer, the links, the merge and the trash lines.
Exports: `parse`, `serialize`, `serializeFolder`, `mergeOrg`, `parseOrgLink`, `formatOrgTimestamp`, `parseFragment`, the `OrgBlock` type and the folder layout names.
Must not import: `packages/api`, `packages/desktop`, `packages/site`, `@aleph/embeddings`.
