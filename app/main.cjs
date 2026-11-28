const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, session, shell, nativeTheme } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pathToFileURL } = require('node:url');
const { DocumentStore, parseByteRange, resolveStaticPath, findPdfArgument } = require('./core.cjs');

const ROOT = path.resolve(__dirname, '..');
const STORE = new DocumentStore();
const windows = new Set();
const readyRenderers = new Set();
const pendingDocuments = new Map();
let initialized = false;
let mainWindow = null;

protocol.registerSchemesAsPrivileged([{
  scheme: 'classroom',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);
app.setName('ChalkViewPDF');
app.commandLine.appendSwitch('lang', 'zh-CN');
const explicitProfile = app.commandLine.getSwitchValue('user-data-dir');
if (explicitProfile) {
  app.setPath('userData', path.resolve(explicitProfile));
} else if (!app.isPackaged) {
  // A test entry may already have chosen its own profile.
  if (!app.getPath('userData').includes(`${path.sep}qa${path.sep}`)) {
    app.setPath('userData', path.join(ROOT, '.cache', 'runtime'));
  }
}

const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; base-uri 'self'; form-action 'none'; frame-src 'none'";

function trustedSender(event) {
  const sender = event.senderFrame;
  return sender && sender === event.sender.mainFrame && windows.has(BrowserWindow.fromWebContents(event.sender))
    && sender.url.startsWith('classroom://app/');
}

async function readerHtml() {
  let html = await fsp.readFile(path.join(ROOT, 'vendor', 'pdfjs', 'web', 'viewer.html'), 'utf8');
  html = html.replace('<html dir="ltr"', '<html lang="zh-CN" dir="ltr" class="selection-disabled"');
  html = html.replace(/content="default-src[^\"]*"/, `content="${CSP}"`);
  html = html.replace('<title>PDF.js viewer</title>', '<title>ChalkViewPDF</title>');
  html = html.replace('<meta charset="utf-8" />', '<meta charset="utf-8" /><base href="classroom://app/pdfjs/web/" /><script src="classroom://app/ui/bootstrap.js"></script>');
  html = html.replace('</head>', '<link rel="stylesheet" href="classroom://app/ui/fluent-theme.css" /><link rel="stylesheet" href="classroom://app/ui/customize.css" /></head>');
  return html;
}

async function documentResponse(request, id) {
  const info = STORE.get(id);
  if (!info) return new Response('Document not found', { status: 404 });
  let stat;
  try { stat = await fsp.stat(info.path); } catch { return new Response('Document unavailable', { status: 404 }); }
  if (!stat.isFile()) return new Response('Document unavailable', { status: 404 });
  let range;
  try { range = parseByteRange(request.headers.get('range'), stat.size); } catch {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
  }
  const headers = {
    'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
    'Content-Length': String(range ? range.end - range.start + 1 : stat.size),
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(info.name)}`,
  };
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
  if (request.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers });
  const stream = fs.createReadStream(info.path, range || undefined);
  const abort = () => stream.destroy();
  request.signal.addEventListener('abort', abort, { once: true });
  stream.once('close', () => request.signal.removeEventListener('abort', abort));
  return new Response(Readable.toWeb(stream), { status: range ? 206 : 200, headers });
}

async function initializeHost() {
  if (initialized) return;
  initialized = true;
  Menu.setApplicationMenu(null);
  nativeTheme.on('updated', () => {
    for (const window of windows) {
      if (!window.isDestroyed()) window.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#202020' : '#f5f5f5');
    }
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ftp://*/*', 'ws://*/*', 'wss://*/*'] },
    (_details, callback) => callback({ cancel: true }));
  session.defaultSession.on('will-download', event => event.preventDefault());

  protocol.handle('classroom', async request => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
      const url = new URL(request.url);
      if (url.host !== 'app') return new Response(null, { status: 404 });
      if (url.pathname === '/reader.html') {
        return new Response(await readerHtml(), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP } });
      }
      const documentMatch = /^\/document\/([a-f0-9-]{36})$/.exec(url.pathname);
      if (documentMatch) return documentResponse(request, documentMatch[1]);
      const staticPath = resolveStaticPath(url.pathname, { ui: path.join(ROOT, 'ui'), vendor: path.join(ROOT, 'vendor', 'pdfjs') });
      if (!staticPath) return new Response(null, { status: 404 });
      const data = await fsp.readFile(staticPath);
      const extension = path.extname(staticPath).toLowerCase();
      const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
        '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.ftl': 'text/plain',
        '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' }[extension] || 'application/octet-stream';
      return new Response(request.method === 'HEAD' ? null : data, { headers: { 'Content-Type': mime } });
    } catch {
      return new Response('Resource unavailable', { status: 404 });
    }
  });

  ipcMain.handle('reader:ready', event => {
    if (!trustedSender(event)) return null;
    readyRenderers.add(event.sender.id);
    const pending = pendingDocuments.get(event.sender.id);
    if (pending) {
      pendingDocuments.delete(event.sender.id);
      return pending;
    }
    return null;
  });
  ipcMain.handle('reader:open-dialog', async event => {
    if (!trustedSender(event)) return null;
    const window = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(window, {
      title: '打开 PDF', filters: [{ name: 'PDF 文档', extensions: ['pdf'] }], properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return descriptorOrError(result.filePaths[0]);
  });
  ipcMain.handle('reader:open-path', async (event, filePath) => {
    if (!trustedSender(event)) return null;
    return descriptorOrError(filePath);
  });
  ipcMain.handle('reader:release', (event, id) => {
    if (trustedSender(event) && typeof id === 'string') STORE.release(id);
  });
  ipcMain.handle('reader:default-apps', event => {
    if (trustedSender(event)) return shell.openExternal('ms-settings:defaultapps');
  });
  ipcMain.handle('reader:licenses', async event => {
    if (!trustedSender(event)) return false;
    const result = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender), {
      type: 'info', title: `${app.getName()} — 关于与开源许可`, message: app.getName(),
      detail: `版本 ${require('../package.json').version}\n\n本程序原创代码与图标：MIT。\nPDF.js：Apache-2.0。Electron：MIT；Chromium 组件保留各自许可。\nThis software uses FFmpeg under LGPL-2.1-or-later.\nLiberation 字体：OFL-1.1。Fluent 工具栏图标：MIT。\n\n完整许可、版权声明与对应源码说明位于许可证目录。第三方组件不适用本项目的 MIT 许可。`,
      buttons: ['查看许可证', '关闭'], defaultId: 1, cancelId: 1,
    });
    if (result.response === 0) {
      const folder = app.isPackaged ? path.join(path.dirname(process.execPath), 'licenses') : path.join(ROOT, 'licenses');
      await shell.openPath(folder);
    }
    return true;
  });
  ipcMain.handle('reader:presentation', (event, enabled) => {
    if (!trustedSender(event) || typeof enabled !== 'boolean') return false;
    const window = BrowserWindow.fromWebContents(event.sender);
    window.setFullScreen(enabled);
    return true;
  });
}

async function descriptorOrError(filePath) {
  try { return await STORE.register(filePath); } catch (error) {
    return { error: error.code === 'ENOENT' ? '找不到这份 PDF 文件，请确认文件仍在原来的位置。' : error.message };
  }
}

async function openDocument(window, filePath) {
  const descriptor = await descriptorOrError(filePath);
  if (!window || window.isDestroyed()) return descriptor;
  if (readyRenderers.has(window.webContents.id)) window.webContents.send('reader:document', descriptor);
  else pendingDocuments.set(window.webContents.id, descriptor);
  return descriptor;
}

async function createReaderWindow({ show = true, initialPath = null } = {}) {
  await app.whenReady();
  await initializeHost();
  const window = new BrowserWindow({
    width: 1360, height: 900, minWidth: 720, minHeight: 520,
    title: 'ChalkViewPDF', backgroundColor: nativeTheme.shouldUseDarkColors ? '#202020' : '#f5f5f5', show: false,
    autoHideMenuBar: true,
    icon: path.join(ROOT, 'resources', 'chalkviewpdf.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, spellcheck: false, devTools: !app.isPackaged,
      webviewTag: false, navigateOnDragDrop: false,
    },
  });
  windows.add(window);
  const contentsId = window.webContents.id;
  if (!mainWindow) mainWindow = window;
  window.on('closed', () => {
    readyRenderers.delete(contentsId);
    pendingDocuments.delete(contentsId);
    windows.delete(window);
    if (mainWindow === window) mainWindow = null;
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith('classroom://app/reader.html')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    }
  });
  window.on('leave-full-screen', () => {
    if (!window.isDestroyed() && !window.isFullScreen()) window.webContents.send('reader:fullscreen-exit');
  });
  if (show) window.once('ready-to-show', () => { window.maximize(); window.show(); });
  await window.loadURL('classroom://app/reader.html');
  if (initialPath) await openDocument(window, initialPath);
  return window;
}

async function launch() {
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  app.on('second-instance', (_event, args, workingDirectory) => {
    const file = findPdfArgument(args, workingDirectory);
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (file) openDocument(mainWindow, file);
  });
  await createReaderWindow({ initialPath: findPdfArgument(process.argv) });
  app.on('window-all-closed', () => app.quit());
}

module.exports = { createReaderWindow, openDocument, initializeHost };
if (require.main === module) launch().catch(error => {
  dialog.showErrorBox('无法启动 ChalkViewPDF', error.message);
  app.quit();
});
