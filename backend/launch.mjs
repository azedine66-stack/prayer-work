import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2];
const args = mode === 'dev'
  ? ['--use-system-ca', '--import', 'tsx', '--watch', 'server.ts']
  : mode === 'start'
    ? ['--use-system-ca', 'dist/server.js']
    : null;

if (!args) {
  throw new Error('Usage: node launch.mjs <dev|start>');
}

const child = spawn(process.execPath, args, {
  cwd: root,
  env: {
    ...process.env,
    NODE_EXTRA_CA_CERTS: path.join(root, 'certs', 'SectigoR36.pem'),
  },
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
  console.error('Unable to start the TypeScript backend:', error);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1);
});
