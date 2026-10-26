// The search kernel (EA9, docs/plans/ea9-semantic-index-by-change.md): every
// stored int8 vector's dot product with a query, in one WASM SIMD loop, in a
// memory the index keeps its vectors in. A million vectors of 384 bytes take
// 8 ms with relaxed SIMD's dot product and 20 ms without, where plain
// JavaScript took 260 ms (measured 2026-10-26).

import { DOT_I8, DOT_I8_RELAXED } from './kernel-bytes.js'

/** A WebAssembly memory: TypeScript declares the API with the DOM, which the main process's lib leaves out. */
export interface KernelMemory {
  readonly buffer: ArrayBuffer
  grow(pages: number): number
}

interface WebAssemblyApi {
  validate(bytes: Uint8Array): boolean
  Module: new (bytes: Uint8Array) => object
  Instance: new (module: object) => { exports: { memory: KernelMemory; dots: DotKernel['dots'] } }
}

export interface DotKernel {
  /** Whether it is the relaxed build, whose query bytes lie in -63..63. */
  readonly relaxed: boolean
  /** Where the rows, the query and the products live; growing it detaches every view of it. */
  readonly memory: KernelMemory
  /** `out[i] = rows[i] . q` for the first `n` rows, each `stride` bytes; every other argument a byte offset. */
  dots(rows: number, n: number, stride: number, q: number, out: number): void
}

/** The relaxed build where the runtime validates it, the standard one otherwise. */
export function loadKernel(): DotKernel {
  const wasm = (globalThis as unknown as { WebAssembly: WebAssemblyApi }).WebAssembly
  const relaxedBytes = Buffer.from(DOT_I8_RELAXED, 'base64')
  const relaxed = wasm.validate(relaxedBytes)
  const { exports } = new wasm.Instance(new wasm.Module(relaxed ? relaxedBytes : Buffer.from(DOT_I8, 'base64')))
  return { relaxed, memory: exports.memory, dots: exports.dots }
}
