import { openingRow } from './useDrawnTemplate.js'
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { isRemoteRowId, type ActivityVia, type CalendarPath } from '@aleph/shared'
import { morphOrigin, recordMorphOrigin, rekeyMorphOrigin } from '../lib/hoist-morph.js'
import { keepsOwnPath, resultSolePlace } from '../lib/paths.js'
import { parseSoleLink } from '../lib/render-links.js'
import { jumpPlace, seenPathFrom, useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { publicNodeOf } from '../services/public-node-page.js'
import { recordConvertToClone } from '../services/history/index.js'
import { usePrefetchPage } from './usePrefetchPage.js'
import { present } from '@aleph/shared'

/**
 * The node a row stands for when its whole text is one link and nothing is
 * under it, as a clone pill does, someone's public node included; null for any
 * other row.
 */
async function standInTarget(blockId: string): Promise<string | null> {
  try {
    const block = await localDataService.getBlock(blockId)
    if ((block.kind ?? null) !== null) return null
    const link = parseSoleLink(block.content)
    if (link === null) return await publicNodeOf(block)
    if (link.id === blockId) return null
    return (await localDataService.getChildren(blockId)).length === 0 ? link.id : null
  } catch {
    // why: a block gone meanwhile stands in for nothing; the hoist opens the block asked for.
    return null
  }
}

/**
 * The one place a search's result opens through, when the walk to it ends at
 * a search node and the result has exactly one other place; null for any
 * other walk, and for a result with several places or none.
 */
async function searchResultPlace(blockId: string, walk: string[] | null): Promise<{ stack: string[]; pathFrom: number } | null> {
  const parentId = walk?.[walk.length - 1]
  if (parentId === undefined || walk?.includes(blockId) === true) return null
  try {
    if ((await localDataService.getBlock(parentId)).kind !== 'search') return null
    return resultSolePlace(await localDataService.getBlockBreadcrumbs(blockId))
  } catch {
    // why: gone meanwhile; the walk through the search stands.
    return null
  }
}

/** The part of the continuous calendar's handle a hoist reads: a day's walk. */
interface DayPath {
  pathTo: (dayId: string) => string[] | null
}

interface HoistNavigationArgs {
  rootId: string
  initialHoistId: string | undefined
  initialHoistStack: string[] | undefined
  initialPathFrom: number | undefined
  stream: boolean
  dayStreamRef: RefObject<DayPath | null>
}

/**
 * The outliner's hoist: which page it shows and the path to it, kept in step
 * with the navigation view, and the ways to move between pages (a hoist, a
 * crumb, a day, a References path, Cmd+., up a level, the page moved).
 */
export function useHoistNavigation({ rootId, initialHoistId, initialHoistStack, initialPathFrom, stream, dayStreamRef }: HoistNavigationArgs) {
  const { view, navigateToBlock, navigateBack, crossFade } = useNavigationContext()
  const { bump } = useDataVersion()
  const prefetchPage = usePrefetchPage()
  const [hoistedBlockId, setHoistedBlockId] = useState<string>(initialHoistId ?? rootId)
  const [hoistStack, setHoistStack] = useState<string[]>(initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : []))
  // Where the way you came starts in the stack: the breadcrumbs draw from
  // here (docs/plans/library-out-of-paths.md, §1).
  const [pathFrom, setPathFrom] = useState<number>(initialPathFrom ?? 0)

  const hoistedRef = useRef(hoistedBlockId)
  hoistedRef.current = hoistedBlockId
  const hoistStackRef = useRef(hoistStack)
  hoistStackRef.current = hoistStack
  const pathFromRef = useRef(pathFrom)
  pathFromRef.current = pathFrom

  // Sync internal hoist state from the navigation view so browser-style
  // back/forward updates the outliner. The outliner key is stable per rootId,
  // so it isn't remounted on in-section hoist changes. The same block can
  // come back with another path: walked to, then jumped to by a link.
  //
  // In the view's own commit: Back and Forward fade inside a view gate,
  // which counts the holds of the lists the switch mounts once its
  // `flushSync` returns (`crossFade`). Synced in a passive effect, the new
  // page rendered a task later, its holds came after the gate had let go,
  // and the fade showed whatever the first frame caught: an open row's
  // children a frame after the row, at 0 px then 55 (measured 2026-11-20,
  // `e2e/bullet-click.spec.ts`, 4 Backs in 10).
  useLayoutEffect(() => {
    // The list stays the list: the day a view names is where it lands.
    if (stream) return
    if (view.type === 'block' && view.rootId === rootId) {
      if (view.blockId !== hoistedRef.current || view.pathFrom !== pathFromRef.current || view.hoistStack.join('/') !== hoistStackRef.current.join('/')) {
        setHoistedBlockId(view.blockId)
        setHoistStack(view.hoistStack)
        setPathFrom(view.pathFrom)
      }
    } else if (view.type === 'section') {
      const resetId = initialHoistId ?? rootId
      if (resetId !== hoistedRef.current) {
        setHoistedBlockId(resetId)
        setHoistStack(initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : []))
        setPathFrom(initialPathFrom ?? 0)
      }
    }
  }, [view, rootId, initialHoistId, initialHoistStack, initialPathFrom, stream])

  const hoist = useCallback(
    async (requestedId: string, ancestorIds: string[], fullPath?: string[]) => {
      // A row that is one link and nothing else draws as a pill and stands
      // for its node, so its page is the node's (docs/plans/clones-pills-links.md):
      // it becomes a placement of the node when it loses focus, and a hoist
      // before that, or of a row the conversion refused, opens the node all
      // the same. A wrapper with rows under it is a page of its own.
      const blockId = (await standInTarget(requestedId)) ?? requestedId
      if (blockId !== requestedId) {
        rekeyMorphOrigin(`title:${requestedId}`, `title:${blockId}`)
        // Leaving the row this way is its blur, which an unmount never fires:
        // it becomes the placement it stands for, as on blur, guards and all.
        const row = document.querySelector<HTMLElement>(`.outline-item-row[data-row-block-id="${CSS.escape(requestedId)}"][data-placement-id]`)
        const placementId = row?.dataset.placementId
        if (placementId && !isRemoteRowId(blockId)) {
          await recordConvertToClone(placementId, requestedId, blockId)
            .then((newPlacementId) => {
              bump(undefined, undefined, { swapped: [[placementId, newPlacementId]] })
            })
            .catch(() => /* why: refused (the parent holds the node already…): the row stays a link. */ undefined)
        }
      }
      if (blockId === hoistedRef.current) return
      // Three ways in (docs/plans/library-out-of-paths.md, §1). A walk, from a
      // row on this page: its ancestors run from the view's root, through the
      // stack, and the path goes on from where it started. A path you can
      // see, a References entry's, is the page's path. A jump, from a
      // link, a value, or Cmd+. with no row: through the node's one place
      // outside the Library, with it as the path, or where it lives, with
      // none (`jumpPlace`). A path that runs through the block itself (a
      // clone inside its own subtree) can't be walked, so it jumps too, and so
      // does someone's public node opened from the outline (`keepsOwnPath`).
      const seen = fullPath !== undefined && fullPath.length > 0 ? fullPath : null
      const walked = seen === null && ancestorIds.length > 0 ? ancestorIds : null
      const asked = seen ?? walked
      const cameFrom = asked !== null && keepsOwnPath(blockId, asked) ? null : asked
      // The first rendering of the block in the current view, for a hoist
      // that no bullet started (Cmd+.): its row's BlockRowShell stamps the
      // placement onto `data-placement-id`. The morph's origin is read from
      // it below, unless the bullet already recorded its own row.
      const sourcePlacement = (() => {
        if (typeof document === 'undefined') return null
        const sel = `[data-row-block-id="${CSS.escape(blockId)}"][data-placement-id]`
        const el = document.querySelector<HTMLElement>(sel)
        return el?.dataset.placementId ?? null
      })()
      let newStack: string[]
      let newPathFrom: number
      // A search's result with one other place opens through that place.
      const resultPlace = await searchResultPlace(blockId, walked)
      // The gesture, for the activity log.
      let via: ActivityVia = 'link'
      if (resultPlace !== null) {
        newStack = resultPlace.stack
        newPathFrom = resultPlace.pathFrom
        via = 'hoist'
      } else if (cameFrom !== null && !cameFrom.includes(blockId)) {
        newStack = cameFrom
        newPathFrom = seen !== null ? seenPathFrom(seen) : Math.min(pathFromRef.current, cameFrom.length)
        via = seen !== null ? 'reference' : 'hoist'
      } else {
        try {
          const place = jumpPlace(await localDataService.getBlockBreadcrumbs(blockId))
          newStack = place.stack
          newPathFrom = place.pathFrom
        } catch {
          // why: trashed meanwhile: nowhere to open it.
          return
        }
      }
      // Prefetch the hoisted block's children and properties, so its list
      // and its Properties section have them the moment the view flips and
      // the title lands over a filled page: a section read after the flip
      // pushed the rows down a few frames in. The rows fade in over `base`
      // while the title flies (D45). Best-effort: without a prime, that part
      // fills in a moment later.
      await prefetchPage(blockId, { arrive: true })
      // The title flies in from the row's text (`lib/hoist-morph.ts`). A
      // bullet records the row it belongs to; a hoist from the keyboard
      // falls back to the first rendering of the block. Read now, before
      // the flip below removes anything around the row.
      if (sourcePlacement && morphOrigin(`title:${blockId}`) === null) {
        recordMorphOrigin(
          `title:${blockId}`,
          document.querySelector(`.app-main .outline-item-row[data-placement-id="${CSS.escape(sourcePlacement)}"] .block-title-cell`),
        )
      }
      // A section anchor (a link to Home) opens the section.
      if (newStack.length === 0) {
        navigateToBlock(blockId, [], 0, via)
        return
      }
      // The continuous calendar's list keeps its page: the view routes a day
      // back to it, landed on the day, and anything else to its own page.
      if (!stream) {
        setHoistStack(newStack)
        setPathFrom(newPathFrom)
        setHoistedBlockId(blockId)
      }
      navigateToBlock(blockId, newStack, newPathFrom, via)
    },
    [navigateToBlock, prefetchPage, stream, bump],
  )

  const navigateTo = useCallback(
    async (index: number) => {
      const stack = hoistStackRef.current
      const ancestor = stack[index]
      if (ancestor === undefined) return
      const newStack = stack.slice(0, index)
      // Prefetch the destination's children and properties: the page has them
      // when the view flips, and the row the title flies back into is found
      // among the children.
      const destChildren = await prefetchPage(ancestor)
      // On unhoist the title flies back into its row: whichever row of the
      // destination view renders the block that was hoisted. The title's box
      // is recorded under that row's key (`lib/hoist-morph.ts`), read now,
      // before the flip below removes the title.
      const previousHoistedId = hoistedRef.current
      const destRow = destChildren?.find((c) => c.block.id === previousHoistedId)
      if (destRow) recordMorphOrigin(`row:${destRow.placement.id}`, document.querySelector('.hoist-title-morph'))
      // The path starts where it did: a crumb is one of the walk's own.
      const newPathFrom = Math.min(pathFromRef.current, newStack.length)
      setHoistStack(newStack)
      setPathFrom(newPathFrom)
      setHoistedBlockId(ancestor)
      navigateToBlock(ancestor, newStack, newPathFrom, 'up')
    },
    [navigateToBlock, prefetchPage],
  )

  // A day to the next, or Today: the view cross-fades, as a section
  // switch does (`crossFade`), and the new day arrives whole. A step's page
  // is read ahead by the caller and fades with no wait, so the next step can
  // cut the fade and land at once (docs/plans/day-page-steps.md, #1502).
  const navigateToDate = useCallback(
    (path: CalendarPath, opts?: { step?: boolean }) => {
      const newStack = [rootId, path.yearId, path.monthId]
      crossFade(
        () => {
          setHoistStack(newStack)
          setPathFrom(0)
          setHoistedBlockId(path.dayId)
          navigateToBlock(path.dayId, newStack, 0, 'day')
        },
        opts?.step === true ? { step: true } : undefined,
      )
    },
    [rootId, navigateToBlock, crossFade],
  )

  // A crumb on a References entry's path: the path the entry showed, up to
  // the crumb, is the way you came (docs/plans/library-out-of-paths.md, §1).
  const navigateAbsolute = useCallback(
    (blockId: string, fullPath: string[]) => {
      navigateToBlock(blockId, fullPath, seenPathFrom(fullPath), 'reference')
    },
    [navigateToBlock],
  )

  // Wrappers that adapt hoist/unhoist to the keyboard-shortcut shape (no
  // ancestors / fullPath needed — `hoist` resolves the canonical chain via
  // breadcrumbs internally, and unhoist just pops one off the stack).
  // Cmd+.: the focused row's path, as a bullet's double-click gives it, and
  // the title flies in from that row.
  const hoistFocusedBlock = useCallback(
    (blockId: string, within: string[] | null, row: HTMLElement) => {
      recordMorphOrigin(`title:${blockId}`, row.querySelector('.block-title-cell'))
      // In the continuous calendar a row's walk runs through its day's year
      // and month, which the list leaves out of the page (VZ2).
      const above = within !== null && within.length > 0 ? (dayStreamRef.current?.pathTo(present(within[0])) ?? null) : null
      const path = within === null ? [] : above !== null ? [...above, ...within] : [...hoistStackRef.current, hoistedRef.current, ...within]
      // A row its day draws from no block: its copy first, the page then has a block to show.
      openingRow(blockId, () => void hoist(blockId, path))
    },
    [hoist, dayStreamRef],
  )
  // Up the stack while the path has a step; a page with no path (a jump)
  // goes Back to where you were (docs/plans/library-out-of-paths.md, §1).
  // False with no page above, for the bell.
  const unhoistOneLevel = useCallback((): boolean => {
    const stack = hoistStackRef.current
    if (stack.length === 0) return false
    if (stack.length <= pathFromRef.current) navigateBack()
    else void navigateTo(stack.length - 1)
    return true
  }, [navigateTo, navigateBack])

  // The hoisted block moved (its title's Move to…): the view stays on it,
  // and the path runs to where it went.
  const refreshHoistPath = useCallback(
    async (destinationId: string) => {
      const blockId = hoistedRef.current
      try {
        const stack = [...(await localDataService.getBlockBreadcrumbs(destinationId)).ancestors, destinationId]
        setHoistStack(stack)
        setPathFrom(seenPathFrom(stack))
        navigateToBlock(blockId, stack, seenPathFrom(stack), 'follow')
      } catch {
        // why: gone meanwhile; nothing to follow.
      }
    },
    [navigateToBlock],
  )

  // The page hands these to its rows, crumbs and titles as handlers, which
  // start a move and never wait for it: each returns nothing, as
  // `hoistFocusedBlock` does, and stays as stable as the call it starts.
  const startHoist = useCallback(
    (requestedId: string, ancestorIds: string[], fullPath?: string[]) => {
      void hoist(requestedId, ancestorIds, fullPath)
    },
    [hoist],
  )
  const startNavigateTo = useCallback(
    (index: number) => {
      void navigateTo(index)
    },
    [navigateTo],
  )
  const startRefreshHoistPath = useCallback(
    (destinationId: string) => {
      void refreshHoistPath(destinationId)
    },
    [refreshHoistPath],
  )

  return {
    hoistedBlockId,
    hoistStack,
    pathFrom,
    hoist: startHoist,
    navigateTo: startNavigateTo,
    navigateToDate,
    navigateAbsolute,
    hoistFocusedBlock,
    unhoistOneLevel,
    refreshHoistPath: startRefreshHoistPath,
  }
}
