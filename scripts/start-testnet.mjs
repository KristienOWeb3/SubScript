import fs from 'fs';
import { spawn } from 'child_process';

const envFile = fs.readFileSync('.env.testnet', 'utf8');
const env = { ...process.env, PORT: '3100' };

for (const line of envFile.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf('=');
  if (idx !== -1) {
    const k = trimmed.slice(0, idx).trim();
    let v = trimmed.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    env[k] = v;
  }
}

const child = spawn(process.execPath, ['./node_modules/next/dist/bin/next', 'dev', '-p', '3100'], {
  stdio: 'inherit',
  env,
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
