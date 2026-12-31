export type Song = { videoId: string; title: string };
export type Singer = { id: string; name: string };

/** duel = um depois do outro, a galera escolhe; duet = os dois juntos, nota única. */
export type Mode = 'solo' | 'duel' | 'duet';

/** Em dupla, `singers[0]` é quem convidou. */
export type QueueItem = Song & { id: string; mode: Mode; singers: Singer[] };

export type Performance = {
  id: string;
  singers: Singer[]; // dois no dueto; no duelo, cada um tem a sua apresentação
  title: string;
  app: number | null; // null = cantou sem o celular escutando
  crowd: number | null; // null = ninguém votou
  score: number | null;
  votes: number;
  won?: boolean; // só em duelo
};

export type Result = {
  id: string;
  mode: Mode;
  title: string;
  performances: Performance[];
  winner: Singer | null; // só em duelo; null = empate
  walkover: Singer | null; // quem não apareceu para o duelo
};

export type RankingRow = { playerId: string; name: string; title: string; partner: string | null; score: number };
export type Podium = { top: RankingRow[]; duelKing: { name: string; wins: number } | null };

export type Stage =
  | { phase: 'idle' }
  | { phase: 'calling'; entry: QueueItem; turn: number; ready: string[]; toBeat: number | null; remainingMs: number }
  | { phase: 'singing'; entry: QueueItem; turn: number; listening: string[]; toBeat: number | null; playing: boolean }
  | { phase: 'voting'; entry: QueueItem; remainingMs: number; votes: number; voters: number }
  | { phase: 'result'; result: Result }
  | { phase: 'podium'; podium: Podium }
  | { phase: 'notice'; text: string };

export type Invite = QueueItem & { refused: boolean };

export type Snapshot = {
  v: number;
  url: string | null;
  on: boolean;
  me: (Singer & { vote: number | null; invites: Invite[] }) | null;
  players: number;
  people: Singer[]; // quem pode ser chamado para dupla
  stage: Stage;
  queue: QueueItem[];
  ranking: RankingRow[];
};

export const REACTIONS = [
  { icon: '👏', label: 'Aplaudir' },
  { icon: '🔥', label: 'Tá pegando fogo' },
  { icon: '😍', label: 'Amei' },
  { icon: '😂', label: 'Rir' },
  { icon: '🍅', label: 'Jogar tomate' },
] as const;

export type Live = {
  voices: Record<string, { score: number; level: number }>;
  reactions: { n: number; kind: number }[];
  last: number;
};

export type Action =
  | { type: 'join'; name: string }
  | ({ type: 'add'; mode?: Mode; partnerId?: string } & Song)
  | { type: 'answer'; id: string; accept: boolean }
  | { type: 'remove'; id: string }
  | { type: 'ready'; id: string; listening: boolean }
  | { type: 'live'; id: string; score: number; level: number }
  | { type: 'pass'; id: string }
  | { type: 'finish'; id: string }
  | { type: 'vote'; id: string; value: number }
  | { type: 'react'; kind: number }
  // Só a TV:
  | { type: 'on' }
  | { type: 'playing'; id: string }
  | { type: 'ended'; id: string }
  | { type: 'broken'; id: string }
  | { type: 'skip' }
  | { type: 'podium' }
  | { type: 'reset'; queue: boolean }
  | { type: 'url'; url: string | null };

/** Quem está com o microfone agora: no duelo, um por vez. */
export const onMic = (entry: QueueItem, turn: number): Singer[] =>
  entry.mode === 'duel' ? entry.singers.slice(turn, turn + 1) : entry.singers;

export const namesOf = (singers: Singer[]) => singers.map((s) => s.name).join(' e ');
