import { describe, expect, it } from 'vitest';
import { detectPitch, hzToMidi, midiToHz } from '@/lib/pitch';
import { createMelodyScorer, createPartyScorer, foldToOctave } from '@/lib/score';
import { decodeText, parseLrc, parseUltraStar } from '@/lib/parsers';
import { parseVideoId } from '@/lib/youtube';
import { DEMO_SONGS } from '@/lib/demo-songs';

const RATE = 48000;
/** Som com harmônicos, mais parecido com voz do que um seno puro. */
const voice = (hz: number, amp = 0.2) =>
  Float32Array.from({ length: 2048 }, (_, i) => {
    const w = (2 * Math.PI * hz * i) / RATE;
    return amp * (0.6 * Math.sin(w) + 0.8 * Math.sin(2 * w + 1) + 0.4 * Math.sin(3 * w + 2));
  });

describe('detectPitch', () => {
  it.each([82, 110, 196, 261.6, 440, 698, 932])('acha a fundamental de %d Hz', (hz) => {
    const found = detectPitch(voice(hz), RATE);
    expect(found).not.toBeNull();
    expect(Math.abs(hzToMidi(found!) - hzToMidi(hz))).toBeLessThan(0.15);
  });
  it('ignora silêncio e ruído', () => {
    expect(detectPitch(new Float32Array(2048), RATE)).toBeNull();
    let seed = 1;
    const noise = Float32Array.from({ length: 2048 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5));
    expect(detectPitch(noise, RATE)).toBeNull();
  });
});

const sing = (offset: number | null, coverage = 1) => {
  const { lines } = DEMO_SONGS[0]!;
  const scorer = createMelodyScorer(lines);
  for (const s of lines.flatMap((l) => l.syllables)) {
    const dt = (s.end - s.start) / 10;
    for (let i = 0; i < 10; i++) {
      scorer.add(s.start + (i + 0.5) * dt, dt, offset === null || i >= coverage * 10 ? null : s.midi! + offset);
    }
  }
  return scorer.value();
};

describe('nota por melodia', () => {
  it('dá 100 para quem acerta, em qualquer oitava', () => {
    expect(sing(0)).toBe(100);
    expect(sing(-12)).toBe(100);
    expect(sing(12.4)).toBe(100);
  });
  it('dá 0 para nota errada ou silêncio', () => {
    expect(sing(3)).toBe(0);
    expect(sing(null)).toBe(0);
  });
  it('é proporcional ao que foi cantado', () => expect(sing(0, 0.5)).toBe(59));
  it('dobra a oitava', () => expect(foldToOctave(48.3, 60)).toBeCloseTo(60.3));
});

describe('nota modo festa', () => {
  const run = (midi: (i: number) => number | null) => {
    const s = createPartyScorer();
    for (let i = 0; i < 1000; i++) s.add(i * 0.05, 0.05, midi(i));
    return s.value();
  };
  it('zera no silêncio', () => expect(run(() => null)).toBe(0));
  it('separa quem canta firme de quem grita solto', () => {
    const firm = run((i) => 60 + (Math.floor(i / 10) % 5));
    const loose = run((i) => 60 + ((i * 7.37) % 11));
    expect(firm).toBeGreaterThan(90);
    expect(loose).toBeLessThan(55);
  });
});

describe('parseLrc', () => {
  it('lê metadados, repetições, offset e palavras', () => {
    const lrc = parseLrc(
      '[ti:Teste]\n[ar:Fulano]\n[offset:500]\n[00:10.50][00:30.50]Refrão\n[00:20.50]<00:20.50>Oi <00:21.50>mundo\n[00:22.50]\n',
    );
    expect(lrc.title).toBe('Teste');
    expect(lrc.artist).toBe('Fulano');
    expect(lrc.lines.map((l) => [l.start, l.end])).toEqual([[10, 18], [20, 22], [30, 38]]);
    expect(lrc.lines[1]!.syllables).toEqual([
      { text: 'Oi ', start: 20, end: 21 },
      { text: 'mundo', start: 21, end: 22 },
    ]);
  });
});

describe('parseUltraStar', () => {
  const txt = '#TITLE:Teste\n#ARTIST:Beltrano\n#MP3:a.mp3\n#BPM:150,0\n#GAP:1000\n: 0 5 0 O\n* 10 10 12 lá\nF 20 5 0  fala\n- 30\n: 40 10 -3 fim\nE\n';
  it('converte batidas em segundos e tons em MIDI', () => {
    const song = parseUltraStar(txt);
    expect(song).toMatchObject({ title: 'Teste', artist: 'Beltrano', audioFile: 'a.mp3' });
    expect(song.lines).toHaveLength(2);
    const [o, la, fala] = song.lines[0]!.syllables;
    expect(o).toMatchObject({ text: 'O', start: 1, end: 1.5, midi: 60 });
    expect(la).toMatchObject({ start: 2, end: 3, midi: 72 });
    expect(fala).toMatchObject({ text: ' fala' });
    expect(fala!.midi).toBeUndefined();
    expect(song.lines[1]!.syllables[0]!.midi).toBe(57);
  });
  it('recusa arquivo sem BPM ou sem notas', () => {
    expect(() => parseUltraStar(': 0 5 0 O\nE')).toThrow(/BPM/);
    expect(() => parseUltraStar('#BPM:100\nE')).toThrow(/nota/);
  });
});

it('decodifica UTF-8 e Windows-1252', () => {
  expect(decodeText(new TextEncoder().encode('coração').buffer)).toBe('coração');
  expect(decodeText(new Uint8Array([0x6d, 0x61, 0xe7, 0xe3]).buffer)).toBe('maçã');
});

it('reconhece links do YouTube', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=abcdefghijk&t=3s',
    'youtu.be/abcdefghijk?si=x',
    'https://m.youtube.com/watch?v=abcdefghijk',
    'https://youtube.com/shorts/abcdefghijk',
  ]) expect(parseVideoId(url)).toBe('abcdefghijk');
  for (const text of ['evidências', '1001', 'https://vimeo.com/abcdefghijk', 'https://youtube.com/@canal']) {
    expect(parseVideoId(text)).toBeNull();
  }
});

describe('músicas de demonstração', () => {
  it.each(DEMO_SONGS)('$title: melodia e acordes terminam juntos', (song) => {
    if (song.source.kind !== 'synth') throw new Error('esperava synth');
    const melodyEnd = song.lines.at(-1)!.end;
    const chordsEnd = song.source.chords.at(-1)!.end;
    expect(chordsEnd - melodyEnd).toBeGreaterThanOrEqual(0);
    expect(chordsEnd - melodyEnd).toBeLessThan(6);
    for (const s of song.lines.flatMap((l) => l.syllables)) {
      expect(s.end).toBeGreaterThan(s.start);
      expect(midiToHz(s.midi!)).toBeGreaterThan(0);
    }
  });
});
