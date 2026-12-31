// Abre o executável já empacotado e confere se a TV aparece e se um celular consegue entrar.
import { spawn } from 'node:child_process';

const PORT = 9333;
const child = spawn(process.argv[2], [`--remote-debugging-port=${PORT}`, ...process.argv.slice(3)], { stdio: 'inherit' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check() {
  let base;
  for (let i = 0; i < 60 && !base; i++) {
    await sleep(1000);
    const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => []);
    base = pages.map((p) => p.url).find((u) => u.startsWith('http://localhost'));
  }
  if (!base) throw new Error('A janela não abriu.');
  const joined = await fetch(new URL('/api/action', base), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'join', name: `Teste ${Date.now() % 1e6}` }),
  });
  if (!joined.ok) throw new Error(`Entrar na festa falhou: ${joined.status}`);
  for (let i = 0; i < 20; i++) {
    const state = await (await fetch(new URL('/api/state', base))).json();
    if (state.on && state.players > 0) return console.log('OK: TV ligada e celular na festa.');
    await sleep(500);
  }
  throw new Error('A TV não se conectou ao servidor.');
}

let code = 0;
await check().catch((e) => { console.error(e.message); code = 1; });
if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']);
else child.kill('SIGKILL');
await sleep(1500);
process.exit(code);
