const { app, BrowserWindow, dialog, ipcMain, powerSaveBlocker, screen, session, utilityProcess } = require('electron');
const { autoUpdater } = require('electron-updater');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { waitForLink } = require('./link.cjs');
const { trackUpdates } = require('./updates.cjs');

const ROOT = path.join(__dirname, '..');
const resource = (packed, dev) => (app.isPackaged ? path.join(process.resourcesPath, packed) : path.join(ROOT, dev));
const exe = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';

let win, server, tunnel, base, updates;
let quitting = false;

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

async function startServer() {
  const port = await freePort();
  base = `http://localhost:${port}`;
  server = utilityProcess.fork(path.join(resource('server', '.next/standalone'), 'server.js'), [], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOSTNAME: '127.0.0.1', // só este PC; os celulares entram pelo túnel
      KARAOKE_DATA: path.join(app.getPath('userData'), 'festa'),
    },
    stdio: 'pipe',
  });
  let log = '';
  for (const out of [server.stdout, server.stderr]) out.on('data', (d) => (log = (log + d).slice(-2000)));
  server.once('exit', () => !quitting && fail(`O servidor do karaokê parou.\n\n${log}`));

  for (let i = 0; i < 150; i++) {
    const ok = await fetch(`http://127.0.0.1:${port}/api/live`).then((r) => r.ok, () => false);
    if (ok) return port;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`O servidor do karaokê não respondeu.\n\n${log}`);
}

const publish = (url) =>
  fetch(`${base}/api/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'url', url }),
  }).catch(() => {});

/** Link HTTPS temporário e grátis: sem HTTPS o celular não libera o microfone. */
function startTunnel(port) {
  // Config vazia: ignora um config.yml da Cloudflare que já exista no PC, que impediria o túnel rápido.
  const config = path.join(app.getPath('userData'), 'tunnel.yml');
  writeFileSync(config, '');
  let url = null, tail = '';
  let over = false, checking = false;
  const child = spawn(
    resource(exe, `build/${exe}`),
    ['tunnel', '--config', config, '--no-autoupdate', '--url', `http://127.0.0.1:${port}`],
    { windowsHide: true },
  );
  tunnel = child;
  const read = (chunk) => {
    tail = (tail + chunk).slice(-4000);
    url ??= tail.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
    if (!checking && url && tail.includes('Registered tunnel connection')) {
      checking = true;
      const cancelled = () => over || quitting;
      void waitForLink(url, { cancelled }).then(() => !cancelled() && publish(url));
    }
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  const retry = () => {
    if (over || quitting) return;
    over = true;
    void publish(null); // a TV avisa que está sem link até o próximo subir
    setTimeout(() => !quitting && startTunnel(port), 4000);
  };
  child.once('error', retry);
  child.once('exit', retry);
}

function keepUpdated() {
  if (!app.isPackaged) return;
  updates = trackUpdates(autoUpdater, {
    updated: process.argv.includes('--updated'), // o instalador reabre o app com este argumento
    notify: (state) => !win.isDestroyed() && win.webContents.send('updates', state),
  });
}
ipcMain.handle('updates', (_event, order) => updates?.(order));

function openWindow() {
  // Com a TV em modo estendido, abre direto nela; espelhada, é a única tela.
  const primary = screen.getPrimaryDisplay();
  const tv = screen.getAllDisplays().find((d) => d.id !== primary.id) ?? primary;
  win = new BrowserWindow({
    ...tv.bounds,
    fullscreen: true,
    backgroundColor: '#1f35c7',
    title: 'Karaokê',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    if (new URL(event.url).origin !== base) event.preventDefault();
  });
  win.on('close', (event) => {
    if (quitting) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      message: 'Fechar o karaokê?',
      detail: `Os celulares saem da festa. A fila e o ranking ficam salvos.${
        updates?.().status === 'ready' ? '\n\nA versão nova será instalada ao fechar. Espera 1 minuto pra abrir de novo.' : ''}`,
      buttons: ['Continuar a festa', 'Fechar'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 0) event.preventDefault();
  });
  return win.loadURL(base);
}

function fail(message) {
  dialog.showErrorBox('Karaokê', message);
  app.quit();
}

app.on('before-quit', () => {
  quitting = true;
  tunnel?.kill();
  server?.kill();
});
app.on('window-all-closed', () => app.quit());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => win?.focus());
  app.whenReady().then(async () => {
    try {
      mkdirSync(app.getPath('userData'), { recursive: true });
      session.defaultSession.setPermissionRequestHandler((_wc, permission, allow) => allow(permission === 'fullscreen'));
      powerSaveBlocker.start('prevent-display-sleep');
      const port = await startServer();
      await openWindow();
      keepUpdated();
      if (!process.env.KARAOKE_SEM_TUNEL) startTunnel(port); // nos testes, nada fica exposto na internet
    } catch (cause) {
      fail(String(cause?.message ?? cause));
    }
  });
}
