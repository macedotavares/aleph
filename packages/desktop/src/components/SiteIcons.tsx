import { useEffect, useMemo, useState } from 'react'
import { siteIcon } from '../lib/ipc.js'
import { usePreviewSites } from '../lib/preview-sites.js'

/**
 * The stylesheet that draws each site's icon before its web links' pills
 * (docs/plans/web-link-pill.md, design-system D131): one rule per site you
 * said yes to, set as its icon arrives, so a row's text stays the string it
 * is and every pill of the site takes it at once. A site you haven't said
 * yes to has no rule: its pills keep the globe, and nothing is fetched from
 * it (rule 11). The main process keeps the icons by site, so after the
 * first read each is one quick call a launch.
 */
export function SiteIcons() {
  const sites = usePreviewSites()
  const yes = useMemo(() => Object.keys(sites).filter((site) => sites[site] === true).sort(), [sites])
  const [icons, setIcons] = useState<ReadonlyMap<string, string>>(new Map())

  useEffect(() => {
    let live = true
    for (const site of yes) {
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
  }, [yes])

  const css = useMemo(() => siteIconCss(icons, new Set(yes)), [icons, yes])
  return <style data-site-icons="">{css}</style>
}

/** One rule per site still said yes to: its icon in the pill's mark, its colours its own. */
export function siteIconCss(icons: ReadonlyMap<string, string>, yes: ReadonlySet<string>): string {
  let css = ''
  for (const [site, icon] of icons) {
    if (!yes.has(site)) continue
    const at = JSON.stringify(site)
    css += `.web-link[data-site=${at}]::before,.auto-link[data-site=${at}]::before{background-image:url(${JSON.stringify(icon)});background-color:transparent;-webkit-mask:none;mask:none}\n`
  }
  return css
}
