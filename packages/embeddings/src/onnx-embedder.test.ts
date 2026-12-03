// The embedder without its model (backlog #1288): ONNX Runtime and the
// tokenizer are stood in for, so what the embedder itself does is what runs.
// The stand-in session gives each real token [its id, its position + 1, 1]
// and each padding cell [999, 999, 999], so a vector shows which tokens it
// read; the stand-in tokenizer gives a character's code as its id, between 1
// (the opening special token) and 2 (the closing one).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOKENIZER_FILES, type ModelSpec } from './models.js'
import { createOnnxEmbedder } from './onnx-embedder.js'

interface Feed {
  data: BigInt64Array
  dims: readonly number[]
}

const fake = vi.hoisted(() => {
  const state = {
    inputNames: [] as string[],
    outputNames: [] as string[],
    created: [] as Array<{ path: string; options: Record<string, unknown> }>,
    runs: [] as Array<Record<string, { data: BigInt64Array; dims: readonly number[] }>>,
    tokenizers: [] as Array<{ json: unknown; config: unknown }>,
    encoded: [] as string[],
    released: 0,
  }
  /** What the stand-in model gives for a batch, under each output name it has. */
  const outputs = (feeds: Record<string, { data: BigInt64Array; dims: readonly number[] }>) => {
    const ids = feeds['input_ids']
    const mask = feeds['attention_mask']
    if (ids === undefined || mask === undefined) throw new Error('input_ids and attention_mask are needed')
    const [rows = 0, cols = 0] = ids.dims
    const hidden = new Float32Array(rows * cols * 3)
    const sentence = new Float32Array(rows * 3)
    for (let r = 0; r < rows; r++) {
      let own = 0
      for (let c = 0; c < cols; c++) {
        const at = r * cols + c
        const real = mask.data[at] === 1n
        if (real) own++
        hidden.set(real ? [Number(ids.data[at]), c + 1, 1] : [999, 999, 999], at * 3)
      }
      // Its own tokens past the two special ones: zero for an empty text.
      sentence.set([own - 2, 0, 0], r * 3)
    }
    const all: Record<string, { data: Float32Array; dims: number[] }> = {
      last_hidden_state: { data: hidden, dims: [rows, cols, 3] },
      sentence_embedding: { data: sentence, dims: [rows, 3] },
    }
    return Object.fromEntries(state.outputNames.map((name) => [name, all[name] ?? all['last_hidden_state']]))
  }
  return { state, outputs }
})

vi.mock('onnxruntime-node', () => {
  class Tensor {
    constructor(
      readonly type: string,
      readonly data: BigInt64Array,
      readonly dims: readonly number[],
    ) {}
  }
  return {
    Tensor,
    InferenceSession: {
      create: (path: string, options: Record<string, unknown>) => {
        fake.state.created.push({ path, options })
        return Promise.resolve({
          inputNames: fake.state.inputNames,
          outputNames: fake.state.outputNames,
          run: (feeds: Record<string, { data: BigInt64Array; dims: readonly number[] }>) => {
            fake.state.runs.push(feeds)
            return Promise.resolve(fake.outputs(feeds))
          },
          release: () => {
            fake.state.released++
            return Promise.resolve()
          },
        })
      },
    },
  }
})

vi.mock('@huggingface/tokenizers', () => ({
  Tokenizer: class {
    constructor(json: unknown, config: unknown) {
      fake.state.tokenizers.push({ json, config })
    }
    encode(text: string, opts: { add_special_tokens: boolean }) {
      fake.state.encoded.push(text)
      const ids = Array.from(text, (ch) => ch.charCodeAt(0))
      return { ids: opts.add_special_tokens ? [1, ...ids, 2] : ids }
    }
    token_to_id(token: string) {
      return token === '<pad>' ? 7 : undefined
    }
  },
}))

const SPEC: ModelSpec = {
  id: 'a-test-model@1',
  repo: 'tests/a-test-model',
  onnxFile: 'onnx/model.onnx',
  pooling: 'mean',
  dimensions: 3,
  maxTokens: 64,
  prefixes: { query: 'q: ', document: 'p: ' },
  licence: 'MIT',
}

let dir: string

