// EA14a's measure: a hidden window that runs one test and appends its
// numbers to results.jsonl. Usage:
//   electron main.cjs --test=<name> --size=<nodes> [--key=value ...]
const { app, BrowserWindow, ipcMain } = require('electron')
const { appendFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const args = Object.fromEntries(
  process.argv.slice(2).filter(a => a.startsWith('--')).map(a => {
    const [k, v] = a.slice(2).split('=')
    return [k, v ?? 'true']
  }),
)
const DIR = __dirname
const OUT = join(DIR, 'results.jsonl')
const LIMIT_MIN = Number(args.minutes ?? 20)

app.commandLine.appendSwitch('enable-unsafe-webgpu')
app.disableDomainBlockingFor3DAPIs?.()

function metrics() {
  return app.getAppMetrics().map(m => ({ type: m.type, mb: Math.round(m.memory.workingSetSize / 1024) }))
}

app.whenReady().then(async () => {
  console.log('[gm] gpu', JSON.stringify(app.getGPUFeatureStatus()))
  const win = new BrowserWindow({
    width: 1440, height: 900, show: false, paintWhenInitiallyHidden: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false, nodeIntegrationInWorker: true },
  })
  let peak = {}
  const sample = setInterval(() => {
    for (const m of metrics()) peak[m.type] = Math.max(peak[m.type] ?? 0, m.mb)
  }, 250)
  ipcMain.on('result', (_e, r) => {
    const row = { at: new Date().toISOString(), test: args.test, size: Number(args.size), webgl: app.getGPUFeatureStatus().webgl, ...r, memoryNow: metrics(), memoryPeak: peak }
    appendFileSync(OUT, JSON.stringify(row) + '\n')
    console.log('[gm] result', JSON.stringify(r))
  })
  ipcMain.on('reset-peak', () => { peak = {} })
  ipcMain.on('log', (_e, s) => console.log('[gm]', s))
  ipcMain.on('png', (_e, name, dataUrl) => {
    writeFileSync(join(DIR, 'shots', name), Buffer.from(dataUrl.split(',')[1], 'base64'))
    console.log('[gm] png', name)
  })
  ipcMain.on('raw', (_e, name, bytes) => {
    writeFileSync(join(DIR, 'shots', name), Buffer.from(bytes))
  })
  ipcMain.on('done', () => { clearInterval(sample); app.quit() })
  ipcMain.handle('main-test', (_e, name, opts) => require('./main-tests.cjs')[name](win, opts))
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) console.log('[page]', message) })
  win.webContents.on('render-process-gone', (_e, d) => { console.log('[gm] renderer gone', JSON.stringify(d)); app.exit(2) })
  setTimeout(() => { console.log('[gm] time limit'); app.exit(3) }, LIMIT_MIN * 60_000)
  await win.loadFile(join(DIR, args.page ?? 'page.html'), { query: args })
})
