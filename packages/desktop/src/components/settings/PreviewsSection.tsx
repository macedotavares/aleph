import { answerPreviewSite, readPagesFirst, usePreviewReadAhead, usePreviewSites } from '../../lib/preview-sites.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS, previewSiteSetting } from '../../lib/settings-catalog.js'

// Settings › Previews (MD3, docs/plans/media-figures.md): whether a link's
// page is read before its site is asked (your answer, 2026-10-16), and each
// site's answer to "Show previews from …?", a switch, or forgotten with the
// trash, so its next link asks again. The workspace's, as every window shows
// them.

export function PreviewsSection() {
  const sites = usePreviewSites()
  const names = Object.keys(sites).sort()
  const readAhead = usePreviewReadAhead()
  return (
    <SettingsPage
      lead="A web link alone on a row shows a player or a preview card under it, from the sites you said yes to. The first link from a site asks, once you leave its row."
    >
      <SettingsGroup>
        <SettingsRow
          label={SETTINGS.readAhead.label}
          setting={SETTINGS.readAhead.id}
          description="Aleph reads the link’s page first and asks only when there is something to show, so the site learns of the link before your answer. Off, Aleph asks first and fetches nothing from a site before a yes."
        >
          <Switch checked={readAhead} onChange={(on) => void readPagesFirst(on)} label={SETTINGS.readAhead.label} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="Sites">
        {names.length === 0 ? (
          <SettingsEmpty>No sites yet.</SettingsEmpty>
        ) : (
          names.map((site) => (
            <SettingsRow key={site} label={site} setting={previewSiteSetting(site).id}>
              <Switch
                checked={sites[site] === true}
                onChange={(show) => void answerPreviewSite(site, show)}
                label={previewSiteSetting(site).on}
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
