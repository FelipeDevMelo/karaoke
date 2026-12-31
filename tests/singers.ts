/** Cantores simulados: o que o celular mede a cada 40 ms (altura em semitons, ou null sem voz). */
export type Singer = {
  noteError: number; // erro típico ao mirar a nota, em semitons
  vibrato: number;
  jitter: number;
  sings: number; // fração das frases que a pessoa canta
  tuning?: number; // música gravada fora do padrão de 440 Hz
  spoken?: boolean; // fala ou grito: altura sem nota definida
};

export const DT = 0.04;

export function* perform(s: Singer, seconds = 200, intro = 20, seed = 7) {
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const normal = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random());
  const scale = [0, 2, 4, 5, 7, 9, 11, 12];
  let t = 0, from = 55;
  for (; t < intro; t += DT) yield null;
  while (t < seconds) {
    const singing = random() < s.sings;
    for (let n = 0; n < 8; n++) {
      const length = 0.25 + random() * 0.45;
      const target = 50 + scale[Math.floor(random() * 8)]! + (s.tuning ?? 0) + normal() * s.noteError;
      for (let at = 0; at < length; at += DT, t += DT) {
        if (!singing || at < 0.08) yield null; // consoante
        else if (s.spoken) yield target + random() * 5 + 6 * Math.sin(at * 9);
        else {
          const glide = Math.exp(-(at - 0.08) / 0.05);
          yield target + (from - target) * glide + s.vibrato * Math.sin(2 * Math.PI * 5.5 * t) + normal() * s.jitter;
        }
      }
      from = target;
    }
    for (const end = t + 1.5 + random() * 3; t < end; t += DT) yield null; // respiro e instrumental
  }
}

export const SINGERS: Record<string, Singer> = {
  'canta muito bem': { noteError: 0.06, vibrato: 0.15, jitter: 0.04, sings: 1 },
  'canta bem, música fora de 440 Hz': { noteError: 0.08, vibrato: 0.15, jitter: 0.04, sings: 1, tuning: 0.4 },
  'amigo na festa': { noteError: 0.2, vibrato: 0.2, jitter: 0.08, sings: 0.9 },
  'desafinado': { noteError: 0.45, vibrato: 0.3, jitter: 0.15, sings: 0.9 },
  'só fala ou grita': { noteError: 1, vibrato: 0, jitter: 0.5, sings: 0.9, spoken: true },
  'canta só um pedaço': { noteError: 0.08, vibrato: 0.15, jitter: 0.04, sings: 0.2 },
  'calado': { noteError: 0, vibrato: 0, jitter: 0, sings: 0 },
};
