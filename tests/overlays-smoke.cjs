const { app, nativeTheme } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = path.resolve('qa/overlays');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, `profile-${process.pid}`));
const { createReaderWindow, openDocument } = require('../app/main.cjs');
const results = [], errors = [];
const originalTheme = nativeTheme.themeSource;
let window;
async function evaluate(code) {
  const result = await window.webContents.executeJavaScript(`(async () => {
    try { return { value: await (${code}) }; }
    catch (error) { return { error: error.stack || String(error) }; }
  })()`, true);
  if (result.error) throw new Error(result.error);
  return result.value;
}
const click = id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
const frame = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
function luminance(rgb) {
  const channels = rgb.match(/\d+/g).slice(0, 3).map(n => Number(n) / 255);
  const linear = channels.map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
function search(query) {
  return evaluate(`(() => {
    const input = document.getElementById('findInput');
    input.value = ${JSON.stringify(query)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}
async function waitFor(code, label) {
  const start=Date.now();
  while (Date.now()-start<10000) {
    if (await evaluate(code)) return;
    await new Promise(r=>setTimeout(r,40));
  }
  throw Error(`Timeout: ${label || code}`);
}
async function capture(name) {
  await frame();
  fs.writeFileSync(path.join(output,name),(await window.webContents.capturePage()).toPNG());
}
async function scenario(name, run) {
  try { await run(); results.push({name,passed:true}); }
  catch(error) { results.push({name,passed:false,error:error.stack}); }
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({results,errors},null,2));
}
async function openMenu() {
  await evaluate('window.PDFViewerApplication.secondaryToolbar.close()');
  await click('secondaryToolbarToggleButton');
  await waitFor('!document.getElementById("secondaryToolbar").classList.contains("hidden")');
  await frame();
}
const menuGeometry = `(() => {
  const menu=document.getElementById('secondaryToolbar'),list=document.getElementById('secondaryToolbarButtonContainer');
  const s=getComputedStyle(menu);
  const items=[...list.querySelectorAll('button.labeled')].filter(b=>b.getBoundingClientRect().height>0).map(b=>{
    const box=b.getBoundingClientRect(),label=b.querySelector('span')?.getBoundingClientRect();
    const style=getComputedStyle(b),icon=getComputedStyle(b,'::before');
    const matrix=icon.transform==='none'?{m41:0}:new DOMMatrixReadOnly(icon.transform);
    const x=box.left+(icon.position==='absolute'?parseFloat(icon.left)+matrix.m41:parseFloat(style.paddingLeft));
    return {id:b.id,height:box.height,left:box.left,right:box.right,labelLeft:label?.left,labelRight:label?.right,
      iconRight:x+parseFloat(icon.width),iconDisplay:icon.display,font:parseFloat(style.fontSize)};
  });
  return {box:menu.getBoundingClientRect().toJSON(),viewport:[innerWidth,innerHeight],background:s.backgroundColor,
    color:s.color,list:list.getBoundingClientRect().toJSON(),scrollHeight:list.scrollHeight,scrollWidth:list.scrollWidth,clientWidth:list.clientWidth,items};
})()`;
async function printDialog() {
  await evaluate(`(() => {
    window.PDFViewerApplication.secondaryToolbar.close();
    if (!window.__holdPrintInstalled) {
      window.PDFViewerApplication.eventBus.on('beforeprint',()=>{
        const service=window.PDFViewerApplication.printService;
        if(service) service.renderPages=()=>new Promise(()=>{});
      });
      window.__holdPrintInstalled=true;
    }
  })()`);
  await click('printButton');
  await waitFor('document.getElementById("printServiceDialog").open','preparing-print dialog');
  await evaluate(`(() => {const d=document.getElementById('printServiceDialog');d.querySelector('progress').value=37;
    d.querySelector('.relative-progress').setAttribute('data-l10n-args','{"progress":37}');})()`);
  await frame();
}
async function cancelPrint() {
  if(await evaluate('document.getElementById("printServiceDialog").open')) await click('printCancel');
  await waitFor('!document.getElementById("printServiceDialog").open && !window.PDFViewerApplication.printService','print cancellation');
}
(async()=>{
  await app.whenReady();
  nativeTheme.themeSource='light';
  window=await createReaderWindow({show:false});
  window.webContents.setBackgroundThrottling(false);
  window.webContents.on('console-message',d=>{if(d.level==='error')errors.push(d.message)});
  await waitFor('!!window.PDFViewerApplication?.initialized');
  await waitFor('!!document.getElementById("emptyOpen")');
  await capture('00-empty-light.png');
  nativeTheme.themeSource='dark';
  await waitFor('matchMedia("(prefers-color-scheme: dark)").matches');
  await capture('00-empty-dark.png');
  nativeTheme.themeSource='light';
  await openDocument(window,path.resolve('resources/demo.pdf'));
  await waitFor('window.PDFViewerApplication?.pdfViewer.pageViewsReady && !!document.getElementById("licensesButton")');
  await evaluate('window.PDFViewerApplication.pdfViewer.currentScaleValue="page-fit"');
  await waitFor('window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState===3');
  await capture('00-reading-light.png');
  await scenario('Tool menu icons and labels have separate columns and readable touch rows',async()=>{
    await openMenu();
    await capture('01-menu-light.png');
    const g=await evaluate(menuGeometry);
    fs.writeFileSync(path.join(output,'menu-light.json'),JSON.stringify(g,null,2));
    assert.ok(g.box.left>=0 && g.box.right<=g.viewport[0]+1);
    assert.ok(g.scrollWidth<=g.clientWidth,'Menu must not scroll horizontally');
    for(const item of g.items){
      assert.ok(item.height>=44 && item.font>=14,JSON.stringify(item));
      if(item.iconDisplay!=='none')assert.ok(item.labelLeft>=item.iconRight+6,JSON.stringify(item));
      assert.ok(item.labelRight<=item.right-6,JSON.stringify(item));
    }
    await evaluate('window.PDFViewerApplication.page=3');
    await click('firstPage');
    await waitFor('window.PDFViewerApplication.page===1');
  });
  await scenario('Preparing-print dialog has separated progress, percentage and touch cancel',async()=>{
    try {
      await printDialog();
      await capture('02-print-light.png');
      const g=await evaluate(`(() => {const d=document.getElementById('printServiceDialog'),p=d.querySelector('progress'),n=d.querySelector('.relative-progress'),b=document.getElementById('printCancel');return {dialog:d.getBoundingClientRect().toJSON(),progress:p.getBoundingClientRect().toJSON(),percent:n.getBoundingClientRect().toJSON(),button:b.getBoundingClientRect().toJSON(),font:parseFloat(getComputedStyle(d).fontSize),text:d.textContent}})()`);
      fs.writeFileSync(path.join(output,'print-light.json'),JSON.stringify(g,null,2));
      assert.ok(g.font>=14 && g.button.height>=44,JSON.stringify(g));
      assert.ok(g.percent.left>=g.progress.right+8,JSON.stringify(g));
      assert.ok(g.button.top>=g.progress.bottom+12,JSON.stringify(g));
    } finally { await cancelPrint(); }
    assert.equal(await evaluate('document.body.hasAttribute("data-pdfjsprinting")'),false);
  });
  await scenario('Open menu and print progress follow live system dark and light changes',async()=>{
    nativeTheme.themeSource='dark';
    await waitFor('matchMedia("(prefers-color-scheme: dark)").matches');
    await openMenu();
    await capture('03-menu-dark.png');
    const g=await evaluate(menuGeometry);
    assert.ok(g.background.match(/\d+/g).slice(0,3).every(n=>Number(n)<100),JSON.stringify(g));
    assert.ok(g.color.match(/\d+/g).slice(0,3).every(n=>Number(n)>180),JSON.stringify(g));
    try {
      await printDialog();
      await capture('04-print-dark.png');
      const bg=await evaluate('getComputedStyle(document.getElementById("printServiceDialog")).backgroundColor');
      assert.ok(bg.match(/\d+/g).slice(0,3).every(n=>Number(n)<100),bg);
    } finally { await cancelPrint(); }
    const paper=await evaluate(`(() => {const c=document.querySelector('.pdfViewer .page canvas');return {pixel:[...c.getContext('2d').getImageData(2,2,1,1).data],filter:getComputedStyle(c).filter}})()`);
    assert.deepEqual(paper,{pixel:[255,255,255,255],filter:'none'},'Dark theme must retain white PDF paper without inversion');
    await openMenu();
    nativeTheme.themeSource='light';
    await waitFor('!matchMedia("(prefers-color-scheme: dark)").matches');
    assert.equal((await evaluate(menuGeometry)).background,'rgb(255, 255, 255)');
  });
  await scenario('Search, sidebar and document properties remain readable in both themes',async()=>{
    for(const theme of ['light','dark']) {
      nativeTheme.themeSource=theme;
      await waitFor(`matchMedia('(prefers-color-scheme: dark)').matches===${theme==='dark'}`);
      await evaluate('window.PDFViewerApplication.secondaryToolbar.close()');
      await capture(`06-reading-${theme}.png`);
      await click('viewFindButton');
      await waitFor('!document.getElementById("findbar").classList.contains("hidden")');
      assert.equal(await evaluate('document.getElementById("findOptions").hidden'), true);
      await search('中文文字显示测试');
      await waitFor('document.getElementById("findResultsCount").textContent.trim().length > 0', 'search result');
      await capture(`07-search-${theme}.png`);
      await click('findOptionsToggle');
      assert.equal(await evaluate('document.getElementById("findOptionsToggle").getAttribute("aria-expanded")'), 'true');
      assert.equal(await evaluate('document.getElementById("findHighlightAll").getBoundingClientRect().width >= 16'), true);
      await capture(`07-search-options-${theme}.png`);
      await click('findOptionsToggle');
      await click('findClear');
      assert.equal(await evaluate('document.getElementById("findInput").value'), '');
      assert.equal(await evaluate('document.activeElement.id'), 'findInput');
      await waitFor('document.getElementById("findResultsCount").textContent.trim() === ""', 'cleared search results');
      const input=await evaluate(`(() => {const i=document.getElementById('findInput'),s=getComputedStyle(i);return {height:i.getBoundingClientRect().height,font:parseFloat(s.fontSize),background:s.backgroundColor}})()`);
      assert.ok(input.height>=40 && input.font>=14,JSON.stringify(input));
      await search('missing_search_query_6853');
      await waitFor('document.getElementById("findInput").getAttribute("aria-invalid") === "true"', 'no-match search');
      const colors = await evaluate(`(() => {
        const style = getComputedStyle(document.getElementById('findInput'));
        return [style.color, style.backgroundColor];
      })()`);
      const [bright, dim] = colors.map(luminance).sort((a, b) => b - a);
      assert.ok((bright + 0.05) / (dim + 0.05) >= 4.5, JSON.stringify(colors));
      await click('findClose');
      assert.equal(await evaluate('document.getElementById("findbar").classList.contains("hidden")'), true);
      assert.equal(await evaluate('document.activeElement.id'), 'viewFindButton');
      await click('viewsManagerToggleButton');
      await capture(`08-sidebar-${theme}.png`);
      await click('viewsManagerToggleButton');
      await openMenu();await click('documentProperties');
      await waitFor('document.getElementById("documentPropertiesDialog").open');
      await capture(`09-properties-${theme}.png`);
      const clipped=await evaluate(`(()=>{const d=document.getElementById('documentPropertiesDialog');return d.scrollWidth>d.clientWidth})()`);
      assert.equal(clipped,false,'Properties should wrap rather than scroll horizontally');
      await click('documentPropertiesClose');
    }
    nativeTheme.themeSource='light';
  });
  await scenario('Compact menu scrolls to its last action without leaving the viewport',async()=>{
    window.setContentSize(720,540);
    await waitFor('innerWidth<=740');
    await openMenu();
    await evaluate('document.getElementById("licensesButton").scrollIntoView({block:"nearest"})');
    await capture('05-menu-compact.png');
    const g=await evaluate(menuGeometry);
    assert.ok(g.box.top>=0 && g.box.bottom<=g.viewport[1]+1,JSON.stringify(g));
    const last=await evaluate('document.getElementById("licensesButton").getBoundingClientRect().toJSON()');
    assert.ok(last.bottom<=g.list.bottom+1 && last.top>=g.list.top-1,JSON.stringify({g,last}));
    await evaluate('window.PDFViewerApplication.secondaryToolbar.close()');
    await click('viewFindButton');
    await click('findOptionsToggle');
    const find = await evaluate(`(() => {
      const bar = document.getElementById('findbar');
      const box = bar.getBoundingClientRect();
      return { inViewport: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        overflows: bar.scrollWidth > bar.clientWidth };
    })()`);
    assert.deepEqual(find, { inViewport: true, overflows: false });
  });
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(results,null,2));
  window.destroy();nativeTheme.themeSource=originalTheme;
  app.exit(results.every(r=>r.passed)?0:1);
})().catch(error=>{
  console.error(error);
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({results,errors,error:error.stack},null,2));
  nativeTheme.themeSource=originalTheme;
  app.exit(1);
});
