// The library that runs the model reports to Microsoft by default (backlog
// #2359): the first session writes a device ID and a queue of events under
// the home folder, to upload. Read with the real library, in a process and a
// home folder of its own. The file it is given is no model, which it refuses
// only after its telemetry would have started. On Windows its build has no
// such client, so this passes there whatever the embedder does.

import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, it } from 'vitest'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-telemetry-'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

it('loading a model leaves no device ID and no events in the home folder', async () => {
  const home = join(root, 'home')
  const model = join(root, 'model')
  mkdirSync(home)
  mkdirSync(model)
  const tokenizer = {
    version: '1.0',
    added_tokens: [],
    normalizer: null,
    pre_tokenizer: null,
    post_processor: null,
    decoder: null,
    model: { type: 'WordPiece', vocab: { a: 0 }, unk_token: 'a', continuing_subword_prefix: '##', max_input_chars_per_word: 100 },
  }
  writeFileSync(join(model, 'tokenizer.json'), JSON.stringify(tokenizer))
  writeFileSync(join(model, 'tokenizer_config.json'), '{}')
  writeFileSync(join(model, 'model.onnx'), 'no model')

  const script = `
    const { createOnnxEmbedder } = await import(${JSON.stringify(new URL('onnx-embedder.ts', import.meta.url).href)})
    const spec = { onnxFile: 'model.onnx', maxTokens: 8, prefixes: {} }
    await createOnnxEmbedder(spec, ${JSON.stringify(model)}).then(() => console.log('loaded'), (err) => console.log(String(err)))
    await new Promise((resolve) => setTimeout(resolve, 500))`
  const env = { ...process.env, HOME: home, XDG_CACHE_HOME: '', XDG_CONFIG_HOME: '', XDG_DATA_HOME: '' }
  delete (env as NodeJS.ProcessEnv)['ORT_DISABLE_TELEMETRY']
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { env })

  // The real library was asked for a session, and refused the file.
  expect(stdout).toMatch(/protobuf|model\.onnx/i)
  expect(readdirSync(home, { recursive: true })).toEqual([])
}, 30_000)
