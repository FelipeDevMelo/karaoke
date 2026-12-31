import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import { trackUpdates } from '../electron/updates.cjs';

let updater: EventEmitter & { checkForUpdates: ReturnType<typeof vi.fn>; quitAndInstall: ReturnType<typeof vi.fn>; autoInstallOnAppQuit?: boolean };
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  updater = Object.assign(new EventEmitter(), { checkForUpdates: vi.fn(async () => ({ downloadPromise: null })), quitAndInstall: vi.fn() });
});

it('conta o download para a TV e só instala quando alguém pede', async () => {
  const seen: string[] = [];
  const updates = trackUpdates(updater, { pause: 1, notify: (s: { status: string; percent?: number }) => seen.push(`${s.status} ${s.percent ?? ''}`.trim()) });
  updates('install'); // ainda não há nada pronto
  updater.emit('update-available', { version: '2.0.0' });
  for (const percent of [10.2, 10.9, 55.5]) updater.emit('download-progress', { percent });
  updater.emit('update-downloaded', { version: '2.0.0' });
  expect(seen).toEqual(['checking', 'downloading 0', 'downloading 10', 'downloading 55', 'ready']);
  expect(updater.quitAndInstall).not.toHaveBeenCalled();

  updates('install');
  updates('install'); // clique duplo
  expect(updates()).toMatchObject({ status: 'installing', version: '2.0.0' });
  await vi.waitFor(() => expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true));
  expect(updater.quitAndInstall).toHaveBeenCalledOnce();
});

it('sem internet, avisa e deixa tentar de novo', async () => {
  updater.checkForUpdates.mockRejectedValueOnce(new Error('offline'));
  const updates = trackUpdates(updater, { notify: () => {}, updated: true });
  updater.emit('error', new Error('offline'));
  expect(updates()).toEqual({ status: 'failed', updated: true });
  updates('check');
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  updater.emit('checking-for-update');
  updates('check'); // já está procurando
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  updater.emit('update-not-available');
  expect(updates().status).toBe('latest');
});

it('continua instalando ao fechar, para quem não toca no botão', () => {
  trackUpdates(updater, { notify: () => {} });
  expect(updater.autoInstallOnAppQuit).toBe(true);
});
