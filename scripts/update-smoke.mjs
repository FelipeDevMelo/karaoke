// Atualiza de verdade um app já instalado, clicando no botão da TV, e confere se ele reabre sozinho com a festa salva.
// Uso: node scripts/update-smoke.mjs <executável> <pasta com latest.yml e o instalador novo> <versão nova> [argumentos]
import { execSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const [exe, feed, version, ...args] = process.argv.slice(2);
const windows = process.platform === 'win32';
const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, seconds, probe) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) {
    const found = await Promise.resolve(probe()).catch(() => null);
    if (found) return found;
  }
  throw new Error(`Não aconteceu em ${seconds} s: ${what}`);
}

// Faz o papel do GitHub, devagar o bastante para dar tempo de ver a barra de progresso.
const releases = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const file = path.join(feed, path.basename(pathname));
  if (!pathname.startsWith(`/v${version}/`) || !existsSync(file)) return res.writeHead(404).end();
  const { size } = statSync(file);
  res.writeHead(200, { 'content-length': size });
  for await (const chunk of createReadStream(file, { highWaterMark: Math.ceil(size / 30) })) {
    res.write(chunk);
    if (size > 1e6) await sleep(100);
  }
  res.end();
});
await new Promise((r) => releases.listen(0, '127.0.0.1', r));
writeFileSync(
  path.join(path.dirname(exe), 'resources', 'app-update.yml'),
  `provider: generic\nurl: http://127.0.0.1:${releases.address().port}/v${version}\nupdaterCacheDirName: karaoke-teste\n`,
);

const post = (base, data) =>
  fetch(`${base}/api/action`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

async function update() {
  const app = spawn(exe, [`--remote-debugging-port=${PORT}`, '--remote-allow-origins=*', ...args], { stdio: 'inherit' });
  const closed = new Promise((r) => app.once('exit', r));
  const page = await until('a janela abrir', 60, async () =>
    (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.url.startsWith('http://localhost')));
  const { token } = await (await post(new URL(page.url).origin, { type: 'join', name: 'Teste' })).json();

  const tv = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, no) => ((tv.onopen = r), (tv.onerror = no)));
  let id = 0;
  const waiting = new Map();
  tv.onmessage = ({ data }) => {
    const { id: answered, result } = JSON.parse(data);
    waiting.get(answered)?.(result?.result?.value);
  };
  const run = (expression) =>
    new Promise((r) => {
      waiting.set(++id, r);
      tv.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression } }));
    });

  const percent = await until('a barra de progresso', 60, () => run(`document.querySelector('.update progress')?.value`));
  console.log(`Baixando: ${percent}%`);
  await until('o botão de atualizar', 120, () => run(`!!document.querySelector('.update.ready button')`));
  await run(`document.querySelector('.update.ready button').click()`);
  await until('o aviso de que está atualizando', 2, () => run(`document.body.innerText.includes('Atualizando o karaokê')`));
  const clicked = Date.now();
  await until('o app fechar', 30, () => Promise.race([closed.then(() => true), sleep(100)]));
  console.log('Fechou para instalar.');

  const state = await until('o app reabrir sozinho com a festa salva', 150, async () => {
    const listening = execSync(windows ? 'netstat -an -p tcp' : 'cat /proc/net/tcp', { encoding: 'utf8' });
    const ports = windows
      ? [...listening.matchAll(/127\.0\.0\.1:(\d+)\s+\S+\s+LISTENING/g)].map((m) => m[1])
      : [...listening.matchAll(/0100007F:([0-9A-F]{4}) 00000000:0000 0A/g)].map((m) => parseInt(m[1], 16));
    for (const port of new Set(ports)) {
      if (Number(port) === releases.address().port) continue;
      const found = await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { 'x-token': token }, signal: AbortSignal.timeout(2000) })
        .then((r) => r.json())
        .catch(() => null); // outro programa do PC pode responder qualquer coisa
      if (found?.on && found.me?.name === 'Teste') return found;
    }
  });
  console.log(`OK: reabriu sozinho em ${Math.round((Date.now() - clicked) / 1000)} s, e ${state.me.name} continua na festa.`);
}

let code = 0;
await update().catch((e) => { console.error(e.message); code = 1; });
process.exit(code);
