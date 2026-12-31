'use client';
import { useEffect, useRef, useState } from 'react';
import { useCountdown, useParty, useSuspense, type Send } from '@/lib/client';
import { verdict } from '@/lib/score';
import type { Performance, Snapshot, Stage } from '@/lib/types';
import { openVoice, type Voice } from '@/lib/voice';
import { parseVideoId, type VideoResult } from '@/lib/youtube';
import { CountUp, Mic, Queue, Ranking } from './shared';

export function Phone() {
  const { state, online, send } = useParty(true);
  if (!state) return <main className="phone"><p className="boot">Entrando na festa...</p></main>;
  return (
    <main className="phone">
      {!online && <p className="offline" role="status">Sem conexão. Tentando voltar...</p>}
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
  const { stage, queue, ranking } = state;
  const voice = useRef<Voice | null>(null);
  const mine = 'entry' in stage && stage.entry.playerId === me.id;

  // Solta o microfone assim que a música sai do palco.
  const singing = stage.phase === 'singing' && mine;
  const calling = stage.phase === 'calling' && mine;
  useEffect(() => {
    if (!singing && !calling) {
      voice.current?.stop();
      voice.current = null;
    }
  }, [singing, calling]);
  useEffect(() => () => voice.current?.stop(), []);

  if (stage.phase === 'calling' && mine) return <MyTurn stage={stage} send={send} voice={voice} />;
  if (stage.phase === 'singing' && mine) return <Listening stage={stage} send={send} voice={voice} />;
  if (stage.phase === 'voting' && !mine) return <Vote key={stage.entry.id} stage={stage} vote={me.vote} send={send} />;
  if (stage.phase === 'result') return <PhoneResult key={stage.performance.id} performance={stage.performance} mine={stage.performance.playerId === me.id} />;

  const ahead = queue.findIndex((e) => e.playerId === me.id);
  return (
    <>
      <header>
        <strong>{me.name}</strong>
        <span role="status">
          {stage.phase === 'voting' ? 'A galera está votando em ti'
            : ahead === 0 ? 'Tu é o próximo!'
              : ahead > 0 ? `${ahead} na tua frente`
                : 'entry' in stage ? `${stage.entry.name} no palco` : 'Palco livre'}
        </span>
      </header>
      <Search send={send} />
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

function Search({ send }: { send: Send }) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<VideoResult[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function search() {
    const query = text.trim();
    if (!query) return;
    const id = parseVideoId(query);
    setBusy(true);
    setNote(null);
    setLink(null);
    setResults(null);
    try {
      const res = await fetch(`/api/youtube?${new URLSearchParams(id ? { id } : { q: query })}`);
      const data = await res.json();
      if (res.ok) {
        setResults(data.results);
        if (!data.results.length) setNote('Não achei nada. Tenta com o nome do cantor junto.');
      } else {
        const fallback = [429, 502, 503].includes(res.status) && !id;
        if (fallback) setLink(`https://www.youtube.com/results?${new URLSearchParams({ search_query: `${query} karaokê` })}`);
        setNote(data.error === 'no-key'
          ? 'Abre o YouTube, copia o link do vídeo (Compartilhar, Copiar link) e cola aqui em cima.'
          : data.error);
      }
    } catch {
      setNote('Sem conexão. Tenta de novo.');
    }
    setBusy(false);
  }

  async function add({ videoId, title }: VideoResult) {
    setBusy(true);
    const error = await send({ type: 'add', videoId, title });
    setBusy(false);
    setNote(error ?? 'Tá na fila! Fica de olho, o celular avisa na tua vez.');
    if (!error) {
      setResults(null);
      setText('');
    }
  }

  return (
    <section className="search">
      <form onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <label htmlFor="q">Que música tu vai cantar?</label>
        <div className="row">
          <input
            id="q" type="search" enterKeyHint="search" autoComplete="off" value={text}
            placeholder="Nome da música ou link" onChange={(e) => setText(e.target.value)}
          />
          <button disabled={busy}>{busy ? 'Buscando' : 'Buscar'}</button>
        </div>
      </form>
      {note && <p role="status">{note}</p>}
      {link && <a className="big" href={link} target="_blank" rel="noreferrer">Procurar no YouTube</a>}
      {results && (
        <ul className="results">
          {results.map((r) => (
            <li key={r.videoId}>
              <button onClick={() => add(r)} disabled={busy}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.thumb} alt="" width={112} height={63} loading="lazy" />
                <span className="who">
                  <strong>{r.title}</strong>
                  <small>{r.channel}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type VoiceRef = React.RefObject<Voice | null>;

function MyTurn({ stage, send, voice }: { stage: Extract<Stage, { phase: 'calling' }>; send: Send; voice: VoiceRef }) {
  const { id, title } = stage.entry;
  const left = useCountdown(stage.remainingMs, id);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);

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
      <button className="plain" onClick={() => send({ type: 'pass', id })}>Passar a vez ({left}s)</button>
    </div>
  );
}

function Listening({ stage, send, voice }: { stage: Extract<Stage, { phase: 'singing' }>; send: Send; voice: VoiceRef }) {
  const { entry: { id, title }, playing, listening } = stage;
  const [live, setLive] = useState({ score: 0, level: 0 });
  const heard = listening && voice.current !== null; // recarregou a página: perdeu o microfone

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
      <h1>{playing ? 'Solta a voz!' : 'Prepara...'}</h1>
      <div className="ring" style={{ '--level': heard ? live.level : 0 } as React.CSSProperties}>
        <b>{heard ? live.score : '--'}</b>
      </div>
      <p className="lead">{title}</p>
      <p>{heard ? 'Olha a letra na TV e deixa esta tela aberta.' : 'O celular não está escutando. A nota vem da galera.'}</p>
      <button className="plain" onClick={() => send({ type: 'finish', id })}>Encerrar a música</button>
    </div>
  );
}

const VOTES = ['Desafinou', 'Quase', 'Foi bem', 'Arrasou', 'Lendário'];

function Vote({ stage, vote, send }: { stage: Extract<Stage, { phase: 'voting' }>; vote: number | null; send: Send }) {
  const left = useCountdown(stage.remainingMs, stage.entry.id);
  return (
    <div className="full">
      <h1>{stage.entry.name} mandou bem?</h1>
      <div className="votes" role="group" aria-label="Teu voto">
        {VOTES.map((label, i) => (
          <button key={label} aria-pressed={vote === i + 1} onClick={() => send({ type: 'vote', id: stage.entry.id, value: i + 1 })}>
            <b>{i + 1}</b> {label}
          </button>
        ))}
      </div>
      <p role="status">{vote ? 'Voto contado. Dá pra mudar até acabar o tempo.' : 'Escolhe uma nota.'} {left}s</p>
    </div>
  );
}

function PhoneResult({ performance: p, mine }: { performance: Performance; mine: boolean }) {
  const revealed = useSuspense(p.id);
  return (
    <div className="full" role="status">
      <h1>{mine ? 'Tua nota' : p.name}</h1>
      <p className="giant">{!revealed ? '?' : p.score === null ? '--' : <CountUp to={p.score} />}</p>
      <p className="lead">{revealed ? verdict(p.score) : 'Rufem os tambores...'}</p>
    </div>
  );
}
