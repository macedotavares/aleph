import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import App from './App.js'
import { DataVersionProvider } from './contexts/DataVersion.js'
import { tween } from './lib/motion.js'
import { applyStoredThemeEarly } from './hooks/useTheme.js'
import { applyStoredAppearanceEarly } from './hooks/useAppearance.js'
import { listenForGraphChanges } from './services/local-data-service.js'
import './styles/tokens.css'
import './styles/global.css'

// Before the first paint, or the window flashes light for a frame and then
// flips — which on a dark desktop is a white flash in the face every launch.
applyStoredThemeEarly()
applyStoredAppearanceEarly()

// A search node on screen runs again after any write (docs/plans/live-search-results.md).
listenForGraphChanges()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user" transition={tween()}>
      <DataVersionProvider>
        <App />
      </DataVersionProvider>
    </MotionConfig>
  </React.StrictMode>,
)
