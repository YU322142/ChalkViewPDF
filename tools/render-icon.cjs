// Render the editable SVG with Chromium before exporting Windows ICO sizes.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
app.setPath('userData', path.join(root, '.cache', 'icon-renderer'));
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 1024, height: 1024,
    useContentSize: true, frame: false, transparent: true, backgroundColor: '#00000000',
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, offscreen: true } });
  window.webContents.setBackgroundThrottling(false);
  const svg = fs.readFileSync(path.join(root, 'resources', 'chalkviewpdf.svg'), 'utf8');
  const html = `<style>html,body{margin:0;background:transparent;width:100%;height:100%;overflow:hidden}svg{width:100%;height:100%}</style>${svg}`;
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await window.webContents.executeJavaScript('document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))');
  fs.writeFileSync(path.join(root, 'resources', 'chalkviewpdf.png'), (await window.webContents.capturePage()).toPNG());
  window.destroy();
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
