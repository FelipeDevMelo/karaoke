import type { Line, ScoreMode, Syllable } from './types';

export interface Scorer {
  mode: ScoreMode;
  /** Registra `dt` segundos de canto no instante `t`. Devolve se acertou, ou null fora de nota. */
  add(t: number, dt: number, midi: number | null): boolean | null;
  value(): number;
}

/** Leva a voz para a oitava mais próxima da nota: cantar uma oitava abaixo também vale. */
export const foldToOctave = (midi: number, target: number) =>
  midi - 12 * Math.round((midi - target) / 12);

const TOLERANCE = 1; // semitons
const FULL_MARKS_AT = 0.85; // fração acertada que já rende 100 (consoantes e respiração não têm altura)

export function createMelodyScorer(lines: Line[]): Scorer {
  const notes: Syllable[] = lines.flatMap((l) => l.syllables).filter((s) => s.midi !== undefined);
  const total = notes.reduce((sum, n) => sum + (n.end - n.start), 0);
  let hit = 0;
  return {
    mode: 'melody',
    add(t, dt, midi) {
      const note = notes.find((n) => t >= n.start && t < n.end);
      if (!note) return null;
      const ok = midi !== null && Math.abs(foldToOctave(midi, note.midi!) - note.midi!) <= TOLERANCE;
      if (ok) hit += dt;
      return ok;
    },
    value: () => (total ? Math.round(100 * Math.min(1, hit / total / FULL_MARKS_AT)) : 0),
  };
}

const EXPECTED_VOICED = 0.35; // fração típica de uma música com voz
const MIN_VOICED_SECONDS = 3;

/**
 * Sem melodia de referência (YouTube, LRC) não dá para saber a nota certa.
 * Estima por três sinais da voz: quanto cantou, afinação nos semitons e sustentação.
 */
export function createPartyScorer(): Scorer {
  let elapsed = 0, voiced = 0, deviation = 0, steady = 0;
  let last: number | null = null;
  return {
    mode: 'party',
    add(_t, dt, midi) {
      elapsed += dt;
      if (midi === null) {
        last = null;
        return null;
      }
      voiced += dt;
      deviation += Math.abs(midi - Math.round(midi)) * dt;
      if (last !== null && Math.abs(midi - last) < 0.5) steady += dt;
      last = midi;
      return null;
    },
    value() {
      if (voiced < MIN_VOICED_SECONDS) return 0;
      const presence = Math.min(1, voiced / elapsed / EXPECTED_VOICED);
      // Desvio médio de 0,25 semitom é puro acaso; 0,10 já é bem afinado.
      const tuning = Math.min(1, Math.max(0, (0.25 - deviation / voiced) / 0.15));
      return Math.round(100 * presence * (0.4 + 0.3 * tuning + 0.3 * (steady / voiced)));
    },
  };
}

export function verdict(score: number): string {
  if (score >= 95) return 'Pode gravar o disco!';
  if (score >= 80) return 'A plateia pediu bis!';
  if (score >= 60) return 'Mandou bem!';
  if (score >= 35) return 'Valeu pela coragem!';
  if (score > 0) return 'O importante é a emoção.';
  return 'Cadê a voz? Chega mais perto do microfone.';
}
