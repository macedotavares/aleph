import type { BlockWithPlacement, OutlineOp, RelabelReceipt } from '@aleph/shared'
import type { LocalDataService } from '../local-data-service.js'
import type { Batch, Command } from './types.js'
import { LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, displayTagName, isLongWriteCancelled, present } from '@aleph/shared'
import { getCursorOffset, setCursorAt, setEditorContent } from '../../lib/editor-dom.js'
import { contentToVisibleText, parseSoleFileLink } from '../../lib/render-links.js'
import { updateFileNodes } from '../../lib/file-nodes.js'
import { markTouched } from '../../lib/undo-mark.js'
import { touchedBy } from './touched.js'
import { skippedOnReplay } from './replay-skip.js'
import { ringRowBell } from '../../lib/row-bell.js'

/** A block id as a step's commands name it. */
const BLOCK_ID = /[0-9a-z]{8}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{12}/g

const CAPACITY = 500

type BumpFn = (topics?: string[], afterNotify?: () => void) => void

class HistoryStore {
  private past: Batch[] = []
  private future: Batch[] = []
  private active: Batch | null = null
  private busy = false
  private bumpFn: BumpFn = (_topics, afterNotify) => afterNotify?.()
  private rawService: LocalDataService | null = null
  private flushTextEditFn: () => void = () => {}
  private rebaseTextEditFn: (blockId: string, content: string) => void = () => {}
  // Where the last replayed text change ended, for the caret.
  private replayCaret: { blockId: string; offset: number } | null = null

  setBump(fn: BumpFn) {
    this.bumpFn = fn
  }

  // How a step made at the key replays at the key (P4, `../outline-edit.ts`).
  private replayAtKeyFn: ReplayAtKey | null = null

  setReplayAtKey(fn: ReplayAtKey) {
    this.replayAtKeyFn = fn
  }

  /**
   * Undo or redo a step made at the key, at the key: its ops built from its
   * commands, landed on what the window shows with the rows it kept, and
   * sent; the text it puts back written into its editors, and the caret put
   * back. False when the step holds a command the window can't rebuild
   * exactly (a wrapper, a merge, a relabel, a repeat), or the window can't
   * land it: the main process's replay then.
   */
  private replayedAtKey(batch: Batch, dir: 'undo' | 'redo'): boolean {
    if (batch.rows === undefined || this.replayAtKeyFn === null) return false
    const ops = replayOps(batch, dir, Date.now())
    if (ops === null) return false
    const landed = this.replayAtKeyFn(ops, batch.rows, batch.primaryBlockId, () => {
      // Refused: the step goes back where it was.
      if (dir === 'undo') {
        this.future = this.future.filter((b) => b !== batch)
        this.past.push(batch)
      } else {
        this.past = this.past.filter((b) => b !== batch)
        this.future.push(batch)
      }
    })
    if (!landed) return false
    this.replayCaret = null
    this.coalescerSuspend?.()
    try {
      for (const op of ops) {
        if (op.kind === 'text') {
          setBlockDomContent(op.blockId, op.content)
          this.rebaseTextEditFn(op.blockId, op.content)
          this.replayCaret = { blockId: op.blockId, offset: changeEnd(op.before, op.content) }
        } else if (op.kind === 'note') {
          setNoteDomContent(op.blockId, op.note)
        }
      }
    } finally {
      this.coalescerResume?.()
    }
    this.focusBatch(batch, dir)
    const touched = touchedBy(batch.commands)
    requestAnimationFrame(() => { markTouched(touched) })
    return true
  }

  /**
   * A step is open: its writes are under way, and what they changed lands
   * once it closes, with the bumps made inside it (EA6, `DataVersion`).
   */
  isBatching(): boolean {
    return this.active !== null
  }

  private closeListeners = new Set<() => void>()

  /** Hear each step close, once its writes are done. Returns the unsubscribe. */
  onStepClosed(fn: () => void): () => void {
    this.closeListeners.add(fn)
    return () => { this.closeListeners.delete(fn) }
  }

  private stepClosed(): void {
    for (const fn of this.closeListeners) fn()
  }

  setRawService(svc: LocalDataService) {
    this.rawService = svc
  }

  /** Coalescer registers itself so undo/redo can flush the active typing run. */
  setFlushTextEdit(fn: () => void) {
    this.flushTextEditFn = fn
  }

  /** And so a replayed text becomes the baseline of the typing after it. */
  setRebaseTextEdit(fn: (blockId: string, content: string) => void) {
    this.rebaseTextEditFn = fn
  }

  /** A text written outside the editors is the baseline of the typing after it. */
  rebaseText(blockId: string, content: string): void {
    this.rebaseTextEditFn(blockId, content)
  }

  /** Add a single command to the current batch (or start a one-shot batch). */
  run(command: Command, primaryBlockId: string | null = null): void {
    if (this.active) {
      this.active.commands.push(command)
      if (primaryBlockId && !this.active.primaryBlockId) {
        this.active.primaryBlockId = primaryBlockId
      }
      return
    }
    this.pushBatch({
      label: command.kind,
      commands: [command],
      primaryBlockId: primaryBlockId ?? primaryBlockIdForCommand(command),
    })
  }

  /**
   * Several commands as one step, recorded at once: they already ran. Joins
   * the open batch, if there is one, like `run`.
   */
  record(label: string, commands: Command[], primaryBlockId: string | null = null): void {
    if (commands.length === 0) return
    if (this.active) {
      for (const command of commands) this.run(command, primaryBlockId)
      return
    }
    this.pushBatch({ label, commands, primaryBlockId })
  }

  /**
   * A step made at the key (P4, docs/plans/p4-instant-row-move.md): its
   * commands recorded before their writes return, with where the caret
   * stood in `primaryBlockId`, as `batch` keeps it (`caretBefore`, for a
   * caller that rewrote the row before the step). Joins the open batch, if
   * there is one. Returns the step, for `dropStep` should the main process
   * refuse its edit; null when it joined another, which stays.
   */
  recordStep(label: string, commands: Command[], primaryBlockId: string | null, caretBefore?: number): Batch | null {
    if (commands.length === 0) return null
    if (this.active) {
      for (const command of commands) this.run(command, primaryBlockId)
      return null
    }
    const batch: Batch = { label, commands, primaryBlockId }
    const caret = caretBefore ?? caretIn(primaryBlockId)
    if (caret !== null) batch.caretBefore = caret
    this.pushBatch(batch)
    return batch
  }

  /**
   * A step whose edit the main process refused: gone from both stacks (P4).
   * An edit made on top of it is refused in its turn, since it names the row
   * where the refused one put it, and its step goes the same way.
   */
  dropStep(batch: Batch): void {
    this.past = this.past.filter((b) => b !== batch)
    this.future = this.future.filter((b) => b !== batch)
  }

