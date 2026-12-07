// The search kernel (EA9, docs/plans/ea9-semantic-index-by-change.md): every
// stored int8 vector's dot product with a query, in one WASM SIMD loop, in a
// memory the index keeps its vectors in. A million vectors of 384 bytes take
// 8 ms with relaxed SIMD's dot product and 20 ms without, where plain
// JavaScript took 260 ms (measured 2026-10-26).

import { DOT_I8, DOT_I8_RELAXED } from './kernel-bytes.js'

/** A WebAssembly memory: TypeScript declares the API with the DOM, which the main process's lib leaves out. */
interface KernelMemory {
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

/**
 * The relaxed build where the runtime validates it and its sums come out
 * right, the standard one otherwise. Relaxed SIMD lets each machine sum its
 * own way: on Intel and AMD the dot product reads one side's bytes unsigned,
 * so a negative query byte sums wrong (-63,314 for -7,762, the cloud's unit
 * run of 2026-11-24). Apple silicon sums right.
 */
export function loadKernel(): DotKernel {
  const wasm = (globalThis as unknown as { WebAssembly: WebAssemblyApi }).WebAssembly
  const relaxedBytes = Buffer.from(DOT_I8_RELAXED, 'base64')
  if (wasm.validate(relaxedBytes)) {
    const relaxed = instantiate(wasm, relaxedBytes, true)
    if (sumsRight(relaxed)) return relaxed
  }
  return instantiate(wasm, Buffer.from(DOT_I8, 'base64'), false)
}

function instantiate(wasm: WebAssemblyApi, bytes: Uint8Array, relaxed: boolean): DotKernel {
  const { exports } = new wasm.Instance(new wasm.Module(bytes))
  return { relaxed, memory: exports.memory, dots: exports.dots }
}

/**
 * Whether a kernel's products are the integer dot products, for rows and a
 * query that cross zero to the ends of their ranges (the query to -63..63, as
 * the relaxed build takes it). The bytes it uses are zeroed after.
 */
export function sumsRight(kernel: DotKernel): boolean {
  const n = 4
  const stride = 32
  const queryAt = n * stride
  const outAt = queryAt + stride
  const bytes = new Int8Array(kernel.memory.buffer, 0, outAt)
  for (let i = 0; i < queryAt; i++) bytes[i] = ((i * 37) % 255) - 127
  for (let k = 0; k < stride; k++) bytes[queryAt + k] = ((k * 23) % 127) - 63
  kernel.dots(0, n, stride, queryAt, outAt)
  const out = new Int32Array(kernel.memory.buffer, outAt, n)
  let right = true
  for (let i = 0; i < n; i++) {
    let dot = 0
    for (let k = 0; k < stride; k++) dot += (bytes[i * stride + k] ?? 0) * (bytes[queryAt + k] ?? 0)
    if (out[i] !== dot) right = false
  }
  new Uint8Array(kernel.memory.buffer, 0, outAt + n * 4).fill(0)
  return right
}
