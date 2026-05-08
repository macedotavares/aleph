import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import App from './App.js'
import { DataVersionProvider } from './contexts/DataVersion.js'
import { MOTION } from './lib/motion.js'
import './styles/tokens.css'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user" transition={{ duration: MOTION.base, ease: MOTION.ease }}>
      <DataVersionProvider>
        <App />
      </DataVersionProvider>
    </MotionConfig>
  </React.StrictMode>,
)
