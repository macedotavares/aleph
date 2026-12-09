// Stub service: the published graph's block operations, rebuilt in stage N3 (docs/roadmap.md).

export const blocksService = {
  async health(): Promise<{ ok: boolean }> {
    return { ok: true }
  },
}
