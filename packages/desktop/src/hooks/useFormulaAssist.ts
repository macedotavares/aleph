// The formula picker's and the signature's life with one formula editor (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5, 2.7 and 2.11): one store
// (`lib/formula-assist.ts`) while the row is a formula that can be edited, fed
// by the editor's input, caret moves, focus and blur; the picker's ARIA set on
// the editor by the store's changes; and the keys the picker takes, for the
// row's `onKeyDown` to ask first; and pointing (`lib/formula-pointing.ts`),
// its listeners on while the editor has the focus (2.9). The row never draws
// again for any of it: the popups read the store through
// `useSyncExternalStore`, by a handle that stays the same while the store
// comes and goes, each popup its own part of the snapshot.
//
// A formula in a sentence (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.24) has its store and its pointing while its chip is open
// (`assistOpenFormula`, from `useInlineFormulas`), on a handle of its own.

import { useCallback, useEffect, useId, useState, type KeyboardEvent, type RefObject } from 'react'
import { FormulaAssist, type FormulaAssistSnapshot } from '../lib/formula-assist.js'
import { FIELD_OPEN_EVENT } from '../lib/formula-field-open.js'
import { FormulaPointing } from '../lib/formula-pointing.js'

const CLOSED: FormulaAssistSnapshot = { picker: null, signature: null, slot: null }

/** The ids the picker and the signature take, and the editor's ARIA names. */
export interface FormulaAssistIds {
  readonly listbox: string
  readonly signature: string
  /** A row's id in the listbox, from its key. */
  readonly option: (key: string) => string
}

/**
 * What the popups read: the store's snapshot through a handle that stays the
 * same while the store comes and goes, the store itself for a pick or a
 * hover, and the editor the popups anchor in. Each popup reads its own part
 * of the snapshot (`getPicker`, `getSignature`, `getPickerGap`), so a key
 * that changes one part draws that popup alone, and a change of the place
 * under the caret, which pointing reads, draws neither.
 */
export class FormulaAssistHandle {
  private store: FormulaAssist | null = null
  private el: HTMLElement | null = null
  private unsubscribe: (() => void) | null = null
  /** The picker's gap below its word while the signature stands below the line (2.6). */
  private gap: number | undefined = undefined
  /** Told when the store comes, goes or changes. */
  private readonly changes = new EventTarget()

  constructor(readonly ids: FormulaAssistIds) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.changes.addEventListener('change', listener)
    return () => {
      this.changes.removeEventListener('change', listener)
    }
  }

  readonly getSnapshot = (): FormulaAssistSnapshot => this.store?.getSnapshot() ?? CLOSED

  readonly getPicker = (): FormulaAssistSnapshot['picker'] => this.getSnapshot().picker

  readonly getSignature = (): FormulaAssistSnapshot['signature'] => this.getSnapshot().signature

  /** The picker's gap: none while no signature shows. */
  readonly getPickerGap = (): number | undefined => (this.getSnapshot().signature === null ? undefined : this.gap)

  /** Where the signature was placed: the gap the picker opens at under it, none while it stands above the line. */
  setPickerGap(gap: number | undefined): void {
    if (gap === this.gap) return
    this.gap = gap
    this.notify()
  }

  /** The store, while the editor has one. */
  assist(): FormulaAssist | null {
    return this.store
  }

  /** The editor the store reads. */
  editor(): HTMLElement | null {
    return this.el
  }

  attach(store: FormulaAssist, el: HTMLElement): void {
    this.store = store
    this.el = el
    this.unsubscribe = store.subscribe(this.notify)
    this.notify()
  }

  detach(): void {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.store = null
    this.el = null
    this.gap = undefined
    this.notify()
  }

  private readonly notify = (): void => {
    this.changes.dispatchEvent(new Event('change'))
  }
}

/** A handle for one row's popups, its ids the row's own. */
export function useAssistHandle(): FormulaAssistHandle {
  const base = useId()
  const [handle] = useState(
    () =>
      new FormulaAssistHandle({
        listbox: `${base}-formula-picker`,
        signature: `${base}-formula-signature`,
        option: (key) => `${base}-formula-option-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`,
      }),
  )
  return handle
}

/** The picker's keys, asked before the row's (2.7): true when it took one, its default prevented. */
export function pickerKeyDown(handle: FormulaAssistHandle, e: KeyboardEvent): boolean {
  const store = handle.assist()
  if (store === null || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey) return false
  if (!store.key(e.key, e.shiftKey)) return false
  e.preventDefault()
  e.stopPropagation()
  return true
}

/**
 * The store for the formula editor in `divRef`, while `on`. Returns the
 * handle the popups read, null while off, and the keys the picker takes:
 * true when it took one, its default prevented. `title`: the formula is a
 * tag's text formula (backlog #31, D2).
 */
