// @vitest-environment node
//
// An editor that saves after a pause joins the hand-over, or this test fails.
//
// The window can go inside that pause, at a quit, as it closes or as another
// workspace opens in it, and `hand-over.ts` is how the text still waiting is
// sent first. A new editor that forgot to join would lose it with nothing to
// say so, which a convention didn't hold.
//
// `test-support/timed-saves.ts` reads every source file for a timer whose
// callback reaches a write, and says whether the function holding the timer
// joins. If you are here because the test failed: join with
// `useHandOver` (`useBlockNote.ts` is the short example), or save through
// `useSaveOnLeave`. NOT_TYPED is for a timed write that holds nothing a person
// typed or made, and each entry says why.
//
// What it cannot see:
//
//   - a callback passed in under a name that does not say it saves (`onChange`,
//     `onDone`), so name a save for what it does;
//   - a timer that only sets state, with an effect that saves when the state
//     changes;
//   - a pause made in another function (`await sleep(300)` and then a save), or
//     made by something other than a timer (a CSS transition's end, a frame);
//   - a callee it cannot resolve: a method of a value handed in, or of an
//     object a factory made;
//   - whether the join sends what that timer holds. One join covers every
//     timer in the same top-level function.

import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'
import { filesUnder } from '../../test-support/css-rule.js'
import { JOINERS, timedSaves, writesFrom, type TimedSave } from '../../test-support/timed-saves.js'

const SRC = resolve(process.cwd(), 'src')

/** `file unit` of a timed write that loses nothing a person typed when the window goes. */
const NOT_TYPED: Record<string, string> = {
  'hooks/useNetwork.ts useNetwork':
    "a read of the inbox's state every few minutes, through the network channel; it sends nothing anyone typed, and the next look reads it again",
  'hooks/usePlaceReadings.ts usePlaceReadings': "the computer's location, read every few minutes; the next launch reads it again",
  'hooks/useSharePerson.ts useSharePerson':
    'a look-up of the handle being typed, a moment after the last key; it saves nothing, and what was typed stays in the field until the window goes',
  'hooks/useTheme.ts apply': 'the pause is half a cross-fade; the chosen theme is kept before it, and the next launch applies it',
}

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')

function sources(): Map<string, string> {
  const code = filesUnder(SRC).filter((f) => /\.tsx?$/.test(f) && !/\.(test|d)\.tsx?$|test-setup/.test(f))
  return new Map(code.map((f) => [relative(SRC, f), readFileSync(f, 'utf8')]))
}

const key = (save: TimedSave) => `${save.file} ${save.unit}`

/** The saves nothing takes at a quit, and the exceptions that no longer name one. */
function judge(found: TimedSave[], excepted: Record<string, string>): { missing: string[]; stale: string[] } {
  const alone = found.filter((s) => !s.joined)
  const keys = new Set(alone.map(key))
  return {
    missing: alone.filter((s) => !(key(s) in excepted)).map((s) => `${s.file}:${s.line} ${s.unit}: ${s.path}`),
    stale: Object.keys(excepted).filter((k) => !keys.has(k)),
  }
}

