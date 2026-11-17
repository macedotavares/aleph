import { useEffect, useState, type ReactNode } from 'react'
import { playerUrlOf, previewSiteOf, readWebLinkAt, type KeepEstimate, type KeepParts, type KeepProgress, type KeptPage, type LinkPreview } from '@aleph/shared'
import { keepPage, keepPageEstimate, linkOffer, linkPreview, onKeepPageProgress, openUrl } from '../lib/ipc.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { normalizeAutoLinkUrl, splitUrlSegments } from '../lib/render-links.js'
import { answerPreviewSite, usePreviewSites } from '../lib/preview-sites.js'

// A web embed (MD3, docs/plans/media-figures.md): under a row whose whole
// text is one web link, a video site's player or a page's preview card.
// The first link from a site asks "Show previews from youtube.com?", once,
// and the answer is kept, and listed in Settings › Previews. The question
// comes once the row is left, with something to show: the main process
// reads the page first, unless Settings › Previews turns that off, and then
// nothing is fetched from a site before a yes (your answer, 2026-10-16).

/**
 * The web link a row's whole text is, or null: an address, or one link in
 * Org's form, as a pasted address is written (2026-10-16), whatever its label.
 */
export function soleWebLink(content: string): string | null {
  const trimmed = content.trim()
  const web = readWebLinkAt(trimmed, 0)
  if (web !== null) return web.end === trimmed.length ? web.href : null
  const segments = splitUrlSegments(trimmed)
  return segments.length === 1 && segments[0]!.kind === 'url' ? normalizeAutoLinkUrl(segments[0]!.value) : null
}

function Card({ preview }: { preview: LinkPreview }) {
  return (
    <button type="button" className="web-embed-card" onClick={() => void openUrl(preview.url)} title={preview.url}>
      <span className="web-embed-card-text">
        {preview.title !== null && <span className="web-embed-card-title">{preview.title}</span>}
        {/* A page behind a sign-in has neither: its address, in the description's ink (2026-11-17). */}
        {preview.title === null && preview.description === null && <span className="web-embed-card-description">{preview.url}</span>}
        {preview.description !== null && <span className="web-embed-card-description">{preview.description}</span>}
        <span className="web-embed-card-site">{preview.siteName ?? preview.site}</span>
      </span>
      {preview.image !== null && <img className="web-embed-card-image" src={preview.image} alt="" draggable={false} />}
    </button>
  )
}

/** The rows whose label a page's title is being written to, so two mounts of a row write it once. */
const labelling = new Set<string>()
/** The rows labelled this session: an undo of it stays undone. */
const labelled = new Set<string>()
/** A link pasted or typed this long ago at most takes its title: an address you wrote before keeps its text. */
const FRESH_MS = 10 * 60_000

/**
 * A row whose whole text is the bare address takes its page's title as its
 * label once the card has it (your answer of 2026-11-17): `[[url][title]]`,
 * still one link, so its card stays; its own undo step. Only a row written
 * in the last ten minutes, a link just pasted or typed, and once a session,
 * so an undo of it stays; never a row you're typing in, a link you
 * labelled, or a link inside a sentence. The title is
 * the site's words: your yes to its previews is the switch that lets them
 * in (rule 11).
 */
function useTitleAsLabel(blockId: string | null, url: string, bare: boolean, title: string | null): void {
  useEffect(() => {
    if (blockId === null || !bare || title === null) return
    const label = title.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim()
    if (label === '' || label === url) return
    if (labelling.has(blockId) || labelled.has(blockId)) return
    // Not while the row is being typed in: the caret would lose its text.
    if (document.activeElement?.closest(`[data-row-block-id="${CSS.escape(blockId)}"]`) != null) return
    labelling.add(blockId)
    void (async () => {
      try {
        const now = await localDataService.getBlock(blockId)
        // Still the bare address it was, written just now: anything else is yours.
        if (soleWebLink(now.content) !== url || now.content.trim().startsWith('[[')) return
        if (Date.now() - now.updatedAt > FRESH_MS) return
        labelled.add(blockId)
        await historyStore.batch(`label-from-page-${blockId}`, () => localDataService.updateBlock(blockId, `[[${url}][${label}]]`, null).then(() => undefined), blockId)
      } finally {
        labelling.delete(blockId)
      }
    })()
  }, [blockId, url, bare, title])
}

