import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CALL_MS, combine, DUEL_RESULT_MS, Party, RESULT_MS, rotate, VOTE_MS } from '@/lib/party';
import type { Action, Mode, Stage } from '@/lib/types';

beforeEach(() => {
  vi.useFakeTimers();
});

const video = (n: number) => `video${String(n).padStart(6, '0')}`;

function setup(...names: string[]) {
  const party = new Party();
  const tokens = names.map((name) => party.act({ type: 'join', name }, null, false).token!);
  const tv = (action: Action) => party.act(action, null, true);
  const phone = (i: number, action: Action) => party.act(action, tokens[i]!, false);
  const me = (i: number) => party.snapshot(tokens[i]!).me!;
  const add = (i: number, n: number) => phone(i, { type: 'add', videoId: video(n), title: `Música ${n}` });
  const invite = (i: number, j: number, mode: Mode) =>
    phone(i, { type: 'add', videoId: video(9), title: 'Dupla', mode, partnerId: me(j).id });
  const pair = (i: number, j: number, mode: Mode) => {
    invite(i, j, mode);
    phone(j, { type: 'answer', id: me(j).invites[0]!.id, accept: true });
  };
  const stage = <P extends Stage['phase']>(phase: P) => {
    const s = party.snapshot(null).stage;
    expect(s.phase).toBe(phase);
    return s as Extract<Stage, { phase: P }>;
  };
  /** Chama, canta e encerra; para na votação, no resultado ou na vez do rival. */
  const sing = (i: number, score: number | null) => {
    const { id } = stage('calling').entry;
    phone(i, { type: 'ready', id, listening: score !== null });
    tv({ type: 'playing', id });
    if (score !== null) phone(i, { type: 'live', id, score, level: 0.5 });
    tv({ type: 'ended', id });
    return id;
  };
  const ranking = () => party.snapshot(null).ranking;
  const queue = () => party.snapshot(null).queue;
  return { party, tokens, tv, phone, me, add, invite, pair, stage, sing, ranking, queue };
}

describe('rodízio', () => {
  const e = (id: string, ...people: string[]) => ({ id, singers: people.map((p) => ({ id: p, name: p })), missed: 0 });
  it('intercala quem pediu várias', () => {
    const q = [e('a1', 'a'), e('a2', 'a'), e('a3', 'a'), e('b1', 'b'), e('c1', 'c')];
    expect(rotate(q, () => 0).map((x) => x.id)).toEqual(['a1', 'b1', 'c1', 'a2', 'a3']);
  });
  it('põe na frente quem cantou menos', () => {
    expect(rotate([e('a1', 'a'), e('b1', 'b')], (id) => (id === 'a' ? 2 : 0)).map((x) => x.id)).toEqual(['b1', 'a1']);
  });
  it('dupla não serve para furar a fila', () => {
    const q = [e('ab', 'a', 'b'), e('c1', 'c')];
    expect(rotate(q, (id) => (id === 'b' ? 1 : 0)).map((x) => x.id)).toEqual(['c1', 'ab']);
  });
});

it('combina 70% app e 30% galera, e usa o que houver', () => {
  expect(combine(80, 100)).toBe(86);
  expect(combine(80, null)).toBe(80);
  expect(combine(null, 50)).toBe(50);
  expect(combine(null, null)).toBeNull();
});

