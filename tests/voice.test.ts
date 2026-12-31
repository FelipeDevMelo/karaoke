import { describe, expect, it } from 'vitest';
import { detectPitch, hzToMidi } from '@/lib/pitch';
import { createGate, createScorer } from '@/lib/score';
import { DT, perform, SINGERS } from './singers';
import { karaokeFirst, kindOf, parseVideoId } from '@/lib/youtube';

const RATE = 48000;
/** Som com harmônicos, mais parecido com voz do que um seno puro. */
const voice = (hz: number) =>
  Float32Array.from({ length: 2048 }, (_, i) => {
    const w = (2 * Math.PI * hz * i) / RATE;
    return 0.2 * (0.6 * Math.sin(w) + 0.8 * Math.sin(2 * w + 1) + 0.4 * Math.sin(3 * w + 2));
  });

describe('detectPitch', () => {
  it.each([82, 110, 196, 261.6, 440, 698, 932])('acha a fundamental de %d Hz', (hz) => {
    expect(Math.abs(hzToMidi(detectPitch(voice(hz), RATE)!) - hzToMidi(hz))).toBeLessThan(0.15);
  });
  it('ignora silêncio e ruído', () => {
    expect(detectPitch(new Float32Array(2048), RATE)).toBeNull();
    let seed = 1;
    const noise = Float32Array.from({ length: 2048 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5));
    expect(detectPitch(noise, RATE)).toBeNull();
  });
});

describe('createScorer', () => {
  const run = (midi: (i: number) => number | null) => {
    const s = createScorer();
    for (let i = 0; i < 1000; i++) s.add(0.05, midi(i));
    return s.value();
  };
  it('zera no silêncio', () => expect(run(() => null)).toBe(0));
  it('separa quem canta firme de quem grita solto', () => {
    expect(run((i) => 60 + (Math.floor(i / 10) % 5))).toBeGreaterThan(90);
    expect(run((i) => 60 + ((i * 7.37) % 11))).toBeLessThan(55);
  });
  it.each([
    ['canta muito bem', 90, 100],
    ['canta bem, música fora de 440 Hz', 90, 100],
    ['amigo na festa', 65, 85],
    ['desafinado', 45, 65],
    ['só fala ou grita', 20, 45],
    ['canta só um pedaço', 15, 65],
    ['calado', 0, 0],
  ])('%s fica entre %d e %d', (name, min, max) => {
    for (const seed of [1, 7, 42, 99, 1234]) {
      const scorer = createScorer();
      for (const midi of perform(SINGERS[name]!, 200, 20, seed)) scorer.add(DT, midi);
      expect(scorer.value()).toBeGreaterThanOrEqual(min);
      expect(scorer.value()).toBeLessThanOrEqual(max);
    }
  });
});

describe('createGate', () => {
  it('barra só a música da caixa e deixa passar a voz por cima dela', () => {
    const gate = createGate();
    let leaked = 0, sung = 0;
    for (let i = 0; i < 3000; i++) {
      const singing = i % 200 >= 100; // 5 s de pausa, 5 s de voz
      const open = gate(0.05, singing ? 0.12 : 0.03 + 0.01 * Math.sin(i));
      if (i < 100) continue;
      if (singing) sung += +open;
      else leaked += +open;
    }
    expect(sung / 1450).toBeGreaterThan(0.95);
    expect(leaked / 1450).toBeLessThan(0.05);
  });
});

it('reconhece links do YouTube', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=abcdefghijk&t=3s', 'youtu.be/abcdefghijk?si=x',
    'https://m.youtube.com/watch?v=abcdefghijk', 'https://youtube.com/shorts/abcdefghijk',
  ]) expect(parseVideoId(url)).toBe('abcdefghijk');
  for (const text of ['evidências', 'https://vimeo.com/abcdefghijk', 'https://youtube.com/@canal']) {
    expect(parseVideoId(text)).toBeNull();
  }
});

it('separa karaokê de vídeo com a voz do cantor', () => {
  const v = (title: string, channel = 'Canal') => ({ videoId: 'a', title, channel, thumb: '' });
  expect(kindOf(v('Evidências (Karaokê com letra)'))).toBe('karaoke');
  expect(kindOf(v('Espresso (Karaoke Version)'))).toBe('karaoke');
  expect(kindOf(v('Sabrina Carpenter - Espresso (Lyrics)', 'Sing Karaoke'))).toBe('voice');
  expect(kindOf(v('Garçom - Reginaldo Rossi (Ao Vivo)'))).toBe('voice');
  expect(kindOf(v('Garçom', 'Mundo Karaokê'))).toBe('karaoke');
  expect(kindOf(v('Garçom'))).toBe('unknown');
  expect(karaokeFirst([v('A Lyrics'), v('B'), v('C karaoke'), v('D karaokê')]).map((x) => x.title[0])).toEqual(['C', 'D', 'B', 'A']);
});
