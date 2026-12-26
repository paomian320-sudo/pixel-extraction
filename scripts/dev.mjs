import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const apiProc = spawn('node', ['server/index.mjs'], { stdio: 'inherit' });
const viteProc = spawn(isWin ? 'npx.cmd' : 'npx', ['vite', '--host', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: isWin,
});

function shutdown(code = 0) {
  if (!apiProc.killed) apiProc.kill();
  if (!viteProc.killed) viteProc.kill();
  process.exit(code);
}

apiProc.on('exit', (code) => {
  if (code && code !== 0) shutdown(code);
});
viteProc.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