  /**
   * What the typing just committed in `blockId` meant, as a command: a tag
   * row's new name is a rename of the tag. The typing's text change gives way
   * to it, so the two are one step; with no typing of that block on top,
   * `command` is a step of its own.
   */
  replaceTyping(blockId: string, command: Command): void {
    const top = this.past[this.past.length - 1]
    if (!this.active && top?.label === 'typing' && top.primaryBlockId === blockId) {
      top.commands = top.commands.filter((c) => !(c.kind === 'updateBlock' && c.blockId === blockId))
      top.commands.push(command)
      top.label = command.kind
      return
    }
    this.run(command, blockId)
  }

  /**
   * The typing that renamed `blockId`, on top, taken out: the step that
   * follows records the rename whole (a tag joined into another on its
   * rename, `commitTagName`), and its undo puts the name back.
   */
  dropTyping(blockId: string): void {
    const top = this.past[this.past.length - 1]
    if (this.active || top?.label !== 'typing' || top.primaryBlockId !== blockId) return
    top.commands = top.commands.filter((c) => !(c.kind === 'updateBlock' && c.blockId === blockId))
    if (top.commands.length === 0) this.past.pop()
  }

  hasRedo(): boolean {
    return this.future.length > 0
  }

  /**
   * A blank row a step made going away, as when a row made by Enter is left
   * empty: `remove` records into that step, so undo brings back no blank nobody
   * asked for. The step may lie below later ones that never touched the blank.
   * False, without running `remove`, otherwise or once something was undone.
   */
  async cleanUpCreation(
    blockId: string,
    placementId: string | null,
    remove: () => Promise<void>,
  ): Promise<boolean> {
    if (this.active || this.busy || this.future.length > 0) return false
    const touches = (b: Batch) => {
      const text = JSON.stringify(b.commands)
      return text.includes(blockId) || (placementId !== null && text.includes(placementId))
    }
    let at = -1
    for (let i = this.past.length - 1; i >= 0; i--) {
      const b = present(this.past[i])
      if (b.commands.some((c) => c.kind === 'createBlock' && c.blockId === blockId)) {
        at = i
        break
      }
      if (touches(b)) return false
    }
    if (at === -1) return false
    const made = present(this.past[at])
    this.past.splice(at, 1)
    this.active = made
    // Held while the removal records, so an undo can't move the stack under it.
    this.busy = true
    try {
      await remove()
    } catch (err) {
      this.past.splice(at, 0, made)
      throw err
    } finally {
      this.active = null
      this.busy = false
      this.stepClosed()
    }
    if (!madeOnly(made, blockId)) this.past.splice(at, 0, made)
    return true
  }

  /**
   * Fold into the step on top the earlier steps that only made and filled
   * `blockId`: its typing, and the `createBlock` that made it, taken out of
   * the step it sits in (the blank row the last Fields pick opened). For a
   * step that is one act to the user: a field added to a tag's Fields is the
   * row, its name and the bind, so one undo takes all three (the user's
   * answer, 2026-10-05). Steps that never touched the row are passed over,
   * as `cleanUpCreation` passes them; a step that touched it any other way
   * stops the walk, and what lies below it stays as it was.
   */
  absorbRow(blockId: string, placementId: string | null): void {
    if (this.active || this.busy || this.future.length > 0) return
    const top = this.past[this.past.length - 1]
    if (!top) return
    const names = (c: unknown) => {
      const text = JSON.stringify(c)
      return text.includes(blockId) || (placementId !== null && text.includes(placementId))
    }
    // Newest first; applied only once the walk ends.
    const taken: Command[][] = []
    const drop: number[] = []
    let creation: { at: number; rest: Command[] } | null = null
    for (let i = this.past.length - 2; i >= 0; i--) {
      const b = present(this.past[i])
      if (!names(b.commands)) continue
      if (b.label === 'typing' && b.commands.every((c) => c.kind === 'updateBlock' && c.blockId === blockId)) {
        taken.push(b.commands)
        drop.push(i)
        continue
      }
      const k = b.commands.findIndex((c) => c.kind === 'createBlock' && c.blockId === blockId)
      if (k !== -1) {
        const rest = b.commands.filter((_, j) => j !== k)
        if (!names(rest)) {
          taken.push([present(b.commands[k])])
          creation = { at: i, rest }
        }
      }
      break
    }
    if (taken.length === 0) return
    top.commands = [...taken.reverse().flat(), ...top.commands]
    if (creation !== null) {
      if (creation.rest.length === 0) drop.push(creation.at)
      else present(this.past[creation.at]).commands = creation.rest
    }
    for (const i of drop.sort((a, b) => b - a)) this.past.splice(i, 1)
  }

  /**
   * Group commands into one batch. Nested batches join the outer batch.
   * `primaryBlockId` is the block that should receive focus after a future
   * undo/redo replay (typically the active editor at the time of the action).
   * `caretBefore` is where the caret stood in it, for a caller that changed
   * the row's text before opening the step; others leave it to be read.
   */
  async batch<T>(
    label: string,
    fn: () => T | Promise<T>,
    primaryBlockId: string | null = null,
    caretBefore?: number,
  ): Promise<T> {
    if (this.active) {
      // Nested — join outer batch.
      return await fn()
    }
    this.active = { label, commands: [], primaryBlockId }
    // Where the caret stands now, unless the caller rewrote the row before
    // the step and says where it stood.
    const caret = caretBefore ?? caretIn(primaryBlockId)
    if (caret !== null) this.active.caretBefore = caret
    try {
      const result = await fn()
      const batch = this.active
      this.active = null
      if (batch.commands.length > 0) this.pushBatch(batch)
      this.stepClosed()
      return result
    } catch (err) {
      // On error, drop the partial batch (the forward ops that did run will
      // not be undoable from here). The user would have seen the error.
      this.active = null
      this.stepClosed()
      throw err
    }
  }

  private pushBatch(batch: Batch) {
    this.past.push(batch)
    if (this.past.length > CAPACITY) this.past.shift()
    this.future = []
  }

  async undo(): Promise<void> {
    if (this.busy) return
    // Flush any in-progress typing run so the latest characters are on the stack.
    this.flushTextEditFn()
    const batch = this.past.pop()
    // Nothing to undo: the key is heard, and refused, as a stale step is.
    if (!batch) {
      ringRowBell(document.activeElement)
      return
    }
    if (batch.stale) {
      ringRowBell(document.activeElement)
      return
    }
    if (this.replayedAtKey(batch, 'undo')) {
      this.future.push(batch)
      return
    }
    this.busy = true
    const at = this.reportStep('undo')
    try {
      const writes = await this.replayHoldingText(batch.commands, 'undo')
      this.future.push(batch)
      await this.land(batch, writes, 'undo')
    } catch (err) {
      // A large write cancelled (EA15d part 4): it rolled back, and the step stays where it was.
      if (!isLongWriteCancelled(err)) throw err
      this.past.push(batch)
    } finally {
      this.busy = false
      this.reportStep('undo', at)
    }
  }

