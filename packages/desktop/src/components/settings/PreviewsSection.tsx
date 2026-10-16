import { useEffect, useState } from 'react'
import { getPreviewReadAhead, setPreviewReadAhead } from '../../lib/ipc.js'
import { answerPreviewSite, usePreviewSites } from '../../lib/preview-sites.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Previews (MD3, docs/plans/media-figures.md): whether a link's
// page is read before its site is asked (your answer, 2026-10-16), and each
// site's answer to "Show previews from …?", a switch, or forgotten with the
// trash, so its next link asks again.

export function PreviewsSection() {
  const sites = usePreviewSites()
  const names = Object.keys(sites).sort()
  const [readAhead, setReadAhead] = useState<boolean | null>(null)
  useEffect(() => {
    let cancelled = false
    void getPreviewReadAhead().then((on) => { if (!cancelled) setReadAhead(on) })
    return () => { cancelled = true }
  }, [])
  const readFirst = (on: boolean) => {
    setReadAhead(on)
    void setPreviewReadAhead(on)
  }
  return (
    <SettingsPage
      lead="A web link alone on a row shows a player or a preview card under it, from the sites you said yes to. The first link from a site asks, once you leave its row."
    >
      {readAhead !== null && (
        <SettingsGroup>
          <SettingsRow
            label="Read pages before asking"
            description="Aleph reads the link’s page first and asks only when there is something to show, so the site learns of the link before your answer. Off, Aleph asks first and fetches nothing from a site before a yes."
          >
            <Switch checked={readAhead} onChange={readFirst} label="Read pages before asking" />
          </SettingsRow>
        </SettingsGroup>
      )}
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
