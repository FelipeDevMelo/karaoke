import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CALL_MS, combine, Party, RESULT_MS, rotate, VOTE_MS } from '@/lib/party';
import type { Action, Stage } from '@/lib/types';

beforeEach(() => {
  vi.useFakeTimers();
});

const video = (n: number) => `video${String(n).padStart(6, '0')}`;

function setup(...names: string[]) {
  const party = new Party();
  const tokens = names.map((name) => party.act({ type: 'join', name }, null, false).token!);
  const tv = (action: Action) => party.act(action, null, true);
  const phone = (i: number, action: Action) => party.act(action, tokens[i]!, false);
  const add = (i: number, n: number) => phone(i, { type: 'add', videoId: video(n), title: `Música ${n}` });
  const stage = <P extends Stage['phase']>(phase: P) => {
    const s = party.snapshot(null).stage;
    expect(s.phase).toBe(phase);
    return s as Extract<Stage, { phase: P }>;
  };
  /** Chama, canta e encerra; para na votação ou no resultado. */
  const sing = (i: number, score: number | null) => {
    const { id } = stage('calling').entry;
    phone(i, { type: 'ready', id, listening: score !== null });
    tv({ type: 'playing', id });
    if (score !== null) phone(i, { type: 'live', id, score, level: 0.5 });
    tv({ type: 'ended', id });
    return id;
  };
  return { party, tokens, tv, phone, add, stage, sing };
}

describe('rodízio', () => {
  const e = (playerId: string, id: string, missed = 0) => ({ playerId, id, missed });
  it('intercala quem pediu várias', () => {
    const q = [e('a', 'a1'), e('a', 'a2'), e('a', 'a3'), e('b', 'b1'), e('c', 'c1')];
    expect(rotate(q, () => 0).map((x) => x.id)).toEqual(['a1', 'b1', 'c1', 'a2', 'a3']);
  });
  it('põe na frente quem cantou menos', () => {
    expect(rotate([e('a', 'a1'), e('b', 'b1')], (id) => (id === 'a' ? 2 : 0)).map((x) => x.id)).toEqual(['b1', 'a1']);
  });
});

it('combina 70% app e 30% galera, e usa o que houver', () => {
  expect(combine(80, 100)).toBe(86);
  expect(combine(80, null)).toBe(80);
  expect(combine(null, 50)).toBe(50);
  expect(combine(null, null)).toBeNull();
});

describe('noite completa', () => {
  it('só chama alguém depois que a TV liga', () => {
    const { add, tv, stage } = setup('Ana');
    add(0, 1);
    stage('idle');
    tv({ type: 'on' });
    expect(stage('calling').entry.name).toBe('Ana');
  });

  it('canta, vota, revela, atualiza o ranking e chama o próximo', () => {
    const { party, add, tv, phone, stage, sing } = setup('Ana', 'Bia', 'Caio');
    tv({ type: 'on' });
    add(0, 1);
    add(1, 2);
    const id = sing(0, 80);
    expect(stage('voting')).toMatchObject({ voters: 2, votes: 0 });
    phone(0, { type: 'vote', id, value: 5 }); // quem cantou não vota
    expect(stage('voting').votes).toBe(0);
    phone(1, { type: 'vote', id, value: 5 });
    phone(1, { type: 'vote', id, value: 4 }); // mudar de ideia não vale dois votos
    expect(stage('voting').votes).toBe(1);
    phone(2, { type: 'vote', id, value: 2 });
    // votos 4 e 2 = 75 e 25 = 50; 0,7 * 80 + 0,3 * 50 = 71
    expect(stage('result').performance).toMatchObject({ app: 80, crowd: 50, score: 71, votes: 2 });
    expect(party.snapshot(null).ranking).toEqual([]);
    vi.advanceTimersByTime(RESULT_MS);
    expect(party.snapshot(null).ranking).toMatchObject([{ name: 'Ana', score: 71 }]);
    expect(stage('calling').entry.name).toBe('Bia');
  });

  it('encerra a votação no tempo e pula quando não há plateia', () => {
    const { add, tv, stage, sing } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    add(0, 1);
    sing(0, 60);
    vi.advanceTimersByTime(VOTE_MS);
    expect(stage('result').performance).toMatchObject({ crowd: null, score: 60 });

    const solo = setup('Ana');
    solo.tv({ type: 'on' });
    solo.add(0, 1);
    solo.sing(0, 60);
    solo.stage('result');
  });

  it('vale a melhor nota de cada um', () => {
    const { party, add, tv, sing } = setup('Ana');
    tv({ type: 'on' });
    for (const score of [50, 90, 30]) {
      add(0, score);
      sing(0, score);
      tv({ type: 'skip' });
    }
    expect(party.snapshot(null).ranking).toMatchObject([{ score: 90, title: 'Música 90' }]);
  });

  it('quem não aparece perde a vez e, na segunda, sai da fila', () => {
    const { party, add, tv, stage } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    add(0, 1);
    add(1, 2);
    vi.advanceTimersByTime(CALL_MS);
    expect(stage('calling').entry.name).toBe('Bia');
    vi.advanceTimersByTime(CALL_MS);
    expect(stage('calling').entry.name).toBe('Ana');
    vi.advanceTimersByTime(CALL_MS);
    expect(stage('calling').entry.name).toBe('Bia');
    vi.advanceTimersByTime(CALL_MS);
    stage('idle');
    expect(party.snapshot(null).queue).toEqual([]);
  });

  it('vídeo bloqueado avisa e segue, sem contar como música cantada', () => {
    const { add, tv, phone, stage } = setup('Ana');
    tv({ type: 'on' });
    add(0, 1);
    const { id } = stage('calling').entry;
    phone(0, { type: 'ready', id, listening: true });
    tv({ type: 'broken', id });
    expect(stage('notice').text).toContain('Música 1');
    vi.advanceTimersByTime(10_000);
    stage('idle');
  });
});