  async redo(): Promise<void> {
    if (this.busy) return
    this.flushTextEditFn()
    const batch = this.future.pop()
    if (!batch) {
      ringRowBell(document.activeElement)
      return
    }
    if (batch.stale) {
      ringRowBell(document.activeElement)
      return
    }
    if (this.replayedAtKey(batch, 'redo')) {
      this.past.push(batch)
      return
    }
    this.busy = true
    const at = this.reportStep('redo')
    try {
      const writes = await this.replayHoldingText(batch.commands, 'redo')
      this.past.push(batch)
      await this.land(batch, writes, 'redo')
    } catch (err) {
      // A large write cancelled (EA15d part 4): it rolled back, and the step stays where it was.
      if (!isLongWriteCancelled(err)) throw err
      this.future.push(batch)
    } finally {
      this.busy = false
      this.reportStep('redo', at)
    }
  }

  /**
   * The step's start, and its end once given the start, for the activity
   * log: the writes it replays between are marked as its own. Sent and
   * forgotten; the calls arrive in order.
   */
  private reportStep(step: 'undo' | 'redo', startedAt?: number): number {
    const now = Date.now()
    const report = startedAt === undefined
      ? { kind: 'history' as const, at: now, step, phase: 'start' as const }
      : { kind: 'history' as const, at: startedAt, step, phase: 'end' as const, ms: now - startedAt }
    void this.rawService?.recordActivityEvent?.(report)?.catch(() => { /* why: an activity report that can't be sent is dropped; reporting never raises. */ })
    return now
  }

  /**
   * What a typed rename's labels changed, learned when the edit ended
   * (`settleLabels`): it joins the newest step that wrote the block's text
   * to the name the labels followed. Null says the labels changed nothing,
   * so undo relabels nothing either.
   */
  attachRelabel(blockId: string, content: string, receipt: RelabelReceipt | null): void {
    const batches = this.active ? [this.active, ...[...this.past].reverse()] : [...this.past].reverse()
    for (const batch of batches) {
      for (let i = batch.commands.length - 1; i >= 0; i--) {
        const cmd = present(batch.commands[i])
        if (cmd.kind !== 'updateBlock' || cmd.blockId !== blockId) continue
        if (cmd.after !== content) return
        cmd.labels = [...(cmd.labels ?? []), ...(receipt === null ? [] : [receipt])]
        return
      }
    }
  }

  /**
   * The blocks a reload changed outside Aleph (LR1, docs/plans/live-reload.md):
   * a step that names one would revert that edit, so it stays on its stack,
   * marked, and is dropped with the bell when undo or redo reaches it
   * (Miguel's answer of 2026-10-19). The other steps keep working.
   */
  forget(blockIds: readonly string[]): void {
    if (blockIds.length === 0) return
    const changed = new Set(blockIds)
    for (const batch of [...this.past, ...this.future]) {
      if (batch.stale) continue
      const named = JSON.stringify(batch.commands).match(BLOCK_ID) ?? []
      if (named.some((id) => changed.has(id))) batch.stale = true
    }
  }

  /** Drop all history. Caller-controlled; not invoked automatically today. */
  clear(): void {
    this.past = []
    this.future = []
    this.active = null
  }

  /**
   * Replay, with the text it puts back into editors held: a row's text
   * changes in the frame its lists land (`land`), so an undone split or
   * merge never shows a row's old text beside a row that hasn't come back
   * or gone yet (docs/plans/u3a-one-commit-edits.md).
   */
  private async replayHoldingText(commands: Command[], dir: 'undo' | 'redo'): Promise<Array<() => void>> {
    const writes: Array<() => void> = []
    heldDomWrites = writes
    try {
      await this.replay(commands, dir)
    } finally {
      heldDomWrites = null
    }
    return writes
  }

  /**
   * Land what the replay's writes changed (EA6: their change sets, the lists
   * on screen they name read in one call per level), and once the lists are
   * notified, write the held text into its editors and put the caret back,
   * before the frame paints. Then mark what the step changed.
   */
  private land(batch: Batch, writes: Array<() => void>, dir: 'undo' | 'redo'): Promise<void> {
    return new Promise((resolve) => {
      this.bumpFn(undefined, () => {
        try {
          // The writes fire `input`; the typing coalescer must not take them
          // for typing, as during the replay itself.
          this.coalescerSuspend?.()
          try {
            for (const write of writes) write()
          } finally {
            this.coalescerResume?.()
          }
          this.focusBatch(batch, dir)
          // The rows a step brings back mount in the commit after this.
          const touched = touchedBy(batch.commands)
          requestAnimationFrame(() => { markTouched(touched) })
        } finally {
          resolve()
        }
      })
    })
  }

  private async replay(commands: Command[], dir: 'undo' | 'redo'): Promise<void> {
    const svc = this.rawService
    if (!svc) return
    const ordered = dir === 'undo' ? [...commands].reverse() : commands
    this.replayCaret = null
    // Suppress the typing coalescer while we mutate the DOM. Replay dispatches
    // a synthetic `input` event from `setBlockDomContent` to reset each
    // block's autosave timer; that event would otherwise feed back into
    // `updateTextEdit` and create a phantom typing run that oscillates with
    // each subsequent undo.
    this.coalescerSuspend?.()
    try {
      for (let i = 0; i < ordered.length; i++) {
        const cmd = present(ordered[i])
        // A run of rows trashed together (a selection's Delete) goes back,
        // or again, in one call: 1,200 calls took ten seconds.
        if (cmd.kind === 'trashBlock' && ordered[i + 1]?.kind === 'trashBlock') {
          let end = i
          while (ordered[end + 1]?.kind === 'trashBlock') end++
          const ids = ordered.slice(i, end + 1).map((c) => (c as Extract<Command, { kind: 'trashBlock' }>).blockId)
          try {
            if (dir === 'undo') await svc.restoreBlocks(ids)
            else await svc.trashBlocks(ids)
          } catch (err) {
            skippedOnReplay('a run of trashed rows', ids.length, err) // why: a cancel stops the replay, a stale row is skipped
          }
          i = end
          continue
        }
        // A tag taken off a run of rows (a tag's delete) goes back, or off
        // again, in one call: 5,112 calls took 39.6 s at 100,000 nodes
        // (EA15b part 3, docs/plans/ea15-the-budgets.md).
        if (cmd.kind === 'removeTag') {
          const sameTag = (c: Command | undefined): c is Extract<Command, { kind: 'removeTag' }> => c?.kind === 'removeTag' && c.tag === cmd.tag
          let end = i
          while (sameTag(ordered[end + 1])) end++
          if (end > i) {
            const run = ordered.slice(i, end + 1) as Array<Extract<Command, { kind: 'removeTag' }>>
            try {
              if (dir === 'undo') {
                await svc.putTagBackOnBlocks(cmd.tag, run.map((c) => ({ blockId: c.blockId, ...(c.boxes === undefined ? {} : { boxes: c.boxes }) })))
              } else {
                // The box each took, for the next undo to give back as it was.
                const boxes = await svc.removeTagFromBlocks(cmd.tag, run.map((c) => c.blockId))
                run.forEach((c, k) => {
                  const taken = boxes?.[k]
                  if (taken !== undefined) c.boxes = taken
                })
              }
            } catch (err) {
              skippedOnReplay('a run of rows untagged', run.length, err) // why: a cancel stops the replay, a stale row is skipped
            }
            i = end
            continue
          }
        }
        try {
          await applyCommand(svc, cmd, dir)
          const text = replayedText(cmd, dir)
          if (text) {
            this.rebaseTextEditFn(text.blockId, text.to)
            this.replayCaret = { blockId: text.blockId, offset: changeEnd(text.from, text.to) }
          }
        } catch (err) {
          // Stale target (block trashed permanently, placement gone, etc.).
          // Skip and continue — the batch still travels between stacks so redo
          // remains symmetric.
          skippedOnReplay('a command', cmd, err) // why: a cancel stops the replay, a stale target is skipped
        }
      }
    } finally {
      this.coalescerResume?.()
    }
  }

