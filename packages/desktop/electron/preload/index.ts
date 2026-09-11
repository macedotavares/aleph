// Preload — the only bridge between the renderer and the main process.
//
// A0 scaffold. The full surface (75 channels mirroring the Tauri commands)
// is built in A4; for now this exposes a single ping so the contextBridge
// wiring itself is proven end to end.
// See docs/plans/electron-port.md.

import { contextBridge, ipcRenderer } from 'electron'

const api = {
  /** A0 smoke test only — removed in A4. */
  ping: (): Promise<string> => ipcRenderer.invoke('aleph:ping'),
}

contextBridge.exposeInMainWorld('aleph', api)

export type AlephBridge = typeof api
