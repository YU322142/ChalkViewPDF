// Render SVG into a fixed bitmap canvas, independently of Windows DPI/work area.
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
app.setPath('userData', path.join(root, '.cache', 'icon-renderer'));
const deadline = setTimeout(() => { console.error('Icon export timed out'); app.exit(1); }, 30000);
app.whenReady().then(async () => {
  const output = path.resolve(app.commandLine.getSwitchValue('icon-output') || path.join(root, 'resources', 'chalkviewpdf.png'));
  const windowHeight = Number(app.commandLine.getSwitchValue('icon-window-height')) || 480;
  const window = new BrowserWindow({ show: false, width: 640, height: windowHeight,
    useContentSize: true, frame: false, transparent: true, backgroundColor: '#00000000',
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, offscreen: true } });
  window.webContents.setBackgroundThrottling(false);
  await window.loadURL('data:text/html;charset=utf-8,<meta charset="utf-8"><body style="margin:0;background:transparent"></body>');
  const svg = fs.readFileSync(path.join(root, 'resources', 'chalkviewpdf.svg'), 'utf8');
  const svgUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  const rendered = await window.webContents.executeJavaScript(`(async () => {
    const image = new Image();
    image.src = ${JSON.stringify(svgUrl)};
    await image.decode();
    if (image.naturalWidth !== image.naturalHeight) throw new Error('SVG must have a square intrinsic canvas');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    canvas.getContext('2d').drawImage(image, 0, 0, 1024, 1024);
    return { png: canvas.toDataURL('image/png').split(',')[1], naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight, dpr: devicePixelRatio };
  })()`);
  const png = Buffer.from(rendered.png, 'base64');
  const size = nativeImage.createFromBuffer(png).getSize();
  if (size.width !== 1024 || size.height !== 1024) throw new Error(`Unexpected icon size: ${JSON.stringify(size)}`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, png);
  console.log(JSON.stringify({ output, size, naturalWidth: rendered.naturalWidth,
    naturalHeight: rendered.naturalHeight, dpr: rendered.dpr, nativeWindow: window.getContentBounds() }));
  clearTimeout(deadline);
  window.destroy();
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
