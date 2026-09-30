#!/usr/bin/env node
// Fetch the embedding model semantic search ships (docs/plans/s2-semantic-index.md).
//
// The files are too large for git, so the build downloads them once per
// machine from the Hugging Face hub, at a pinned revision, and checks each
// against the SHA-256 written here. They land in build/models/<model id>/
// (gitignored), which electron-builder copies into the app. A file that is
// already there and matches is left alone, so a build offline works once
// the model has been fetched.
//
// Keep in step with APP_MODEL in packages/embeddings/src/models.ts: the
// folder is its `id`, and the files are its `onnxFile` and the tokenizer's.

import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const MODEL_ID = 'granite-embedding-97m-multilingual-r2@int8'
const REPO = 'onnx-community/granite-embedding-97m-multilingual-r2-ONNX'
const REVISION = '536a9f241cb3f02a9c5995a1e708c784bd274859'
const FILES = {
  'onnx/model_quantized.onnx': '704c1ebca5fbb7cd83ced41827658ac4c9990c64f7f2874d22b78044e5022e22',
  'tokenizer.json': '51947676cae1f991fa51c6b9a24e14ee5460e5f0b9f692f13bb3159829d1592a',
  'tokenizer_config.json': '6ed69389e30a8ecabfce2f9ebcdf0c908b34056f24d994340f2f216521c057d5',
}

const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'models', MODEL_ID)

async function sha256(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

for (const [file, expected] of Object.entries(FILES)) {
  const path = join(dest, file)
  if (existsSync(path) && (await sha256(path)) === expected) continue
  mkdirSync(dirname(path), { recursive: true })
  const url = `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`
  console.log(`[fetch-model] ${file}`)
  const res = await fetch(url)
  if (!res.ok || res.body === null) throw new Error(`${url}: HTTP ${res.status}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(`${path}.part`))
  const actual = await sha256(`${path}.part`)
  if (actual !== expected) {
    rmSync(`${path}.part`)
    throw new Error(`${file}: SHA-256 ${actual}, expected ${expected}`)
  }
  renameSync(`${path}.part`, path)
}
console.log(`[fetch-model] ${MODEL_ID} ready in ${dest}`)
