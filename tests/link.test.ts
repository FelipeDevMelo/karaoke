import { expect, it, vi } from 'vitest';
import { waitForLink } from '../electron/link.cjs';

const url = 'https://a-b-c.trycloudflare.com';

it('só abre o link depois que o endereço existe na origem', async () => {
  const exists = vi.fn().mockRejectedValueOnce(new Error('ENOTFOUND')).mockResolvedValueOnce(false).mockResolvedValue(true);
  const open = vi.fn().mockRejectedValueOnce(new Error('530')).mockResolvedValue(true);
  expect(await waitForLink(url, { exists, open, pause: 1 })).toBe(true);
  expect(exists).toHaveBeenCalledTimes(3);
  expect(exists).toHaveBeenCalledWith('a-b-c.trycloudflare.com');
  expect(open).toHaveBeenCalledTimes(2);
});

it('desiste no limite e para quando o túnel cai', async () => {
  const exists = vi.fn().mockResolvedValue(false);
  const open = vi.fn();
  expect(await waitForLink(url, { exists, open, pause: 1, limit: 20 })).toBe(false);
  expect(open).not.toHaveBeenCalled();
  exists.mockClear();
  expect(await waitForLink(url, { exists, open, cancelled: () => true })).toBe(false);
  expect(exists).not.toHaveBeenCalled();
});
