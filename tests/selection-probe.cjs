const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const out = path.resolve('qa/selection-probe.json');
app.setPath('userData', path.resolve(`qa/probe-profile-${process.pid}`));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 900, height: 400, show: false, webPreferences: { backgroundThrottling: false } });
  await w.loadURL('data:text/html,<html><body><p style="font-size:30px;user-select:text">Hello selection probe abc 123</p></body></html>');
  w.webContents.debugger.attach('1.3');
  async function probe() {
    await w.webContents.executeJavaScript('getSelection().removeAllRanges()');
    for (const e of [{type:'mousePressed',x:20,y:50,button:'left',buttons:1,clickCount:1},
      {type:'mouseMoved',x:280,y:50,button:'left',buttons:1},
      {type:'mouseReleased',x:280,y:50,button:'left',buttons:0,clickCount:1}]) await w.webContents.debugger.sendCommand('Input.dispatchMouseEvent',e);
    return w.webContents.executeJavaScript('({text:getSelection().toString(),visible:document.visibilityState,focus:document.hasFocus()})');
  }
  const hidden = await probe();
  w.setBounds({x:10,y:10,width:900,height:400});
  w.show();
  w.focus();
  const shown = await probe();
  fs.writeFileSync(out, JSON.stringify({hidden,shown},null,2));
  app.exit(0);
}).catch(e => { fs.writeFileSync(out, e.stack); app.exit(1); });
