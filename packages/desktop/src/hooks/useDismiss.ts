import { useEffect, useRef, type RefObject } from 'react'
import { pushOverlay } from '../lib/overlay-stack.js'

type Trigger = RefObject<Element | null> | Element | null | undefined

export interface DismissOptions {
  /**
   * The control that opened the popover. A press on it closes the popover
   * like any press outside, and the click that follows doesn't open it
   * again, so every trigger toggles without a toggle of its own.
   */
  trigger?: Trigger
  /** What Escape does; closing as a press outside does, by default. */
  onEscape?: () => void
  /**
   * For a popover placed at fixed coordinates, which can't follow the page:
   * a scroll outside it, or a resize of the window, closes it too.
   */
  closeOnScroll?: boolean
}

interface OpenPopover {
  surface: RefObject<HTMLElement | null>
  dismiss: () => void
}

// The open popovers, each opened from inside the one before it: a list's
// picker in View…, a date's calendar in a filter. Opening one closes every
// other it wasn't opened from, whatever surface it belongs to, through its own
// `onDismiss`, so a popover holding typed text saves it then too.
const open: OpenPopover[] = []
let openCount = 0

function elementOf(trigger: Trigger): Element | null {
  return trigger && 'current' in trigger ? trigger.current : trigger ?? null
}

/** Whether `target` is in a popover opened from inside the one on `surface`. */
function inChildOf(surface: RefObject<HTMLElement | null>, target: Node): boolean {
  const at = open.findIndex((p) => p.surface === surface)
  return at !== -1 && open.slice(at + 1).some((p) => p.surface.current?.contains(target) === true)
}

/** Closes the open popovers `trigger` isn't inside, the last opened first. */
function closeOthers(trigger: Element | null): void {
  for (const popover of [...open].reverse()) {
    if (trigger !== null && popover.surface.current?.contains(trigger) === true) return
    // Off the list at once: its own effect runs only once React removes it.
    open.splice(open.indexOf(popover), 1)
    popover.dismiss()
  }
}

/**
 * The one closing rule for popovers (design-system D49): a press anywhere
 * outside the popover closes it, and so does Escape (through the overlay
 * stack, `lib/overlay-stack.ts`); one popover is open at
 * a time. A popover whose `trigger` is inside an open one is that one's child:
 * both stay open, a press in the child is inside its parent, and Escape closes
 * the child first. A popover that holds typed text keeps or saves it in
 * `onDismiss`.
 *
 * Presses are heard in the capture phase, before rows and triggers that stop
 * a press from propagating (to keep selection and drag out of it). And while
 * a popover is open, the window's drag regions take clicks
 * (`:root[data-popover-open]` in outliner.css): macOS gives a drag region's
 * press to the window, so the page never heard one on the title bar.
 */
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  onDismiss: () => void,
  { trigger, onEscape, closeOnScroll = false }: DismissOptions = {},
): void {
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss
  const escapeRef = useRef(onEscape)
  escapeRef.current = onEscape
  const triggerRef = useRef(trigger)
  triggerRef.current = trigger

  useEffect(() => {
    const self: OpenPopover = { surface: ref, dismiss: () => { dismissRef.current() } }
    closeOthers(elementOf(triggerRef.current))
    open.push(self)
    openCount += 1
    document.documentElement.dataset.popoverOpen = ''
    // Escape goes to the topmost overlay alone, this popover among them.
    const leave = pushOverlay(() => { (escapeRef.current ?? dismissRef.current)() })
    return () => {
      leave()
      const at = open.indexOf(self)
      if (at !== -1) open.splice(at, 1)
      openCount -= 1
      if (openCount === 0) delete document.documentElement.dataset.popoverOpen
    }
  }, [ref])

  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (ref.current?.contains(target) === true || inChildOf(ref, target))

    function onMouseDown(e: MouseEvent) {
      if (inside(e.target)) return
      const triggerEl = elementOf(triggerRef.current)
      if (triggerEl && e.target instanceof Node && triggerEl.contains(e.target)) {
        swallowNextClick(triggerEl)
      }
      dismissRef.current()
    }
    // The menu's own list scrolling isn't the page moving under it (a code
    // block's languages, TASKS.md 2026-10-06).
    function onScroll(e: Event) {
      if (inside(e.target)) return
      dismissRef.current()
    }
    const onResize = () => { dismissRef.current() }

    document.addEventListener('mousedown', onMouseDown, true)
    if (closeOnScroll) {
      window.addEventListener('scroll', onScroll, true)
      window.addEventListener('resize', onResize)
    }
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [ref, closeOnScroll])
}

/**
 * The click a press on the trigger ends in, kept from the trigger, whose
 * own handler would open the popover the press just closed. Gone after that
 * press's mouseup either way: a press dragged off the trigger clicks
 * elsewhere, or nowhere.
 */
function swallowNextClick(triggerEl: Element) {
  const onClick = (e: MouseEvent) => {
    stop()
    if (e.target instanceof Node && triggerEl.contains(e.target)) {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  const onMouseUp = () => window.setTimeout(stop, 0)
  const stop = () => {
    window.removeEventListener('click', onClick, true)
    window.removeEventListener('mouseup', onMouseUp, true)
  }
  window.addEventListener('click', onClick, true)
  window.addEventListener('mouseup', onMouseUp, true)
}
