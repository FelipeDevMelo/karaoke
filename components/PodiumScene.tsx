'use client';
import { useEffect, useState } from 'react';
import { podiumDelay } from '@/lib/client';
import { drumroll, step } from '@/lib/fanfare';
import type { Podium } from '@/lib/types';
import { Confetti, Medal } from './shared';

/** Do 3º ao 1º lugar, com rufar de tambores antes do campeão. */
export function PodiumScene({ podium: { top, duelKing } }: { podium: Podium }) {
  const count = top.length;
  const [shown, setShown] = useState(count + 1); // menor lugar já revelado

  useEffect(() => {
    const timers = top.map((_, i) =>
      setTimeout(() => {
        setShown(i + 1);
        step(i + 1);
      }, podiumDelay(i + 1, count)),
    );
    const before = count > 1 ? podiumDelay(2, count) + 700 : 0;
    timers.push(setTimeout(() => drumroll(podiumDelay(1, count) - before), before));
    return () => timers.forEach(clearTimeout);
    // O pódio não muda enquanto está na tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const over = shown === 1;
  return (
    <div className="podium-view">
      {over && <Confetti />}
      <h1 role="status">{over ? `${top[0]!.name} venceu a noite!` : 'E quem venceu a noite foi...'}</h1>
      <div className="steps">
        {top.map((row, i) => (
          <section key={row.playerId} className={`step-${i + 1}`} data-shown={shown <= i + 1 || undefined}>
            <h2>{row.name}</h2>
            <p>{row.title}</p>
            <div className="block">
              <Medal place={i + 1} />
              <b>{row.score}</b>
            </div>
          </section>
        ))}
      </div>
      <p className="king">
        {over && duelKing && `Rei dos duelos: ${duelKing.name}, com ${duelKing.wins} ${duelKing.wins === 1 ? 'vitória' : 'vitórias'}`}
      </p>
    </div>
  );
}
