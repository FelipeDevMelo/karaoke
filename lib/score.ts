const EXPECTED_VOICED = 0.35; // fração típica de uma música com voz
const MIN_VOICED_SECONDS = 3;

/**
 * O YouTube não informa a melodia, então não existe "nota certa" para comparar.
 * Estima por três sinais da voz: quanto cantou, afinação nos semitons e sustentação.
 */
export function createScorer() {
  let elapsed = 0, voiced = 0, deviation = 0, steady = 0;
  let last: number | null = null;
  return {
    add(dt: number, midi: number | null) {
      elapsed += dt;
      if (midi !== null) {
        voiced += dt;
        deviation += Math.abs(midi - Math.round(midi)) * dt;
        if (last !== null && Math.abs(midi - last) < 0.5) steady += dt;
      }
      last = midi;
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

/**
 * Separa a voz (perto do celular) da música que vaza da caixa de som.
 * O trecho mais baixo dos últimos segundos é o vazamento; a voz precisa passar bem dele.
 */
export function createGate(seconds = 20, ratio = 1.8, minimum = 0.012) {
  const slots: number[] = []; // menor nível de cada décimo de segundo
  let slot = Infinity, filled = 0;
  return (dt: number, level: number): boolean => {
    slot = Math.min(slot, level);
    filled += dt;
    if (filled >= 0.1) {
      slots.push(slot);
      if (slots.length > seconds * 10) slots.shift();
      slot = Infinity;
      filled = 0;
    }
    const floor = slots.length < 10 ? 0 : [...slots].sort((a, b) => a - b)[Math.floor(slots.length * 0.2)]!;
    return level >= Math.max(minimum, floor * ratio);
  };
}

export function verdict(score: number | null): string {
  if (score === null) return 'Ninguém votou e o app não ouviu. Vai de novo!';
  if (score >= 95) return 'Pode gravar o disco!';
  if (score >= 80) return 'O boteco pediu bis!';
  if (score >= 60) return 'Mandou bem demais!';
  if (score >= 40) return 'Valeu pela coragem!';
  if (score >= 20) return 'O importante é a emoção.';
  return 'O garçom pediu pra parar.';
}
