import { randomBytes } from 'node:crypto';
import {
  namesOf, onMic, REACTIONS,
  type Action, type Invite, type Live, type Mode, type Performance, type Podium, type QueueItem,
  type RankingRow, type Result, type Singer, type Snapshot, type Stage,
} from './types';

export const CALL_MS = 60_000;
export const VOTE_MS = 30_000;
export const RESULT_MS = 14_000;
export const DUEL_RESULT_MS = 18_000;
const NOTICE_MS = 6_000;
const ACTIVE_MS = 45_000; // maior que um ciclo de long polling
const AUDIENCE_MS = 10 * 60_000; // durante a música muita gente bloqueia o celular, mas ainda quer votar
const INVITABLE_MS = 60 * 60_000; // celular bloqueado ainda conta como gente na festa
const MAX_PER_PLAYER = 5;
const MAX_PLAYERS = 100;
const APP_WEIGHT = 0.7;
const REACTION_GAP_MS = 200;
const REACTION_TTL_MS = 4_000;

type Player = Singer & { sung: number; seen: number };
type Entry = QueueItem & { missed: number };
type Saved = { players: [string, Player][]; queue: Entry[]; invites?: Invite[]; performances: Performance[] };

// Tempo restante, votos e nota a bater são calculados na hora de publicar.
type InternalStage =
  | Extract<Stage, { phase: 'idle' | 'notice' | 'result' | 'podium' }>
  | { phase: 'calling'; turn: number; ready: string[] }
  | { phase: 'singing'; turn: number; listening: string[]; playing: boolean }
  | { phase: 'voting' };

/** Erro com texto próprio para mostrar a quem está usando. */
export class PartyError extends Error {}

const newId = (bytes = 6) => randomBytes(bytes).toString('hex');
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const sameName = (a: string, b: string) => a.localeCompare(b, 'pt', { sensitivity: 'base' }) === 0;
const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

/** Rodízio: quem cantou menos vem antes; a 2ª música de alguém espera a 1ª dos outros. */
export function rotate<T extends { singers: Singer[]; missed: number }>(queue: T[], sung: (id: string) => number): T[] {
  const seen = new Map<string, number>();
  return queue
    .map((entry, arrival) => {
      // Em dupla, vale quem já cantou mais: convidar alguém não serve para furar a fila.
      const round = Math.max(...entry.singers.map(({ id }) => sung(id) + (seen.get(id) ?? 0))) + entry.missed;
      for (const { id } of entry.singers) seen.set(id, (seen.get(id) ?? 0) + 1);
      return { entry, arrival, round };
    })
    .sort((a, b) => a.round - b.round || a.arrival - b.arrival)
    .map((x) => x.entry);
}

export function combine(app: number | null, crowd: number | null): number | null {
  if (app === null) return crowd;
  if (crowd === null) return app;
  return Math.round(app * APP_WEIGHT + crowd * (1 - APP_WEIGHT));
}

/** Até a versão 1.0.5 cada música tinha uma pessoa só, em `playerId` e `name`. */
function upgrade<T extends { singers: Singer[] }>(old: T & { playerId?: string; name?: string }): T {
  const { playerId, name, ...rest } = old;
  return { mode: 'solo', ...rest, singers: old.singers ?? [{ id: playerId!, name: name! }] } as unknown as T;
}

export class Party {
  private v = 1;
  private url: string | null = null;
  private on = false;
  private players = new Map<string, Player>(); // chave = token secreto do celular
  private queue: Entry[] = [];
  private invites: Invite[] = [];
  private performances: Performance[] = [];
  private stage: InternalStage = { phase: 'idle' };
  private current: Entry | null = null;
  private votes = new Map<string, number>();
  private voices = new Map<string, { score: number; level: number }>();
  private reactions: { n: number; kind: number; at: number }[] = [];
  private reactionCount = 0;
  private lastReaction = new Map<string, number>();
  private deadline = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waiters = new Set<() => void>();