describe('solo', () => {
  it('só chama alguém depois que a TV liga', () => {
    const { add, tv, stage } = setup('Ana');
    add(0, 1);
    stage('idle');
    tv({ type: 'on' });
    expect(stage('calling').entry.singers[0]!.name).toBe('Ana');
  });

  it('canta, vota, revela, atualiza o ranking e chama o próximo', () => {
    const { add, tv, phone, stage, sing, ranking } = setup('Ana', 'Bia', 'Caio');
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
    expect(stage('result').result.performances).toMatchObject([{ app: 80, crowd: 50, score: 71, votes: 2 }]);
    expect(ranking()).toEqual([]);
    vi.advanceTimersByTime(RESULT_MS);
    expect(ranking()).toMatchObject([{ name: 'Ana', score: 71, partner: null }]);
    expect(stage('calling').entry.singers[0]!.name).toBe('Bia');
  });

  it('encerra a votação no tempo e pula quando não há plateia', () => {
    const { add, tv, stage, sing } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    add(0, 1);
    sing(0, 60);
    vi.advanceTimersByTime(VOTE_MS);
    expect(stage('result').result.performances).toMatchObject([{ crowd: null, score: 60 }]);

    const solo = setup('Ana');
    solo.tv({ type: 'on' });
    solo.add(0, 1);
    solo.sing(0, 60);
    solo.stage('result');
  });

  it('a votação espera quem está com o celular bloqueado', () => {
    const { add, tv, stage, phone } = setup('Ana', 'Bia', 'Caio');
    tv({ type: 'on' });
    add(0, 1);
    const { id } = stage('calling').entry;
    vi.advanceTimersByTime(50_000);
    phone(0, { type: 'ready', id, listening: true });
    vi.advanceTimersByTime(4 * 60_000); // Bia e Caio sem dar sinal durante a música
    tv({ type: 'ended', id });
    phone(1, { type: 'vote', id, value: 5 });
    expect(stage('voting')).toMatchObject({ votes: 1, voters: 2 });
    phone(2, { type: 'vote', id, value: 1 });
    expect(stage('result').result.performances).toMatchObject([{ votes: 2, crowd: 50 }]);
  });

  it('vale a melhor nota de cada um', () => {
    const { add, tv, sing, ranking } = setup('Ana');
    tv({ type: 'on' });
    for (const score of [50, 90, 30]) {
      add(0, score);
      sing(0, score);
      tv({ type: 'skip' });
    }
    expect(ranking()).toMatchObject([{ score: 90, title: 'Música 90' }]);
  });

  it('quem não aparece perde a vez e, na segunda, sai da fila', () => {
    const { add, tv, stage, queue } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    add(0, 1);
    add(1, 2);
    for (const name of ['Ana', 'Bia', 'Ana', 'Bia']) {
      expect(stage('calling').entry.singers[0]!.name).toBe(name);
      vi.advanceTimersByTime(CALL_MS);
    }
    stage('idle');
    expect(queue()).toEqual([]);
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

describe('convite', () => {
  it('só entra na fila quando a outra pessoa aceita', () => {
    const { tv, invite, me, phone, stage, queue } = setup('Ana', 'Bia', 'Caio');
    tv({ type: 'on' });
    invite(0, 1, 'duel');
    stage('idle');
    expect(queue()).toEqual([]);
    expect(me(1).invites).toHaveLength(1);
    expect(me(2).invites).toHaveLength(0);
    const { id } = me(1).invites[0]!;
    phone(0, { type: 'answer', id, accept: true }); // quem convidou não aceita por si
    phone(2, { type: 'answer', id, accept: true });
    stage('idle');
    phone(1, { type: 'answer', id, accept: true });
    expect(stage('calling').entry).toMatchObject({ mode: 'duel', singers: [{ name: 'Ana' }, { name: 'Bia' }] });
    expect(me(0).invites).toEqual([]);
  });

  it('avisa quem convidou quando a pessoa recusa', () => {
    const { invite, me, phone, queue } = setup('Ana', 'Bia');
    invite(0, 1, 'duet');
    phone(1, { type: 'answer', id: me(1).invites[0]!.id, accept: false });
    expect(me(1).invites).toEqual([]);
    expect(me(0).invites).toMatchObject([{ refused: true }]);
    phone(0, { type: 'remove', id: me(0).invites[0]!.id });
    expect(me(0).invites).toEqual([]);
    expect(queue()).toEqual([]);
  });

  it('exige outra pessoa', () => {
    const { phone, me } = setup('Ana');
    const add = (partnerId?: string) =>
      phone(0, { type: 'add', videoId: video(1), title: 'x', mode: 'duel', partnerId });
    expect(() => add()).toThrow('com quem');
    expect(() => add(me(0).id)).toThrow('com quem');
  });
});

describe('duelo', () => {
  it('um canta depois do outro, a galera escolhe e os dois entram no ranking', () => {
    const { tv, pair, sing, stage, phone, ranking } = setup('Ana', 'Bia', 'Caio', 'Duda', 'Edu');
    tv({ type: 'on' });
    pair(0, 1, 'duel');
    expect(stage('calling')).toMatchObject({ turn: 0, toBeat: null });
    phone(1, { type: 'ready', id: stage('calling').entry.id, listening: true }); // ainda não é a vez da Bia
    stage('calling');
    const id = sing(0, 80);
    expect(stage('calling')).toMatchObject({ turn: 1, toBeat: 80 });
    sing(1, 70);
    expect(stage('voting').voters).toBe(3);
    phone(0, { type: 'vote', id, value: 1 }); // duelista não vota
    phone(2, { type: 'vote', id, value: 2 });
    phone(3, { type: 'vote', id, value: 2 });
    phone(4, { type: 'vote', id, value: 5 }); // fora do intervalo vira o segundo
    // Ana: 0,7 * 80 + 0 = 56. Bia: 0,7 * 70 + 30 = 79.
    const { result } = stage('result');
    expect(result.winner?.name).toBe('Bia');
    expect(result.performances).toMatchObject([{ score: 56, won: false }, { score: 79, won: true }]);
    vi.advanceTimersByTime(DUEL_RESULT_MS);
    expect(ranking()).toMatchObject([{ name: 'Bia', score: 79 }, { name: 'Ana', score: 56 }]);
  });

  it('o segundo que não aparece perde por W.O.', () => {
    const { tv, pair, sing, stage } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    pair(0, 1, 'duel');
    sing(0, 50);
    vi.advanceTimersByTime(CALL_MS);
    expect(stage('result').result).toMatchObject({
      winner: { name: 'Ana' }, walkover: { name: 'Bia' }, performances: [{ score: 50, won: true }],
    });
  });

  it('decide só pelos votos se um cantou sem o celular escutar', () => {
    const { tv, pair, sing, stage, phone } = setup('Ana', 'Bia', 'Caio');
    tv({ type: 'on' });
    pair(0, 1, 'duel');
    const id = sing(0, 99);
    sing(1, null);
    phone(2, { type: 'vote', id, value: 2 });
    expect(stage('result').result).toMatchObject({ winner: { name: 'Bia' }, performances: [{ app: null, score: 0 }, { score: 100 }] });
  });

  it('empate não tem vencedor', () => {
    const { tv, pair, sing, stage } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    pair(0, 1, 'duel');
    sing(0, 70);
    sing(1, 70);
    expect(stage('result').result.winner).toBeNull();
  });
});

describe('dueto', () => {
  it('espera os dois, faz a média e pontua a dupla', () => {
    const { party, tv, pair, stage, phone, ranking } = setup('Ana', 'Bia', 'Caio');
    tv({ type: 'on' });
    pair(0, 1, 'duet');
    const { id } = stage('calling').entry;
    phone(0, { type: 'ready', id, listening: true });
    expect(stage('calling').ready).toHaveLength(1);
    phone(1, { type: 'ready', id, listening: true });
    expect(stage('singing').listening).toHaveLength(2);
    tv({ type: 'playing', id });
    phone(0, { type: 'live', id, score: 90, level: 0.5 });
    phone(1, { type: 'live', id, score: 70, level: 0.5 });
    expect(Object.keys(party.live(0).voices)).toHaveLength(2);
    tv({ type: 'ended', id });
    phone(2, { type: 'vote', id, value: 5 });
    expect(stage('result').result.performances).toMatchObject([{ app: 80, score: 86 }]);
    tv({ type: 'skip' });
    expect(ranking()).toMatchObject([{ name: 'Ana', partner: 'Bia', score: 86 }, { name: 'Bia', partner: 'Ana', score: 86 }]);
  });

  it('começa com quem apareceu', () => {
    const { tv, pair, stage, phone } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    pair(0, 1, 'duet');
    phone(1, { type: 'ready', id: stage('calling').entry.id, listening: true });
    vi.advanceTimersByTime(CALL_MS);
    expect(stage('singing').listening).toHaveLength(1);
  });
});

it('reações chegam à TV uma vez, com limite por pessoa', () => {
  const { party, tv, add, phone, stage } = setup('Ana', 'Bia');
  tv({ type: 'on' });
  phone(1, { type: 'react', kind: 0 }); // ninguém cantando
  add(0, 1);
  phone(0, { type: 'ready', id: stage('calling').entry.id, listening: false });
  phone(1, { type: 'react', kind: 0 });
  phone(1, { type: 'react', kind: 1 }); // rápido demais
  phone(1, { type: 'react', kind: 99 });
  const first = party.live(0);
  expect(first.reactions).toEqual([{ n: 1, kind: 0 }]);
  expect(party.live(first.last).reactions).toEqual([]);
  vi.advanceTimersByTime(300);
  phone(1, { type: 'react', kind: 1 });
  expect(party.live(first.last).reactions).toEqual([{ n: 2, kind: 1 }]);
});

describe('pódio', () => {
  it('mostra os três primeiros e o rei dos duelos, e a festa pode continuar', () => {
    const { tv, add, pair, sing, stage, ranking } = setup('Ana', 'Bia', 'Caio', 'Duda');
    tv({ type: 'on' });
    tv({ type: 'podium' });
    stage('idle'); // sem notas não há pódio
    [70, 90, 60, 80].forEach((score, i) => {
      add(i, i + 1);
      sing(i, score);
      vi.advanceTimersByTime(VOTE_MS);
      tv({ type: 'skip' });
    });
    pair(0, 1, 'duel');
    sing(0, 75);
    sing(1, 20);
    vi.advanceTimersByTime(VOTE_MS);
    tv({ type: 'skip' });
    add(2, 5);
    tv({ type: 'podium' });
    const { podium } = stage('podium');
    expect(podium.top.map((r) => r.name)).toEqual(['Bia', 'Duda', 'Ana']);
    expect(podium.duelKing).toEqual({ name: 'Ana', wins: 1 });
    tv({ type: 'skip' });
    expect(stage('calling').entry.singers[0]!.name).toBe('Caio');
    expect(ranking()).toHaveLength(4);
  });
});

it('zera só os pontos ou a festa toda', () => {
  const { party, tokens, tv, add, sing, stage, ranking, queue } = setup('Ana', 'Bia');
  tv({ type: 'on' });
  add(0, 1);
  sing(0, 50);
  tv({ type: 'skip' });
  tv({ type: 'skip' });
  add(0, 2);
  add(1, 3);
  tv({ type: 'reset', queue: false });
  expect(ranking()).toEqual([]);
  stage('calling');
  expect(queue()).toHaveLength(1);
  expect(party.snapshot(null).players).toBe(2);

  tv({ type: 'reset', queue: true }); // festa nova: nem as pessoas ficam
  stage('idle');
  expect(queue()).toEqual([]);
  expect(party.snapshot(tokens[0]!)).toMatchObject({ me: null, players: 0, people: [] });
  expect(party.act({ type: 'join', name: 'Ana' }, null, false).token).toBeTruthy();
});

it('conta só quem apareceu na última hora', () => {
  const { party, tokens } = setup('Ana', 'Beto');
  vi.advanceTimersByTime(61 * 60_000);
  party.touch(tokens[1]!);
  expect(party.snapshot(null)).toMatchObject({ players: 1, people: [{ name: 'Beto' }] });
});

describe('permissões', () => {
  it('celular não comanda a TV nem mexe na vez ou na fila dos outros', () => {
    const { party, add, tv, phone, stage, queue } = setup('Ana', 'Bia');
    tv({ type: 'on' });
    add(0, 1);
    add(0, 2);
    const { id } = stage('calling').entry;
    expect(() => phone(1, { type: 'skip' })).toThrow('Só a TV');
    expect(() => phone(1, { type: 'podium' })).toThrow('Só a TV');
    expect(() => phone(1, { type: 'reset', queue: true })).toThrow('Só a TV');
    phone(1, { type: 'ready', id, listening: true });
    phone(1, { type: 'pass', id });
    stage('calling');
    phone(1, { type: 'remove', id: queue()[0]!.id });
    expect(queue()).toHaveLength(1);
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

it('abre a festa salva pela versão 1.0.5', () => {
  const old = JSON.parse(`{"players":[["t",{"id":"p1","name":"Ana","sung":1,"seen":0}]],
    "queue":[{"id":"q1","playerId":"p1","name":"Ana","videoId":"aaaaaaaaaaa","title":"Outra","missed":0}],
    "performances":[{"id":"x1","playerId":"p1","name":"Ana","title":"Uma","app":60,"crowd":null,"score":60,"votes":0}]}`);
  const party = new Party(old);
  expect(party.snapshot('t').ranking).toEqual([{ playerId: 'p1', name: 'Ana', title: 'Uma', partner: null, score: 60 }]);
  party.act({ type: 'on' }, null, true);
  expect(party.snapshot('t').stage).toMatchObject({ phase: 'calling', entry: { mode: 'solo', singers: [{ id: 'p1', name: 'Ana' }] } });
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

it('ao reabrir o app, quem não voltou some da festa e quem voltou retoma os pontos na hora', () => {
  let saved: ConstructorParameters<typeof Party>[0];
  const before = new Party(undefined, (data) => (saved = structuredClone(data)));
  const token = before.act({ type: 'join', name: 'Felipe' }, null, false).token!;
  const { id } = before.snapshot(token).me!;

  const after = new Party(saved);
  expect(after.snapshot(null)).toMatchObject({ players: 0, people: [] });
  after.act({ type: 'join', name: 'Luiz' }, null, false);
  expect(after.snapshot(null).people.map((p) => p.name)).toEqual(['Luiz']);
  // Segundos depois de atualizar, o mesmo nome não pode ser recusado como repetido.
  const back = after.act({ type: 'join', name: 'Felipe' }, null, false).token!;
  expect(after.snapshot(back).me!.id).toBe(id);
});
