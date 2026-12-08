import { useEffect, useMemo, useState } from 'react'
import { siteIconShows, type PreviewSettings, present } from '@aleph/shared'
import { siteIcon } from '../lib/ipc.js'
import { usePreviews } from '../lib/preview-sites.js'

/** A web link's pill, by its site (`webPillAttrs`, lib/render-links.ts). */
const PILL = '.web-link[data-site], .auto-link[data-site]'

/**
 * The stylesheet that draws each site's icon before its web links' pills
 * (docs/plans/web-link-pill.md, design-system D131): one rule per site whose
 * icon shows (`siteIconShows`: a site a preview has shown from, or, while
 * previews are added automatically, any site not switched off), set as its
 * icon arrives, so a row's text stays the string it is and every pill of
 * the site takes it at once. It asks for the icons of the sites whose links
 * come on screen, each once; a site whose icon doesn't show is asked for
 * none, its pills keep the globe, and nothing is fetched from it (rule 11).
 * The main process keeps the icons by site, so after the first read each is
 * one quick call a launch.
 */
export function SiteIcons() {
  const previews = usePreviews()
  const seen = useSitesOnScreen()
  const [icons, setIcons] = useState<ReadonlyMap<string, string>>(new Map())

  const wanted = useMemo(() => [...seen].filter((site) => siteIconShows(previews, site)).sort().join('\n'), [seen, previews])
  useEffect(() => {
    if (wanted === '') return
    let live = true
    for (const site of wanted.split('\n')) {
      void siteIcon(site).then(
        (icon) => {
          if (!live || icon === null) return
          setIcons((had) => (had.get(site) === icon ? had : new Map(had).set(site, icon)))
        },
        () => undefined,
      )
    }
    return () => {
      live = false
    }
  }, [wanted])

  const css = useMemo(() => siteIconCss(icons, previews), [icons, previews])
  return <style data-site-icons="">{css}</style>
}

/**
 * The sites whose links have come on screen, read as rows mount: added to,
 * never taken from, so a site is asked for once.
 */
function useSitesOnScreen(): ReadonlySet<string> {
  const [sites, setSites] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    let queued = false
    const found = new Set<string>()
    const take = (root: ParentNode) => {
      for (const pill of root.querySelectorAll<HTMLElement>(PILL)) found.add(present(pill.dataset['site']))
    }
    const flush = () => {
      queued = false
      setSites((had) => {
        const fresh = [...found].filter((site) => !had.has(site))
        found.clear()
        return fresh.length === 0 ? had : new Set([...had, ...fresh])
      })
    }
    take(document)
    flush()
    const watch = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement)) continue
          if (node.matches(PILL)) found.add(present(node.dataset['site']))
          take(node)
        }
      }
      if (found.size > 0 && !queued) {
        queued = true
        requestAnimationFrame(flush)
      }
    })
    watch.observe(document.body, { childList: true, subtree: true })
    return () => { watch.disconnect() }
  }, [])
  return sites
}

/** One rule per site whose icon shows: its icon in the pill's mark, its colours its own. */
function siteIconCss(icons: ReadonlyMap<string, string>, previews: PreviewSettings): string {
  let css = ''
  for (const [site, icon] of icons) {
    if (!siteIconShows(previews, site)) continue
    const at = JSON.stringify(site)
    css += `.web-link[data-site=${at}]::before,.auto-link[data-site=${at}]::before{background-image:url(${JSON.stringify(icon)});background-color:transparent;-webkit-mask:none;mask:none}\n`
  }
  return css
}
