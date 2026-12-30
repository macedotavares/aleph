#!/usr/bin/env node
// Fetch the embedding model semantic search ships (docs/plans/s2-semantic-index.md).
//
// The files are too large for git, so the build downloads them once per
// machine and checks each against the SHA-256 written here: the tokenizer
// from the Hugging Face hub, at a pinned revision, and the ONNX graph from a
// release of macedotavares/aleph-models. That graph is made from the hub's
// full-precision one by scripts/quantize-model.py, which says why, and
// which gives the same bytes on every run. They land in build/models/<model id>/
// (gitignored), which electron-builder copies into the app. A file that is
// already there and matches is left alone, so a build offline works once
// the model has been fetched.
//
// Keep in step with APP_MODEL in packages/embeddings/src/models.ts: the
// folder is its `id`, and the files are its `onnxFile` and the tokenizer's.

import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const MODEL_ID = 'bekko-embedding-v1-a25m@w8e4'
const HUB = 'https://huggingface.co/hotchpotch/bekko-embedding-v1-a25m/resolve/44f0b8af0f487acd0ccf1a7cb7ae7a29a6dfc09c'
const RELEASE = 'https://github.com/macedotavares/aleph-models/releases/download/bekko-embedding-v1-a25m-w8e4'
const FILES = {
  'onnx/model_w8e4.onnx': {
    url: `${RELEASE}/bekko-embedding-v1-a25m-w8e4.onnx`,
    sha256: 'bbb5ec09591c6247894f2a573ac73e0492904bd5ca40cb7f991ef7fc3bcd7abb',
  },
  'tokenizer.json': {
    url: `${HUB}/tokenizer.json`,
    sha256: '8bd47075711f75a143d1b78e01a41cc65c1c591b00d3cfeffc23db07adce1392',
  },
  'tokenizer_config.json': {
    url: `${HUB}/tokenizer_config.json`,
    sha256: '2ee40d1066ac855e1ea38ac422dbe1f3ddf84c9d415e79272adce569668f3de4',
  },
}

const models = join(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'models')
const dest = join(models, MODEL_ID)

// electron-builder ships all of build/models: a model an earlier build
// fetched would ship beside this one.
for (const old of existsSync(models) ? readdirSync(models) : []) {
  if (old === MODEL_ID) continue
  console.log(`[fetch-model] removing ${old}, which the app no longer ships`)
  rmSync(join(models, old), { recursive: true, force: true })
}

async function sha256(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

for (const [file, { url, sha256: expected }] of Object.entries(FILES)) {
  const path = join(dest, file)
  if (existsSync(path) && (await sha256(path)) === expected) continue
  mkdirSync(dirname(path), { recursive: true })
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
