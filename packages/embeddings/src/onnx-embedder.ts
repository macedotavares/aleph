// An embedder on onnxruntime-node and the pure-JS tokenizer. Transformers.js
// does the same work but brings sharp (a native image library) and a second
// ONNX runtime for the browser, which an installer would carry for nothing.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as ort from 'onnxruntime-node'
import { Tokenizer } from '@huggingface/tokenizers'
import type { Embedder, EmbedRole } from './embedder.js'
import type { ModelSpec } from './models.js'

// why: on macOS and Linux the library reports to Microsoft unless this is set
// before the first session: a lasting device ID, the computer's model and how
// much the model runs. Aleph sends nothing nobody asked for (backlog #2359).
process.env['ORT_DISABLE_TELEMETRY'] = '1'

export interface OnnxEmbedderOptions {
  /** Read at most this many tokens of a text; the model's window by default. */
  maxTokens?: number
  /** Threads ONNX Runtime may use for one batch. */
  threads?: number
  /** Tokens per batch, padding included. */
  batchTokens?: number
}

/**
 * Load `spec` from `dir`, which holds its ONNX file at `spec.onnxFile` and
 * the tokenizer files beside it, as the hub lays them out.
 */
export async function createOnnxEmbedder(
  spec: ModelSpec,
  dir: string,
  options: OnnxEmbedderOptions = {},
): Promise<Embedder> {
  const [tokenizerJson, tokenizerConfig] = await Promise.all([
    readFile(join(dir, 'tokenizer.json'), 'utf8').then((text) => JSON.parse(text) as Record<string, unknown>),
    readFile(join(dir, 'tokenizer_config.json'), 'utf8').then((text) => JSON.parse(text) as Record<string, unknown>),
  ])
  const tokenizer = new Tokenizer(tokenizerJson, tokenizerConfig)
  const session = await ort.InferenceSession.create(join(dir, spec.onnxFile), {
    graphOptimizationLevel: 'all',
    ...(options.threads === undefined ? {} : { intraOpNumThreads: options.threads }),
    // Threads that spin between runs, ONNX Runtime's default, cost a lone
    // document 127 ms of CPU where it needs 21, and a first build twice its
    // CPU, at the same speed or slower (an M4, 2026-10-26).
    extra: { session: { intra_op: { allow_spinning: '0' }, inter_op: { allow_spinning: '0' } } },
  })
  const maxTokens = Math.min(options.maxTokens ?? spec.maxTokens, spec.maxTokens)
  const batchTokens = options.batchTokens ?? 16_384
  const padToken = (tokenizerConfig as { pad_token?: unknown }).pad_token
  const padId = (typeof padToken === 'string' ? tokenizer.token_to_id(padToken) : undefined) ?? 0
  const wantsTypes = session.inputNames.includes('token_type_ids')
  const output = session.outputNames.includes('sentence_embedding') ? 'sentence_embedding'
    : session.outputNames.includes('last_hidden_state') ? 'last_hidden_state'
    : (session.outputNames[0] ?? '')

  function encode(text: string): number[] {
    const ids = tokenizer.encode(text, { add_special_tokens: true }).ids
    // Keep the closing special token when a text runs past the window.
    return ids.length <= maxTokens ? ids : [...ids.slice(0, maxTokens - 1), ...ids.slice(-1)]
  }

  async function runBatch(batch: number[][]): Promise<Float32Array[]> {
    const rows = batch.length
    const cols = Math.max(...batch.map((ids) => ids.length))
    const inputIds = new BigInt64Array(rows * cols).fill(BigInt(padId))
    const mask = new BigInt64Array(rows * cols)
    batch.forEach((ids, r) => {
      ids.forEach((id, c) => {
        inputIds[r * cols + c] = BigInt(id)
        mask[r * cols + c] = 1n
      })
    })
    const feeds: Record<string, ort.Tensor> = {
      input_ids: new ort.Tensor('int64', inputIds, [rows, cols]),
      attention_mask: new ort.Tensor('int64', mask, [rows, cols]),
    }
    if (wantsTypes) feeds['token_type_ids'] = new ort.Tensor('int64', new BigInt64Array(rows * cols), [rows, cols])
    const result = (await session.run(feeds))[output]
    if (result === undefined) throw new Error(`the model gave no output named ${output}`)
    const data = result.data as Float32Array
    const dims = result.dims
    const vectors: Float32Array[] = []
    if (dims.length === 2) {
      const d = dims[1] ?? 0
      for (let r = 0; r < rows; r++) vectors.push(normalize(data.slice(r * d, (r + 1) * d)))
      return vectors
    }
    const d = dims[2] ?? 0
    for (let r = 0; r < rows; r++) {
      const v = new Float32Array(d)
      if (spec.pooling === 'cls') {
        v.set(data.subarray(r * cols * d, r * cols * d + d))
      } else {
        const n = batch[r]?.length ?? 0
        for (let c = 0; c < n; c++) {
          const at = (r * cols + c) * d
          for (let k = 0; k < d; k++) v[k] = (v[k] ?? 0) + (data[at + k] ?? 0)
        }
        for (let k = 0; k < d; k++) v[k] = (v[k] ?? 0) / n
      }
      vectors.push(normalize(v))
    }
    return vectors
  }

  return {
    modelId: spec.id,
    dimensions: spec.dimensions,
    async embed(texts, role: EmbedRole) {
      const prefix = spec.prefixes[role]
      const encoded = texts.map((t) => encode(prefix + t))
      // Batches of similar length waste little on padding.
      const order = encoded.map((_, i) => i).sort((a, b) => (encoded[a]?.length ?? 0) - (encoded[b]?.length ?? 0))
      const out: Float32Array[] = new Array<Float32Array>(texts.length)
      let i = 0
      while (i < order.length) {
        const batch: number[] = []
        let longest = 0
        while (i < order.length) {
          const next = order[i] ?? 0
          const len = encoded[next]?.length ?? 0
          if (batch.length > 0 && Math.max(longest, len) * (batch.length + 1) > batchTokens) break
          longest = Math.max(longest, len)
          batch.push(next)
          i++
        }
        const vectors = await runBatch(batch.map((j) => encoded[j] ?? []))
        batch.forEach((j, k) => { out[j] = vectors[k] ?? new Float32Array(0) })
      }
      return out
    },
    async dispose() {
      await session.release()
    },
  }
}

function normalize(v: Float32Array): Float32Array {
  let sum = 0
  for (const x of v) sum += x * x
  const norm = Math.sqrt(sum) || 1
  for (let k = 0; k < v.length; k++) v[k] = (v[k] ?? 0) / norm
  return v
}
