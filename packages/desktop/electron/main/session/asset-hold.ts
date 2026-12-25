// Whether this computer may tell which attachments nothing names (backlog #1353). The index names
// a file only once this computer has taken the log that does, so a computer that does not write the
// folder's files, or has not taken every log it has heard of, or whose document is apart from the
// workspace's (`document/lineage.ts`), lists none as unused and cleans none up: sync would carry a
// wrong removal to every computer. Nor does the writer while another computer's document is apart
// (backlog #1952): what that one names reaches nobody until it joins.
import type { AssetCleanupHold } from '@aleph/shared'
import type { WorkspaceDocument } from '../document/document.js'
import { othersApart, type OthersFolder } from '../document/others-apart.js'
import type { WriterRole } from '../document/role.js'

export function assetHold(
  role: Pick<WriterRole, 'writing' | 'apart'>,
  document: (Pick<WorkspaceDocument, 'inStep' | 'lineage'> & { folder: OthersFolder }) | null,
): AssetCleanupHold | null {
  if (!role.writing) return 'not-writer'
  if (role.apart || (document !== null && !document.inStep())) return 'not-in-step'
  if (document !== null && othersApart(document.folder, document.lineage()?.seed ?? null)) return 'other-apart'
  return null
}
