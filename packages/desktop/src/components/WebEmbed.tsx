import { useEffect, useState } from 'react'
import { playerUrlOf, previewSiteOf, readWebLinkAt, type LinkPreview } from '@aleph/shared'
import { linkOffer, linkPreview, openUrl } from '../lib/ipc.js'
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
        {preview.description !== null && <span className="web-embed-card-description">{preview.description}</span>}
        <span className="web-embed-card-site">{preview.siteName ?? preview.site}</span>
      </span>
      {preview.image !== null && <img className="web-embed-card-image" src={preview.image} alt="" draggable={false} />}
    </button>
  )
}

function Preview({ url }: { url: string }) {
  const player = playerUrlOf(url)
  const [preview, setPreview] = useState<LinkPreview | null | undefined>(undefined)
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
      <iframe
        className="web-embed-player"
        src={player}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        aria-label={url}
      />
    )
  }
  return preview ? <Card preview={preview} /> : null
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

/** `content` is the row's text as of when it was last left, so nothing shows or is read while a link is typed. */
export function WebEmbed({ content }: { content: string }) {
  const sites = usePreviewSites()
  const url = soleWebLink(content)
  const site = url === null ? null : previewSiteOf(url)
  if (url === null || site === null) return null
  const answer = sites[site]
  if (answer === false) return null
  if (answer !== true) return <Offer url={url} site={site} />
  return (
    <div className="web-embed" contentEditable={false}>
      <Preview url={url} />
    </div>
  )
}
