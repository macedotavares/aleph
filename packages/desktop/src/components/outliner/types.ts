/**
 * Open a node's page: `ancestors` is the walk to it from the view's root,
 * and `fullPath`, when given, a path the person could see (a References
 * entry's).
 */
export type OnHoist = (id: string, ancestors: string[], fullPath?: string[]) => void
