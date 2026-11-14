const { app } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = path.resolve('qa/layout');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, `profile-${process.pid}`));
const { createReaderWindow, openDocument } = require('../app/main.cjs');
let window;
const results = [];
const evaluate = code => window.webContents.executeJavaScript(code, true);
const click = id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
const settle = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))');
async function waitFor(code) {
  const start = Date.now();
  while (Date.now() - start < 10000) {
    if (await evaluate(code)) return;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw Error(`Timeout: ${code}`);
}
async function geometry() {
  return evaluate(`(() => {
    const v=window.PDFViewerApplication.pdfViewer,c=v.container,b=c.getBoundingClientRect();
    const p=v.getPageView(v.currentPageNumber-1).div;
    const pages=[...(p.closest('.spread')?.querySelectorAll('.page')||[p])].map(e=>e.getBoundingClientRect());
    const left=Math.min(...pages.map(p=>p.left)),right=Math.max(...pages.map(p=>p.right));
    return {page:v.currentPageNumber,scale:v.currentScale,spread:v.spreadMode,left,right,width:right-left,
      viewportLeft:b.left,viewportWidth:c.clientWidth,scrollLeft:c.scrollLeft,scrollTop:c.scrollTop,
      centerError:(left+right)/2-(b.left+c.clientWidth/2)};
  })()`);
}
async function scenario(name, run) {
  if (process.argv[2] && !name.startsWith(process.argv[2])) return;
  try { await run(); results.push({name,passed:true}); }
  catch(error) { results.push({name,passed:false,error:error.stack}); }
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(results,null,2));
}
(async()=>{
  await app.whenReady();
  window=await createReaderWindow({show:false});
  window.webContents.setBackgroundThrottling(false);
  await waitFor('!!window.PDFViewerApplication?.initialized');
  await openDocument(window,path.resolve(__dirname,'fixtures/text-test.pdf'));
  await waitFor('window.PDFViewerApplication?.pdfViewer.getPageView(2)?.pdfPage && window.PDFViewerApplication.pdfViewer.getPageView(0)?.renderingState===3');
  await scenario('Double-page button fits and centers the whole mixed-size spread',async()=>{
    await evaluate('window.PDFViewerApplication.pdfViewer.currentScale=1;window.PDFViewerApplication.page=1');
    await settle();
    await click('classroomLayout');
    await settle();
    const state=await geometry();
    fs.writeFileSync(path.join(output,'double-geometry.json'),JSON.stringify(state,null,2));
    fs.writeFileSync(path.join(output,'double.png'),(await window.webContents.capturePage()).toPNG());
    assert.equal(state.spread,1);
    assert.ok(state.width<=state.viewportWidth+2,JSON.stringify(state));
    assert.ok(Math.abs(state.centerError)<=2,JSON.stringify(state));
  });
  await scenario('Toolbar zoom recenters an overflowing page after horizontal dragging',async()=>{
    await evaluate('{const v=window.PDFViewerApplication.pdfViewer;v.spreadMode=0;v.currentPageNumber=2;const s=document.getElementById("scaleSelect");s.value="2";s.dispatchEvent(new Event("change",{bubbles:true}))}');
    await settle();
    await evaluate('const c=window.PDFViewerApplication.pdfViewer.container;c.scrollLeft=(c.scrollWidth-c.clientWidth)*0.85;c.scrollTop+=150');
    await settle();
    const before=await geometry();
    assert.ok(before.width>before.viewportWidth && Math.abs(before.centerError)>2,JSON.stringify(before));
    await click('zoomOutButton');
    await settle();
    const state=await geometry();
    fs.writeFileSync(path.join(output,'zoom-geometry.json'),JSON.stringify({before,after:state},null,2));
    assert.equal(state.page,2);
    assert.ok(state.scale<before.scale);
    assert.ok(Math.abs(state.centerError)<=2,JSON.stringify(state));
  });
  await scenario('Zoom in and percentage selection both recenter without changing the page',async()=>{
    await evaluate('window.PDFViewerApplication.pdfViewer.container.scrollLeft=0');
    await click('zoomInButton');
    await settle();
    assert.ok(Math.abs((await geometry()).centerError)<=2);
    await evaluate('{const s=document.getElementById("scaleSelect");s.value="2";s.dispatchEvent(new Event("change",{bubbles:true}))}');
    await settle();
    const state=await geometry();
    assert.equal(state.page,2);
    assert.equal(state.scale,2);
    assert.ok(Math.abs(state.centerError)<=2,JSON.stringify(state));
  });
  await scenario('Fit button handles mixed-size double pages and toggles both fit modes',async()=>{
    window.setSize(1360,600);
    await settle();
    await evaluate('window.PDFViewerApplication.page=1');
    await click('classroomLayout');
    await settle();
    await click('classroomFit');
    await settle();
    const fitted=await geometry();
    assert.ok(fitted.width<=fitted.viewportWidth+2,JSON.stringify(fitted));
    assert.ok(Math.abs(fitted.centerError)<=2,JSON.stringify(fitted));
    await click('classroomFit');
    await settle();
    const width=await geometry();
    assert.ok(width.scale>fitted.scale,JSON.stringify({fitted,width}));
    assert.ok(width.width<=width.viewportWidth+2,JSON.stringify(width));
    assert.ok(Math.abs(width.centerError)<=2,JSON.stringify(width));
    await click('classroomLayout');
    await settle();
    const single=await geometry();
    assert.equal(single.spread,0);
    assert.ok(single.width<=single.viewportWidth+2,JSON.stringify(single));
    assert.ok(Math.abs(single.centerError)<=2,JSON.stringify(single));
  });
  await scenario('Viewport changes after zoom keep the page horizontally centered',async()=>{
    await evaluate('{const s=document.getElementById("scaleSelect");s.value="2";s.dispatchEvent(new Event("change",{bubbles:true}))}');
    await settle();
    window.setSize(1000,650);
    await waitFor(`(() => {
      const v=window.PDFViewerApplication.pdfViewer,c=v.container;
      const p=v.getPageView(v.currentPageNumber-1).div.getBoundingClientRect();
      return c.clientWidth<1100 && Math.abs((p.left+p.right)/2-(c.getBoundingClientRect().left+c.clientWidth/2))<=2;
    })()`);
    const state=await geometry();
    assert.ok(Math.abs(state.centerError)<=2,JSON.stringify(state));
  });
  console.log(JSON.stringify(results,null,2));
  window.destroy();
  app.exit(results.every(r=>r.passed)?0:1);
})().catch(error=>{console.error(error);app.exit(1)});
