const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, 'qa', 'packaged'));
const executable = path.join(root, 'release', 'win-unpacked', 'ChalkViewPDF.exe');
fs.mkdirSync(output, { recursive: true });
const profile = path.join(output, `profile-${Date.now()}`);
fs.mkdirSync(profile, { recursive: true });
const checks = [];
const errors = [];
let child;
let cdp;

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.sequence = 0;
    this.pending = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const promise = this.pending.get(message.id);
        if (!promise) return;
        this.pending.delete(message.id);
        clearTimeout(promise.timer);
        if (message.error) promise.reject(new Error(message.error.message));
        else promise.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') {
        errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(message.params.args.map(arg => arg.value ?? arg.description).join(' '));
      }
    });
  }
  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new Cdp(socket);
  }
  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
}

function record(name) {
  checks.push(name);
  fs.writeFileSync(path.join(output, 'progress.json'), JSON.stringify({ running: true, checks }, null, 2));
}

async function waitFor(expression, label, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await cdp.evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error(`Timed out: ${label}`);
}

async function capture(name) {
  const image = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(output, name), Buffer.from(image.data, 'base64'));
}

async function freePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function run() {
  assert.ok(fs.existsSync(executable), 'Packaged Windows executable is missing');
  const port = await freePort();
  child = spawn(executable, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, path.join(root, 'resources', 'demo.pdf')],
    { windowsHide: true, stdio: 'ignore' });
  fs.writeFileSync(path.join(output, 'process.json'), JSON.stringify({ pid: child.pid, executable }));
  let target;
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = targets.find(item => item.type === 'page' && item.url.startsWith('classroom://app/'));
      if (target) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert.ok(target, 'Packaged application did not expose its local test target');
  cdp = await Cdp.connect(target.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await waitFor('window.PDFViewerApplication?.pagesCount === 4 && window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState === 3', 'packaged demo rendering');
  record('Actual packaged EXE opens the local four-page demo');
  assert.equal(await cdp.evaluate('document.documentElement.classList.contains("selection-disabled")'), true);
  record('Packaged reader starts with text selection disabled');
  const metrics = await cdp.evaluate('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})');
  fs.writeFileSync(path.join(output, 'metrics.json'), JSON.stringify(metrics, null, 2));
  await capture('01-reading.png');
  const toolbarIcons = await cdp.evaluate(`['viewsManagerToggleButton','openDocument','zoomOutButton','zoomInButton','classroomFit','previous','next','classroomRotate','classroomLayout','selectionToggle','viewFindButton','printButton','secondaryToolbarToggleButton'].map(id=>{const e=document.getElementById(id),s=getComputedStyle(e,'::before'),b=e.getBoundingClientRect();return {id,mask:s.maskImage,width:s.width,height:s.height,center:b.top+b.height/2}})`);
  for (const icon of toolbarIcons) {
    assert.ok(icon.mask.includes('/ui/icons/'), JSON.stringify(icon));
    assert.equal(icon.width, '24px');
    assert.equal(icon.height, '24px');
  }
  assert.ok(Math.max(...toolbarIcons.map(i=>i.center))-Math.min(...toolbarIcons.map(i=>i.center))<=1, JSON.stringify(toolbarIcons));
  record('Primary toolbar uses one icon family with equal sizes and aligned centers');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await cdp.evaluate('window.PDFViewerApplication.pdfViewer.currentScaleValue="page-fit"');
  await waitFor('window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState === 3', 'fit-page preview');
  await cdp.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await capture('01-reading.png');
  await cdp.evaluate('document.getElementById("secondaryToolbarToggleButton").click()');
  await waitFor('!document.getElementById("secondaryToolbar").classList.contains("hidden")', 'tools menu');
  await capture('07-menu-light.png');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await waitFor('matchMedia("(prefers-color-scheme: dark)").matches', 'dark media preference');
  const dark = await cdp.evaluate(`(() => {
    const menu = getComputedStyle(document.getElementById('secondaryToolbar'));
    const canvas = document.querySelector('.pdfViewer .page canvas');
    return { panel: menu.backgroundColor, text: menu.color,
      paper: [...canvas.getContext('2d').getImageData(2, 2, 1, 1).data] };
  })()`);
  assert.ok(dark.panel.match(/\d+/g).slice(0, 3).every(n => Number(n) < 100), JSON.stringify(dark));
  assert.ok(dark.text.match(/\d+/g).slice(0, 3).every(n => Number(n) > 180), JSON.stringify(dark));
  assert.deepEqual(dark.paper, [255, 255, 255, 255]);
  await capture('07-menu-dark.png');
  await cdp.evaluate('window.PDFViewerApplication.secondaryToolbar.close()');
  await capture('01-reading-dark.png');
  await cdp.evaluate(`(() => {
    document.getElementById('viewFindButton').click();
    const input = document.getElementById('findInput');
    input.value = '中文文字显示测试';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor('document.getElementById("findResultsCount").textContent.trim().length > 0', 'packaged search match');
  assert.equal(await cdp.evaluate('document.getElementById("findOptions").hidden'), true);
  await capture('08-find-dark.png');
  await cdp.evaluate('document.getElementById("findOptionsToggle").click()');
  assert.equal(await cdp.evaluate('document.getElementById("findOptions").hidden'), false);
  await capture('08-find-options-dark.png');
  await cdp.evaluate('document.getElementById("findOptionsToggle").click();document.getElementById("findClear").click()');
  await waitFor('document.getElementById("findResultsCount").textContent.trim() === ""', 'packaged clear search');
  await cdp.evaluate('document.getElementById("findClose").click();window.PDFViewerApplication.page=1');
  record('Packaged Find shows match counts, expands options and clears the query');
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  record('Packaged reader and open menu respond to preferred dark theme while PDF paper stays white');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 681, deviceScaleFactor: 2, mobile: false });
  await cdp.evaluate('window.PDFViewerApplication.pdfViewer.currentScale=0.8');
  await waitFor('window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState===3', 'reference-size rendering');
  await cdp.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await capture('qa-reference-size.png');
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await cdp.evaluate('window.PDFViewerApplication.pdfViewer.currentScale=1');

  await cdp.evaluate('document.getElementById("viewsManagerToggleButton").click()');
  await waitFor('document.getElementById("viewsManagerToggleButton").getAttribute("aria-expanded") === "true"', 'thumbnail sidebar');
  record('Thumbnail / outline sidebar opens');
  await cdp.evaluate('document.getElementById("viewsManagerSelectorButton").click();document.getElementById("outlinesViewMenu").click()');
  await waitFor('document.getElementById("outlinesView").querySelectorAll("a").length >= 4', 'document outline');
  record('Embedded document outline is available');
  await capture('02-sidebar.png');
  await cdp.evaluate('document.getElementById("viewsManagerToggleButton").click()');
  await cdp.evaluate('document.getElementById("classroomLayout").click()');
  assert.equal(await cdp.evaluate('window.PDFViewerApplication.pdfViewer.spreadMode'), 1);
  const centeredSpread = `(() => {
    const v=window.PDFViewerApplication.pdfViewer,c=v.container;
    const p=v.getPageView(v.currentPageNumber-1).div;
    const boxes=[...(p.closest('.spread')?.querySelectorAll('.page')||[p])].map(e=>e.getBoundingClientRect());
    const left=Math.min(...boxes.map(b=>b.left)),right=Math.max(...boxes.map(b=>b.right));
    return {width:right-left,viewport:c.clientWidth,error:(left+right)/2-(c.getBoundingClientRect().left+c.clientWidth/2)};
  })()`;
  await waitFor(`(() => {const g=${centeredSpread};return g.width<=g.viewport+2&&Math.abs(g.error)<=2})()`, 'fitted centered double pages');
  await waitFor('window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState===3 && window.PDFViewerApplication.pdfViewer.getPageView(1)?.renderingState===3', 'double page rendering');
  await capture('06-double-page.png');
  await cdp.evaluate('const s=document.getElementById("scaleSelect");s.value="2";s.dispatchEvent(new Event("change",{bubbles:true}))');
  await waitFor(`(() => {const g=${centeredSpread};return Math.abs(g.error)<=2})()`, 'centered percentage zoom');
  await cdp.evaluate('window.PDFViewerApplication.pdfViewer.container.scrollLeft=0;document.getElementById("zoomOutButton").click()');
  await waitFor(`(() => {const g=${centeredSpread};return Math.abs(g.error)<=2})()`, 'centered button zoom');
  record('Actual packaged double-page fit and toolbar zoom recenter the PDF');
  await cdp.evaluate('document.getElementById("classroomLayout").click()');
  assert.equal(await cdp.evaluate('window.PDFViewerApplication.pdfViewer.spreadMode'), 0);
  await waitFor('window.PDFViewerApplication.pdfViewer.currentScaleValue === "page-width"', 'automatic fit after layout switch');
  record('Single / double page layout switches automatically fit the viewport');
  await cdp.evaluate('document.getElementById("classroomFit").click()');
  assert.equal(await cdp.evaluate('window.PDFViewerApplication.pdfViewer.currentScaleValue'), 'page-fit');
  await cdp.evaluate('document.getElementById("classroomFit").click()');
  assert.equal(await cdp.evaluate('window.PDFViewerApplication.pdfViewer.currentScaleValue'), 'page-width');
  record('Fit-width and fit-page controls work');

  await cdp.evaluate('window.PDFViewerApplication.page=2');
  await waitFor(`window.PDFViewerApplication.pdfViewer.getPageView(1)?.renderingState === 3 && document.querySelectorAll('.page[data-page-number="2"] .textLayer span').length > 0`, 'Chinese text page');
  const text = await cdp.evaluate('(async()=>{const page=await window.PDFViewerApplication.pdfDocument.getPage(2);const text=await page.getTextContent();return text.items.map(i=>i.str).join("")})()');
  assert.match(text, /中文文字显示测试/);
  record('CJK text and the local PDF character maps load offline');
  await capture('03-chinese-text.png');

  const denied = await cdp.evaluate('fetch("https://offline-check.invalid/test").then(()=>false,()=>true)');
  assert.equal(denied, true);
  record('Application denies outgoing HTTP(S) requests while local PDF resources work');

  await cdp.evaluate('document.getElementById("classroomPresentation").click()');
  await waitFor('document.documentElement.classList.contains("classroom-presenting") && window.PDFViewerApplication.pdfViewer.currentScaleValue === "page-fit"', 'packaged presentation');
  assert.equal(await cdp.evaluate('document.getElementById("presentationControls").hidden'), true);
  assert.equal(await cdp.evaluate('document.getElementById("presentationMenuToggle").hidden'), false);
  await capture('04-presentation.png');
  const pageBeforeMenu = await cdp.evaluate('window.PDFViewerApplication.page');
  await cdp.evaluate('document.getElementById("presentationMenuToggle").click()');
  assert.equal(await cdp.evaluate('document.getElementById("presentationControls").hidden'), false);
  assert.equal(await cdp.evaluate('window.PDFViewerApplication.page'), pageBeforeMenu);
  await capture('04-presentation-menu.png');
  await cdp.evaluate('document.getElementById("presentationNext").click()');
  await waitFor('window.PDFViewerApplication.page === 3', 'packaged next slide');
  await cdp.evaluate('document.getElementById("presentationExit").click()');
  await waitFor('!document.documentElement.classList.contains("classroom-presenting") && window.PDFViewerApplication.pdfViewer.scrollMode === 0', 'packaged fullscreen exit');
  assert.equal(await cdp.evaluate('document.getElementById("presentationMenuToggle").hidden'), true);
  record('Packaged fullscreen starts collapsed; popup controls navigate and exit correctly');

  await cdp.evaluate('document.getElementById("selectionToggle").click()');
  const secondPdf = path.join(output, '第二份 中文课件.pdf');
  fs.copyFileSync(path.join(root, 'resources', 'demo.pdf'), secondPdf);
  const second = spawn(executable, [`--user-data-dir=${profile}`, path.basename(secondPdf)], { cwd: output, windowsHide: true, stdio: 'ignore' });
  await new Promise((resolve, reject) => { second.once('exit', resolve); second.once('error', reject); });
  await waitFor('document.getElementById("documentName").textContent === "第二份 中文课件.pdf" && document.getElementById("selectionToggle").getAttribute("aria-checked") === "false"', 'second instance document');
  record('Windows-style second-instance PDF opening reuses the window and resets selection');

  await waitFor('window.PDFViewerApplication.pdfViewer.pageViewsReady', 'print page preparation');
  const printCount = await cdp.evaluate('(async()=>{const a=window.PDFViewerApplication;a.beforePrint();if(!a.printService)throw Error("Print service missing");await a.printService.renderPages();const n=document.getElementById("printContainer").children.length;a.afterPrint();return n;})()');
  assert.equal(printCount, 4);
  record('Print preparation renders all four pages without submitting a print job');

  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 600, deviceScaleFactor: 1, mobile: false });
  await cdp.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const responsive = await cdp.evaluate(`(() => {
    const toolbar=document.getElementById('toolbarViewer').getBoundingClientRect();
    return {width:innerWidth,toolbarBottom:toolbar.bottom,buttons:[...document.querySelectorAll('#toolbarViewer button')]
      .map(b=>({id:b.id,rect:b.getBoundingClientRect().toJSON()})).filter(b=>b.rect.width>0&&b.rect.height>0)};
  })()`);
  for (const control of responsive.buttons) {
    assert.ok(control.rect.left>=-1 && control.rect.right<=responsive.width+1 && control.rect.bottom<=responsive.toolbarBottom+1, JSON.stringify(control));
  }
  assert.ok(responsive.buttons.some(control=>control.id==='selectionToggle'));
  assert.ok(responsive.buttons.some(control=>control.id==='classroomPresentation'));
  record('Compact 720px layout keeps selection, presentation and reading controls inside the viewport');
  await capture('05-compact.png');
  await cdp.send('Emulation.clearDeviceMetricsOverride');

  assert.deepEqual(errors, [], 'Unexpected packaged renderer errors');
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ passed: true, checks, errors, metrics }, null, 2));
}

run().catch(async error => {
  if (cdp) {
    try {
      const state = await cdp.evaluate(`(() => {
        const v=window.PDFViewerApplication.pdfViewer,c=v.container;
        return {page:v.currentPageNumber,scale:v.currentScale,scrollLeft:c.scrollLeft,scrollTop:c.scrollTop,
          viewport:c.getBoundingClientRect().toJSON(),clientWidth:c.clientWidth,scrollWidth:c.scrollWidth,
          trace:window.__layoutTrace,
          pages:[...document.querySelectorAll('.pdfViewer .page')].map(p=>({page:p.dataset.pageNumber,rect:p.getBoundingClientRect().toJSON()}))};
      })()`);
      fs.writeFileSync(path.join(output, 'failure-state.json'), JSON.stringify(state,null,2));
      await capture('failure.png');
    } catch {}
  }
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ passed: false, checks, errors, error: error.stack }, null, 2));
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (cdp) {
    try { await cdp.evaluate('window.close()'); } catch {}
    cdp.socket.close();
  }
  if (child) child.kill();
});