/**
 * A preview with its ×, which takes it off its row (your answer of
 * 2026-11-17): at its top right, fading in under the pointer. The row's menu
 * puts it back (Show preview).
 */
function Removable({ blockId, children }: { blockId: string | null; children: ReactNode }) {
  return (
    <div className="web-embed-frame">
      {children}
      {blockId !== null && (
        <RemoveButton className="web-embed-remove" title="Remove preview" onClick={() => void localDataService.setRowPreview(blockId, false)} />
      )}
    </div>
  )
}

function Preview({ url, blockId, bare, keepAsk = 0, onKeepDone }: { url: string; blockId: string | null; bare: boolean; keepAsk?: number; onKeepDone?: (() => void) | undefined }) {
  const player = playerUrlOf(url)
  const [preview, setPreview] = useState<LinkPreview | null | undefined>(undefined)
  useTitleAsLabel(blockId, url, bare && player === null, preview?.title ?? null)
  useEffect(() => {
    if (player !== null) return
    let cancelled = false
    void linkPreview(url).then(p => {
      if (!cancelled) setPreview(p)
    })
    return () => {
      cancelled = true
    }
  }, [url, player])
  if (player !== null) {
    return (
      <Removable blockId={blockId}>
        <iframe
          className="web-embed-player"
          src={player}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          aria-label={url}
        />
      </Removable>
    )
  }
  // A page with nothing to show (a sign-in) has no card; the row's menu still keeps it.
  if (!preview) return blockId !== null && keepAsk > 0 ? <KeepPage url={url} blockId={blockId} title={url} ask={keepAsk} onCancel={onKeepDone} /> : null
  return (
    <>
      <Removable blockId={blockId}>
        <Card preview={preview} />
      </Removable>
      {blockId !== null && <KeepPage url={url} blockId={blockId} title={preview.title ?? url} ask={keepAsk} />}
    </>
  )
}

// Keep page (docs/plans/keep-page.md): under a page's card, "Keep page…"
// opens a small panel: the article as a page of its own, a local copy, the
// address sent to the Wayback Machine, each as you left it last; the size
// before you commit; Keep. Each part's line ticks as it lands, the work in
// the main process while you go on; the kept page is one undo step.

const PARTS_KEY = 'aleph:keep-parts'
const ARCHIVE_YES = 'aleph:archive-yes:wayback'
const PART_NAMES: Record<keyof KeepParts, string> = { article: 'Article', copy: 'Local copy', picture: 'Picture', archive: 'Wayback Machine' }

function readParts(): KeepParts {
  try {
    const raw = JSON.parse(localStorage.getItem(PARTS_KEY) ?? 'null') as Partial<KeepParts> | null
    return { article: raw?.article ?? true, copy: raw?.copy ?? true, picture: raw?.picture ?? false, archive: raw?.archive ?? false }
  } catch {
    return { article: true, copy: true, picture: false, archive: false }
  }
}

