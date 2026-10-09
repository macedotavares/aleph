import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { answerPreviewSite, usePreviewSites } from '../../lib/preview-sites.js'

// Settings › Previews (MD3, docs/plans/media-figures.md): each site's answer
// to "Show previews from …?", changed here or forgotten, so its next link
// asks again. Nothing is fetched from a site before a yes.

const ANSWERS = [
  { id: 'show', label: 'Show' },
  { id: 'hide', label: 'Don’t show' },
] as const

export function PreviewsSection() {
  const sites = usePreviewSites()
  const names = Object.keys(sites).sort()
  return (
    <>
      <div className="settings-pane-section-title">Previews</div>
      <span className="settings-storage-note">
        A web link alone on a row shows a player or a preview card under it, from the sites you said yes to. The first
        link from a site asks, and nothing is fetched from it before a yes.
      </span>
      {names.length === 0 ? (
        <div className="settings-field">
          <span className="settings-storage-note">No sites yet.</span>
        </div>
      ) : (
        names.map((site) => (
          <div className="settings-field preview-site-row" key={site}>
            <div className="settings-field-label">{site}</div>
            <SegmentedControl
              segments={ANSWERS}
              value={sites[site] ? 'show' : 'hide'}
              onChange={(a) => void answerPreviewSite(site, a === 'show')}
              label={`Previews from ${site}`}
            />
            <button type="button" className="btn btn--ghost" onClick={() => void answerPreviewSite(site, null)}>
              Forget
            </button>
          </div>
        ))
      )}
    </>
  )
}
