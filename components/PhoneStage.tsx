'use client';
import { useEffect, useState } from 'react';
import { podiumDelay, SUSPENSE_MS, useCountdown, useReveal, WINNER_MS, type Send } from '@/lib/client';
import { verdict } from '@/lib/score';
import { namesOf, REACTIONS, type Podium, type RankingRow, type Result, type Stage } from '@/lib/types';
import { openVoice, type Voice } from '@/lib/voice';
import { CountUp } from './shared';

export type VoiceRef = React.RefObject<Voice | null>;
type StageOf<P extends Stage['phase']> = Extract<Stage, { phase: P }>;
type MicProps<P extends Stage['phase']> = { stage: StageOf<P>; meId: string; send: Send; voice: VoiceRef };

export function MyTurn({ stage, meId, send, voice }: MicProps<'calling'>) {
  const { entry: { id, title, mode, singers }, turn, toBeat } = stage;
  const left = useCountdown(stage.remainingMs, `${id}-${turn}`);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const other = singers.find((s) => s.id !== meId);

  useEffect(() => {
    navigator.vibrate?.([200, 100, 200, 100, 400]); // só Android; o iOS não oferece
  }, [id]);

  async function sing() {
    setBusy(true);
    try {
      voice.current ??= await openVoice();
      await send({ type: 'ready', id, listening: true });
    } catch {
      setDenied(true);
    }
    setBusy(false);
  }

  return (
    <div className="full turn">
      <h1 role="status">É tua vez!</h1>
      {other && (
        <p className="lead">
          <b>
            {mode === 'duet' ? `Dueto com ${other.name}`
              : toBeat !== null ? `${other.name} fez ${toBeat}. Passa por cima!` : `Duelo contra ${other.name}`}
          </b>
        </p>
      )}
      <p className="lead">{title}</p>
      {denied ? (
        <>
          <p>O celular não liberou o microfone. Libera nas permissões do navegador, ou canta assim mesmo e a nota fica só com a galera.</p>
          <button className="big" disabled={busy} onClick={sing}>Tentar de novo</button>
          <button className="plain" onClick={() => send({ type: 'ready', id, listening: false })}>Cantar sem nota do app</button>
        </>
      ) : (
        <>
          <p>Microfone da caixa numa mão, celular na outra, perto da boca. Ele só escuta pra dar a nota.</p>
          <button className="big" disabled={busy} onClick={sing}>Cantar</button>
        </>
      )}
      <button className="plain" onClick={() => send({ type: 'pass', id })}>
        {mode === 'duel' && turn === 1 ? 'Desistir do duelo' : 'Passar a vez'} ({left}s)
      </button>
    </div>
  );
}

export function Listening({ stage, meId, send, voice }: MicProps<'calling' | 'singing'>) {
  const { entry: { id, title, singers } } = stage;
  const playing = stage.phase === 'singing' && stage.playing;
  const [live, setLive] = useState({ score: 0, level: 0 });
  // Se a página foi recarregada no meio da música, o microfone se perdeu.
  const heard = voice.current !== null && (stage.phase === 'calling' || stage.listening.includes(meId));
  const other = singers.find((s) => s.id !== meId);

  useEffect(() => {
    if (playing) voice.current?.start();
  }, [playing, voice]);

  useEffect(() => {
    let ticks = 0;
    const timer = setInterval(() => {
      const now = voice.current?.read();
      if (!now) return;
      setLive(now);
      if (playing && ++ticks % 5 === 0) void send({ type: 'live', id, ...now });
    }, 120);
    return () => clearInterval(timer);
  }, [id, playing, send, voice]);

  return (
    <div className="full">
      <h1>{stage.phase === 'calling' ? `Esperando ${other?.name}` : playing ? 'Solta a voz!' : 'Prepara...'}</h1>
      <div className="ring" style={{ '--level': heard ? live.level : 0 } as React.CSSProperties}>
        <b>{heard ? live.score : '--'}</b>
      </div>
      <p className="lead">{title}</p>
      <p>{heard ? 'Olha a letra na TV e deixa esta tela aberta.' : 'O celular não está escutando. A nota vem da galera.'}</p>
      {stage.phase === 'singing' && (
        <button className="plain" onClick={() => send({ type: 'finish', id })}>Encerrar a música</button>
      )}
    </div>
  );
}

