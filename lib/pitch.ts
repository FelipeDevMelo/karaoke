export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function rms(buf: Float32Array): number {
  let sum = 0;
  for (const v of buf) sum += v * v;
  return Math.sqrt(sum / buf.length);
}

const MIN_HZ = 75;
const MAX_HZ = 1000;
const THRESHOLD = 0.15;

/** Algoritmo YIN: devolve a frequência fundamental em Hz, ou null se não houver voz clara. */
export function detectPitch(buf: Float32Array, sampleRate: number, minRms = 0.008): number | null {
  if (rms(buf) < minRms) return null;

  const window = buf.length >> 1;
  const maxTau = Math.min(window - 1, Math.floor(sampleRate / MIN_HZ));
  const minTau = Math.max(2, Math.floor(sampleRate / MAX_HZ));
  const d = new Float32Array(maxTau + 1);
  d[0] = 1;

  // Diferença normalizada pela média acumulada (evita eleger tau = 0 e harmônicos).
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < window; i++) {
      const delta = buf[i]! - buf[i + tau]!;
      sum += delta * delta;
    }
    running += sum;
    d[tau] = running > 0 ? (sum * tau) / running : 1;
  }

  for (let tau = minTau; tau < maxTau; tau++) {
    if (d[tau]! >= THRESHOLD) continue;
    while (tau + 1 < maxTau && d[tau + 1]! < d[tau]!) tau++;
    // Interpolação parabólica para precisão abaixo de uma amostra.
    const a = d[tau - 1]!, b = d[tau]!, c = d[tau + 1]!;
    const denom = a + c - 2 * b;
    const shift = denom !== 0 ? (a - c) / (2 * denom) : 0;
    return sampleRate / (tau + shift);
  }
  return null;
}
