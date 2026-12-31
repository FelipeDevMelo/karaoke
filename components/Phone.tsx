'use client';
import { useEffect, useRef, useState } from 'react';
import { useParty, type Send } from '@/lib/client';
import { namesOf, onMic, type Invite, type Snapshot } from '@/lib/types';
import type { Voice } from '@/lib/voice';
import { Search } from './PhoneSearch';
import { Listening, MyTurn, PhonePodium, PhoneResult, Reactions, Vote } from './PhoneStage';
import { Mic, Queue, Ranking } from './shared';

export function Phone() {
  const { state, online, send } = useParty(true);
  if (!state) return <main className="phone"><p className="boot">Entrando na festa...</p></main>;
  return (
    <main className="phone">
      {!online && <p className="offline" role="status">Sem conexão. Tentando voltar... Se demorar, lê o QR Code da TV de novo.</p>}
      {state.me ? <Home state={state} me={state.me} send={send} /> : <JoinForm send={send} />}
    </main>
  );
}

function JoinForm({ send }: { send: Send }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="join"
      onSubmit={async (e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get('name'));
        setBusy(true);
        setError(await send({ type: 'join', name }));
        setBusy(false);
      }}
    >
      <Mic className="mic" />
      <h1>Entra na festa</h1>
      <label htmlFor="name">Teu nome ou apelido</label>
      <input id="name" name="name" maxLength={20} required autoComplete="nickname" enterKeyHint="go" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="big" disabled={busy}>Entrar</button>
    </form>
  );
}

type Me = NonNullable<Snapshot['me']>;

function Home({ state, me, send }: { state: Snapshot; me: Me; send: Send }) {
  const { stage, queue, ranking, people } = state;
  const voice = useRef<Voice | null>(null);
  const onStage = 'turn' in stage && onMic(stage.entry, stage.turn).some((s) => s.id === me.id);

  // Solta o microfone assim que a pessoa sai do palco.
  useEffect(() => {
    if (onStage) return;
    voice.current?.stop();
    voice.current = null;
  }, [onStage]);
  useEffect(() => () => voice.current?.stop(), []);

  if (onStage) {
    const props = { meId: me.id, send, voice };
    // No dueto, quem já tocou em Cantar espera a dupla com o microfone aberto.
    return stage.phase === 'calling' && !stage.ready.includes(me.id)
      ? <MyTurn key={`${stage.entry.id}-${stage.turn}`} stage={stage} {...props} />
      : <Listening key={stage.entry.id} stage={stage} {...props} />;
  }
  const performing = 'entry' in stage && stage.entry.singers.some((s) => s.id === me.id);
  if (stage.phase === 'voting' && !performing) return <Vote key={stage.entry.id} stage={stage} vote={me.vote} send={send} />;
  if (stage.phase === 'result') return <PhoneResult key={stage.result.id} result={stage.result} meId={me.id} />;
  if (stage.phase === 'podium') return <PhonePodium podium={stage.podium} ranking={ranking} meId={me.id} />;

  const ahead = queue.findIndex((e) => e.singers.some((s) => s.id === me.id));
  return (
    <>
      <header>
        <strong>{me.name}</strong>
        <span role="status">
          {stage.phase === 'voting' ? 'A galera está votando'
            : performing ? ('turn' in stage && stage.turn === 0 ? 'Tu canta depois!' : 'Já cantou, agora torce')
              : ahead === 0 ? 'Tu é o próximo!'
                : ahead > 0 ? `${ahead} na tua frente`
                  : 'turn' in stage ? `${namesOf(onMic(stage.entry, stage.turn))} no palco` : 'Palco livre'}
        </span>
      </header>
      {me.invites.map((invite) => <InviteCard key={invite.id} invite={invite} meId={me.id} send={send} />)}
      {stage.phase === 'singing' && <Reactions send={send} />}
      <Search people={people.filter((p) => p.id !== me.id)} send={send} />
      <section>
        <h2>Fila</h2>
        {queue.length ? <Queue items={queue} meId={me.id} onRemove={(id) => send({ type: 'remove', id })} />
          : <p className="empty">Fila vazia. Escolhe uma música e já sobe no palco!</p>}
      </section>
      <section>
        <h2>Ranking da noite</h2>
        <Ranking rows={ranking} meId={me.id} limit={50} />
      </section>
    </>
  );
}

function InviteCard({ invite, meId, send }: { invite: Invite; meId: string; send: Send }) {
  const { id, mode, title, refused, singers: [from, to] } = invite;
  const incoming = to!.id === meId;
  const duel = mode === 'duel';
  useEffect(() => {
    if (incoming) navigator.vibrate?.([120, 80, 120]);
  }, [incoming]);

  if (!incoming) {
    return (
      <div className="invite sent" role="status">
        <p>
          {refused
            ? duel ? `${to!.name} arregou do duelo!` : `${to!.name} não topou o dueto.`
            : `Esperando ${to!.name} aceitar o ${duel ? 'duelo' : 'dueto'}.`}
        </p>
        <button className="plain" onClick={() => send({ type: 'remove', id })}>{refused ? 'Ok' : 'Cancelar'}</button>
      </div>
    );
  }
  return (
    <div className="invite" role="alert">
      <h2>{duel ? `${from!.name} te desafiou!` : `${from!.name} quer cantar contigo!`}</h2>
      <p>{title}</p>
      <div className="row">
        <button onClick={() => send({ type: 'answer', id, accept: true })}>{duel ? 'Aceitar o duelo' : 'Bora!'}</button>
        <button className="plain" onClick={() => send({ type: 'answer', id, accept: false })}>{duel ? 'Arregar' : 'Agora não'}</button>
      </div>
    </div>
  );
}
