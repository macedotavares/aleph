import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import App from './App.js'
import CaptureApp from './CaptureApp.js'
import { DataVersionProvider } from './contexts/DataVersion.js'
import { tween } from './lib/motion.js'
import { applyStoredThemeEarly, followThemeAcrossWindows } from './hooks/useTheme.js'
import { applyStoredAppearanceEarly, followAppearanceAcrossWindows } from './hooks/useAppearance.js'
import { applyStoredTextSettingsEarly, followTextSettingsAcrossWindows } from './hooks/useTextSettings.js'
import { followSpellcheckAcrossWindows } from './lib/spellcheck.js'
import { listenForGraphChanges } from './services/local-data-service.js'
import { IN_CAPTURE_WINDOW, installCaptureDraft } from './services/capture-draft.js'
import { holdWebLinkClicks } from './lib/web-link-clicks.js'
import { installCssGlyphs } from './lib/css-glyphs.js'
// The code face, bundled (design-system D46): regular and medium, each in
// subsets the browser loads only for the characters a page uses.
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles/tokens.css'
import './styles/global.css'

// Before the first paint, or the window flashes light for a frame and then
// flips — which on a dark desktop is a white flash in the face every launch.
applyStoredThemeEarly()
// The theme set in any window reaches this one (W1).
followThemeAcrossWindows()
applyStoredAppearanceEarly()
applyStoredTextSettingsEarly()
// And the appearance, the text settings and the spellcheck switch set in any
// window reach this one at once, through the store they share.
followAppearanceAcrossWindows()
followTextSettingsAcrossWindows()
followSpellcheckAcrossWindows()

// A search node on screen runs again after any write (docs/plans/live-search-results.md).
listenForGraphChanges()

// A web link opens on Cmd+click alone, never by Chromium's own click.
holdWebLinkClicks()

// The icons CSS draws, as the web link's mark (lib/css-glyphs.ts).
installCssGlyphs()

// Quick capture's window loads the same page at `#capture` (W2,
// docs/plans/tabs-and-windows.md): one row, on a clear window.
// Its draft is answered in the window, before the main process
// (docs/plans/capture-draft.md).
const capture = IN_CAPTURE_WINDOW
if (capture) {
  document.documentElement.classList.add('capture-mode')
  installCaptureDraft()
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user" transition={tween()}>
      <DataVersionProvider>
        {capture ? <CaptureApp /> : <App />}
      </DataVersionProvider>
    </MotionConfig>
  </React.StrictMode>,
)
