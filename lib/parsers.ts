import type { Line, Syllable } from './types';

/** Letras antigas costumam vir em Windows-1252; UTF-8 inválido denuncia isso. */
export function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const toSeconds = (min: string, sec: string) => Number(min) * 60 + Number(sec.replace(',', '.'));
const LINE_TAG = /\[(\d+):(\d+(?:[.,:]\d+)?)\]/g;
const WORD_TAG = /<(\d+):(\d+(?:[.,]\d+)?)>/;
const MAX_LINE_SECONDS = 8;

export type Lrc = { title?: string; artist?: string; lines: Line[] };

/** LRC simples ([mm:ss.xx]linha) e estendido (<mm:ss.xx> por palavra). */
export function parseLrc(text: string): Lrc {
  const meta: Record<string, string> = {};
  const raw: { start: number; body: string }[] = [];

  for (const row of text.split(/\r?\n/)) {
    const tag = row.match(/^\s*\[([a-z]+):(.*)\]\s*$/i);
    if (tag) {
      meta[tag[1]!.toLowerCase()] = tag[2]!.trim();
      continue;
    }
    const body = row.replace(LINE_TAG, '').trim();
    for (const m of row.matchAll(LINE_TAG)) {
      raw.push({ start: toSeconds(m[1]!, m[2]!.replace(':', '.')), body });
    }
  }

  // offset positivo adianta a letra (convenção do formato).
  const offset = (Number(meta.offset) || 0) / 1000;
  raw.sort((a, b) => a.start - b.start);

  const lines: Line[] = [];
  raw.forEach(({ start: rawStart, body }, i) => {
    if (!body) return; // linha vazia serve só para encerrar a anterior
    const start = Math.max(0, rawStart - offset);
    const nextStart = raw[i + 1] ? raw[i + 1]!.start - offset : Infinity;
    const end = Math.max(start + 0.1, Math.min(nextStart, start + MAX_LINE_SECONDS));
    lines.push({ start, end, syllables: splitWords(body, start, end, offset) });
  });
  return { title: meta.ti, artist: meta.ar, lines };
}

function splitWords(body: string, start: number, end: number, offset: number): Syllable[] {
  if (!WORD_TAG.test(body)) return [{ text: body, start, end }];
  // split com grupos: [texto, min, seg, texto, min, seg, texto...]
  const parts = body.split(WORD_TAG);
  const words: Syllable[] = [];
  if (parts[0]!.trim()) words.push({ text: parts[0]!, start, end });
  for (let i = 1; i < parts.length; i += 3) {
    const at = Math.max(0, toSeconds(parts[i]!, parts[i + 1]!) - offset);
    const previous = words.at(-1);
    if (previous) previous.end = at;
    if (parts[i + 2]) words.push({ text: parts[i + 2]!, start: at, end });
  }
  return words;
}

export type UltraStar = {
  title: string;
  artist: string;
  audioFile?: string;
  videoFile?: string;
  lines: Line[];
};

export const looksLikeUltraStar = (text: string) => /^#BPM:/im.test(text);

/** Formato .txt do UltraStar: letra, tempo e melodia de cada sílaba. */
export function parseUltraStar(text: string): UltraStar {
  const head: Record<string, string> = {};
  const lines: Line[] = [];
  let current: Syllable[] = [];

  const flush = () => {
    if (current.length) {
      lines.push({ start: current[0]!.start, end: current.at(-1)!.end, syllables: current });
    }
    current = [];
  };

  let beat = 0, gap = 0;
  for (const row of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const tag = row.match(/^#([^:]+):(.*)$/);
    if (tag) {
      head[tag[1]!.trim().toUpperCase()] = tag[2]!.trim();
      continue;
    }
    if (/^E\s*$/.test(row) || /^P\s*2/.test(row)) break; // em duetos, usa só a primeira voz
    if (/^-/.test(row)) {
      flush();
      continue;
    }
    const note = row.match(/^([:*FRG])\s*(-?\d+)\s+(\d+)\s+(-?\d+) ?(.*)$/);
    if (!note) continue;
    if (!beat) {
      const bpm = Number((head.BPM ?? '').replace(',', '.'));
      if (!(bpm > 0)) throw new Error('O arquivo não informa um #BPM válido.');
      if (head.RELATIVE?.toUpperCase() === 'YES') {
        throw new Error('Arquivos UltraStar com #RELATIVE não são suportados.');
      }
      beat = 60 / (bpm * 4);
      gap = Number((head.GAP ?? '0').replace(',', '.')) / 1000 || 0;
    }
    const [, type, at, length, pitch, syllable] = note;
    const start = gap + Number(at) * beat;
    current.push({
      text: syllable!,
      start,
      end: start + Number(length) * beat,
      // Freestyle e rap não têm nota a acertar.
      ...(type === ':' || type === '*' ? { midi: 60 + Number(pitch) } : {}),
    });
  }
  flush();
  if (!lines.length) throw new Error('O arquivo não tem nenhuma nota.');

  return {
    title: head.TITLE || 'Sem título',
    artist: head.ARTIST || '',
    audioFile: head.AUDIO || head.MP3,
    videoFile: head.VIDEO,
    lines,
  };
}
