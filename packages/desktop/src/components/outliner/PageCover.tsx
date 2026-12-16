import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ANCHOR_BLOCK_IDS } from '@aleph/shared'
import { useBlock } from '../../hooks/useBlock.js'
import { useCoverActions } from '../../hooks/useCoverActions.js'
import { useInSidePane } from '../../contexts/SidePaneContext.js'
import { useProvideActions } from '../../lib/action-registry.js'
import { assetUrl } from '../../lib/render-links.js'
import { MOTION, tween } from '../../lib/motion.js'
import { Button } from '../buttons/Button.js'
import { Icon } from '../Icon.js'

// A page's cover (docs/plans/page-icons-and-covers.md, design-system D164):
// a band at the page's top, flush against the title bar's bottom edge and
// never under it, across the main column from the sidebar's edge to the
// window's, the picture cropped to fill it; the page's path and title under
// it. Under the pointer, Change cover and Remove at its bottom right. Its
// place takes the room from the bar's edge to the page's first line whether
// or not there is a cover, so the page below sits where it always does; the place grows by the band's height
// when a cover comes and shrinks when it goes (a CSS transition, at once
// when the page opens). The picture fades in once decoded, the band holding
// its tint until then, and a new one cross-fades over the old. An image
// dropped on the band or the title sets it (`useFileDrop`, `data-cover-drop`).

/**
 * Bleeds the band out of the page's column to the main column's width: from
 * the sidebar's edge, or the pane's own, to the scrollbar's gutter. Kept as
 * the sidebar, the pane or the page's width changes.
 */
function useMainBleed() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const main = el?.closest<HTMLElement>('.app-main')
    const parent = el?.parentElement
    if (!el || !main || !parent) return
    const place = () => {
      const style = getComputedStyle(main)
      // `.app-main`'s padding is the sidebar's width and the gutter beside it.
      const sidebar = Math.max(0, parseFloat(style.paddingLeft) - parseFloat(style.getPropertyValue('--main-gutter') || '0'))
      const box = main.getBoundingClientRect()
      const left = box.left + main.clientLeft + sidebar
      const right = box.left + main.clientLeft + main.clientWidth
      el.style.marginLeft = `${left - parent.getBoundingClientRect().left}px`
      el.style.width = `${right - left}px`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(main)
    observer.observe(parent)
    return () => {
      observer.disconnect()
    }
  }, [])
  return ref
}

/** The picture, faded in once decoded; at once when it already is. */
function CoverPicture({ path }: { path: string }) {
  const [decoded, setDecoded] = useState(false)
  return (
    <motion.img
      className="page-cover-picture"
      src={assetUrl(path)}
      alt=""
      draggable={false}
      decoding="async"
      ref={(img: HTMLImageElement | null) => {
        if (img !== null && img.complete && img.naturalWidth > 0 && !decoded) setDecoded(true)
      }}
      onLoad={() => {
        setDecoded(true)
      }}
      initial={false}
      animate={{ opacity: decoded ? 1 : 0 }}
      exit={{ opacity: 0 }}
      transition={tween(MOTION.base)}
    />
  )
}

/** The cover at a page's top, when it has one; its place, the room above the page's first line, when it has none. */
export function PageCover({ blockId }: { blockId: string }) {
  const { block } = useBlock(blockId)
  const actions = useCoverActions()
  const bleed = useMainBleed()
  const path = block?.cover?.path ?? null
  const editable = !ANCHOR_BLOCK_IDS.has(blockId) && block?.kind !== 'code'
  // The place moves only once the page has shown with its block: a cover there when the page opens is there at once.
  const read = block !== null
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (read) setSettled(true)
  }, [read])
  return (
    <div ref={bleed} className="page-cover-place" data-open={path !== null ? '' : undefined} data-settled={settled ? '' : undefined}>
      <AnimatePresence initial={false}>
        {path !== null && (
          <motion.div
            key="cover"
            className="page-cover"
            data-cover-drop={editable ? blockId : undefined}
            data-cover-path={path}
            exit={{ opacity: 0 }}
            transition={tween(MOTION.quick)}
          >
            <AnimatePresence initial={false}>
              <CoverPicture key={path} path={path} />
            </AnimatePresence>
            {editable && (
              <div className="overlay-surface page-cover-tools">
                <Button variant="ghost" onClick={() => void actions.choose(blockId)}>
                  Change cover
                </Button>
                <Button variant="ghost" onClick={() => void actions.remove(blockId)}>
                  Remove
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * Add cover beside Add icon at the title's top right while the page has
 * none, and the palette's entries for the main pane's page: "Add cover…",
 * or "Change cover…" and "Remove cover" once it has one.
 */
export function AddCoverButton({ blockId, cover }: { blockId: string; cover: boolean }) {
  const actions = useCoverActions()
  const inSidePane = useInSidePane()
  useProvideActions('page-cover', () => {
    if (inSidePane) return []
    const choose = { id: 'app.page-cover', name: cover ? 'Change cover…' : 'Add cover…', group: 'App' as const, run: () => void actions.choose(blockId) }
    return cover ? [choose, { id: 'app.page-cover-remove', name: 'Remove cover', group: 'App' as const, run: () => void actions.remove(blockId) }] : [choose]
  })
  if (cover) return null
  return (
    <Button
      variant="ghost"
      size="chrome"
      iconOnly
      className="page-add-cover"
      title="Add cover"
      aria-label="Add cover"
      // The caret stays where it was, and the title's wrapper takes no press.
      onMouseDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={() => void actions.choose(blockId)}
    >
      <Icon name="image" size={16} />
    </Button>
  )
}
