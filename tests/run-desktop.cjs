const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const output = path.resolve(process.argv[2] || 'qa/desktop');
fs.mkdirSync(output, { recursive: true });
const executable = require('electron');
const child = spawn(executable, [path.join(__dirname, 'desktop-smoke.cjs'), output], {
  stdio: 'inherit', windowsHide: true,
  env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
});
fs.writeFileSync(path.join(output, 'process.json'), JSON.stringify({ pid: child.pid, executable }));
const deadline = setTimeout(() => {
  console.error('Desktop test exceeded its deadline; terminating its own Electron process.');
  child.kill();
  process.exitCode = 1;
}, 90000);
child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('exit', code => { clearTimeout(deadline); process.exitCode = code ?? 1; });
