// Stub service — remote block operations against Supabase
// Will be implemented when published graph features are added.

export const blocksService = {
  async health(): Promise<{ ok: boolean }> {
    return { ok: true }
  },
}
