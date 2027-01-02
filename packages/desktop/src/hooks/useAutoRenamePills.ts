import { drawnEntry } from '../lib/drawn-rows.js'
import { useContext, useEffect } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { localDataService, rawLocalDataService } from '../services/local-data-service.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { drawReach, saysPrivate } from '../lib/private-mention.js'
import { contentToPlainText } from '../lib/render-links.js'

/** Whether the index holds the block, in the Trash or out of it. */
const isHeld = (id: string): Promise<boolean> => localDataService.getBlock(id).then(() => true, () => false)

// Keep inline-link pills in `el` in sync with their target blocks' current
// content. A pill is considered "default-labeled" when its text matches the
// target's content at first sight; auto-rename only updates such pills when
// the target is renamed. Pills whose label diverges from the target's
// content (e.g. a selection-mention link where the user kept the selected
// text as the label) are treated as custom and left alone.
//
// When `containingBlockId` is supplied, the hook also persists the renamed
// pill labels back to `blocks.content` for the containing block. Without
// this write-back, the DOM is correct in the live editor but the canonical
// content stored in SQLite still references the old labels — so when the
// containing block's row unmounts and remounts (hoist, navigation, search
// result open, …) the editor re-seeds from stale content and the old
// labels return.
export function useAutoRenamePills(
  ref: React.RefObject<HTMLElement | null>,
  containingBlockId?: string,
) {
  const { subscribe, bump } = useContext(DataVersionContext)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let cancelled = false
    const unsubs = new Map<string, () => void>()
    // Last target content we observed for each id, after marking custom
    // pills. Used to decide which pills track which renames.
    const lastSeen = new Map<string, string>()
    // And its other names then, to tell a swap from a rename.
    const lastNames = new Map<string, string[]>()

    // Persist the editor's current DOM (with freshly renamed pill labels)
    // back to the containing block's `content` field. Uses the raw service
    // so this side-effect doesn't enter the user's undo stack — the user
    // didn't perform the edit; the auto-rename is a passive sync.
    const persistContainingContent = () => {
      // A row its day draws from no block follows its Template row's text, and is written by no upkeep.
      if (!containingBlockId || drawnEntry(containingBlockId) !== undefined) return
      const canonical = serializeEditorDOM(el)
      void rawLocalDataService.updateBlock(containingBlockId, canonical, null).then(() => { bump() }).catch((e: unknown) => { console.error('[pills] saving a renamed pill failed', e) })
    }

    const refreshPillsFor = (id: string) => {
      if (cancelled) return
      // Trash status drives the dangling-link styling, independent of the
      // rename tracking below.
      const pillsOf = () => [...el.querySelectorAll<HTMLSpanElement>(`.inline-link[data-link-id="${CSS.escape(id)}"]`)]
      localDataService.isBlockTrashed(id).then(async trashed => {
        // A node in the Trash and one the index lacks answer alike, and only the second can be someone else's.
        const lacked = trashed && pillsOf().some(saysPrivate) && !(await isHeld(id))
        if (cancelled) return
        for (const pill of pillsOf()) drawReach(pill, lacked && saysPrivate(pill) ? 'private' : trashed ? 'gone' : 'here')
      }).catch(() => { /* why: a pill keeps its styling when the trash status can't be read. */ })
      // A link to the row it sits in keeps its label, as the main process
      // keeps it (`rewriteMentionLabels`). Following the row's own text fed
      // the label into the text it follows, and each save grew both, for
      // ever (TASKS.md, 2026-10-08).
      if (id === containingBlockId) return
      localDataService.getBlock(id).then(block => {
        if (cancelled) return
        // A pill's label is its target's text as plain text, the way the
        // main process writes it (`flattenOrgLabel`): links as their labels,
        // inline code as its text (C2).
        const newContent = contentToPlainText(block.content)
        if (!newContent) return
        const pills = el.querySelectorAll<HTMLSpanElement>(`.inline-link[data-link-id="${CSS.escape(id)}"]`)
        const prev = lastSeen.get(id)
        lastSeen.set(id, newContent)
        const names = block.aliases ?? []
        const prevNames = lastNames.get(id) ?? []
        lastNames.set(id, names)
        // Classify any not-yet-classified pills against the live content.
        // A pill whose text matches the canonical at first sight is a
        // default mention (will auto-rename on future canonical edits);
        // a pill whose text differs is a custom label (e.g. selection-
        // mention with deliberately-kept selected text). Server-side
        // label propagation (`update_block` in commands/blocks.rs) keeps
        // default-labeled pills' saved content in sync with the canonical,
        // so this classification is reliable across remounts — pills that
        // *should* be default will have matching saved labels by the
        // time we see them.
        pills.forEach(pill => {
          if (pill.dataset.labelTracksTarget !== undefined) return
          pill.dataset.labelTracksTarget = pill.textContent === newContent ? 'true' : 'false'
        })
        // One of the target's other names edited in place: the pills that
        // said it follow, as the main process relabels the rows it can't see
        // (docs/plans/other-names.md).
        if (prev !== undefined && prevNames.length === names.length) {
          const at = names.findIndex((n, i) => n !== prevNames[i])
          const from = prevNames[at]
          const to = names[at]
          const one = at !== -1 && names.every((n, i) => i === at || n === prevNames[i])
          if (one && from !== undefined && to !== undefined) {
            let relabelled = false as boolean
            pills.forEach(pill => {
              if (pill.dataset.labelTracksTarget === 'true' || pill.textContent !== from) return
              pill.textContent = to
              relabelled = true
            })
            if (relabelled) persistContainingContent()
          }
        }
        if (prev === undefined || prev === newContent) return
        // Target was renamed — propagate to pills that track its label.
        // Unless the old text became one of its other names: "Make main"
        // swapped the two, and a pill keeps its words, following that name
        // from now on (docs/plans/other-names.md). A name it had before is no
        // swap: typing a rename passes through its other names.
        const swapped = !prevNames.includes(prev) && names.includes(prev)
        let renamedAny = false as boolean
        pills.forEach(pill => {
          if (swapped && pill.dataset.labelTracksTarget === 'true' && pill.textContent === prev) {
            pill.dataset.labelTracksTarget = 'false'
            return
          }
          if (pill.dataset.labelTracksTarget === 'true' && pill.textContent !== newContent) {
            pill.textContent = newContent
            renamedAny = true
          }
        })
        if (renamedAny) persistContainingContent()
      }).catch(() => { /* why: a pill keeps its label when its target can't be read. */ })
    }

    const syncSubscriptions = () => {
      if (cancelled) return
      const pills = el.querySelectorAll<HTMLSpanElement>('.inline-link[data-link-id]')
      const currentIds = new Set<string>()
      pills.forEach(p => { if (p.dataset.linkId) currentIds.add(p.dataset.linkId) })
      for (const [id, unsub] of unsubs) {
        if (!currentIds.has(id)) { unsub(); unsubs.delete(id); lastSeen.delete(id); lastNames.delete(id) }
      }
      for (const id of currentIds) {
        if (!unsubs.has(id)) {
          unsubs.set(id, subscribe(`block:${id}`, () => { refreshPillsFor(id) }))
        }
        // Always re-run for the id so freshly-added pills pick up trash
        // status and label classification immediately.
        refreshPillsFor(id)
      }
    }

    syncSubscriptions()
    const observer = new MutationObserver(syncSubscriptions)
    observer.observe(el, { childList: true, subtree: true })

    return () => {
      cancelled = true
      observer.disconnect()
      for (const unsub of unsubs.values()) unsub()
      unsubs.clear()
    }
  }, [ref, subscribe, bump, containingBlockId])
}
