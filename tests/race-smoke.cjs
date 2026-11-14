const { app, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = path.resolve('qa', 'races');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, `profile-${process.pid}`));
app.on('window-all-closed', () => {});
const { createReaderWindow, openDocument } = require('../app/main.cjs');
const results = [];
let window;
const fixture = path.resolve(__dirname, 'fixtures', 'text-test.pdf');
const evaluate = code => window.webContents.executeJavaScript(code, true);
const click = id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
async function waitFor(code, label) {
  const start = Date.now();
  while (Date.now() - start < 10000) {
    if (await evaluate(code)) return;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw Error(`Timed out: ${label}`);
}
async function freshWindow() {
  if (window && !window.isDestroyed()) window.destroy();
  window = await createReaderWindow({ show: false });
  window.webContents.setBackgroundThrottling(false);
  await waitFor('!!window.PDFViewerApplication?.initialized', 'viewer');
  await openDocument(window, fixture);
  await waitFor('!!window.PDFViewerApplication.pdfDocument && !!document.getElementById("documentName")', 'document');
  await waitFor('window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState===3', 'render');
  return window;
}
function immediateFullscreen() {
  ipcMain.removeHandler('reader:presentation');
  ipcMain.handle('reader:presentation', () => true);
}
async function scenario(name, test) {
  if (process.argv[2] && !name.startsWith(process.argv[2])) return;
  try { await freshWindow(); await test(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(results, null, 2));
}

(async () => {
  await app.whenReady();
  await scenario('Exit during pending fullscreen entry leaves normal reading active', async () => {
    let finishEntry;
    let entryRequested;
    const requested = new Promise(resolve => { entryRequested = resolve; });
    ipcMain.removeHandler('reader:presentation');
    ipcMain.handle('reader:presentation', (_event, enabled) => {
      if (!enabled) return true;
      entryRequested();
      return new Promise(resolve => { finishEntry = resolve; });
    });
    await click('classroomPresentation');
    await requested;
    await click('presentationExit');
    await waitFor('!document.documentElement.classList.contains("classroom-presenting")', 'exit');
    finishEntry(true);
    await new Promise(resolve => setTimeout(resolve, 160));
    const state = await evaluate('({mode:window.PDFViewerApplication.pdfViewer.scrollMode,presentation:window.PDFViewerApplication.pdfViewer.presentationModeState,hidden:document.getElementById("presentationControls").hidden})');
    assert.deepEqual(state, { mode: 0, presentation: 1, hidden: true });
  });
  await scenario('Delayed restoration of document A never changes document B', async () => {
    immediateFullscreen();
    await evaluate('window.PDFViewerApplication.page=2;window.PDFViewerApplication.pdfViewer.currentScale=2');
    await click('classroomPresentation');
    await waitFor('window.PDFViewerApplication.pdfViewer.currentScaleValue==="page-fit" && !document.getElementById("classroomPresentation").disabled', 'presentation');
    // Hold callbacks scheduled during exit, then release them only after B opens.
    // This controls an external scheduler boundary rather than assuming how fast
    // PDF parsing happens on the development PC.
    await evaluate(`window.__savedTimeout=window.setTimeout;window.__heldCallbacks=[];window.setTimeout=(fn,delay,...args)=>{const id=window.__savedTimeout(()=>{},60000);window.__heldCallbacks.push({id,run:()=>fn(...args)});return id;};void 0;`);
    await click('presentationExit');
    await waitFor('window.PDFViewerApplication.pdfViewer.scrollMode===0', 'reading restore');
    await evaluate('window.setTimeout=window.__savedTimeout;void 0');
    const second = path.join(output, 'Document B 中文.pdf');
    fs.copyFileSync(fixture, second);
    await openDocument(window, second);
    await waitFor('document.getElementById("documentName").textContent==="Document B 中文.pdf" && window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState===3', 'document B');
    await evaluate('for(const timer of window.__heldCallbacks){clearTimeout(timer.id);timer.run()}void 0');
    await new Promise(resolve => setTimeout(resolve, 160));
    const state = await evaluate('({page:window.PDFViewerApplication.page,scale:window.PDFViewerApplication.pdfViewer.currentScale})');
    assert.deepEqual(state, { page: 1, scale: 1 });
  });
  await scenario('S and H shortcuts keep the visible selection state synchronized', async () => {
    immediateFullscreen();
    window.webContents.debugger.attach('1.3');
    await evaluate('window.PDFViewerApplication.pdfViewer.focus()');
    async function key(key, code, value) {
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: value });
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: value });
    }
    await key('s', 'KeyS', 83);
    assert.equal(await evaluate('document.getElementById("selectionToggle").getAttribute("aria-checked")'), 'true');
    await key('h', 'KeyH', 72);
    assert.equal(await evaluate('document.getElementById("selectionToggle").getAttribute("aria-checked")'), 'false');
    assert.equal(await evaluate('window.PDFViewerApplication.pdfCursorTools.activeTool'), 1);
  });
  await scenario('Space activates the focused Exit button without advancing a slide', async () => {
    immediateFullscreen();
    await evaluate('window.PDFViewerApplication.page=2');
    await click('classroomPresentation');
    await waitFor('window.PDFViewerApplication.pdfViewer.currentScaleValue==="page-fit" && !document.getElementById("classroomPresentation").disabled', 'presentation');
    if (await evaluate('!!document.getElementById("presentationMenuToggle")')) await click('presentationMenuToggle');
    window.webContents.debugger.attach('1.3');
    await evaluate('document.getElementById("presentationExit").focus()');
    await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' });
    await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await waitFor('!document.documentElement.classList.contains("classroom-presenting")', 'focused exit activation');
    assert.equal(await evaluate('window.PDFViewerApplication.page'), 2);
  });
  await scenario('Presentation menu starts collapsed and expands without changing the slide', async () => {
    immediateFullscreen();
    await evaluate('window.PDFViewerApplication.page=2');
    await click('classroomPresentation');
    await waitFor('window.PDFViewerApplication.pdfViewer.currentScaleValue==="page-fit" && !document.getElementById("classroomPresentation").disabled', 'presentation');
    assert.equal(await evaluate('!!document.getElementById("presentationMenuToggle")'), true, 'A single popup menu button must remain available');
    assert.equal(await evaluate('document.getElementById("presentationControls").hidden'), true);
    await click('presentationMenuToggle');
    assert.equal(await evaluate('document.getElementById("presentationControls").hidden'), false);
    assert.equal(await evaluate('window.PDFViewerApplication.page'), 2);
    await click('presentationMenuToggle');
    assert.equal(await evaluate('document.getElementById("presentationControls").hidden'), true);
    assert.equal(await evaluate('window.PDFViewerApplication.page'), 2);
    await click('presentationMenuToggle');
    await click('presentationExit');
    await waitFor('!document.documentElement.classList.contains("classroom-presenting")', 'menu exit');
  });
  if (window && !window.isDestroyed()) window.destroy();
  console.log(JSON.stringify(results, null, 2));
  app.exit(results.every(result => result.passed) ? 0 : 1);
})().catch(error => { console.error(error); app.exit(1); });
