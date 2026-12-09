// The efficiency audit's counters, in a window
// (docs/plans/efficiency-audit.md, EA1).
//
// With `ALEPH_AUDIT=1` the preload says so (`window.aleph.audit`), and the
// window counts its React commits and the components each one rendered,
// the data-version bumps and how many listeners each reached, and its long
// tasks and long animation frames. A probe reads them from
// `window.__alephAudit` (`take` returns what happened since the last one).
// It also keeps when the page last changed, for the felt time: from a
// gesture's input to the last change it showed (EA3,
// docs/plans/efficiency-refactor.md).
//
// React reports its commits to a developer-tools hook it looks for as
// react-dom loads, in production builds too; the window installs one, so
// this module is imported before anything that imports react-dom, and
// imports nothing itself. With the switch off nothing is installed and the
// counting calls return at once.

import type { AuditRenderer } from '@aleph/shared'
import { present } from '@aleph/shared'

const AUDIT = typeof window !== 'undefined' && (window as { aleph?: { audit?: boolean } }).aleph?.audit === true

/** The fiber fields the walk reads (React 18). */
interface Fiber {
  tag: number
  flags: number
  type: unknown
  child: Fiber | null
  sibling: Fiber | null
  alternate: Fiber | null
}

/** Set on a fiber whose component ran in this render. */
const PERFORMED_WORK = 1
/** Function, class, forwardRef and simple memo components: the fibers that run code of ours. */
const COMPONENT_TAGS = new Set([0, 1, 11, 15])

interface State {
  since: number
  commits: AuditRenderer['commits']
  bumps: Record<string, number>
  notified: Record<string, number>
  longTasks: AuditRenderer['longTasks']
  longFrames: AuditRenderer['longFrames']
  /** When the first and the last commit since `since` came, if any. */
  firstCommit: number | null
  lastCommit: number | null
  /** When the first key or press since `since` came, by its event's stamp. */
  input: number | null
  /** When the page first changed since `since`, if it did (EA15c). */
  firstChange: number | null
  /** When the page first changed after the first key or press, if it did: the answer (EA15c). */
  answered: number | null
}

function fresh(): State {
  return {
    since: performance.now(),
    firstCommit: null,
    lastCommit: null,
    input: null,
    firstChange: null,
    answered: null,
    commits: { count: 0, rendered: 0, mounted: 0, unmounted: 0, byComponent: {} },
    bumps: {},
    notified: {},
    longTasks: { count: 0, ms: 0, longest: 0 },
    longFrames: { count: 0, ms: 0, blocking: 0, longest: 0 },
  }
}

let state = fresh()
/** When the window last worked: a commit, a bump, a long task or frame, a frame of the Graph. */
let lastBusy = performance.now()
/** When the page last changed what it shows. */
let lastChange = 0

/**
 * What the page shows changed: stamps the last change, the first since the
 * take, and the first after the gesture's key or press (EA15c).
 */
function changed(): void {
  lastChange = performance.now()
  state.firstChange ??= lastChange
  if (state.input !== null) state.answered ??= lastChange
}

/** A frame of the Graph's canvas, which no element's change shows. */
export function auditFrame(): void {
  if (!AUDIT) return
  changed()
  lastBusy = lastChange
}

function nameOf(fiber: Fiber): string {
  const type = fiber.type as { displayName?: string; name?: string; render?: { displayName?: string; name?: string } } | null | undefined
  if (type === null || type === undefined) return '?'
  if (fiber.tag === 11) return type.render?.displayName || type.render?.name || 'ForwardRef'
  return type.displayName || type.name || '?'
}

function rendered(fiber: Fiber): void {
  state.commits.rendered += 1
  const name = nameOf(fiber)
  state.commits.byComponent[name] = (state.commits.byComponent[name] ?? 0) + 1
}

/** Every component under a fiber that mounted in this commit. */
function mountedUnder(fiber: Fiber): void {
  const stack: Fiber[] = [fiber]
  while (stack.length > 0) {
    const f = present(stack.pop())
    if (COMPONENT_TAGS.has(f.tag)) {
      state.commits.mounted += 1
      rendered(f)
    }
    for (let c = f.child; c !== null; c = c.sibling) stack.push(c)
  }
}

/**
 * The components a commit rendered. A fiber is reached only when its
 * parent's children changed: a subtree that bailed out keeps its children,
 * the same objects, and is not walked.
 */
function walkCommit(root: Fiber): void {
  const stack: Fiber[] = [root]
  while (stack.length > 0) {
    const f = present(stack.pop())
    const before = f.alternate
    if (before === null) {
      mountedUnder(f)
      continue
    }
    if (COMPONENT_TAGS.has(f.tag) && (f.flags & PERFORMED_WORK) !== 0) rendered(f)
    if (f.child !== before.child) for (let c = f.child; c !== null; c = c.sibling) stack.push(c)
  }
}

