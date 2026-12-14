import { spawn } from 'node:child_process';
import electron from 'electron';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const project = fileURLToPath(new URL('../', import.meta.url));
const compiler = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
const compile = spawn(process.execPath, [compiler, '-p', 'tsconfig.electron.json'], { cwd: project, stdio: 'inherit' });
const compileStatus = await new Promise((resolve, reject) => {
  compile.once('exit', resolve);
  compile.once('error', reject);
});
if (compileStatus !== 0) process.exit(1);

const server = await createServer({ root: project, server: { host: '127.0.0.1', port: 5173 } });
await server.listen();
const desktop = spawn(electron, [project], {
  cwd: project,
  env: { ...process.env, DRAFTS_DEV_URL: server.resolvedUrls.local[0] },
  stdio: 'inherit',
});

function shutdown() { desktop.kill(); }
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

try {
  const status = await new Promise((resolve, reject) => {
    desktop.once('exit', resolve);
    desktop.once('error', reject);
  });
  process.exitCode = status ?? 0;
} finally {
  await server.close();
}
