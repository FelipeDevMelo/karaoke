export type Syllable = {
  text: string;
  start: number; // segundos
  end: number;
  midi?: number; // presente só quando a música traz a melodia
};

export type Line = { start: number; end: number; syllables: Syllable[] };

export type Chord = { start: number; end: number; notes: number[] };

export type Source =
  | { kind: 'synth'; chords: Chord[]; duration: number }
  | { kind: 'youtube'; videoId: string }
  | { kind: 'audio'; file: Blob }
  | { kind: 'video'; file: Blob };

export type Song = {
  id: string;
  code: number;
  title: string;
  artist: string;
  source: Source;
  lines: Line[];
  builtin?: boolean;
};

export type NewSong = Omit<Song, 'id' | 'code'>;

export type QueueEntry = { id: string; songId: string; singer: string };

/** melody = comparado nota a nota; party = estimado só pela voz. */
export type ScoreMode = 'melody' | 'party';

export type RankingEntry = {
  singer: string;
  title: string;
  score: number;
  mode: ScoreMode;
  at: number;
};

export type Settings = {
  deviceId: string;
  echoCancellation: boolean;
  monitor: boolean;
  monitorVolume: number;
  latencyMs: number;
};

export const hasMelody = (song: Song) =>
  song.lines.some((l) => l.syllables.some((s) => s.midi !== undefined));