/** The folder the hub lays out: the tokenizer's two files, and no model. */
function folder(config: Record<string, unknown> = { pad_token: '<pad>' }) {
  writeFileSync(join(dir, 'tokenizer.json'), JSON.stringify({ model: 'a test tokenizer' }))
  writeFileSync(join(dir, 'tokenizer_config.json'), JSON.stringify(config))
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-embedder-'))
  fake.state.inputNames = ['input_ids', 'attention_mask']
  fake.state.outputNames = ['last_hidden_state']
  fake.state.created.length = 0
  fake.state.runs.length = 0
  fake.state.tokenizers.length = 0
  fake.state.encoded.length = 0
  fake.state.released = 0
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** A batch's feed as rows of numbers. */
const rows = (feed: Feed | undefined): number[][] => {
  if (feed === undefined) return []
  const [n = 0, cols = 0] = feed.dims
  return Array.from({ length: n }, (_, r) => Array.from(feed.data.subarray(r * cols, (r + 1) * cols), Number))
}
const ids = (text: string) => [1, ...Array.from(text, (ch) => ch.charCodeAt(0)), 2]
const unit = (v: number[]) => {
  const norm = Math.hypot(...v)
  return v.map((x) => x / norm)
}
const near = (v: number[]): unknown[] => v.map((x): unknown => expect.closeTo(x, 5))
/** What mean pooling of a text's own tokens gives, from the stand-in's values. */
const mean = (text: string) => {
  const own = ids(text)
  return unit([own.reduce((a, b) => a + b, 0) / own.length, (own.length + 1) / 2, 1])
}

describe('an ONNX embedder', () => {
  it('reads the tokenizer from its two files and the model from its ONNX file, with the threads asked', async () => {
    folder()
    const embedder = await createOnnxEmbedder(SPEC, dir, { threads: 2 })
    expect([embedder.modelId, embedder.dimensions]).toEqual(['a-test-model@1', 3])
    expect(TOKENIZER_FILES).toEqual(['tokenizer.json', 'tokenizer_config.json'])
    expect(fake.state.tokenizers).toEqual([{ json: { model: 'a test tokenizer' }, config: { pad_token: '<pad>' } }])
    expect(fake.state.created).toHaveLength(1)
    expect(fake.state.created[0]?.path).toBe(join(dir, 'onnx/model.onnx'))
    expect(fake.state.created[0]?.options).toMatchObject({
      graphOptimizationLevel: 'all',
      intraOpNumThreads: 2,
      extra: { session: { intra_op: { allow_spinning: '0' }, inter_op: { allow_spinning: '0' } } },
    })

    await createOnnxEmbedder(SPEC, dir)
    expect(fake.state.created[1]?.options).not.toHaveProperty('intraOpNumThreads')
  })

  it('refuses a folder without the tokenizer, before it loads a model', async () => {
    await expect(createOnnxEmbedder(SPEC, dir)).rejects.toThrow(/ENOENT.*tokenizer/)
    expect(fake.state.created).toEqual([])
  })

  it('gives one unit vector per text, in the order given, from the text’s own tokens', async () => {
    folder()
    const embedder = await createOnnxEmbedder(SPEC, dir)
    const texts = ['a longer one', 'a', 'mid']
    const vectors = await embedder.embed(texts, 'document')
    expect(vectors).toHaveLength(3)
    for (const [i, text] of texts.entries()) {
      expect(Math.hypot(...(vectors[i] ?? []))).toBeCloseTo(1, 5)
      expect(Array.from(vectors[i] ?? [])).toEqual(near(mean(`p: ${text}`)))
    }
    // The three ran in one batch, shortest first, the shorter two padded with the pad token to 17.
    expect(fake.state.runs).toHaveLength(1)
    const batch = rows(fake.state.runs[0]?.['input_ids'])
    expect(batch.map((r) => r.filter((id) => id === 7).length)).toEqual([11, 9, 0])
  })

  it('reads the first token alone for a model that pools by it', async () => {
    folder()
    const embedder = await createOnnxEmbedder({ ...SPEC, pooling: 'cls' }, dir)
    const vectors = await embedder.embed(['a longer one', 'a'], 'query')
    for (const v of vectors) expect(Array.from(v)).toEqual(near(unit([1, 1, 1])))
  })

  it('puts the role’s prefix in front of each text', async () => {
    folder()
    const embedder = await createOnnxEmbedder(SPEC, dir)
    await embedder.embed(['one'], 'query')
    await embedder.embed(['two'], 'document')
    expect(fake.state.encoded).toEqual(['q: one', 'p: two'])
  })

  it('cuts a text past the window and keeps its closing token, the window no wider than the model’s', async () => {
    folder()
    const narrow = await createOnnxEmbedder(SPEC, dir, { maxTokens: 4 })
    await narrow.embed(['abcdef'], 'document')
    expect(rows(fake.state.runs[0]?.['input_ids'])).toEqual([[1, 'p'.charCodeAt(0), ':'.charCodeAt(0), 2]])

    const wider = await createOnnxEmbedder({ ...SPEC, maxTokens: 5 }, dir, { maxTokens: 100 })
    await wider.embed(['abcdef'], 'document')
    expect(rows(fake.state.runs[1]?.['input_ids'])[0]).toHaveLength(5)
  })

  it('splits the texts into batches of at most batchTokens, padding included, shortest first', async () => {
    folder()
    const embedder = await createOnnxEmbedder({ ...SPEC, prefixes: { query: '', document: '' } }, dir, { batchTokens: 12 })
    // With their two special tokens: 6, 3, 4 and 3 tokens, and one of 20 past the limit alone.
    const texts = ['abcd', 'a', 'ab', 'b', 'a text past it all']
    const vectors = await embedder.embed(texts, 'document')
    const batches = fake.state.runs.map((feeds) => rows(feeds['input_ids']))
    expect(batches.map((b) => [b.length, b[0]?.length])).toEqual([
      [3, 4],
      [1, 6],
      [1, 20],
    ])
    for (const b of batches) expect(b.length * (b[0]?.length ?? 0) <= 12 || b.length === 1).toBe(true)
    for (const [i, text] of texts.entries()) expect(Array.from(vectors[i] ?? [])).toEqual(near(mean(text)))

    // One token under, the batch of 12 splits.
    const tighter = await createOnnxEmbedder({ ...SPEC, prefixes: { query: '', document: '' } }, dir, { batchTokens: 11 })
    fake.state.runs.length = 0
    await tighter.embed(texts, 'document')
    expect(fake.state.runs.map((feeds) => rows(feeds['input_ids'])).map((b) => [b.length, b[0]?.length])).toEqual([
      [2, 3],
      [1, 4],
      [1, 6],
      [1, 20],
    ])
  })

  it('pads with 0 when the tokenizer names no pad token, and masks the padding', async () => {
    folder({})
    const embedder = await createOnnxEmbedder(SPEC, dir)
    await embedder.embed(['abc', 'a'], 'document')
    const feeds = fake.state.runs[0]
    expect(rows(feeds?.['input_ids'])[0]).toEqual([...ids('p: a'), 0, 0])
    expect(rows(feeds?.['attention_mask'])).toEqual([
      [1, 1, 1, 1, 1, 1, 0, 0],
      [1, 1, 1, 1, 1, 1, 1, 1],
    ])
  })

  it('gives token_type_ids, all 0, only to a model that takes them', async () => {
    folder()
    await (await createOnnxEmbedder(SPEC, dir)).embed(['a'], 'document')
    expect(fake.state.runs[0]).not.toHaveProperty('token_type_ids')
    fake.state.inputNames = ['input_ids', 'attention_mask', 'token_type_ids']
    await (await createOnnxEmbedder(SPEC, dir)).embed(['a'], 'document')
    expect(rows(fake.state.runs[1]?.['token_type_ids'])).toEqual([[0, 0, 0, 0, 0, 0]])
  })

  it('takes a sentence_embedding the model gives, unit length, and leaves a zero vector zero', async () => {
    folder()
    fake.state.outputNames = ['last_hidden_state', 'sentence_embedding']
    const embedder = await createOnnxEmbedder({ ...SPEC, prefixes: { query: '', document: '' } }, dir)
    const [some, none] = await embedder.embed(['ab', ''], 'document')
    expect(Array.from(some ?? [])).toEqual([1, 0, 0])
    expect(Array.from(none ?? [])).toEqual([0, 0, 0])
  })

  it('reads a model’s one output whatever its name', async () => {
    folder()
    fake.state.outputNames = ['token_embeddings']
    const embedder = await createOnnxEmbedder(SPEC, dir)
    const [v] = await embedder.embed(['a'], 'document')
    expect(Array.from(v ?? [])).toEqual(near(mean('p: a')))
  })

  it('releases the session when disposed', async () => {
    folder()
    const embedder = await createOnnxEmbedder(SPEC, dir)
    await embedder.dispose()
    expect(fake.state.released).toBe(1)
  })
})
