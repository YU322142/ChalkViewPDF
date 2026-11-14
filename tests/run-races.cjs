const { spawn } = require('node:child_process');
const path = require('node:path');
const child = spawn(require('electron'), [path.join(__dirname, 'race-smoke.cjs'), ...process.argv.slice(2)],
  { stdio: 'inherit', windowsHide: true });
const deadline = setTimeout(() => { child.kill(); process.exitCode = 1; }, 80000);
child.once('error', error => { clearTimeout(deadline); console.error(error); process.exitCode = 1; });
child.once('exit', code => { clearTimeout(deadline); process.exitCode = code ?? 1; });
