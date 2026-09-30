// The one interface every embedding model sits behind (docs/roadmap.md, S:
// "Keep the model swappable"). A vector is stored with the model's ID and
// dimension count, so a new model means a full re-index and nothing else.

/**
 * What a text is for. Some models embed a query and a document differently
 * (multilingual-e5 wants `query: ` and `passage: ` in front); the embedder
 * adds whatever its model needs.
 */
export type EmbedRole = 'query' | 'document'

export interface Embedder {
  /** Stable ID of the model and its build, stored with every vector. */
  readonly modelId: string
  readonly dimensions: number
  /** One unit-length vector per text, in order. */
  embed(texts: readonly string[], role: EmbedRole): Promise<Float32Array[]>
  dispose(): Promise<void>
}