export function Reactions({ send }: { send: Send }) {
  return (
    <div className="react" role="group" aria-label="Reagir ao vivo na TV">
      {REACTIONS.map(({ icon, label }, kind) => (
        <button
          key={label}
          aria-label={label}
          onClick={(e) => {
            void send({ type: 'react', kind });
            e.currentTarget.animate?.([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], 220);
          }}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}

const VOTES = ['Desafinou', 'Quase', 'Foi bem', 'Arrasou', 'Lendário'];

export function Vote({ stage, vote, send }: { stage: StageOf<'voting'>; vote: number | null; send: Send }) {
  const { entry: { id, mode, singers } } = stage;
  const left = useCountdown(stage.remainingMs, id);
  useEffect(() => {
    navigator.vibrate?.(200);
  }, []);
  const duel = mode === 'duel';
  const options = duel ? singers.map((s) => s.name) : VOTES;
  return (
    <div className="full">
      <h1>{duel ? 'Quem levou o duelo?' : singers.length > 1 ? `${namesOf(singers)} mandaram bem?` : `${singers[0]!.name} mandou bem?`}</h1>
      <div className={duel ? 'votes duel' : 'votes'} role="group" aria-label="Teu voto">
        {options.map((label, i) => (
          <button key={label} aria-pressed={vote === i + 1} onClick={() => send({ type: 'vote', id, value: i + 1 })}>
            {!duel && <b>{i + 1}</b>} {label}
          </button>
        ))}
      </div>
      <p role="status">{vote ? 'Voto contado. Dá pra mudar até acabar o tempo.' : duel ? 'Toca em quem cantou melhor.' : 'Escolhe uma nota.'} {left}s</p>
    </div>
  );
}

export function PhoneResult({ result, meId }: { result: Result; meId: string }) {
  const { mode, performances, winner, walkover } = result;
  const revealed = useReveal(result.id, mode === 'duel' ? WINNER_MS : SUSPENSE_MS);
  const mine = performances.some((p) => p.singers.some((s) => s.id === meId)) || walkover?.id === meId;

  if (mode === 'duel') {
    const title = !revealed ? 'Quem levou?'
      : !winner ? 'Deu empate!'
        : winner.id === meId ? 'Tu venceu o duelo!'
          : mine ? `${winner.name} levou essa` : `${winner.name} venceu!`;
    return (
      <div className="full" role="status">
        <h1>{title}</h1>
        {revealed ? (
          <ul className="versus">
            {performances.map((p) => (
              <li key={p.id} data-won={p.won || undefined}><span>{p.singers[0]!.name}</span><b>{p.score ?? '--'}</b></li>
            ))}
          </ul>
        ) : <p className="giant">?</p>}
        <p className="lead">{!revealed ? 'Rufem os tambores...' : walkover ? `${walkover.name} não apareceu: W.O.` : mine && winner?.id !== meId ? 'Pede revanche!' : ''}</p>
      </div>
    );
  }

  const p = performances[0]!;
  return (
    <div className="full" role="status">
      <h1>{!mine ? namesOf(p.singers) : p.singers.length > 1 ? 'Nota da dupla' : 'Tua nota'}</h1>
      <p className="giant">{!revealed ? '?' : p.score === null ? '--' : <CountUp to={p.score} />}</p>
      <p className="lead">{revealed ? verdict(p.score) : 'Rufem os tambores...'}</p>
    </div>
  );
}

export function PhonePodium({ podium, ranking, meId }: { podium: Podium; ranking: RankingRow[]; meId: string }) {
  const revealed = useReveal('podium', podiumDelay(1, podium.top.length));
  const place = ranking.findIndex((r) => r.playerId === meId) + 1;
  if (!revealed) {
    return (
      <div className="full" role="status">
        <h1>Olha pra TV!</h1>
        <p className="lead">Vai sair o pódio da noite.</p>
      </div>
    );
  }
  return (
    <div className="full" role="status">
      <h1>{place === 1 ? 'Tu venceu a noite!' : place ? `Tu ficou em ${place}º lugar` : `${podium.top[0]!.name} venceu a noite!`}</h1>
      {place > 0 && <p className="giant">{ranking[place - 1]!.score}</p>}
      <p className="lead">{place === 1 ? 'Já pode pedir autógrafo.' : 'Valeu por cantar com a gente!'}</p>
    </div>
  );
}
