export type WorkspaceStatusKind = 'ready' | 'missing' | 'not_configured'

export interface WorkspaceStatus {
  path: string | null
  status: WorkspaceStatusKind
}