describe('permissões', () => {
  it('celular não comanda a TV nem mexe na vez ou na fila dos outros', () => {
    const { party, add, tv, phone, stage } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    add(0, 1);
    add(0, 2);
    const { id } = stage('calling').entry;
    expect(() => phone(1, { type: 'skip' })).toThrow('Só a TV');
    expect(() => phone(1, { type: 'reset' })).toThrow('Só a TV');
    phone(1, { type: 'ready', id, listening: true });
    phone(1, { type: 'pass', id });
    stage('calling');
    phone(1, { type: 'remove', id: party.snapshot(null).queue[0]!.id });
    expect(party.snapshot(null).queue).toHaveLength(1);
    expect(() => party.act({ type: 'add', videoId: video(3), title: 'x' }, 'falso', false)).toThrow('Entre na festa');
  });
  it('não vaza tokens no estado público', () => {
    const { party, tokens } = setup('Ana');
    expect(JSON.stringify(party.snapshot(null))).not.toContain(tokens[0]);
  });
});

it('nome repetido é recusado se a pessoa está na festa e retomado se ela saiu', () => {
  const { party, tokens } = setup('João');
  expect(() => party.act({ type: 'join', name: 'joao' }, null, false)).toThrow('apelido');
  vi.advanceTimersByTime(60_000);
  const id = party.snapshot(tokens[0]!).me!.id;
  const { token } = party.act({ type: 'join', name: 'João' }, null, false);
  expect(party.snapshot(token!).me!.id).toBe(id);
});

it('salva e recupera a festa, inclusive a música que estava no palco', () => {
  let file = '';
  const party = new Party(undefined, (data) => (file = JSON.stringify(data)));
  const { token } = party.act({ type: 'join', name: 'Ana' }, null, false);
  party.act({ type: 'on' }, null, true);
  party.act({ type: 'add', videoId: video(1), title: 'Uma' }, token!, false);
  expect(party.snapshot(null).stage.phase).toBe('calling');
  const back = new Party(JSON.parse(file));
  expect(back.snapshot(token!).me?.name).toBe('Ana');
  expect(back.snapshot(null).queue).toMatchObject([{ title: 'Uma' }]);
});

it('wait acorda na mudança', async () => {
  const { party, add } = setup('Ana');
  const woke = vi.fn();
  void party.wait(party.snapshot(null).v, 20_000).then(woke);
  await vi.advanceTimersByTimeAsync(1000);
  expect(woke).not.toHaveBeenCalled();
  add(0, 1);
  await vi.advanceTimersByTimeAsync(0);
  expect(woke).toHaveBeenCalled();
});