/** A topic's kind: `children:<id>` counts as `children:`. */
function topicKind(topic: string): string {
  const colon = topic.indexOf(':')
  return colon === -1 ? topic : topic.slice(0, colon + 1)
}

/** A data-version bump (`DataVersion`): no topics is a refresh of everything. */
export function auditBump(topics: readonly string[] | undefined): void {
  if (!AUDIT) return
  lastBusy = performance.now()
  const kinds = topics === undefined || topics.length === 0 ? ['*'] : [...new Set(topics.map(topicKind))]
  for (const k of kinds) state.bumps[k] = (state.bumps[k] ?? 0) + 1
}

/** A topic notified, and how many listeners heard it. */
export function auditNotify(topic: string, listeners: number): void {
  if (!AUDIT) return
  const k = topicKind(topic)
  state.notified[k] = (state.notified[k] ?? 0) + listeners
}

/** The answer, in ms from the take's start: the first change after the key or press, or the first at all with none. */
function answerOf(s: State): number | null {
  const at = s.input !== null ? s.answered : s.firstChange
  return at === null ? null : at - s.since
}

function take(): AuditRenderer {
  const out: AuditRenderer = {
    commits: state.commits,
    bumps: state.bumps,
    notified: state.notified,
    longTasks: state.longTasks,
    longFrames: state.longFrames,
    felt: lastChange > state.since ? lastChange - state.since : 0,
    firstCommit: state.firstCommit === null ? null : state.firstCommit - state.since,
    lastCommit: state.lastCommit === null ? null : state.lastCommit - state.since,
    input: state.input === null ? null : state.input - state.since,
    firstChange: answerOf(state),
    span: performance.now() - state.since,
  }
  state = fresh()
  return out
}

function install(): void {
  let renderers = 0
  ;(window as unknown as Record<string, unknown>)['__REACT_DEVTOOLS_GLOBAL_HOOK__'] = {
    renderers: new Map(),
    supportsFiber: true,
    isDisabled: false,
    inject: () => ++renderers,
    checkDCE: () => {},
    onScheduleFiberRoot: () => {},
    onPostCommitFiberRoot: () => {},
    onCommitFiberRoot: (_id: number, root: { current: Fiber }) => {
      lastBusy = performance.now()
      state.firstCommit ??= lastBusy
      state.lastCommit = lastBusy
      state.commits.count += 1
      walkCommit(root.current)
    },
    onCommitFiberUnmount: (_id: number, fiber: Fiber) => {
      if (COMPONENT_TAGS.has(fiber.tag)) state.commits.unmounted += 1
    },
  }
  // Long tasks and frames are work: the window isn't quiet while its main
  // thread is held, though nothing commits (the Graph's layout, E3).
  const worked = (e: PerformanceEntry) => {
    lastBusy = Math.max(lastBusy, e.startTime + e.duration)
  }
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        state.longTasks.count += 1
        state.longTasks.ms += e.duration
        state.longTasks.longest = Math.max(state.longTasks.longest, e.duration)
        worked(e)
      }
    }).observe({ type: 'longtask' })
    new PerformanceObserver(list => {
      for (const e of list.getEntries() as Array<PerformanceEntry & { blockingDuration?: number }>) {
        state.longFrames.count += 1
        state.longFrames.ms += e.duration
        state.longFrames.blocking += e.blockingDuration ?? 0
        state.longFrames.longest = Math.max(state.longFrames.longest, e.duration)
        worked(e)
      }
    }).observe({ type: 'long-animation-frame' })
  } catch (err) {
    console.error('[audit] the long-task observers could not start:', err)
  }
  // What the page shows changed: an element, the end of an animation that
  // ends (one that repeats for ever, the caret's, never does), and a web
  // animation's, which fires no event of its own (`changed`).
  // A gesture's first key or press, heard before anything handles it.
  const pressed = (e: Event) => {
    state.input ??= e.timeStamp
  }
  window.addEventListener('keydown', pressed, true)
  window.addEventListener('pointerdown', pressed, true)
  new MutationObserver(changed).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  for (const type of ['animationend', 'animationcancel', 'transitionend', 'transitioncancel']) {
    document.addEventListener(type, changed, true)
  }
  const animate = Element.prototype.animate
  Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
    const a = animate.apply(this, args)
    changed()
    if (a.effect?.getComputedTiming().iterations !== Infinity) a.finished.then(changed, changed)
    return a
  }
  ;(window as unknown as { __alephAudit: unknown }).__alephAudit = {
    take,
    reset: () => {
      state = fresh()
    },
    /** How long the window has neither committed nor bumped, in ms. */
    quietFor: () => performance.now() - lastBusy,
  }
}

if (AUDIT) install()
