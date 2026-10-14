import { answerPreviewSite, usePreviewSites } from '../../lib/preview-sites.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Previews (MD3, docs/plans/media-figures.md): each site's answer
// to "Show previews from …?", a switch, or forgotten with the trash, so its
// next link asks again. Nothing is fetched from a site before a yes.

export function PreviewsSection() {
  const sites = usePreviewSites()
  const names = Object.keys(sites).sort()
  return (
    <SettingsPage
      title="Previews"
      lead="A web link alone on a row shows a player or a preview card under it, from the sites you said yes to. The first link from a site asks, and nothing is fetched from it before a yes."
    >
      <SettingsGroup title="Sites">
        {names.length === 0 ? (
          <SettingsEmpty>No sites yet.</SettingsEmpty>
        ) : (
          names.map((site) => (
            <SettingsRow key={site} label={site}>
              <Switch
                checked={sites[site] === true}
                onChange={(show) => void answerPreviewSite(site, show)}
                label={`Show previews from ${site}`}
              />
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                aria-label={`Forget ${site}`}
                title={`Forget ${site}: its next link asks again`}
                onClick={() => void answerPreviewSite(site, null)}
              >
                <Icon name="delete" size={16} />
              </button>
            </SettingsRow>
          ))
        )}
      </SettingsGroup>
    </SettingsPage>
  )
}