describe('every timed save joins the hand-over', () => {
  const files = sources()
  const writes = writesFrom(read('electron/main/services/activity-channels.ts'), read('electron/preload/index.ts'))
  const found = timedSaves(files, writes)

  it('in the renderer as it stands', () => {
    expect(judge(found, NOT_TYPED)).toEqual({ missing: [], stale: [] })
  })

  it('seeing the saves through the services and through the bridge', () => {
    const joined = new Set(found.filter((s) => s.joined).map((s) => s.file))
    expect(joined).toContain('hooks/useBlockNote.ts')
    expect(joined).toContain('hooks/useQuickCapture.ts')
  })

  it('counting as a join only what reaches the registry', () => {
    for (const joiner of JOINERS.filter((name) => name !== 'joinHandOver')) {
      expect(present(files.get(`hooks/${joiner}.ts`), joiner)).toMatch(/\b(joinHandOver|useHandOver)\(/)
    }
  })
})

const CHANNELS = `const CHANNELS = { set_text: on('id'), get_text: READ }`
const PRELOAD = `const bridge = {
  saveDraft: (draft) => ipcRenderer.invoke('aleph:save_draft', draft),
  getDraft: (id) => ipcRenderer.invoke('aleph:get_draft', id),
}`
const SERVICES = {
  'lib/ipc.ts': `
    export const setText = (id, text) => invoke('set_text', { id, text })
    export const getText = (id) => invoke('get_text', { id })
    export const saveDraft = (draft) => window.aleph.saveDraft(draft)`,
  'services/data.ts': `
    import * as ipc from '../lib/ipc.js'
    class Service { setText(id, text) { return ipc.setText(id, text) } }
    export const dataService = new Service()`,
}

/** The unjoined saves of a component beside the services above. */
function missing(component: string, more: Record<string, string> = {}): string[] {
  const files = new Map(Object.entries({ ...SERVICES, ...more, 'components/Field.tsx': component }))
  return judge(timedSaves(files, writesFrom(CHANNELS, PRELOAD)), {}).missing
}

const field = (imports: string, body: string) => `
  import { useEffect, useRef, useState } from 'react'
  ${imports}
  export function Field({ id, onSave }) {
    const timer = useRef(null)
    ${body}
    return null
  }`

const SERVICE = `import { dataService } from '../services/data.js'`
const TIMED = `const change = (text) => { timer.current = setTimeout(() => dataService.setText(id, text), 300) }`

describe('what the check reads', () => {
  it('fails a timed save with no join', () => {
    expect(missing(field(SERVICE, TIMED))).toEqual([expect.stringContaining('components/Field.tsx:6 Field: setText')])
  })

  it('passes it with useHandOver', () => {
    expect(missing(field(SERVICE, `${TIMED}\nuseHandOver(() => null)`))).toEqual([])
  })

  it('passes a field that saves through useSaveOnLeave', () => {
    expect(missing(field(SERVICE, `${TIMED}\nuseSaveOnLeave({ draft: '', stored: '', save: change })`))).toEqual([])
  })

  it('passes a timer that only sets state, and one that only reads', () => {
    expect(
      missing(
        field(
          `import { getText } from '../lib/ipc.js'`,
          `
      const [, setCopied] = useState(false)
      useEffect(() => { setTimeout(() => setCopied(false), 300) }, [])
      useEffect(() => { setTimeout(() => getText(id), 300) }, [])`,
        ),
      ),
    ).toEqual([])
  })

  it('follows a local function to the write', () => {
    const body = `
      const persist = useCallback(async (text) => { await setText(id, text) }, [id])
      const flush = () => persist('a')
      const change = () => { setTimeout(() => { void flush() }, 300) }`
    expect(missing(field(`import { setText } from '../lib/ipc.js'`, body))).toEqual([expect.stringContaining('flush -> persist -> setText -> set_text')])
  })

  it('knows the bridge, localStorage, setInterval and window.setTimeout', () => {
    const imports = `import { saveDraft } from '../lib/ipc.js'`
    expect(missing(field(imports, `setInterval(saveDraft, 300)`))).toHaveLength(1)
    expect(missing(field(imports, `window.setTimeout(() => localStorage.setItem('k', id), 300)`))).toHaveLength(1)
    expect(missing(field(imports, `requestIdleCallback(() => window.aleph.saveDraft(id))`))).toHaveLength(1)
    expect(missing(field(imports, `setTimeout(() => window.aleph.getDraft(id), 300)`))).toEqual([])
  })

  it('knows a helper of ours that is a timer', () => {
    const pause = { 'lib/pause.ts': `export function later(run, ms) { return setTimeout(() => run(), ms) }` }
    const body = `later(() => dataService.setText(id, 'a'), 300)`
    expect(missing(field(`${SERVICE}\nimport { later } from '../lib/pause.js'`, body), pause)).toHaveLength(1)
  })

  it('knows a pause made as a promise', () => {
    const body = `const change = async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
      await dataService.setText(id, 'a')
    }`
    expect(missing(field(SERVICE, body))).toHaveLength(1)
  })

  it('takes a prop or a ref named for a save as one', () => {
    expect(missing(field('', `setTimeout(() => onSave(id), 300)`))).toHaveLength(1)
    expect(missing(field('', `setTimeout(onSave, 300)`))).toHaveLength(1)
    expect(missing(field('', `const saveRef = useRef(onSave)\nsetTimeout(() => saveRef.current(id), 300)`))).toHaveLength(1)
  })

  it('takes a join in the hook that uses the timed function', () => {
    const component = `
      import { setText } from '../lib/ipc.js'
      function schedule() { return setTimeout(() => setText('a', 'b'), 300) }
      export function useField() { useHandOver(() => null); schedule() }`
    expect(missing(component)).toEqual([])
  })

  it('fails an exception that no longer names a save', () => {
    expect(judge([], { 'components/Field.tsx Field': 'gone' }).stale).toEqual(['components/Field.tsx Field'])
  })
})
