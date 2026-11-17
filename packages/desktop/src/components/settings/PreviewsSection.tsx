import { answerPreviewSite, showPreviews, usePreviews } from '../../lib/preview-sites.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS, previewSiteSetting } from '../../lib/settings-catalog.js'

// Settings › Previews (MD3, docs/plans/media-figures.md;
// docs/plans/web-link-pill.md): one switch for every link's preview, off
// until turned on, and under it, while it's on, each site previews have
// shown from, a switch, or forgotten with the trash (your answer of
// 2026-11-17: no question under a link; a link's toolbar opens and closes
// its card). The workspace's, as every window shows them.

export function PreviewsSection() {
  const previews = usePreviews()
  const names = Object.keys(previews.sites).sort()
  return (
    <SettingsPage lead="A web link can show a player or a preview card under its row, and its site's icon before it. A link alone on a row shows its card at once; one amid text when you open it from its toolbar.">
      <SettingsGroup>
        <SettingsRow
          label={SETTINGS.previews.label}
          setting={SETTINGS.previews.id}
          description="Aleph reads a link's page to show its card and its site's icon. Off, nothing is read from any site."
        >
          <Switch checked={previews.on} onChange={(on) => void showPreviews(on)} label={SETTINGS.previews.on} />
        </SettingsRow>
      </SettingsGroup>
      {previews.on && (
        <SettingsGroup title="Sites">
          {names.length === 0 ? (
            <SettingsEmpty>No sites yet: each joins with its first preview.</SettingsEmpty>
          ) : (
            names.map((site) => (
              <SettingsRow key={site} label={site} setting={previewSiteSetting(site).id}>
                <Switch
                  checked={previews.sites[site] === true}
                  onChange={(show) => void answerPreviewSite(site, show)}
                  label={previewSiteSetting(site).on}
                />
                <button
                  type="button"
                  className="btn btn--ghost btn--icon"
                  aria-label={`Forget ${site}`}
                  title={`Forget ${site}: it joins again, on, with its next preview`}
                  onClick={() => void answerPreviewSite(site, null)}
                >
                  <Icon name="delete" size={16} />
                </button>
              </SettingsRow>
            ))
          )}
        </SettingsGroup>
      )}
    </SettingsPage>
  )
}
