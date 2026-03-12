import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.js'
import { DataVersionProvider } from './contexts/DataVersion.js'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DataVersionProvider>
      <App />
    </DataVersionProvider>
  </React.StrictMode>,
)
