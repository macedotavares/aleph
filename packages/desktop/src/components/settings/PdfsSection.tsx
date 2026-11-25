import { localDataService } from '../../services/local-data-service.js'
import { chooseClippingsTag } from '../../services/clippings-tag.js'
import { DefaultTagRow } from './DefaultTagRow.js'
import { SettingsGroup, SettingsPage } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'

// Settings › PDFs (TASKS.md, App & settings, your answers of 2026-10-16 and
// 18): the PDF viewer's settings, its Clippings group first. The default
// tag is one tag or none, which every clipping made after it is chosen
// takes; the clippings already made keep the tags they have.

const readClippingsTag = () => localDataService.getClippingsTag()

export function PdfsSection() {
  return (
    <SettingsPage>
      <SettingsGroup title="Clippings">
        <DefaultTagRow
          label={SETTINGS.clippingsTag.label}
          setting={SETTINGS.clippingsTag.id}
          description="Every clipping you make from a PDF gets this tag. Clippings you’ve already made keep the tags they have."
          read={readClippingsTag}
          choose={chooseClippingsTag}
        />
      </SettingsGroup>
    </SettingsPage>
  )
}
