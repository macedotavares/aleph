import { allowInstance, useRemoteView } from '../../hooks/useRemoteNode.js'
import { addPreviewsAutomatically, answerPreviewSite, usePreviews } from '../../lib/preview-sites.js'
import { INSTANCES } from '../../lib/remote-words.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS, instanceSetting, previewSiteSetting } from '../../lib/settings-catalog.js'
import { Button } from '../buttons/Button.js'

// Settings › Previews (MD3, docs/plans/media-figures.md;
// docs/plans/web-link-pill.md): one switch, whether a link gets its preview
// automatically as it lands, off until turned on, and under it, while it's
// on, each site a preview has shown from, a switch, or forgotten with the
// trash (your words of 2026-11-17: no question under a link; the setting
// adds previews, and never hides one that is there; a link's toolbar shows
// and removes its own). The workspace's, as every window shows them.
//
// Under the sites, while reading other people's published nodes is on and an
// instance has been asked about, each instance with a switch
// (docs/plans/n5-remote-nodes.md, D18): Aleph reads from it while it's on.

export function PreviewsSection() {
  const previews = usePreviews()
  const names = Object.keys(previews.sites).sort()
  const reading = useRemoteView()
  const instances = Object.keys(reading.instances).sort()
  return (
    <SettingsPage lead="A web link can show a player or a preview card under it. Show or remove one from the link’s toolbar. A preview you’ve shown stays, whatever you set here.">
      <SettingsGroup>
        <SettingsRow
          label={SETTINGS.previews.label}
          setting={SETTINGS.previews.id}
          description="A link you paste or type gets its preview and its site’s icon at once. Aleph reads them from the link’s page, so the site sees your internet address. With this off, Aleph reads a page only when you show its preview."
        >
          <Switch checked={previews.on} onChange={(on) => void addPreviewsAutomatically(on)} label={SETTINGS.previews.on} />
        </SettingsRow>
      </SettingsGroup>
      {previews.on && (
        <SettingsGroup title="Sites">
          {names.length === 0 ? (
            <SettingsEmpty>No sites yet. A site joins this list with its first preview.</SettingsEmpty>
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
                  title={`Forget ${site} until its next preview, which adds it back turned on`}
                  onClick={() => void answerPreviewSite(site, null)}
                >
                  <Icon name="delete" size={16} />
                </Button>
              </SettingsRow>
            ))
          )}
        </SettingsGroup>
      )}
      {reading.on && instances.length > 0 && (
        <SettingsGroup title={INSTANCES.group} note={INSTANCES.help}>
          {instances.map((domain) => (
            <SettingsRow key={domain} label={domain} setting={instanceSetting(domain).id}>
              <Switch
                checked={reading.instances[domain] === true}
                onChange={(yes) => { allowInstance(domain, yes) }}
                label={instanceSetting(domain).on}
              />
            </SettingsRow>
          ))}
        </SettingsGroup>
      )}
    </SettingsPage>
  )
}
