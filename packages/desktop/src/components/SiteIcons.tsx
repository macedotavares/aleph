import { useEffect, useMemo, useState } from 'react'
import { previewsShow, type PreviewSettings } from '@aleph/shared'
import { siteIcon } from '../lib/ipc.js'
import { usePreviews } from '../lib/preview-sites.js'

/** A web link's pill, by its site (`webPillAttrs`, lib/render-links.ts). */
const PILL = '.web-link[data-site], .auto-link[data-site]'

/**
 * The stylesheet that draws each site's icon before its web links' pills
 * (docs/plans/web-link-pill.md, design-system D131): one rule per site whose
 * previews show (Settings › Previews on, the site not switched off), set as
 * its icon arrives, so a row's text stays the string it is and every pill of
 * the site takes it at once. It asks for the icons of the sites whose links
 * come on screen, each once; while previews are off it asks for none, the
 * pills keep the globe, and nothing is fetched from a site (rule 11). The
 * main process keeps the icons by site, so after the first read each is one
 * quick call a launch.
 */
export function SiteIcons() {
  const previews = usePreviews()
  const seen = useSitesOnScreen(previews.on)
  const [icons, setIcons] = useState<ReadonlyMap<string, string>>(new Map())

  const wanted = useMemo(() => [...seen].filter((site) => previewsShow(previews, site)).sort().join('\n'), [seen, previews])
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
 * never taken from, so a site is asked for once. Nothing is watched while
 * previews are off.
 */
function useSitesOnScreen(on: boolean): ReadonlySet<string> {
  const [sites, setSites] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    if (!on) return
    let queued = false
    const found = new Set<string>()
    const take = (root: ParentNode) => {
      for (const pill of root.querySelectorAll<HTMLElement>(PILL)) found.add(pill.dataset['site']!)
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
          if (node.matches(PILL)) found.add(node.dataset['site']!)
          take(node)
        }
      }
      if (found.size > 0 && !queued) {
        queued = true
        requestAnimationFrame(flush)
      }
    })
    watch.observe(document.body, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [on])
  return sites
}

/** One rule per site whose previews show: its icon in the pill's mark, its colours its own. */
export function siteIconCss(icons: ReadonlyMap<string, string>, previews: PreviewSettings): string {
  let css = ''
  for (const [site, icon] of icons) {
    if (!previewsShow(previews, site)) continue
    const at = JSON.stringify(site)
    css += `.web-link[data-site=${at}]::before,.auto-link[data-site=${at}]::before{background-image:url(${JSON.stringify(icon)});background-color:transparent;-webkit-mask:none;mask:none}\n`
  }
  return css
}