const sizeOf = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`)

/**
 * `ask`: the row's menu asked for it (Keep page…), each ask opening the
 * panel; `onCancel`: where no card holds it, its Cancel closes it whole.
 */
function KeepPage({ url, blockId, title, ask = 0, onCancel }: { url: string; blockId: string; title: string; ask?: number; onCancel?: (() => void) | undefined }) {
  const [stage, setStage] = useState<'offered' | 'choosing' | 'keeping' | 'kept'>(ask > 0 ? 'choosing' : 'offered')
  useEffect(() => {
    if (ask > 0) setStage((s) => (s === 'offered' ? 'choosing' : s))
  }, [ask])
  const [parts, setParts] = useState<KeepParts>(readParts)
  const [estimate, setEstimate] = useState<KeepEstimate | null>(null)
  // Each chosen part's line from the moment Keep is pressed: waiting, then
  // as the main process tells it, running, done or failed (your Inbox of
  // 2026-11-17: what's running, complete and errored, always in view).
  const [lines, setLines] = useState<Partial<Record<keyof KeepParts, KeepProgress | { part: keyof KeepParts; state: 'waiting' }>>>({})
  const [kept, setKept] = useState<KeptPage | null>(null)
  const [askArchive, setAskArchive] = useState(false)
  const { jumpToBlock } = useNavigationContext()
  const { bump } = useDataVersion()

  useEffect(() => {
    if (stage !== 'choosing' || estimate !== null) return
    let live = true
    void keepPageEstimate(url).then((e) => live && setEstimate(e), () => undefined)
    return () => {
      live = false
    }
  }, [stage, url, estimate])
  useEffect(() => onKeepPageProgress((p) => p.url === url && setLines((l) => ({ ...l, [p.part]: p }))), [url])

  const toggle = (part: keyof KeepParts) => {
    const next = { ...parts, [part]: !parts[part] }
    setParts(next)
    try {
      localStorage.setItem(PARTS_KEY, JSON.stringify(next))
    } catch {
      // Out of reach: the choice holds while the panel is open.
    }
  }
  const keep = async (sure = false) => {
    // The first address sent to an archive asks a yes of its own.
    let archiveYes = false
    try {
      archiveYes = localStorage.getItem(ARCHIVE_YES) === 'yes'
    } catch {
      archiveYes = false
    }
    if (parts.archive && !archiveYes && !sure) return setAskArchive(true)
    setAskArchive(false)
    setStage('keeping')
    setLines(Object.fromEntries((Object.keys(PART_NAMES) as Array<keyof KeepParts>).filter((part) => parts[part]).map((part) => [part, { part, state: 'waiting' as const }])))
    const made = await keepPage({ rowId: blockId, url, title: estimate?.title ?? title, parts })
    setKept(made)
    setStage(made.pageId === null ? 'choosing' : 'kept')
    if (made.pageId !== null) {
      // The page's place under your row goes and comes back with the page.
      const label = `Keep page: ${made.title}`
      historyStore.record(label, [{ kind: 'connectionStep', step: { app: null, label, undo: [{ op: 'take-away', id: made.pageId }], redo: [{ op: 'bring-back', id: made.pageId }] } }], null)
    }
    bump()
  }

  if (stage === 'offered') {
    if (onCancel !== undefined) return null
    return (
      <button type="button" className="btn btn--ghost web-embed-keep" onMouseDown={(e) => e.preventDefault()} onClick={() => setStage('choosing')}>
        Keep page…
      </button>
    )
  }
  return (
    <div className="web-embed-keep-panel" role="group" aria-label="Keep page">
      {stage === 'choosing' && (
        <>
          {(Object.keys(PART_NAMES) as Array<keyof KeepParts>).map((part) => (
            <label key={part} className="web-embed-keep-part">
              <input type="checkbox" checked={parts[part]} onChange={() => toggle(part)} />
              {part === 'archive' ? 'Send to the Wayback Machine' : part === 'article' ? 'The article, as a page of its own' : part === 'picture' ? 'A picture of the page' : 'A local copy of the page'}
            </label>
          ))}
          <div className="web-embed-keep-size">
            {estimate === null ? 'Reading the page…' : `${estimate.words.toLocaleString()} words · ≈ ${sizeOf(estimate.bytes)}`}
          </div>
          {askArchive ? (
            <div className="web-embed-keep-ask">
              <span>Send this address to the Wayback Machine?</span>
              <button type="button" className="btn" onClick={() => { try { localStorage.setItem(ARCHIVE_YES, 'yes') } catch { /* asked again next time */ } void keep(true) }}>Send</button>
              <button type="button" className="btn btn--ghost" onClick={() => setAskArchive(false)}>Don’t send</button>
            </div>
          ) : (
            <div className="web-embed-keep-actions">
              <button type="button" className="btn" disabled={!parts.article && !parts.copy && !parts.picture && !parts.archive} onClick={() => void keep()}>Keep</button>
              <button type="button" className="btn btn--ghost" onClick={() => (onCancel !== undefined ? onCancel() : setStage('offered'))}>Cancel</button>
            </div>
          )}
        </>
      )}
      {/* The lines share their columns: every state starts where the longest name ends. */}
      {(stage === 'keeping' || stage === 'kept' || Object.keys(lines).length > 0) && (
        <div className="web-embed-keep-lines">
          {(Object.keys(PART_NAMES) as Array<keyof KeepParts>)
            .filter((part) => lines[part] !== undefined)
            .map((part) => {
              const line = lines[part]!
              const detail = 'detail' in line ? line.detail : undefined
              return (
                <div key={part} className={`web-embed-keep-line is-${line.state}`}>
                  <span className="web-embed-keep-part-name">{PART_NAMES[part]}</span>
                  <span className="web-embed-keep-state">
                    {line.state === 'waiting' ? (
                      'waiting'
                    ) : line.state === 'working' ? (
                      'running…'
                    ) : line.state === 'done' && part === 'archive' && detail !== undefined && /^https?:\/\//.test(detail) ? (
                      // The archived address opens, as the card's page does (your Inbox of 2026-11-17).
                      <>
                        done ·{' '}
                        <button type="button" className="web-embed-keep-open" onClick={() => void openUrl(detail)} title={detail}>
                          archived
                        </button>
                      </>
                    ) : line.state === 'done' ? (
                      `done · ${detail ?? ''}`
                    ) : (
                      `failed · ${detail ?? 'no reason given'}`
                    )}
                  </span>
                </div>
              )
            })}
          {/* The page itself, made once every part has answered. */}
          {(stage === 'keeping' || stage === 'kept') && (
            <div className={`web-embed-keep-line ${stage === 'kept' && kept?.pageId != null ? 'is-done' : stage === 'kept' ? 'is-failed' : 'is-waiting'}`}>
              <span className="web-embed-keep-part-name">Page</span>
              <span className="web-embed-keep-state">
                {stage === 'keeping' ? 'added when the parts are done' : kept?.pageId != null ? 'done · added under your row' : 'failed · nothing was kept'}
              </span>
            </div>
          )}
        </div>
      )}
      {stage === 'kept' && kept?.pageId != null && (
        <div className="web-embed-keep-actions">
          <button type="button" className="btn btn--ghost" onClick={() => void jumpToBlock(kept.pageId!, 'link')}>Open page</button>
        </div>
      )}
    </div>
  )
}

/** The question about a link's site, once the main process says there is something to show. */
function Offer({ url, site }: { url: string; site: string }) {
  const [offered, setOffered] = useState(false)
  useEffect(() => {
    let cancelled = false
    setOffered(false)
    void linkOffer(url).then(yes => {
      if (!cancelled) setOffered(yes)
    })
    return () => {
      cancelled = true
    }
  }, [url])
  if (!offered) return null
  return (
    <div className="web-embed" contentEditable={false}>
      <div className="web-embed-ask">
        <span>Show previews from {site}?</span>
        <button type="button" className="btn" onClick={() => void answerPreviewSite(site, true)}>
          Show
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => void answerPreviewSite(site, false)}>
          Don’t show
        </button>
      </div>
    </div>
  )
}

/**
 * `content` is the row's text as of when it was last left, so nothing shows
 * or is read while a link is typed. `off`: the row's card was taken off
 * (`:LINK_PREVIEW: off`), and nothing shows, the question neither.
 * `titleLabel`: a row of the outline takes its page's title as its label; a
 * field's value (an Address) keeps its address (2026-11-17).
 * `keepAsk`: the row's menu asked to keep the page (your Inbox of
 * 2026-11-17): the card's panel opens, and with no card (taken off, a site
 * not said yes to, a page with nothing to show) the panel shows alone under
 * the row, its Cancel (`onKeepDone`) closing it. Keeping reads the page: the
 * ask is your yes for it.
 */
export function WebEmbed({ content, blockId = null, off = false, keepAsk = 0, onKeepDone, titleLabel = true }: { content: string; blockId?: string | null; off?: boolean; keepAsk?: number; onKeepDone?: (() => void) | undefined; titleLabel?: boolean }) {
  const sites = usePreviewSites()
  const url = soleWebLink(content)
  const site = url === null ? null : previewSiteOf(url)
  if (url === null || site === null) return null
  const answer = sites[site]
  if (off || answer !== true) {
    if (keepAsk > 0 && blockId !== null) {
      return (
        <div className="web-embed" contentEditable={false}>
          <KeepPage url={url} blockId={blockId} title={url} ask={keepAsk} onCancel={onKeepDone} />
        </div>
      )
    }
    if (off || answer === false) return null
    return <Offer url={url} site={site} />
  }
  return (
    <div className="web-embed" contentEditable={false}>
      <Preview url={url} blockId={blockId} bare={titleLabel && !content.trim().startsWith('[[')} keepAsk={keepAsk} onKeepDone={onKeepDone} />
    </div>
  )
}
