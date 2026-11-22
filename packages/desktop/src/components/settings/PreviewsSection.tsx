import { addPreviewsAutomatically, answerPreviewSite, usePreviews } from '../../lib/preview-sites.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS, previewSiteSetting } from '../../lib/settings-catalog.js'
import { Button } from '../buttons/Button.js'

// Settings › Previews (MD3, docs/plans/media-figures.md;
// docs/plans/web-link-pill.md): one switch, whether a link gets its preview
// automatically as it lands, off until turned on, and under it, while it's
// on, each site a preview has shown from, a switch, or forgotten with the
// trash (your words of 2026-11-17: no question under a link; the setting
// adds previews, and never hides one that is there; a link's toolbar shows
// and removes its own). The workspace's, as every window shows them.

export function PreviewsSection() {
  const previews = usePreviews()
  const names = Object.keys(previews.sites).sort()
  return (
    <SettingsPage lead="A web link can show a player or a preview card under its row. Show or remove one from the link's toolbar; what you've shown stays, whatever is set here.">
      <SettingsGroup>
        <SettingsRow
          label={SETTINGS.previews.label}
          setting={SETTINGS.previews.id}
          description="A link you paste or type gets its preview by itself, and its site's icon, read from the link's page. Off, Aleph reads a page only when you show its preview."
        >
          <Switch checked={previews.on} onChange={(on) => void addPreviewsAutomatically(on)} label={SETTINGS.previews.on} />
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
                <Button
                  variant="ghost"
                  iconOnly
                  aria-label={`Forget ${site}`}
                  title={`Forget ${site}: it joins again, on, with its next preview`}
                  onClick={() => void answerPreviewSite(site, null)}
                >
                  <Icon name="delete" size={16} />
                </Button>
              </SettingsRow>
            ))
          )}
        </SettingsGroup>
      )}
    </SettingsPage>
  )
}
