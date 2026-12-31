export type Song = { videoId: string; title: string };

export type QueueItem = Song & { id: string; playerId: string; name: string };

export type Performance = {
  id: string;
  playerId: string;
  name: string;
  title: string;
  app: number | null; // null = cantou sem o celular escutando
  crowd: number | null; // null = ninguém votou
  score: number | null;
  votes: number;
};

export type Stage =
  | { phase: 'idle' }
  | { phase: 'calling'; entry: QueueItem; remainingMs: number }
  | { phase: 'singing'; entry: QueueItem; listening: boolean; playing: boolean }
  | { phase: 'voting'; entry: QueueItem; remainingMs: number; votes: number; voters: number }
  | { phase: 'result'; performance: Performance }
  | { phase: 'notice'; text: string };

export type RankingRow = { playerId: string; name: string; title: string; score: number };

export type Snapshot = {
  v: number;
  url: string | null;
  on: boolean;
  me: { id: string; name: string; vote: number | null } | null;
  players: number;
  stage: Stage;
  queue: QueueItem[];
  ranking: RankingRow[];
};

export type Action =
  | { type: 'join'; name: string }
  | ({ type: 'add' } & Song)
  | { type: 'remove'; id: string }
  | { type: 'ready'; id: string; listening: boolean }
  | { type: 'live'; id: string; score: number; level: number }
  | { type: 'pass'; id: string }
  | { type: 'finish'; id: string }
  | { type: 'vote'; id: string; value: number }
  // Só a TV:
  | { type: 'on' }
  | { type: 'playing'; id: string }
  | { type: 'ended'; id: string }
  | { type: 'broken'; id: string }
  | { type: 'skip' }
  | { type: 'reset' }
  | { type: 'url'; url: string | null };
