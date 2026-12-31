import type { Chord, Line, Song } from './types';

// Partitura compacta: "sílaba|nota|tempos". "_" no fim da sílaba = fim de palavra, "~" = prolonga a vogal.
type Score = { bpm: number; transpose: number; intro: number; bar: number; lines: string[]; chords: string };

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const TRIAD: Record<string, number[]> = { C: [48, 55, 64], F: [53, 57, 60], G: [43, 59, 62] };

function build({ bpm, transpose, intro, bar, lines, chords }: Score) {
  const beat = 60 / bpm;
  let at = intro;
  const parsed: Line[] = lines.map((row) => {
    const syllables = row.trim().split(/\s+/).map((token) => {
      const [text, note, beats] = token.split('|') as [string, string, string];
      const start = at * beat;
      at += Number(beats);
      return {
        text: text.replace(/_$/, ' ').replace(/\+/g, ' '),
        start,
        end: at * beat - 0.03,
        midi: 12 * (Number(note[1]) + 1) + STEP[note[0]!]! + transpose,
      };
    });
    return { start: syllables[0]!.start, end: syllables.at(-1)!.end, syllables };
  });
  const bars: Chord[] = chords.split(/\s+/).map((name, i) => ({
    start: i * bar * beat,
    end: (i + 1) * bar * beat,
    notes: TRIAD[name]!.map((n) => n + transpose),
  }));
  return { lines: parsed, source: { kind: 'synth' as const, chords: bars, duration: bars.at(-1)!.end + 1.5 } };
}

export const DEMO_SONGS: Song[] = [
  {
    id: 'demo-ode',
    code: 1001,
    title: 'Hino do Karaokê',
    artist: 'Melodia de Beethoven, letra da casa',
    builtin: true,
    ...build({
      bpm: 104, transpose: -2, intro: 8, bar: 4,
      lines: [
        'Can|E4|1 ta+a|E4|1 mi|F4|1 go,_|G4|1 can|G4|1 ta+a|F4|1 mi|E4|1 ga,_|D4|1 vem_|C4|1 su|C4|1 bir_|D4|1 no_|E4|1 pal|E4|1.5 co_|D4|.5 já!|D4|2',
        'Nes|E4|1 ta_|E4|1 noi|F4|1 te+a_|G4|1 voz_|G4|1 é_|F4|1 tu|E4|1 a,_|D4|1 pe|C4|1 ga+o_|C4|1 mi|D4|1 cro|E4|1 fo|D4|1.5 ne+e_|C4|.5 vá!|C4|2',
        'Quem_|D4|1 de|D4|1 sa|E4|1 fi|C4|1 na_|D4|1 tam|E4|.5 bém_|F4|.5 can|E4|1 ta,_|C4|1 e_|D4|1 a_|E4|.5 ga|F4|.5 le|E4|1 ra_|D4|1 vai_|C4|1 dan|D4|1 çar!|G3|2',
        'Sol|E4|1 ta+a_|E4|1 voz,_|F4|1 a_|G4|1 fes|G4|1 ta+é_|F4|1 nos|E4|1 sa,_|D4|1 só_|C4|1 ter|C4|1 mi|D4|1 na_|E4|1 ao_|D4|1.5 rai|C4|.5 ar!|C4|2',
      ],
      chords: 'C G C G C G C G C C G C G C G G C G C G C C',
    }),
  },
  {
    id: 'demo-noite',
    code: 1002,
    title: 'Noite Feliz',
    artist: 'Franz Gruber, versão de Pedro Sinzig',
    builtin: true,
    ...build({
      bpm: 92, transpose: -3, intro: 6, bar: 3,
      lines: [
        'Noi|G4|1.5 te_|A4|.5 fe|G4|1 liz,_|E4|3 noi|G4|1.5 te_|A4|.5 fe|G4|1 liz!|E4|3',
        'Ó_|D5|2 Se|D5|1 nhor,_|B4|3 Deus_|C5|2 de+a|C5|1 mor,|G4|3',
        'po|A4|2 bre|A4|1 zi|C5|1.5 nho_|B4|.5 nas|A4|1 ceu_|G4|1.5 em_|A4|.5 Be|G4|1 lém.|E4|3',
        'Eis,_|A4|2 na_|A4|1 la|C5|1.5 pa,_|B4|.5 Je|A4|1 sus,_|G4|1.5 nos|A4|.5 so_|G4|1 bem.|E4|3',
        'Dor|D5|2 me+em_|D5|1 paz,_|F5|1.5 ó_|D5|.5 Je|B4|1 sus.|C5|3 ~|E5|3',
        'Dor|C5|1 ~|G4|1 me+em_|E4|1 paz,_|G4|1.5 ó_|F4|.5 Je|D4|1 sus.|C4|3',
      ],
      chords: 'C C C C C C G G C C F F C C F F C C G G C C C G C C',
    }),
  },
];