export function useFormulaAssist(divRef: RefObject<HTMLDivElement | null>, self: string, on: boolean, title = false) {
  const handle = useAssistHandle()

  useEffect(() => {
    const el = divRef.current
    if (!on || el === null) return
    const store = new FormulaAssist(el, self, undefined, undefined, { title })
    const pointing = new FormulaPointing(el, self, store)
    handle.attach(store, el)
    // Read after the editor's own input handler (React's, at the root), so
    // the text read is the text it left.
    const onInput = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) store.read(true)
    }
    const onSelection = () => {
      if (document.activeElement === el) store.read(false)
    }
    const onFocus = () => {
      store.read(false)
      pointing.attach()
    }
    const onBlur = () => {
      pointing.detach()
      store.blur()
    }
    // A reference's chip opened in place opens the picker on it, as a typed `[` does (backlog #1640).
    const onFieldOpen = () => {
      store.read(true)
    }
    const stopAria = store.subscribe(() => {
      editorAria(el, store.getSnapshot(), handle.ids)
    })
    window.addEventListener('input', onInput)
    document.addEventListener('selectionchange', onSelection)
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', onBlur)
    el.addEventListener(FIELD_OPEN_EVENT, onFieldOpen)
    if (document.activeElement === el) onFocus()
    return () => {
      pointing.detach()
      window.removeEventListener('input', onInput)
      document.removeEventListener('selectionchange', onSelection)
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', onBlur)
      el.removeEventListener(FIELD_OPEN_EVENT, onFieldOpen)
      stopAria()
      editorAria(el, CLOSED, handle.ids)
      store.dispose()
      handle.detach()
    }
  }, [divRef, self, on, title, handle])

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>): boolean => pickerKeyDown(handle, e), [handle])

  return { formulaAssist: on ? handle : null, onFormulaKeyDown: onKeyDown }
}

/**
 * The picker, the signature and pointing for `chip`, a formula in a sentence,
 * while it is open (FX5 2.24): a store on its body, its text read after the
 * `=` the body lacks, its inserts, focus and popups in `host`, the row's
 * editor, attached to `handle` so the row never draws again for it. Read as
 * it opens, then at each input and caret move inside its body. Returns the
 * function that ends it, as the chip closes.
 */
export function assistOpenFormula(chip: HTMLElement, host: HTMLElement, self: string, handle: FormulaAssistHandle): () => void {
  const body = chip.querySelector<HTMLElement>(':scope > .formula-body')
  if (body === null) return () => {}
  const store = new FormulaAssist(body, self, undefined, undefined, { host, lead: '=' })
  const pointing = new FormulaPointing(host, self, store)
  handle.attach(store, host)
  // Only with the caret in the body: a caret that left it is closing the chip.
  const read = (typed: boolean) => {
    const at = window.getSelection()?.anchorNode
    if (at != null && body.contains(at)) store.read(typed)
  }
  // After the editor's own input handler, as a formula row's store reads.
  const onInput = (e: Event) => {
    if (e.target instanceof Node && host.contains(e.target)) read(true)
  }
  const onSelection = () => {
    if (document.activeElement === host) read(false)
  }
  // A reference's chip opened in place in the body (backlog #1640).
  const onFieldOpen = () => {
    read(true)
  }
  const stopAria = store.subscribe(() => {
    editorAria(host, store.getSnapshot(), handle.ids)
  })
  window.addEventListener('input', onInput)
  document.addEventListener('selectionchange', onSelection)
  host.addEventListener(FIELD_OPEN_EVENT, onFieldOpen)
  pointing.attach()
  read(false)
  return () => {
    pointing.detach()
    window.removeEventListener('input', onInput)
    document.removeEventListener('selectionchange', onSelection)
    host.removeEventListener(FIELD_OPEN_EVENT, onFieldOpen)
    stopAria()
    editorAria(host, CLOSED, handle.ids)
    store.dispose()
    handle.detach()
  }
}

/**
 * The editor's ARIA (2.11): a combobox's while the picker is open, its
 * highlighted row the active one; the signature named among the ids that
 * describe it while it shows, any other kept.
 */
function editorAria(el: HTMLElement, snapshot: FormulaAssistSnapshot, ids: FormulaAssistIds): void {
  const picker = snapshot.picker
  if (picker === null) {
    for (const name of ['aria-autocomplete', 'aria-expanded', 'aria-controls', 'aria-activedescendant']) el.removeAttribute(name)
  } else {
    el.setAttribute('aria-autocomplete', 'list')
    el.setAttribute('aria-expanded', 'true')
    el.setAttribute('aria-controls', ids.listbox)
    const row = picker.rows[picker.highlight]
    if (row === undefined) el.removeAttribute('aria-activedescendant')
    else el.setAttribute('aria-activedescendant', ids.option(row.key))
  }
  const described = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id !== '' && id !== ids.signature)
  if (snapshot.signature !== null) described.push(ids.signature)
  if (described.length === 0) el.removeAttribute('aria-describedby')
  else el.setAttribute('aria-describedby', described.join(' '))
}
