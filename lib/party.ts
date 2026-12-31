import { randomBytes } from 'node:crypto';
import type { Action, Performance, QueueItem, RankingRow, Snapshot, Stage } from './types';

export const CALL_MS = 60_000;
export const VOTE_MS = 15_000;
export const RESULT_MS = 14_000;
const NOTICE_MS = 6_000;
const ACTIVE_MS = 45_000; // maior que um ciclo de long polling
const MAX_PER_PLAYER = 5;
const MAX_PLAYERS = 100;
const APP_WEIGHT = 0.7;

type Player = { id: string; name: string; sung: number; seen: number };
type Entry = QueueItem & { missed: number };
// Tempo restante e contagem de votos são calculados na hora de publicar.
type InternalStage =
  | Exclude<Stage, { phase: 'calling' | 'voting' }>
  | { phase: 'calling'; entry: QueueItem }
  | { phase: 'voting'; entry: QueueItem };
type Saved = { players: [string, Player][]; queue: Entry[]; performances: Performance[] };

/** Erro com texto próprio para mostrar a quem está usando. */
export class PartyError extends Error {}

const newId = (bytes = 6) => randomBytes(bytes).toString('hex');
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const sameName = (a: string, b: string) => a.localeCompare(b, 'pt', { sensitivity: 'base' }) === 0;

/** Rodízio: quem cantou menos vem antes; a 2ª música de alguém espera a 1ª dos outros. */
export function rotate<T extends { playerId: string; missed: number }>(
  queue: T[],
  sung: (playerId: string) => number,
): T[] {
  const seen = new Map<string, number>();
  return queue
    .map((entry, arrival) => {
      const own = seen.get(entry.playerId) ?? 0;
      seen.set(entry.playerId, own + 1);
      return { entry, arrival, round: sung(entry.playerId) + own + entry.missed };
    })
    .sort((a, b) => a.round - b.round || a.arrival - b.arrival)
    .map((x) => x.entry);
}

export function combine(app: number | null, crowd: number | null): number | null {
  if (app === null) return crowd;
  if (crowd === null) return app;
  return Math.round(app * APP_WEIGHT + crowd * (1 - APP_WEIGHT));
}

export class Party {
  private v = 1;
  private url: string | null = null;
  private on = false;
  private players = new Map<string, Player>(); // chave = token secreto do celular
  private queue: Entry[] = [];
  private performances: Performance[] = [];
  private stage: InternalStage = { phase: 'idle' };
  private current: Entry | null = null;
  private votes = new Map<string, number>();
  private liveScore: number | null = null;
  private liveLevel = 0;
  private deadline = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waiters = new Set<() => void>();

  constructor(saved?: Saved, private save: (data: Saved) => void = () => {}) {
    if (!saved) return;
    this.players = new Map(saved.players);
    this.queue = saved.queue;
    this.performances = saved.performances;
  }

