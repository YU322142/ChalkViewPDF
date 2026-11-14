const { app } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = process.argv[2] || path.resolve('qa/desktop');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, `profile-${process.pid}`));
const checks = [];
Object.defineProperty(checks, 'push', { value(...entries) {
  const length = Array.prototype.push.apply(this, entries);
  fs.writeFileSync(path.join(output, 'progress.json'), JSON.stringify({ running: true, checks: this }, null, 2));
  return length;
} });
process.on('uncaughtException', error => {
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ passed: false, checks, error: error.stack }, null, 2));
  app.exit(1);
});

async function waitFor(window, code, label, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await window.webContents.executeJavaScript(code)) return;
    await new Promise(resolve => setTimeout(resolve, 70));
  }
  throw new Error(`Timed out: ${label}`);
}

async function run() {
  const hostPath = path.join(__dirname, '..', 'app', 'main.cjs');
  assert.ok(fs.existsSync(hostPath), 'Electron host and complete PDF viewer are not implemented');
  const { createReaderWindow, openDocument } = require(hostPath);
  await app.whenReady();
  const window = await createReaderWindow({ show: false });
  window.webContents.setBackgroundThrottling(false);
  const consoleErrors = [];
  window.webContents.on('console-message', details => {
    if (details.level === 'error') consoleErrors.push(details.message);
  });
  await waitFor(window, '!!window.PDFViewerApplication?.initialized', 'viewer initialization');
  checks.push('Full offline PDF.js viewer initializes in Electron');
  const fixture = path.resolve(__dirname, 'fixtures', 'text-test.pdf');
  await openDocument(window, fixture);
  await waitFor(window, '!!window.PDFViewerApplication?.pdfDocument && !!document.querySelector(".page canvas")', 'PDF render');
  await waitFor(window, 'document.querySelectorAll(".textLayer span").length > 0', 'text layer');
  checks.push('Text/vector PDF renders with an actual text layer');
  assert.equal(await window.webContents.executeJavaScript('document.documentElement.classList.contains("selection-disabled")'), true);
  checks.push('Document opens with text selection disabled');
  {
    const { dialog } = require('electron');
    const original = dialog.showMessageBox;
    let about;
    dialog.showMessageBox = async (_window, options) => { about = options; return { response: 1 }; };
    try {
      assert.equal(await window.webContents.executeJavaScript('!!document.getElementById("licensesButton")'), true);
      await window.webContents.executeJavaScript('document.getElementById("licensesButton").click()');
      for (let i=0; i<100 && !about; i++) await new Promise(resolve=>setTimeout(resolve,20));
      assert.ok(about, 'The license action must reach the trusted native About dialog');
      assert.match(about.detail, /FFmpeg/);
      assert.match(about.detail, /LGPL/);
      assert.match(about.detail, /MIT/);
    } finally { dialog.showMessageBox = original; }
    checks.push('About action identifies application MIT and third-party FFmpeg LGPL licensing');
  }
  assert.equal(await window.webContents.executeJavaScript('!!document.getElementById("classroomPresentation")'), true,
    'A directly clickable presentation button is required');
  checks.push('Presentation button is available in the primary toolbar');
  const evaluate = code => window.webContents.executeJavaScript(code, true);
  const click = id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
  await waitFor(window, 'window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState === 3', 'completed page rendering');
  assert.ok(await evaluate('window.PDFViewerApplication.pdfViewer.getPageView(0).div.getBoundingClientRect().width > 400'),
    'Document must open at a readable scale, rather than a tiny percentage');
  assert.equal(await evaluate('!!window.require || !!window.process'), false);
  checks.push('Renderer has no Node or process access');

  await window.webContents.debugger.attach('1.3');
  async function drag(x1, y1, x2, y2) {
    const send = (type, x, y, extra = {}) => window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...extra });
    await send('mouseMoved', x1, y1);
    await send('mousePressed', x1, y1, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 4; i++) {
      await send('mouseMoved', x1 + (x2 - x1) * i / 4, y1 + (y2 - y1) * i / 4, { button: 'left', buttons: 1 });
    }
    await send('mouseReleased', x2, y2, { button: 'left', buttons: 0, clickCount: 1 });
  }
  const before = await evaluate('document.getElementById("viewerContainer").scrollTop');
  const viewport = await evaluate('({width:innerWidth,height:innerHeight})');
  await drag(viewport.width / 2, viewport.height - 160, viewport.width / 2, viewport.height - 380);
  const dragDiagnostic = await evaluate(`(() => {const a=window.PDFViewerApplication,c=document.getElementById('viewerContainer'),p=a.pdfViewer.getPageView(0).div,v=document.getElementById('viewer');const st=getComputedStyle(p);return {active:a.pdfCursorTools?.activeTool,top:c.scrollTop,height:c.clientHeight,scrollHeight:c.scrollHeight,classes:c.className,pageHTML:p.outerHTML.slice(0,1000),pageStyle:{width:st.width,height:st.height,display:st.display,position:st.position},pageRect:p.getBoundingClientRect().toJSON(),viewerHTML:v.outerHTML.slice(0,400),viewerStyle:{display:getComputedStyle(v).display,height:getComputedStyle(v).height},scale:a.pdfViewer.currentScale,pages:a.pagesCount,scroll:a.pdfViewer.scrollMode,target:document.elementFromPoint(innerWidth/2,innerHeight-160)?.outerHTML.slice(0,250),viewport:{width:innerWidth,height:innerHeight}}})()`);
  fs.writeFileSync(path.join(output,'drag-diagnostic.json'), JSON.stringify({before,...dragDiagnostic},null,2));
  await fs.promises.writeFile(path.join(output,'before-drag.png'), (await window.webContents.capturePage()).toPNG());
  await waitFor(window, `document.getElementById('viewerContainer').scrollTop > ${before + 80}`, 'mouse hand drag');
  assert.equal(await evaluate('document.getSelection().toString()'), '');
  checks.push('Default hand dragging scrolls without selecting PDF text');

  await click('selectionToggle');
  assert.equal(await evaluate('document.getElementById("selectionToggle").getAttribute("aria-checked")'), 'true');
  await evaluate(`window.__selectionEvents=[]; for (const type of ['mousedown','mouseup','pointerdown','pointerup','selectstart','selectionchange']) document.addEventListener(type,e=>window.__selectionEvents.push({type,prevented:e.defaultPrevented,buttons:e.buttons,button:e.button,target:e.target.tagName,text:getSelection().toString()}));`);
  const box = await evaluate(`(() => {
    const span = [...document.querySelectorAll('.textLayer span')].find(s => s.textContent.includes('PDF rendering'));
    span.scrollIntoView({block:'center'});
    const b = span.getBoundingClientRect();
    return {x:b.left,y:b.top,w:b.width,h:b.height};
  })()`);
  await drag(box.x + 2, box.y + box.h / 2, box.x + Math.min(box.w - 2, 300), box.y + box.h / 2);
  fs.writeFileSync(path.join(output,'selection-diagnostic.json'), JSON.stringify(await evaluate(`(() => {const span=[...document.querySelectorAll('.textLayer span')].find(s=>s.textContent.includes('PDF rendering')),s=getComputedStyle(span),layer=span.parentElement;return {events:window.__selectionEvents,visibility:document.visibilityState,box:span.getBoundingClientRect().toJSON(),layer:layer.className,style:{userSelect:s.userSelect,pointerEvents:s.pointerEvents,font:s.fontSize},target:document.elementFromPoint(${box.x + 5},${box.y + box.h / 2})?.outerHTML.slice(0,250),active:window.PDFViewerApplication.pdfCursorTools.activeTool,selection:document.getSelection().toString(),focused:document.hasFocus(),root:document.documentElement.className}})()`),null,2));
  await fs.promises.writeFile(path.join(output,'selection.png'), (await window.webContents.capturePage()).toPNG());
  await waitFor(window, 'document.getSelection().toString().length > 5', 'actual text selection');
  checks.push('Enabling selection permits selecting real PDF text');
  await click('selectionToggle');
  assert.equal(await evaluate('document.getSelection().toString()'), '');
  checks.push('Turning selection off clears an existing selection');

  await click('viewFindButton');
  await evaluate(`document.getElementById('findInput').value='abc'; document.getElementById('findInput').dispatchEvent(new Event('input',{bubbles:true}));`);
  await waitFor(window, 'document.querySelectorAll(".textLayer .highlight").length > 0', 'search highlight');
  checks.push('PDF text search works while text selection is disabled');
  await evaluate('window.PDFViewerApplication.findBar.close()');
  await evaluate(`document.getElementById('pageNumber').value='2'; document.getElementById('pageNumber').dispatchEvent(new Event('change',{bubbles:true}));`);
  await waitFor(window, 'window.PDFViewerApplication.page === 2', 'page number navigation');
  checks.push('Page number input navigates to the requested page');

  const oldRotation = await evaluate('window.PDFViewerApplication.pdfViewer.pagesRotation');
  await click('classroomRotate');
  await waitFor(window, `window.PDFViewerApplication.pdfViewer.pagesRotation === ${(oldRotation + 90) % 360}`, 'page rotation');
  checks.push('Primary toolbar rotation control rotates the document');
  await evaluate('window.PDFViewerApplication.pdfViewer.pagesRotation=0');
  const readingMode = await evaluate('window.PDFViewerApplication.pdfViewer.scrollMode');
  await click('classroomPresentation');
  await waitFor(window, 'document.documentElement.classList.contains("classroom-presenting") && document.getElementById("presentationControls").hidden', 'presentation entry');
  await waitFor(window, 'window.PDFViewerApplication.pdfViewer.scrollMode === 3', 'single-page presentation');
  await waitFor(window, 'window.PDFViewerApplication.pdfViewer.currentScaleValue === "page-fit" && !document.getElementById("classroomPresentation").disabled', 'completed fullscreen fit');
  const geometry = await evaluate(`(() => {
    const c=document.getElementById('viewerContainer').getBoundingClientRect();
    const p=window.PDFViewerApplication.pdfViewer.getPageView(1).div.getBoundingClientRect();

    return {pageTop:p.top,pageBottom:p.bottom,viewTop:c.top,viewBottom:c.bottom,height:innerHeight};
  })()`);
  assert.ok(geometry.pageTop >= geometry.viewTop - 2 && geometry.pageBottom <= geometry.viewBottom + 2, JSON.stringify(geometry));
  assert.ok(Math.abs(geometry.viewBottom - geometry.height) <= 2);
  assert.equal(await evaluate('document.getElementById("presentationMenuToggle").hidden'), false);
  await click("presentationMenuToggle");
  checks.push('Presentation uses the full viewport and initially shows only a popup menu button');
  await evaluate(`window.__pageEvents=[]; window.PDFViewerApplication.eventBus.on('pagechanging',e=>{if(window.__pageEvents.length<20)window.__pageEvents.push({page:e.pageNumber,stack:new Error().stack})});`);
  await click('presentationNext');
  fs.writeFileSync(path.join(output,'presentation-diagnostic.json'), JSON.stringify(await evaluate(`({page:window.PDFViewerApplication.page,disabled:document.getElementById('presentationNext').disabled,count:window.PDFViewerApplication.pagesCount,inPresentation:window.PDFViewerApplication.pdfViewer.isInPresentationMode,mode:window.PDFViewerApplication.pdfViewer.scrollMode,events:window.__pageEvents})`),null,2));
  await waitFor(window, 'window.PDFViewerApplication.page === 3', 'next presentation page');
  assert.equal(await evaluate('document.getElementById("presentationNext").disabled'), true);
  await click('presentationPrevious');
  await waitFor(window, 'window.PDFViewerApplication.page === 2', 'previous presentation page');
  checks.push('Presentation touch buttons advance and return, respecting document boundaries');
  await fs.promises.writeFile(path.join(output, 'presentation.png'), (await window.webContents.capturePage()).toPNG());
  await click('presentationExit');
  await waitFor(window, '!document.documentElement.classList.contains("classroom-presenting")', 'exit presentation');
  await waitFor(window, `window.PDFViewerApplication.page === 2 && window.PDFViewerApplication.pdfViewer.scrollMode === ${readingMode}`, 'reading state restoration');
  checks.push('Exit button restores continuous reading at the current page');

  await click('selectionToggle');
  const copied = path.join(output, '中文 文件名 测试.PDF');
  fs.copyFileSync(fixture, copied);
  await openDocument(window, copied);
  await waitFor(window, 'document.getElementById("documentName").textContent.includes("中文 文件名") && document.getElementById("selectionToggle").getAttribute("aria-checked") === "false"', 'new document selection reset');
  await waitFor(window, 'window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState === 3', 'reopened render');
  checks.push('Chinese/spaced associated file opens and resets text selection');

  const byteCheck = await evaluate(`(async () => {
    const response = await fetch(window.PDFViewerApplication.url, {headers:{Range:'bytes=0-4'}});
    return {status:response.status,body:await response.text(),range:response.headers.get('Content-Range')};
  })()`);
  assert.equal(byteCheck.status, 206);
  assert.equal(byteCheck.body, '%PDF-');
  checks.push('Document protocol returns correct partial PDF bytes');
  const missingResource = await evaluate(`fetch('classroom://app/app/main.cjs').then(r=>r.status)`);
  assert.equal(missingResource, 404);
  checks.push('Renderer cannot fetch main-process source as a static asset');
  const encrypted = path.resolve(__dirname, 'fixtures', 'encrypted-test.pdf');
  await openDocument(window, encrypted);
  await waitFor(window, 'document.getElementById("passwordDialog").open', 'password prompt');
  await evaluate(`document.getElementById('password').value='classroom-test'; document.getElementById('passwordSubmit').click();`);
  await waitFor(window, '!!window.PDFViewerApplication.pdfDocument && !document.getElementById("passwordDialog").open', 'password-protected document');
  checks.push('Password-protected PDF opens using the supplied password');
  await openDocument(window, path.join(output, 'missing.pdf'));
  await waitFor(window, '!document.getElementById("readerMessage").hidden', 'missing file error');
  checks.push('Missing PDF shows a recoverable Chinese error');
  await fs.promises.writeFile(path.join(output, 'reading.png'), (await window.webContents.capturePage()).toPNG());
  assert.deepEqual(consoleErrors, [], 'Unexpected renderer errors');
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ passed: true, checks, consoleErrors }, null, 2));
  window.destroy();
  app.exit(0);
}

run().catch(error => {
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ passed: false, checks, error: error.stack }, null, 2));
  console.error(error);
  app.exit(1);
});
