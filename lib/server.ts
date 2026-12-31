import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Party } from './party';

const DIR = process.env.KARAOKE_DATA ?? join(/* turbopackIgnore: true */ process.cwd(), 'data');
const FILE = join(DIR, 'festa.json');

function create() {
  let saved;
  try {
    saved = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    // primeira festa, ou arquivo ilegível: começa do zero
  }
  return new Party(saved, (data) => {
    try {
      mkdirSync(DIR, { recursive: true });
      writeFileSync(`${FILE}.tmp`, JSON.stringify(data));
      renameSync(`${FILE}.tmp`, FILE); // troca atômica: queda de luz não corrompe o ranking
    } catch (cause) {
      console.error('Não consegui salvar a festa:', cause);
    }
  });
}

const CONFIG = join(DIR, 'config.json');

export function youtubeKey(): string | null {
  try {
    return JSON.parse(readFileSync(CONFIG, 'utf8')).youtubeKey || null;
  } catch {
    return process.env.YOUTUBE_API_KEY || null;
  }
}

export function saveYoutubeKey(key: string) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(CONFIG, JSON.stringify({ youtubeKey: key }), { mode: 0o600 });
}

// Cada rota do Next é um bundle separado; o globalThis garante uma festa só.
const store = globalThis as typeof globalThis & { party?: Party };
export const party = (store.party ??= create());

/** O servidor só escuta em 127.0.0.1, e o túnel sempre marca os pedidos dos celulares. */
export function isHost(request: Request) {
  const host = request.headers.get('host') ?? '';
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && !request.headers.has('cf-connecting-ip');
}

export const tokenOf = (request: Request) => request.headers.get('x-token');