  private coalescerSuspend: (() => void) | null = null
  private coalescerResume: (() => void) | null = null

  setCoalescerControls(suspend: () => void, resume: () => void) {
    this.coalescerSuspend = suspend
    this.coalescerResume = resume
  }

  // An undo puts the caret where it stood when the step began, so undoing
  // a Tab or an Enter leaves it at the offset you pressed the key at
  // (docs/plans/u3b-rows-undo-views.md, item 3). A step with no such place
  // (typing, recorded after the fact) and a redo put it where the text
  // changed, as in any Mac text field: after what was put back. Other steps
  // leave it at the end of the row.
  private focusBatch(batch: Batch, dir: 'undo' | 'redo') {
    const id = batch.primaryBlockId
    if (!id) return
    const caret = (dir === 'undo' ? batch.caretBefore : undefined)
      ?? (this.replayCaret?.blockId === id ? this.replayCaret.offset : null)
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-block-id="${cssEscape(id)}"]`)
      if (!el) return
      el.focus()
      if (caret !== null) {
        setCursorAt(el, caret)
        return
      }
      // Place caret at end without forcing a re-render.
      const range = document.createRange()
      const sel = window.getSelection()
      range.selectNodeContents(el)
      range.collapse(false)
      sel?.removeAllRanges()
      sel?.addRange(range)
    })
  }
}

/** How a step made at the key is replayed at the key (`../outline-edit.ts`'s `replayAtKey`). */
type ReplayAtKey = (
  ops: OutlineOp[],
  rows: ReadonlyMap<string, BlockWithPlacement>,
  primaryBlockId: string | null,
  refused: () => void,
) => boolean

/**
 * A step made at the key as the ops its undo or redo makes, in order, at
 * `at`; null when one command is none the window can rebuild exactly: a
 * wrapper (its node's row is the main process's), a relabel, a repeat, a
 * row brought back with rows moved into it (a merge's: its kept row counts
 * them already), a move whose row the step doesn't name.
 */
function replayOps(batch: Batch, dir: 'undo' | 'redo', at: number): OutlineOp[] | null {
  const rows = batch.rows ?? new Map<string, BlockWithPlacement>()
  const rowOf = (blockId: string) => [...rows.values()].find((r) => r.block.id === blockId)
  if (batch.commands.some((c) => c.kind === 'trashBlock') && batch.commands.some((c) => c.kind === 'movePlacement')) return null
  const ops: OutlineOp[] = []
  for (const c of dir === 'undo' ? [...batch.commands].reverse() : batch.commands) {
    const undo = dir === 'undo'
    switch (c.kind) {
      case 'movePlacement': {
        if (c.blockId === undefined) return null
        const [from, to] = undo
          ? [{ parentId: c.newParentId, position: c.newPos }, { parentId: c.oldParentId, position: c.oldPos }]
          : [{ parentId: c.oldParentId, position: c.oldPos }, { parentId: c.newParentId, position: c.newPos }]
        // Its fill from the row above: taken away by the undo, written again
        // by the redo with the same ids (docs/plans/field-from-parent.md).
        const fill = c.fill === undefined ? {} : undo ? { unfill: c.fill } : { fill: c.fill }
        ops.push({ kind: 'move', placementId: c.placementId, blockId: c.blockId, from, to, ...fill })
        break
      }
      case 'createBlock': {
        if (c.placementId === undefined || c.parentId === undefined || c.position === undefined) return null
        if (undo) ops.push({ kind: 'trash', blockId: c.blockId, placementId: c.placementId, parentId: c.parentId, made: true })
        else if (rows.has(c.placementId)) ops.push({ kind: 'restore', blockId: c.blockId, placementId: c.placementId, parentId: c.parentId, position: c.position })
        else return null
        break
      }
      case 'trashBlock': {
        const row = rowOf(c.blockId)
        if (row === undefined) return null
        const slot = { blockId: c.blockId, placementId: row.placement.id, parentId: row.placement.parentId }
        ops.push(undo ? { kind: 'restore', ...slot, position: row.placement.position } : { kind: 'trash', ...slot })
        break
      }
      case 'updateBlock': {
        if ((c.labels?.length ?? 0) > 0 || c.beforeKind !== c.afterKind) return null
        const [from, to] = undo ? [c.after, c.before] : [c.before, c.after]
        const origin = c.origin === undefined ? {} : { origin: undo ? { before: c.origin.after, after: c.origin.before } : c.origin }
        ops.push({ kind: 'text', blockId: c.blockId, content: to, before: from, at, ...origin })
        break
      }
      case 'setBlockNote': {
        const [from, to] = undo ? [c.after, c.before] : [c.before, c.after]
        ops.push({ kind: 'note', blockId: c.blockId, note: to, before: from, at })
        break
      }
      case 'pasteRows': {
        // A Duplicate copied at the key: each row it made, as the step kept
        // it, taken away (its rows first) or brought back (its rows after).
        const r = c.receipt
        if (r.placed.length > 0 || r.restored.length > 0 || r.replaced !== null || r.tagBlocks.length > 0) return null
        const made = r.created.map((m) => rows.get(m.placementId))
        if (made.some((row) => row === undefined)) return null
        for (const row of undo ? [...made].reverse() : made) {
          const slot = { blockId: present(row).block.id, placementId: present(row).placement.id, parentId: present(row).placement.parentId }
          ops.push(undo ? { kind: 'trash', ...slot, made: true } : { kind: 'restore', ...slot, position: present(row).placement.position })
        }
        break
      }
      case 'setTaskState': {
        if (c.repeat !== undefined && c.repeat !== null) return null
        const [from, to] = undo ? [c.after, c.before] : [c.before, c.after]
        ops.push({ kind: 'task', blockId: c.blockId, before: from, after: to, at, ...(undo && c.fields !== undefined ? { fields: c.fields } : {}) })
        break
      }
      default:
        return null
    }
  }
  return ops
}

/**
 * Whether a step did nothing but make `blockId` and take it away again, with
 * the wrapper a clone needed to hold it, now collapsed.
 */
function madeOnly(batch: Batch, blockId: string): boolean {
  const collapsed = new Set(
    batch.commands.flatMap((c) => (c.kind === 'convertToClone' ? [c.containerBlockId] : [])),
  )
  return batch.commands.every(
    (c) =>
      ('blockId' in c && c.blockId === blockId) ||
      (c.kind === 'reifyPlacementToWrapper' && collapsed.has(c.wrapperBlockId)) ||
      (c.kind === 'convertToClone' && collapsed.has(c.containerBlockId)),
  )
}

/** The text a replayed command wrote to a block, and what it replaced. */
function replayedText(cmd: Command, dir: 'undo' | 'redo'): { blockId: string; from: string; to: string } | null {
  if (cmd.kind === 'updateBlock') {
    return dir === 'undo'
      ? { blockId: cmd.blockId, from: cmd.after, to: cmd.before }
      : { blockId: cmd.blockId, from: cmd.before, to: cmd.after }
  }
  if (cmd.kind === 'renameTag') {
    const [from, to] = dir === 'undo' ? [cmd.after, cmd.before] : [cmd.before, cmd.after]
    return { blockId: cmd.blockId, from: displayTagName(from), to: displayTagName(to) }
  }
  if (cmd.kind === 'linkUnlinkedMention') {
    return dir === 'undo'
      ? { blockId: cmd.blockId, from: cmd.afterContent, to: cmd.beforeContent }
      : { blockId: cmd.blockId, from: cmd.beforeContent, to: cmd.afterContent }
  }
  return null
}

/** Where the changed stretch ends in `to`'s visible text: after what came back. */
function changeEnd(from: string, to: string): number {
  const a = contentToVisibleText(from)
  const b = contentToVisibleText(to)
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  const room = Math.min(a.length, b.length) - prefix
  while (suffix < room && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++
  return b.length - suffix
}

/** The caret's offset in `blockId`'s editor, when the caret is there. */
function caretIn(blockId: string | null): number | null {
  if (blockId === null || typeof document === 'undefined') return null
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el.dataset.blockId !== blockId) return null
  return getCursorOffset(el)
}

/** A path's last segment: an attachment's file name. */
function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/**
 * Block texts written outside the editors (a rename's links): every open
 * editor of each block shows its new text, which is the baseline the typing
 * after it is measured from.
 */
export function mirrorBlockTexts(texts: ReadonlyArray<{ id: string; content: string }>, rebase: (id: string, content: string) => void): void {
  // A file node's chip is drawn from the registry: it learns the new file
  // first, or the redrawn editors would write the old name back.
  updateFileNodes(texts.map((t) => ({ id: t.id, file: parseSoleFileLink(t.content) })))
  for (const t of texts) {
    rebase(t.id, t.content)
    setBlockDomContent(t.id, t.content)
  }
}

function cssEscape(s: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(s)
  return s.replace(/"/g, '\\"')
}

function primaryBlockIdForCommand(cmd: Command): string | null {
  switch (cmd.kind) {
    case 'renameAsset':
      return cmd.blocks[0] ?? null
    case 'updateBlock':
    case 'createBlock':
    case 'trashBlock':
    case 'restoreFromTrash':
    case 'addTag':
    case 'removeTag':
    case 'setBlockKind':
    case 'setCodeHeader':
    case 'setBlockNote':
    case 'setOtherNames':
    case 'restoreNames':
    case 'setTaskState':
    case 'setSearchQuery':
    case 'setBlockView':
    case 'linkUnlinkedMention':
      return cmd.blockId
    case 'createPlacement':
    case 'removePlacement':
      return cmd.blockId
    case 'movePlacement':
      return null
    case 'addPropertyValue':
    case 'removePropertyValue':
    case 'reorderPropertyValues':
    case 'rebindPropertyValueRef':
    case 'addTagProperty':
    case 'removeTagProperty':
    case 'setTagPropertyRequired':
    case 'reorderTagProperties':
      return null
    case 'updatePropertyDefinition':
      // The definition IS a block, so focus can land on it.
      return cmd.id
    case 'setTagFieldSetting':
      return cmd.propertyId
    case 'setTagColor':
    case 'setDateValue':
    case 'setClippingsTag':
    case 'setOwnTagRole':
      return null
    case 'bindTypedFieldRow':
      return cmd.bound.placeholderId
    case 'promoteAdhocKey':
      return cmd.receipt.definitionId
    case 'renameTag':
      return cmd.blockId
    case 'setTagExtends':
    case 'setTagChildTag':
    case 'setTagTask':
    case 'restoreTaskBoxes':
    case 'fillFieldDefault':
      return null
    case 'clearTemplateMarks':
      return cmd.marks[0]?.blockId ?? null
    case 'connectionStep':
      return null
    case 'dissolveLibraryNode':
      return cmd.receipt.blockId
    case 'restoreVersion':
      return cmd.pageId
    case 'hideBlockField':
      return cmd.receipt.blockId
    case 'pasteRows':
      return cmd.receipt.created[0]?.blockId ?? cmd.receipt.placed[0]?.blockId ?? cmd.receipt.restored[0]?.blockId ?? null
    case 'convertToClone':
      return cmd.containerBlockId
    case 'reifyPlacementToWrapper':
      return cmd.wrapperBlockId
  }
}

async function applyCommand(
  svc: LocalDataService,
  cmd: Command,
  dir: 'undo' | 'redo',
): Promise<void> {
  switch (cmd.kind) {
    case 'renameAsset': {
      // The file goes back to its name, or to the next free one if that was
      // taken since; redo goes on from wherever undo left it.
      const [from, to] = dir === 'undo' ? [cmd.to, cmd.from] : [cmd.from, cmd.to]
      const renamed = await svc.renameAsset(from, fileNameOf(to))
      if (dir === 'undo') cmd.from = renamed.relPath
      else cmd.to = renamed.relPath
      mirrorBlockTexts(renamed.touched, (id, content) => { historyStore.rebaseText(id, content) })
      return
    }
    case 'updateBlock': {
      const target = dir === 'undo' ? cmd.before : cmd.after
      const targetKind = dir === 'undo' ? cmd.beforeKind : cmd.afterKind
      // An origin the step set goes back with its text (F6).
      const origin = cmd.origin === undefined ? undefined : dir === 'undo' ? { before: cmd.origin.after, after: cmd.origin.before } : cmd.origin
      if (dir === 'undo' && cmd.labels !== undefined) {
        // The labels the rename changed go back as they were, and only
        // those (docs/plans/clones-pills-links.md).
        await svc.updateBlock(cmd.blockId, target, targetKind, { keepLabels: true, ...(origin !== undefined ? { origin } : {}) })
        for (const receipt of [...cmd.labels].reverse()) await svc.restoreLabels(receipt)
      } else {
        if (origin !== undefined) await svc.updateBlock(cmd.blockId, target, targetKind, { origin })
        else await svc.updateBlock(cmd.blockId, target, targetKind)
        if (dir === 'redo') {
          const receipt = await svc.takeRelabelReceipt(cmd.blockId)
          cmd.labels = receipt ? [receipt] : []
        }
      }
      // Mirror the change to any rendered editor for the same block so
      // contenteditable doesn't repaint the stale text on the next React tick.
      setBlockDomContent(cmd.blockId, target)
      return
    }
    case 'createBlock': {
      // A row an undo takes away is gone for good, and Redo makes it again
      // (your answer of 2026-11-13, take-away.ts): to the trash only when
      // something else holds it by then.
      if (dir === 'undo') {
        await svc.takeAwayMade(cmd.blockId)
      } else {
        await svc.restoreBlock(cmd.blockId)
      }
      return
    }
    case 'trashBlock': {
      if (dir === 'undo') {
        await svc.restoreBlock(cmd.blockId)
      } else {
        await svc.trashBlock(cmd.blockId)
      }
      return
    }
    case 'restoreFromTrash': {
      if (dir === 'undo') await svc.trashBlock(cmd.blockId)
      else await svc.restoreBlock(cmd.blockId)
      return
    }
    case 'createPlacement': {
      if (dir === 'undo') {
        await svc.removePlacement(cmd.placementId)
      } else {
        // The placement again at the same coordinates, under the id it had.
        await svc.createPlacement(cmd.blockId, cmd.parentId, cmd.position, cmd.isReference, cmd.placementId)
      }
      return
    }
    case 'removePlacement': {
      if (dir === 'undo') {
        // Back under the id it had, so every step that names it still does.
        await svc.createPlacement(cmd.blockId, cmd.parentId, cmd.position, cmd.isReference, cmd.placementId)
      } else {
        await svc.removePlacement(cmd.placementId)
      }
      return
    }
    case 'movePlacement': {
      const parent = dir === 'undo' ? cmd.oldParentId : cmd.newParentId
      const pos = dir === 'undo' ? cmd.oldPos : cmd.newPos
      // Moving a plain block into Properties made it a property; undoing
      // that is the one move out of Properties the main process allows.
      const undoingPromotion =
        dir === 'undo' && cmd.newParentId === PROPERTIES_BLOCK_ID && cmd.oldParentId !== PROPERTIES_BLOCK_ID
      // A row moved out of the Library (an orphan to Home) goes back: the
      // one move into the Library the main process allows.
      const restoringLibrary =
        dir === 'undo' && cmd.oldParentId === LIBRARY_BLOCK_ID && cmd.newParentId !== LIBRARY_BLOCK_ID
      // Undo takes the move's fill away; redo fills again, the same ids.
      if (cmd.fill === undefined) await svc.movePlacement(cmd.placementId, parent, pos, undoingPromotion, restoringLibrary)
      else await svc.movePlacement(cmd.placementId, parent, pos, undoingPromotion, restoringLibrary, dir === 'undo' ? { unfill: cmd.fill } : { fill: cmd.fill })
      return
    }
    case 'addTag': {
      if (dir === 'undo') {
        // The values its fields' defaults wrote (FD4) go first.
        for (const id of cmd.receipt?.defaulted ?? []) await svc.removePropertyValue(id).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
        await svc.removeTag(cmd.blockId, cmd.tag)
        // What the tag made goes with it: the Template's rows for good, as
        // an undo takes a made row (take-away.ts), then the tag's block if
        // it was new, for good while nothing holds it, else to the trash.
        // Each alone, so one gone already doesn't keep the rest.
        for (const id of cmd.receipt?.seeded ?? []) await svc.takeAwayMade(id).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
        // The rows the block kept out before the tag came on, kept out again.
        if ((cmd.receipt?.undeclined?.length ?? 0) > 0) await svc.restoreTemplateDeclines(cmd.blockId, present(present(cmd.receipt).undeclined))
        if (cmd.receipt?.tagBlockCreated) await svc.takeAwayMade(cmd.receipt.tagBlockCreated).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
      } else {
        // The tag the undo took away comes back first, with its id and its
        // colour, so the tag is made again as it was.
        const made = cmd.receipt?.tagBlockCreated ?? null
        if (made !== null) await svc.restoreBlock(made).catch(() => { /* why: a block that can't be restored is made again by the addTag below. */ })
        cmd.receipt = await svc.addTag(cmd.blockId, cmd.tag)
        if (made !== null && cmd.receipt !== undefined && cmd.receipt !== null) cmd.receipt = { ...cmd.receipt, tagBlockCreated: made }
      }
      return
    }
    case 'removeTag': {
      if (dir === 'undo') {
        // Only the tag comes back. Taking it off kept the Template's rows;
        // any the tag seeds again, because they were deleted before, go.
        const added = await svc.addTag(cmd.blockId, cmd.tag)
        for (const id of added?.seeded ?? []) await svc.takeAwayMade(id).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
        // And the rows the block kept out stay out: the tag came back, as it was.
        if ((added?.undeclined?.length ?? 0) > 0) await svc.restoreTemplateDeclines(cmd.blockId, present(present(added).undeclined))
        // Nor any default: the fields kept their values when it came off.
        for (const id of added?.defaulted ?? []) await svc.removePropertyValue(id).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
        // The box the tag took, back as it was: re-tagging gives an
        // unticked one (T9).
        if (cmd.boxes && cmd.boxes.length > 0) {
          await svc.undoTagTask(null, { before: null, after: null, boxes: cmd.boxes, fields: [] })
        }
      } else {
        cmd.boxes = await svc.removeTag(cmd.blockId, cmd.tag)
      }
      return
    }
    case 'addTagProperty': {
      if (dir === 'undo') await svc.removeTagProperty(cmd.tag, cmd.propertyId)
      else await svc.addTagProperty(cmd.tag, cmd.propertyId)
      return
    }
    case 'updatePropertyDefinition': {
      await svc.updatePropertyDefinition(cmd.id, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setTagFieldSetting': {
      await svc.setTagFieldSetting(cmd.propertyId, cmd.tag, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setTagPropertyRequired': {
      await svc.updateTagPropertyRequired(
        cmd.tag,
        cmd.propertyId,
        dir === 'undo' ? cmd.before : cmd.after,
      )
      return
    }
    case 'reorderTagProperties': {
      await svc.reorderTagProperties(cmd.tag, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setTagExtends': {
      if (dir === 'undo') {
        await svc.setTagExtends(cmd.tagId, cmd.before)
        for (const id of cmd.seeded) await svc.takeAwayMade(id).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
        // The boxes the change gave or took, as they were (T9).
        if (cmd.tasks) await svc.undoTagTask(null, cmd.tasks)
      } else {
        const again = await svc.setTagExtends(cmd.tagId, cmd.after)
        cmd.seeded = again.seeded
        cmd.tasks = again.tasks
      }
      return
    }
    case 'setTagTask': {
      if (dir === 'undo') await svc.undoTagTask(cmd.tagId, cmd.receipt)
      else cmd.receipt = await svc.setTagTask(cmd.tagId, cmd.receipt.after)
      return
    }
    case 'restoreTaskBoxes': {
      if (dir === 'undo') await svc.undoTagTask(null, cmd.receipt)
      return
    }
    case 'fillFieldDefault': {
      if (dir === 'undo') {
        for (const id of cmd.written) await svc.removePropertyValue(id).catch(() => { /* why: each alone, so one gone already doesn't keep the rest. */ })
      } else {
        cmd.written = await svc.fillFieldDefault(cmd.propertyId)
      }
      return
    }
    case 'setTagColor': {
      await svc.setTagColor(cmd.tagId, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setDateValue': {
      const repeat = cmd.repeat === undefined ? undefined : dir === 'undo' ? { before: cmd.repeat.after, after: cmd.repeat.before } : cmd.repeat
      await svc.setDatePropertyValue(cmd.valueId, dir === 'undo' ? cmd.before : cmd.after, dir === 'undo' ? cmd.after : cmd.before, repeat)
      return
    }
    case 'setClippingsTag': {
      await svc.setClippingsTag(dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setOwnTagRole': {
      await svc.setOwnTagRole(cmd.role, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setTagChildTag': {
      await svc.setTagChildTag(cmd.tagId, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'clearTemplateMarks': {
      if (dir === 'undo') await svc.restoreTemplateMarks(cmd.marks)
      else await svc.clearTemplateMarks(cmd.marks.map((m) => m.blockId))
      return
    }
    case 'bindTypedFieldRow': {
      if (dir === 'undo') {
        await svc.unbindTypedFieldRow(cmd.bound)
      } else {
        // A picked bind may have an empty row, so it binds the same definition
        // by id. A bind that MINTED its definition had it trashed by the undo,
        // so it binds by name again and mints afresh.
        const again = await svc.bindTypedFieldRow(
          cmd.bound.placeholderId,
          cmd.bound.defWasCreated ? null : cmd.bound.defId,
        )
        // The receipt is only good for the run that produced it: the second
        // bind mints fresh placement ids. Keep the command pointing at what
        // is actually on disk so the next undo reverses the right rows.
        if (again !== null) cmd.bound = again
      }
      return
    }
    case 'hideBlockField': {
      if (dir === 'undo') await svc.unhideBlockField(cmd.receipt)
      else cmd.receipt = await svc.hideBlockField(cmd.receipt.blockId, cmd.receipt.propertyId)
      return
    }
    case 'restoreVersion': {
      if (dir === 'undo') await svc.undoRestoreVersion(cmd.receipt)
      else await svc.redoRestoreVersion(cmd.receipt)
      // The rows on screen show the text they take back.
      const rows = cmd.receipt[dir === 'undo' ? 'before' : 'after']['blocks'] ?? []
      mirrorBlockTexts(
        rows.map((r) => ({ id: String(r['id']), content: typeof r['content'] === 'string' ? r['content'] : '' })),
        (id, content) => { historyStore.rebaseText(id, content) },
      )
      return
    }
    case 'dissolveLibraryNode': {
      if (dir === 'undo') await svc.undissolveLibraryNode(cmd.receipt)
      else cmd.receipt = await svc.dissolveLibraryNode(cmd.receipt.blockId, cmd.receipt.everywhere !== undefined)
      // The rows it rewrote show the text they take, open in an editor too,
      // so leaving one writes nothing back over it (01a1fc2e-e39b).
      mirrorBlockTexts(
        [...cmd.receipt.standIns, ...cmd.receipt.mentions].map((r) => ({ id: r.blockId, content: dir === 'undo' ? r.before : r.after })),
        (id, content) => { historyStore.rebaseText(id, content) },
      )
      return
    }
    case 'pasteRows': {
      // The main process takes the paste back, or puts it back with the same
      // IDs; a clone it places again gets a fresh placement, in the receipt.
      if (dir === 'undo') await svc.undoPasteRows(cmd.receipt)
      else cmd.receipt = await svc.redoPasteRows(cmd.receipt)
      return
    }
    case 'promoteAdhocKey': {
      if (dir === 'undo') await svc.unpromoteAdhocKey(cmd.receipt)
      else cmd.receipt = await svc.promoteAdhocKey(cmd.receipt.key)
      return
    }
    case 'renameTag': {
      if (dir === 'undo') await svc.renameTag(cmd.after, cmd.before)
      else await svc.renameTag(cmd.before, cmd.after)
      // The rename moved the tag's own row too; its editor shows the name.
      setBlockDomContent(cmd.blockId, displayTagName(dir === 'undo' ? cmd.before : cmd.after))
      return
    }
    case 'removeTagProperty': {
      // Inverse calls addTagProperty: the tagged blocks read the field
      // again, and a filled one reads 'tag' again, its values kept (P3).
      // Symmetric with the remove path.
      if (dir === 'undo') await svc.addTagProperty(cmd.tag, cmd.propertyId)
      else await svc.removeTagProperty(cmd.tag, cmd.propertyId)
      return
    }
    case 'setBlockKind': {
      const target = dir === 'undo' ? cmd.before : cmd.after
      await svc.setBlockKind(cmd.blockId, target)
      if (dir === 'undo' && cmd.beforeHeader !== undefined) await svc.setCodeHeader(cmd.blockId, cmd.beforeHeader)
      return
    }
    case 'setCodeHeader': {
      await svc.setCodeHeader(cmd.blockId, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setOtherNames': {
      // A name the step renamed is renamed back, and its labels with it.
      const target = dir === 'undo' ? cmd.before : cmd.after
      const renamed = dir === 'undo' ? cmd.renamed.map(({ from, to }) => ({ from: to, to: from })) : cmd.renamed
      await svc.setOtherNames(cmd.blockId, target, renamed)
      return
    }
    case 'restoreNames': {
      const target = dir === 'undo' ? cmd.before : cmd.after
      await svc.restoreNames(cmd.blockId, target.content, target.names)
      setBlockDomContent(cmd.blockId, target.content)
      return
    }
    case 'setBlockNote': {
      const target = dir === 'undo' ? cmd.before : cmd.after
      await svc.setBlockNote(cmd.blockId, target)
      setNoteDomContent(cmd.blockId, target)
      return
    }
    case 'connectionStep': {
      // An undo as you; a redo as the app that made it (docs/plans/mcp-and-api.md).
      await svc.applyConnectionOps(dir === 'undo' ? cmd.step.undo : cmd.step.redo, dir === 'undo' ? null : cmd.step.app)
      return
    }
    case 'setTaskState': {
      if (dir === 'undo') {
        await svc.setTaskState(cmd.blockId, cmd.before)
        // A tick set the fields a tag maps the box onto; put back what
        // they held (T9), Doing and all.
        if (cmd.fields && cmd.fields.length > 0) await svc.restoreTaskFields(cmd.fields)
        // A tick on a repeating task moved its dates on (DT3).
        if (cmd.repeat) await svc.undoRepeat(cmd.repeat)
      } else {
        const change = await svc.setTaskState(cmd.blockId, cmd.after)
        cmd.fields = change.fields
        cmd.repeat = change.repeat
      }
      return
    }
    case 'setBlockView': {
      await svc.setBlockView(cmd.blockId, dir === 'undo' ? cmd.before : cmd.after)
      return
    }
    case 'setSearchQuery': {
      const target = dir === 'undo' ? cmd.before : cmd.after
      if (target) await svc.setSearchQuery(cmd.blockId, target)
      // null target on undo means there was no prior query — leave the row
      // alone; turning the kind back off is a separate command.
      return
    }
    case 'addPropertyValue': {
      if (dir === 'undo') {
        await svc.removePropertyValue(cmd.valueId)
      } else {
        // The value comes back under its first id, as a redone row does
        // (createBlock): the commands after it in the step, a reorder
        // among them, name that id. An undo took the row away whole, so
        // the id is free.
        const created = await svc.addPropertyValue(cmd.field, cmd.value, cmd.refBlockId, cmd.valueId)
        cmd.valueId = created.id
      }
      return
    }
    case 'removePropertyValue': {
      if (dir === 'undo') {
        const created = cmd.trashed !== null
          ? await svc.restoreRemovedValue(cmd.field, cmd.value, cmd.refBlockId, cmd.trashed)
          : await svc.addPropertyValue(cmd.field, cmd.value, cmd.refBlockId)
        cmd.valueId = created.id
      } else {
        cmd.trashed = (await svc.removePropertyValue(cmd.valueId, true)).trashed
      }
      return
    }
    case 'reorderPropertyValues': {
      const target = dir === 'undo' ? cmd.before : cmd.after
      await svc.reorderPropertyValues(cmd.propertyId, target)
      return
    }
    case 'rebindPropertyValueRef': {
      // A node the other direction put in the Trash (the value it held
      // before, when nothing else held it) comes back as the value takes it.
      if (dir === 'undo') {
        if (cmd.oldRefBlockId !== null) {
          // A value the pick listed in the Trash comes back with the text it held at the pick.
          const back = await svc.rebindPropertyValueRef(cmd.valueId, cmd.oldRefBlockId, cmd.oldLabel, (cmd.trashedOld ?? null) !== null, { back: cmd.replacedOld ?? null })
          cmd.trashedNew = back.trashed
        }
      } else {
        const again = await svc.rebindPropertyValueRef(cmd.valueId, cmd.newRefBlockId, cmd.newLabel, (cmd.trashedNew ?? null) !== null, { entered: cmd.entered ?? null })
        cmd.trashedOld = again.trashed
        cmd.replacedOld = again.replaced ?? null
      }
      return
    }
    case 'convertToClone': {
      if (dir === 'undo') {
        // The container made again as it was, or brought back from the
        // trash, then the placements we created peeled off.
        if (cmd.removed != null) await svc.restoreRemovedRow(cmd.removed)
        else await svc.restoreBlock(cmd.containerBlockId)
        if (cmd.newPlacementWasCreated) {
          try { await svc.removePlacement(cmd.newPlacementId) } catch { /* why: a placement gone already needs no peeling. */ }
        }
      } else {
        // Replay forward via the raw API. The placement it adds may be a new
        // one; the next undo peels off whichever it is.
        const result = await svc.convertToClone(cmd.containerPlacementId, cmd.referencedBlockId)
        cmd.newPlacementId = result.placement.id
        cmd.removed = result.removed
      }
      return
    }
    case 'linkUnlinkedMention': {
      const target = dir === 'undo' ? cmd.beforeContent : cmd.afterContent
      await svc.updateBlock(cmd.blockId, target, null)
      setBlockDomContent(cmd.blockId, target)
      return
    }
    case 'reifyPlacementToWrapper': {
      if (dir === 'undo') {
        // Collapse the wrapper back into a placement of the canonical. The
        // wrapper must be empty for this to be the right inverse — handlers
        // that record `reifyPlacementToWrapper` always pair it with the
        // child-creation that follows, both inside the same batch, so undo
        // pops the child first and then runs this.
        // As it was: the node's own placement, or a reference. Always a
        // reference used to turn the node's own place into a mention's.
        await svc.convertToClone(cmd.placementId, cmd.canonicalBlockId, cmd.wasReference)
      } else {
        // Redo mints a fresh wrapper id. Update the captured id so a future
        // undo targets the right block.
        const result = await svc.reifyPlacementToWrapper(cmd.placementId)
        cmd.wrapperBlockId = result.block.id
      }
      return
    }
  }
}

/** While a replay runs, its editor writes wait here for `land`. */
let heldDomWrites: Array<() => void> | null = null

function setBlockDomContent(blockId: string, content: string): void {
  if (heldDomWrites !== null) {
    heldDomWrites.push(() => { setBlockDomContent(blockId, content) })
    return
  }
  // An editor: a clone at rest is a pill widget, which draws its text from
  // the block, and whose DOM is React's (docs/plans/clones-pills-links.md).
  const el = document.querySelector<HTMLDivElement>(`[data-block-id="${cssEscape(blockId)}"]:not([data-pill-widget])`)
  if (!el) return
  // Rebuild the DOM via setEditorContent so `[[id:UUID][label]]` segments
  // become atomic pill spans again. A plain `textContent = content` dump
  // worked for trivial text-only blocks but exposed the raw link syntax
  // inside any block whose content held a mention — most visible during
  // undo in pill edit mode, where the freshly-undone content lost its
  // pill structure.
  setEditorContent(el, content)
  // Reset autosave timer with the new content. Don't focus here — the store
  // focuses the primary block once at the end of the batch.
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * The note twin of `setBlockDomContent`: every open note editor of the block.
 * Each is a textarea, whose shown text is its `value`: once typed into, it
 * no longer follows `textContent`, and the input event below would save the
 * old note straight back.
 */
function setNoteDomContent(blockId: string, note: string): void {
  if (heldDomWrites !== null) {
    heldDomWrites.push(() => { setNoteDomContent(blockId, note) })
    return
  }
  document
    .querySelectorAll<HTMLTextAreaElement>(`textarea[data-note-for="${cssEscape(blockId)}"]`)
    .forEach((el) => {
      el.value = note
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
}

export const historyStore = new HistoryStore()