  /** Resolve quando algo mudar em relação à versão `v`, ou após `ms`. */
  wait(v: number, ms: number): Promise<void> {
    if (v !== this.v) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timeout);
        this.waiters.delete(done);
        resolve();
      };
      const timeout = setTimeout(done, ms);
      this.waiters.add(done);
    });
  }

  touch(token: string | null) {
    const player = token && this.players.get(token);
    if (player) player.seen = Date.now();
  }

  live() {
    return { score: this.liveScore, level: this.liveLevel };
  }

  snapshot(token: string | null): Snapshot {
    const me = token ? this.players.get(token) : undefined;
    return {
      v: this.v,
      url: this.url,
      on: this.on,
      me: me ? { id: me.id, name: me.name, vote: this.votes.get(me.id) ?? null } : null,
      players: this.players.size,
      stage: this.publicStage(),
      queue: this.ordered().map(({ missed: _, ...entry }) => entry),
      ranking: this.ranking(),
    };
  }

  /** `host` = pedido vindo da própria TV/PC. Devolve o token no join. */
  act(action: Action, token: string | null, host: boolean): { token?: string } {
    if (action.type === 'join') return { token: this.join(action.name) };

    const me = token ? this.players.get(token) : undefined;
    const singing = this.current && 'id' in action && action.id === this.current.id ? this.current : null;
    const mine = singing && singing.playerId === me?.id ? singing : null;

    switch (action.type) {
      case 'add': {
        if (!me) throw new PartyError('Entre na festa primeiro.');
        if (!/^[\w-]{11}$/.test(action.videoId)) throw new PartyError('Vídeo inválido.');
        if (this.queue.filter((e) => e.playerId === me.id).length >= MAX_PER_PLAYER) {
          throw new PartyError(`Você já tem ${MAX_PER_PLAYER} músicas na fila. Deixa pros outros!`);
        }
        const title = String(action.title).trim().slice(0, 140) || 'Sem título';
        this.queue.push({ id: newId(), playerId: me.id, name: me.name, videoId: action.videoId, title, missed: 0 });
        if (this.stage.phase === 'idle') this.next();
        else this.changed();
        break;
      }
      case 'remove': {
        const entry = this.queue.find((e) => e.id === action.id);
        if (!entry || (!host && entry.playerId !== me?.id)) break;
        this.queue = this.queue.filter((e) => e !== entry);
        this.changed();
        break;
      }
      case 'ready':
        // A TV também pode dar a partida, caso o celular da pessoa tenha morrido.
        if (!singing || this.stage.phase !== 'calling' || !(mine || host)) break;
        this.liveScore = null;
        this.liveLevel = 0;
        this.enter({ phase: 'singing', entry: publicEntry(singing), listening: Boolean(mine) && action.listening === true, playing: false });
        break;
      case 'live':
        if (!mine || this.stage.phase !== 'singing' || !this.stage.listening) break;
        this.liveScore = clamp(Math.round(Number(action.score) || 0), 0, 100);
        this.liveLevel = clamp(Number(action.level) || 0, 0, 1);
        break;
      case 'pass':
        if (mine && this.stage.phase === 'calling') this.miss();
        break;
      case 'finish':
        if (mine && this.stage.phase === 'singing') this.finishSong();
        break;
      case 'vote':
        if (!me || !singing || mine || this.stage.phase !== 'voting') break;
        this.votes.set(me.id, clamp(Math.round(Number(action.value) || 1), 1, 5));
        if (this.votes.size >= this.voters().length) this.reveal();
        else this.changed();
        break;
      default:
        if (!host) throw new PartyError('Só a TV pode fazer isso.');
        this.hostAct(action, singing);
    }
    return {};
  }

  private hostAct(action: Extract<Action, { type: 'on' | 'playing' | 'ended' | 'broken' | 'skip' | 'reset' | 'url' }>, singing: Entry | null) {
    switch (action.type) {
      case 'url':
        this.url = action.url;
        this.changed();
        break;
      case 'on':
        this.on = true;
        if (this.stage.phase === 'idle') this.next();
        else this.changed();
        break;
      case 'playing':
        if (singing && this.stage.phase === 'singing' && !this.stage.playing) {
          this.stage = { ...this.stage, playing: true };
          this.changed();
        }
        break;
      case 'ended':
        if (singing && this.stage.phase === 'singing') this.finishSong();
        break;
      case 'broken':
        if (singing && this.stage.phase === 'singing') {
          this.current = null;
          this.enter(
            { phase: 'notice', text: `O YouTube não deixou tocar "${singing.title}". ${singing.name}, escolhe outra versão!` },
            NOTICE_MS, () => this.next(),
          );
        }
        break;
      case 'skip':
        if (this.stage.phase === 'voting') this.reveal();
        else if (this.stage.phase !== 'idle') this.next();
        break;
      case 'reset':
        this.players.forEach((p) => (p.sung = 0));
        this.queue = [];
        this.performances = [];
        this.next();
        break;
    }
  }

  private join(raw: string): string {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!name) throw new PartyError('Escreve teu nome ou apelido.');
    for (const [oldToken, player] of this.players) {
      if (!sameName(player.name, name)) continue;
      if (Date.now() - player.seen < ACTIVE_MS) {
        throw new PartyError(`Já tem ${player.name} na festa. Usa um apelido!`);
      }
      // Voltou depois de fechar o navegador ou reiniciar o app: mantém pontos e fila.
      const token = newId(16);
      this.players.delete(oldToken);
      this.players.set(token, { ...player, seen: Date.now() });
      this.changed();
      return token;
    }
    if (this.players.size >= MAX_PLAYERS) throw new PartyError('A festa está lotada.');
    const token = newId(16);
    this.players.set(token, { id: newId(), name, sung: 0, seen: Date.now() });
    this.changed();
    return token;
  }

  private ordered() {
    const sung = new Map([...this.players.values()].map((p) => [p.id, p.sung]));
    return rotate(this.queue, (id) => sung.get(id) ?? 0);
  }

  private next() {
    this.current = this.on ? (this.ordered()[0] ?? null) : null;
    this.votes.clear();
    this.liveScore = null;
    this.liveLevel = 0;
    if (!this.current) return this.enter({ phase: 'idle' });
    this.queue = this.queue.filter((e) => e !== this.current);
    this.enter({ phase: 'calling', entry: publicEntry(this.current) }, CALL_MS, () => this.miss());
  }

  /** Não apareceu: perde a vez uma vez; na segunda, sai da fila. */
  private miss() {
    const entry = this.current;
    if (entry && entry.missed < 1) this.queue.push({ ...entry, missed: entry.missed + 1 });
    this.next();
  }

  private finishSong() {
    const singer = [...this.players.values()].find((p) => p.id === this.current!.playerId);
    if (singer) singer.sung++;
    if (!this.voters().length) return this.reveal();
    this.enter({ phase: 'voting', entry: publicEntry(this.current!) }, VOTE_MS, () => this.reveal());
  }

  private voters() {
    const since = Date.now() - ACTIVE_MS;
    return [...this.players.values()].filter((p) => p.id !== this.current?.playerId && p.seen >= since);
  }

  private reveal() {
    const { id, playerId, name, title } = this.current!;
    const votes = [...this.votes.values()];
    const crowd = votes.length
      ? Math.round(votes.reduce((sum, v) => sum + (v - 1) * 25, 0) / votes.length) // 1 a 5 vira 0 a 100
      : null;
    const app = this.liveScore;
    const performance = { id, playerId, name, title, app, crowd, score: combine(app, crowd), votes: votes.length };
    this.performances.push(performance);
    this.enter({ phase: 'result', performance }, RESULT_MS, () => this.next());
  }

  private ranking(): RankingRow[] {
    const best = new Map<string, RankingRow>();
    // Durante o suspense, a nota nova fica fora do placar para não estragar a surpresa.
    const hidden = this.stage.phase === 'result' ? this.stage.performance.id : null;
    for (const { id, playerId, name, title, score } of this.performances) {
      if (score === null || id === hidden) continue;
      if (score > (best.get(playerId)?.score ?? -1)) best.set(playerId, { playerId, name, title, score });
    }
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  private publicStage(): Stage {
    const remainingMs = Math.max(0, this.deadline - Date.now());
    if (this.stage.phase === 'calling') return { phase: 'calling', entry: this.stage.entry, remainingMs };
    if (this.stage.phase === 'voting') {
      return { phase: 'voting', entry: this.stage.entry, remainingMs, votes: this.votes.size, voters: this.voters().length };
    }
    return this.stage;
  }

  private enter(stage: InternalStage, ms = 0, then?: () => void) {
    clearTimeout(this.timer);
    this.stage = stage;
    this.deadline = Date.now() + ms;
    if (then) this.timer = setTimeout(then, ms);
    this.changed();
  }

  private changed() {
    this.v++;
    // A música no palco volta para a fila no arquivo, para sobreviver a um reinício.
    const onStage = this.current && ['calling', 'singing'].includes(this.stage.phase) ? [this.current] : [];
    this.save({ players: [...this.players], queue: [...onStage, ...this.queue], performances: this.performances });
    for (const wake of [...this.waiters]) wake();
  }
}

const publicEntry = ({ missed: _, ...entry }: Entry): QueueItem => entry;
