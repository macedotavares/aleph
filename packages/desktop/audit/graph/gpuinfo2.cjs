const { app, BrowserWindow } = require('electron')
app.on('child-process-gone', (_e, d) => console.log('child gone', JSON.stringify(d)))
app.on('gpu-info-update', () => console.log('gpu-info-update'))
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } })
  await w.loadURL('data:text/html,<canvas id=c></canvas>')
  const r = await w.webContents.executeJavaScript(`(() => { const gl = document.getElementById('c').getContext('webgl2'); if (!gl) return 'no webgl2'; const d = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER) })()`)
  console.log('renderer:', r)
  console.log(JSON.stringify(app.getGPUFeatureStatus()))
  try { const i = await app.getGPUInfo('complete'); console.log(JSON.stringify(i.auxAttributes).slice(0, 400)) } catch (e) { console.log('info err', e.message) }
  app.quit()
})
