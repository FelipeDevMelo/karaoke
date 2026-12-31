'use client';
import { useEffect } from 'react';
import { SUSPENSE_MS, useCountdown, useReveal, WINNER_MS, type Send } from '@/lib/client';
import { drumroll, duelJingle, fanfare } from '@/lib/fanfare';
import type { Performance, Result, Singer, Stage } from '@/lib/types';
import { Confetti, CountUp } from './shared';

export const breakdown = ({ app, crowd }: Performance) =>
  [app !== null && `App ${app}`, crowd !== null && `galera ${crowd}`].filter(Boolean).join(' e ');

type SplitProps = {
  singers: Singer[];
  badge: string;
  title: React.ReactNode;
  footer: React.ReactNode;
  leader?: number; // lado em destaque
  children: (index: number) => React.ReactNode;
};

/** Tela dividida: vermelho de um lado, amarelo do outro. */
export function Split({ singers, badge, title, footer, leader, children }: SplitProps) {
  return (
    <div className="split" data-leader={leader}>
      <h1 role="status">{title}</h1>
      <div className="sides">
        {singers.map((singer, i) => (
          <section key={singer.id} data-dim={(leader !== undefined && leader !== i) || undefined}>
            <h2>{singer.name}</h2>
            {children(i)}
          </section>
        ))}
        <b className="badge">{badge}</b>
      </div>
      <footer>{footer}</footer>
    </div>
  );
}

export function Versus({ stage, send }: { stage: Extract<Stage, { phase: 'calling' }>; send: Send }) {
  const { entry, turn, toBeat } = stage;
  const left = useCountdown(stage.remainingMs, `${entry.id}-${turn}`);
  useEffect(() => duelJingle(), []);
  const now = entry.singers[turn]!;
  return (
    <Split
      singers={entry.singers}
      badge="X"
      leader={turn}
      title={turn === 0 ? 'Duelo!' : `Agora é com ${now.name}!`}
      footer={
        <>
          <span className="song">{entry.title}</span>
          <span>
            {now.name}, toca em Cantar no celular. Faltam <b>{left}s</b>.{' '}
            <button className="plain" onClick={() => send({ type: 'ready', id: entry.id, listening: false })}>
              Começar sem o celular
            </button>
          </span>
        </>
      }
    >
      {(i) => (
        <p className="verdict">
          {i === turn ? 'No palco' : turn === 0 ? 'Canta depois' : toBeat === null ? 'Já cantou' : `Fez ${toBeat}`}
        </p>
      )}
    </Split>
  );
}

export function DuelResult({ result }: { result: Result }) {
  const { performances, winner, walkover, title } = result;
  const scored = useReveal(result.id, SUSPENSE_MS);
  const decided = useReveal(result.id, WINNER_MS);

  useEffect(() => drumroll(SUSPENSE_MS), []);
  useEffect(() => {
    if (decided) fanfare(winner ? 100 : 40);
  }, [decided, winner]);

  if (walkover) {
    const p = performances[0]!;
    return (
      <div className="center revealed" role="status">
        {scored && <Confetti />}
        <h1>{walkover.name} não apareceu!</h1>
        <p className="giant wo">W.O.</p>
        <p className="verdict">{winner!.name} venceu o duelo{p.score !== null && ` com ${p.score}`}</p>
      </div>
    );
  }

  const leader = decided && winner ? performances.findIndex((p) => p.won) : undefined;
  return (
    <>
      <Split
        singers={performances.map((p) => p.singers[0]!)}
        badge="X"
        leader={leader}
        title={!decided ? 'Quem levou?' : winner ? `${winner.name} venceu o duelo!` : 'Empate! Vai ter revanche?'}
        footer={<span className="song">{title}</span>}
      >
        {(i) => {
          const p = performances[i]!;
          return (
            <>
              <p className={`giant ${scored ? '' : 'shake'}`}>
                {!scored ? '?' : p.score === null ? '--' : <CountUp to={p.score} />}
              </p>
              <p className="lead">{scored ? breakdown(p) : '\u00a0'}</p>
            </>
          );
        }}
      </Split>
      {decided && winner && <Confetti />}
    </>
  );
}