  constructor(saved?: Saved, private save: (data: Saved) => void = () => {}) {
    if (!saved) return;
    // Ao reabrir, o link muda e ninguém está conectado: cada um só volta a contar quando entra de novo.
    this.players = new Map(saved.players.map(([token, player]) => [token, { ...player, seen: 0 }]));
    this.queue = saved.queue.map(upgrade);
    this.invites = saved.invites ?? [];
    this.performances = saved.performances.map(upgrade);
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

  /** Vozes e reações mudam o tempo todo: ficam fora do estado para não acordar todos os celulares. */
  live(since: number): Live {
    const recent = Date.now() - REACTION_TTL_MS;
    return {
      voices: Object.fromEntries(this.voices),
      reactions: this.reactions.filter((r) => r.n > since && r.at >= recent).map(({ n, kind }) => ({ n, kind })),
      last: this.reactionCount,
    };
  }

  snapshot(token: string | null): Snapshot {
    const me = token ? this.players.get(token) : undefined;
    const since = Date.now() - INVITABLE_MS;
    const present = [...this.players.values()].filter((p) => p.seen >= since);
    return {
      v: this.v,
      url: this.url,
      on: this.on,
      me: me
        ? {
            id: me.id,
            name: me.name,
            vote: this.votes.get(me.id) ?? null,
            // A recusa interessa só a quem convidou.
            invites: this.invites.filter((i) => i.singers[0]!.id === me.id || (i.singers[1]!.id === me.id && !i.refused)),
          }
        : null,
      players: present.length,
      people: present
        .map(({ id, name }) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt')),
      stage: this.publicStage(),
      queue: this.ordered().map(publicEntry),
      ranking: this.ranking(),
    };
  }

  /** `host` = pedido vindo da própria TV/PC. Devolve o token no join. */
  act(action: Action, token: string | null, host: boolean): { token?: string } {
    if (action.type === 'join') return { token: this.join(action.name) };

    const me = token ? this.players.get(token) : undefined;
    const { stage } = this;
    const current = this.current && 'id' in action && action.id === this.current.id ? this.current : null;
    const holdsMic = Boolean(current && 'turn' in stage && onMic(current, stage.turn).some((s) => s.id === me?.id));

    switch (action.type) {
      case 'add':
        this.add(action, me);
        break;
      case 'answer': {
        const invite = this.invites.find((i) => i.id === action.id && i.singers[1]!.id === me?.id && !i.refused);
        if (!invite) break;
        if (action.accept) {
          this.invites = this.invites.filter((i) => i !== invite);
          const { refused: _, ...entry } = invite;
          this.enqueue({ ...entry, missed: 0 });
        } else {
          invite.refused = true;
          this.changed();
        }
        break;
      }
      case 'remove': {
        const mine = (e: QueueItem) => host || e.singers.some((s) => s.id === me?.id);
        const before = this.queue.length + this.invites.length;
        this.queue = this.queue.filter((e) => e.id !== action.id || !mine(e));
        this.invites = this.invites.filter((i) => i.id !== action.id || i.singers[0]!.id !== me?.id);
        if (this.queue.length + this.invites.length !== before) this.changed();
        break;
      }
      case 'ready':
        if (!current || stage.phase !== 'calling') break;
        // A TV também pode dar a partida, caso o celular da pessoa tenha morrido.
        if (host && !holdsMic) this.sing();
        else if (holdsMic) this.ready(me!.id, action.listening === true);
        break;
      case 'live':
        if (!holdsMic || stage.phase !== 'singing' || !stage.listening.includes(me!.id)) break;
        this.voices.set(me!.id, {
          score: clamp(Math.round(Number(action.score) || 0), 0, 100),
          level: clamp(Number(action.level) || 0, 0, 1),
        });
        break;
      case 'pass':
        if (holdsMic && stage.phase === 'calling') this.miss();
        break;
      case 'finish':
        if (holdsMic && stage.phase === 'singing') this.finishSong();
        break;
      case 'vote':
        if (!me || !current || stage.phase !== 'voting' || current.singers.some((s) => s.id === me.id)) break;
        this.votes.set(me.id, clamp(Math.round(Number(action.value) || 1), 1, current.mode === 'duel' ? 2 : 5));
        if (this.votes.size >= this.voters().length) this.reveal();
        else this.changed();
        break;
      case 'react': {
        const now = Date.now();
        if (!me || stage.phase !== 'singing' || !REACTIONS[action.kind]) break;
        if (now - (this.lastReaction.get(me.id) ?? 0) < REACTION_GAP_MS) break;
        this.lastReaction.set(me.id, now);
        this.reactions = [...this.reactions.slice(-60), { n: ++this.reactionCount, kind: action.kind, at: now }];
        break;
      }
      default:
        if (!host) throw new PartyError('Só a TV pode fazer isso.');
        this.hostAct(action, current);
    }
    return {};
  }

  private hostAct(
    action: Extract<Action, { type: 'on' | 'playing' | 'ended' | 'broken' | 'skip' | 'podium' | 'reset' | 'url' }>,
    current: Entry | null,
  ) {
    const { stage } = this;
    switch (action.type) {
      case 'url':
        this.url = action.url;
        this.changed();
        break;
      case 'on':
        this.on = true;
        if (stage.phase === 'idle') this.next();
        else this.changed();
        break;
      case 'playing':
        if (current && stage.phase === 'singing' && !stage.playing) {
          this.stage = { ...stage, playing: true };
          this.changed();
        }
        break;
      case 'ended':
        if (current && stage.phase === 'singing') this.finishSong();
        break;
      case 'broken':
        if (current && stage.phase === 'singing') {
          this.current = null;
          this.enter(
            { phase: 'notice', text: `O YouTube não deixou tocar "${current.title}". ${namesOf(current.singers)}, tenta outra versão!` },
            NOTICE_MS, () => this.next(),
          );
        }
        break;
      case 'skip':
        if (stage.phase === 'voting') this.reveal();
        else if (stage.phase !== 'idle') this.next();
        break;
      case 'podium':
        if (['singing', 'voting', 'result'].includes(stage.phase) || !this.ranking().length) break;
        if (stage.phase === 'calling' && stage.turn > 0) break; // no meio de um duelo, não
        // Quem estava sendo chamado volta para a fila, sem perder a vez.
        if (this.current) this.queue.unshift(this.current);
        this.current = null;
        this.enter({ phase: 'podium', podium: this.podium() });
        break;
      case 'reset':
        this.performances = [];
        if (action.queue) {
          this.players.clear(); // festa nova: quem quiser entra de novo
          this.queue = [];
          this.invites = [];
        }
        if (action.queue || ['podium', 'result'].includes(stage.phase)) this.next();
        else this.changed();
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

  private add(action: Extract<Action, { type: 'add' }>, me: Player | undefined) {
    if (!me) throw new PartyError('Entre na festa primeiro.');
    if (!/^[\w-]{11}$/.test(action.videoId)) throw new PartyError('Vídeo inválido.');
    const asked = [...this.queue, ...this.invites.filter((i) => !i.refused)].filter((e) => e.singers[0]!.id === me.id);
    if (asked.length >= MAX_PER_PLAYER) {
      throw new PartyError(`Tu já tem ${MAX_PER_PLAYER} músicas pedidas. Deixa pros outros!`);
    }
    const mode: Mode = action.mode === 'duel' || action.mode === 'duet' ? action.mode : 'solo';
    const item = {
      id: newId(),
      videoId: action.videoId,
      title: String(action.title ?? '').trim().slice(0, 140) || 'Sem título',
      mode,
      singers: [{ id: me.id, name: me.name }],
    };
    if (mode === 'solo') return this.enqueue({ ...item, missed: 0 });

    const partner = [...this.players.values()].find((p) => p.id === action.partnerId && p.id !== me.id);
    if (!partner) throw new PartyError('Escolhe com quem tu vai cantar.');
    item.singers.push({ id: partner.id, name: partner.name });
    this.invites.push({ ...item, refused: false });
    this.changed();
  }

  private enqueue(entry: Entry) {
    this.queue.push(entry);
    if (this.stage.phase === 'idle') this.next();
    else this.changed();
  }

  private ordered() {
    const sung = new Map([...this.players.values()].map((p) => [p.id, p.sung]));
    return rotate(this.queue, (id) => sung.get(id) ?? 0);
  }

  private next() {
    this.current = this.on ? (this.ordered()[0] ?? null) : null;
    this.votes.clear();
    this.voices.clear();
    if (!this.current) return this.enter({ phase: 'idle' });
    this.queue = this.queue.filter((e) => e !== this.current);
    this.call(0);
  }

  private call(turn: number) {
    this.enter({ phase: 'calling', turn, ready: [] }, CALL_MS, () => {
      // No dueto, se só um apareceu, a música começa com ele.
      if (this.stage.phase === 'calling' && this.stage.ready.length) this.sing();
      else this.miss();
    });
  }

  private listeners = new Set<string>();

  private ready(id: string, listening: boolean) {
    if (this.stage.phase !== 'calling') return;
    if (listening) this.listeners.add(id);
    const ready = [...new Set([...this.stage.ready, id])];
    this.stage = { ...this.stage, ready };
    if (ready.length >= onMic(this.current!, this.stage.turn).length) this.sing();
    else this.changed();
  }

  private sing() {
    if (this.stage.phase !== 'calling') return;
    this.enter({ phase: 'singing', turn: this.stage.turn, listening: [...this.listeners], playing: false });
  }

  /** Não apareceu: perde a vez uma vez; na segunda, sai da fila. No duelo, depois do 1º cantar, é W.O. */
  private miss() {
    const entry = this.current!;
    if (this.stage.phase === 'calling' && this.stage.turn > 0) return this.revealDuel(entry.singers[1]!);
    if (entry.missed < 1) this.queue.push({ ...entry, missed: entry.missed + 1 });
    this.next();
  }

  private finishSong() {
    if (this.stage.phase !== 'singing') return;
    const entry = this.current!;
    const { turn } = this.stage;
    const ids = onMic(entry, turn).map((s) => s.id);
    for (const player of this.players.values()) if (ids.includes(player.id)) player.sung++;
    if (entry.mode === 'duel' && turn === 0) return this.call(1);
    if (!this.voters().length) return this.reveal();
    this.enter({ phase: 'voting' }, VOTE_MS, () => this.reveal());
  }

  /** Inclui quem está com o celular bloqueado: a votação não pode acabar antes de essa pessoa pegar o celular. */
  private voters() {
    const since = Date.now() - AUDIENCE_MS;
    return [...this.players.values()].filter((p) => !this.current?.singers.some((s) => s.id === p.id) && p.seen >= since);
  }

  private scoreOf = (singer: Singer) => this.voices.get(singer.id)?.score ?? null;

  private reveal() {
    const entry = this.current!;
    if (entry.mode === 'duel') return this.revealDuel(null);
    const votes = [...this.votes.values()];
    const crowd = average(votes.map((v) => (v - 1) * 25)); // 1 a 5 vira 0 a 100
    const app = average(entry.singers.map(this.scoreOf).filter((s) => s !== null));
    this.show([{ id: entry.id, singers: entry.singers, title: entry.title, app, crowd, score: combine(app, crowd), votes: votes.length }], null, null);
  }

  private revealDuel(absent: Singer | null) {
    const { id, singers, title } = this.current!;
    const votes = [...this.votes.values()];
    // Se um cantou sem o celular escutando, comparar a nota do app seria injusto: decide só a galera.
    const apps = singers.map(this.scoreOf);
    const fair = absent !== null || apps.every((a) => a !== null);
    const performances = singers.flatMap((singer, i) => {
      if (singer === absent) return [];
      const mine = votes.filter((v) => v === i + 1).length;
      const crowd = votes.length ? Math.round((100 * mine) / votes.length) : null;
      const app = fair ? apps[i]! : null;
      return [{ id: `${id}-${i}`, singers: [singer], title, app, crowd, score: combine(app, crowd), votes: mine }];
    });
    const [a, b] = performances;
    const winner = !b ? singers.find((s) => s !== absent)!
      : a!.score === b.score ? null
        : (a!.score ?? -1) > (b.score ?? -1) ? singers[0]! : singers[1]!;
    this.show(performances.map((p) => ({ ...p, won: p.singers[0]!.id === winner?.id })), winner, absent);
  }

  private show(performances: Performance[], winner: Singer | null, walkover: Singer | null) {
    const { id, mode, title } = this.current!;
    this.performances.push(...performances);
    const result: Result = { id, mode, title, performances, winner, walkover };
    this.enter({ phase: 'result', result }, mode === 'duel' ? DUEL_RESULT_MS : RESULT_MS, () => this.next());
  }

  private ranking(): RankingRow[] {
    const best = new Map<string, RankingRow>();
    // Durante o suspense, a nota nova fica fora do placar para não estragar a surpresa.
    const hidden = this.stage.phase === 'result' ? this.stage.result.performances.map((p) => p.id) : [];
    for (const { id, singers, title, score } of this.performances) {
      if (score === null || hidden.includes(id)) continue;
      for (const { id: playerId, name } of singers) {
        if (score <= (best.get(playerId)?.score ?? -1)) continue;
        const partner = singers.find((s) => s.id !== playerId)?.name ?? null;
        best.set(playerId, { playerId, name, title, partner, score });
      }
    }
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  private podium(): Podium {
    const wins = new Map<string, { name: string; wins: number }>();
    for (const { won, singers: [singer] } of this.performances) {
      if (won && singer) wins.set(singer.id, { name: singer.name, wins: (wins.get(singer.id)?.wins ?? 0) + 1 });
    }
    const [first, second] = [...wins.values()].sort((a, b) => b.wins - a.wins);
    return { top: this.ranking().slice(0, 3), duelKing: first && first.wins !== second?.wins ? first : null };
  }

  private publicStage(): Stage {
    const { stage } = this;
    const remainingMs = Math.max(0, this.deadline - Date.now());
    const entry = this.current && publicEntry(this.current);
    if (stage.phase === 'voting') {
      return { phase: 'voting', entry: entry!, remainingMs, votes: this.votes.size, voters: this.voters().length };
    }
    if (stage.phase !== 'calling' && stage.phase !== 'singing') return stage;
    const toBeat = entry!.mode === 'duel' && stage.turn > 0 ? this.scoreOf(entry!.singers[0]!) : null;
    return stage.phase === 'calling' ? { ...stage, entry: entry!, toBeat, remainingMs } : { ...stage, entry: entry!, toBeat };
  }

  private enter(stage: InternalStage, ms = 0, then?: () => void) {
    clearTimeout(this.timer);
    this.stage = stage;
    this.deadline = Date.now() + ms;
    if (stage.phase !== 'singing') this.listeners.clear();
    if (then) this.timer = setTimeout(then, ms);
    this.changed();
  }

  private changed() {
    this.v++;
    // A música no palco volta para a fila no arquivo, para sobreviver a um reinício.
    const onStage = this.current && ['calling', 'singing'].includes(this.stage.phase) ? [this.current] : [];
    this.save({
      players: [...this.players],
      queue: [...onStage, ...this.queue],
      invites: this.invites,
      performances: this.performances,
    });
    for (const wake of [...this.waiters]) wake();
  }
}

const publicEntry = ({ missed: _, ...entry }: Entry): QueueItem => entry;
