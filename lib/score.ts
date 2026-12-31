const FULL_PRESENCE = 0.22; // cantar esta fração da música já vale presença total
const FULL_TUNING = 0.6; // concentração em torno das notas (0 = altura ao acaso, 1 = perfeita)
const FULL_STEADINESS = 0.7;
const MAX_INTRO_SECONDS = 45;
const MIN_VOICED_SECONDS = 3;

/**
 * O YouTube não informa a melodia, então não existe "nota certa" para comparar.
 * Estima por três sinais da voz: quanto cantou, afinação nos semitons e firmeza.
 * As réguas acima são o que uma boa voz alcança na prática; ninguém crava 100% em nenhuma.
 */
export function createScorer() {
  let intro = 0, elapsed = 0, voiced = 0, steady = 0;
  let x = 0, y = 0; // soma vetorial da posição de cada nota dentro do semitom
  let last: number | null = null;
  return {
    add(dt: number, midi: number | null) {
      // Introdução instrumental não conta contra ninguém.
      if (midi === null && voiced === 0 && intro < MAX_INTRO_SECONDS) {
        intro += dt;
        return;
      }
      elapsed += dt;
      if (midi !== null) {
        voiced += dt;
        if (last !== null && Math.abs(midi - last) < 0.5) {
          steady += dt;
          // Só notas sustentadas medem afinação: a passagem de uma nota a outra não é desafino.
          // O círculo aceita música gravada um pouco acima ou abaixo do padrão de 440 Hz.
          x += Math.cos(2 * Math.PI * midi) * dt;
          y += Math.sin(2 * Math.PI * midi) * dt;
        }
      }
      last = midi;
    },
    value() {
      if (voiced < MIN_VOICED_SECONDS) return 0;
      const presence = Math.min(1, voiced / elapsed / FULL_PRESENCE);
      const tuning = steady ? Math.min(1, Math.hypot(x, y) / steady / FULL_TUNING) : 0;
      const steadiness = Math.min(1, steady / voiced / FULL_STEADINESS);
      return Math.round(100 * presence * (0.25 + 0.4 * tuning + 0.35 * steadiness));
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
