'use client';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { SUSPENSE_MS, useCountdown, useParty, useReveal, type Send } from '@/lib/client';
import { callJingle, drumroll, fanfare, voteBell } from '@/lib/fanfare';
import { verdict } from '@/lib/score';
import { namesOf, onMic, REACTIONS, type Live, type Result, type Snapshot, type Stage } from '@/lib/types';
import { breakdown, DuelResult, Split, Versus } from './Duel';
import { PodiumScene } from './PodiumScene';
import { Confetti, CountUp, Mic, Queue, Ranking } from './shared';
import { hasNews, Installing, UpdateCard, UpdateSettings, useUpdate, type Update } from './Updates';
import { YouTubePlayer } from './YouTubePlayer';

export function Tv() {
  const { state, send } = useParty(false);
  const [lit, setLit] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);
  const update = useUpdate();

  // No executável o som é liberado sozinho; no navegador, só depois de um clique.
  const inApp = typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron');
  useEffect(() => {
    if (!inApp) return;
    setLit(true);
    void send({ type: 'on' });
  }, [inApp, send]);

  if (!state) return <main className="tv"><p className="boot">Ligando o karaokê...</p></main>;

  if (!lit && !inApp) {
    return (
      <main className="tv">
        <div className="boot">
          <Mic className="mic" />
          <button
            className="big"
            autoFocus
            onClick={() => {
              setLit(true);
              void send({ type: 'on' });
            }}
          >
            Ligar o karaokê
          </button>
        </div>
      </main>
    );
  }

  if (update?.status === 'installing') return <main className="tv"><Installing version={update.version} /></main>;

  const { stage } = state;
  const duel = ('entry' in stage && stage.entry.mode === 'duel') || (stage.phase === 'result' && stage.result.mode === 'duel');
  return (
    <main className={`tv ${stage.phase} ${duel ? 'duel' : ''}`}>
      <Scene state={state} send={send} update={update} />
      <nav className="host" aria-label="Controles da TV">
        {stage.phase !== 'idle' && (
          <button onClick={() => send({ type: 'skip' })}>{stage.phase === 'podium' ? 'Voltar pra festa' : 'Pular'}</button>
        )}
        {!inApp && <button onClick={toggleFullscreen}>Tela cheia</button>}
        <button onClick={() => settings.current?.showModal()}>Configurar</button>
        {inApp && <button onClick={() => window.close()}>Sair</button>}
      </nav>
      <Settings ref={settings} send={send} update={update} />
    </main>
  );
}

const toggleFullscreen = () =>
  void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

type SceneProps = { state: Snapshot; send: Send; update: Update | null };

function Scene({ state, send, update }: SceneProps) {
  const { stage } = state;
  switch (stage.phase) {
    case 'singing':
      return <Singing key={`${stage.entry.id}-${stage.turn}`} state={state} stage={stage} send={send} />;
    case 'result':
      return stage.result.mode === 'duel'
        ? <DuelResult key={stage.result.id} result={stage.result} />
        : <SoloResult key={stage.result.id} result={stage.result} />;
    case 'voting':
      return <Voting key={stage.entry.id} stage={stage} />;
    case 'podium':
      return <PodiumScene podium={stage.podium} />;
    case 'calling':
      if (stage.entry.mode === 'duel') return <Versus key={`${stage.entry.id}-${stage.turn}`} stage={stage} send={send} />;
  }
  return <Lobby state={state} send={send} update={update} />;
}

function Join({ url }: { url: string | null }) {
  return url ? (
    <QRCodeSVG className="qr" value={url} size={512} marginSize={2} title="QR Code para entrar na festa" />
  ) : (
    <div className="qr wait" role="status">Criando o link da festa. Leva até 1 minuto e precisa de internet.</div>
  );
}

function Lobby({ state, send, update }: SceneProps) {
  const { stage, queue, ranking, url, players } = state;
  // Quantas linhas cabem sem empurrar o rodapé para fora da tela.
  const rows = hasNews(update) ? 4 : 5;
  const next = Math.min(queue.length, rows - 3);
  return (
    <div className="lobby">
      <section className="marquee">
        {stage.phase === 'calling' ? <Calling key={stage.entry.id} stage={stage} send={send} />
          : stage.phase === 'notice' ? <h1 className="notice" role="status">{stage.text}</h1>
            : (
              <>
                <h1>Quem vai cantar?</h1>
                <p className="lead">Aponta a câmera do celular pro QR Code, escolhe a música e entra na fila.</p>
              </>
            )}
        <div className="entry">
          <Join url={url} />
          <Mic className="mic" />
        </div>
        {url && <p className="hint">Não abriu? Desliga o Wi-Fi do celular e lê de novo.</p>}
      </section>
      <section className="board">
        <div className="lists">
          <h2>Ranking da noite</h2>
          <Ranking rows={ranking} limit={next ? rows - next : rows + 1} />
          {queue.length > 0 && (
            <>
              <h2>Próximos</h2>
              <Queue items={queue} host limit={next} onRemove={(id) => send({ type: 'remove', id })} />
            </>
          )}
        </div>
        <UpdateCard update={update} />
        <div className="crowd">
          <span>{players === 1 ? '1 pessoa na festa' : `${players} pessoas na festa`}</span>
          {ranking.length > 0 && <button onClick={() => send({ type: 'podium' })}>Encerrar a festa</button>}
        </div>
      </section>
    </div>
  );
}

type CallingStage = Extract<Stage, { phase: 'calling' }>;

function Calling({ stage, send }: { stage: CallingStage; send: Send }) {
  const { entry, ready } = stage;
  const left = useCountdown(stage.remainingMs, entry.id);
  useEffect(() => callJingle(), []);
  const here = entry.singers.filter((s) => ready.includes(s.id));
  return (
    <>
      <h1 className={entry.mode === 'duet' ? 'pair' : undefined} role="status">
        {entry.mode === 'duet' ? `${namesOf(entry.singers)}, é a vez de vocês!` : `${entry.singers[0]!.name}, é tua vez!`}
      </h1>
      <p className="lead">{entry.title}</p>
      <p className="lead">
        {here.length ? `${namesOf(here)} já tá no palco. Falta a dupla tocar em Cantar.` : 'Pega o microfone e toca em Cantar no celular.'}{' '}
        Faltam <b>{left}s</b>.{' '}
        <button className="plain" onClick={() => send({ type: 'ready', id: entry.id, listening: false })}>
          {here.length ? 'Começar assim mesmo' : 'Começar sem o celular'}
        </button>
      </p>
    </>
  );
}

const BARS = 9;

function Meter({ level, label }: { level: number; label: string }) {
  return (
    <div className="gauge" aria-hidden="true">
      <div className="meter">
        {Array.from({ length: BARS }, (_, i) => (
          <i key={i} className={level > i / BARS ? 'on' : ''} style={{ height: `${30 + (70 * i) / (BARS - 1)}%` }} />
        ))}
      </div>
      <small>{label}</small>
    </div>
  );
}

function Singing({ state, stage, send }: { state: Snapshot; stage: Extract<Stage, { phase: 'singing' }>; send: Send }) {
  const { entry, turn, listening, toBeat } = stage;
  const [voices, setVoices] = useState<Live['voices']>({});
  const [reactions, setReactions] = useState<Live['reactions']>([]);

  useEffect(() => {
    let last = 0;
    const timer = setInterval(async () => {
      try {
        const live: Live = await (await fetch(`/api/live?since=${last}`)).json();
        last = live.last;
        setVoices(live.voices);
        if (live.reactions.length) setReactions((now) => [...now, ...live.reactions].slice(-30));
      } catch {
        // próxima leitura resolve
      }
    }, 350);
    return () => clearInterval(timer);
  }, []);

  const singers = onMic(entry, turn);
  const heard = singers.filter((s) => listening.includes(s.id));
  const scores = heard.map((s) => voices[s.id]?.score ?? 0);
  const next = state.queue[0];
  const rival = entry.singers[1 - turn];
  const note = entry.mode === 'duel'
    ? toBeat !== null ? `Duelo: ${rival!.name} fez ${toBeat}. Dá pra passar?`
      : turn === 0 ? `Duelo: depois canta ${rival!.name}` : `Duelo contra ${rival!.name}`
    : next ? `Depois: ${namesOf(next.singers)}` : 'Fila vazia: lê o QR Code e escolhe a próxima';

  return (
    <div className="singing-view">
      <YouTubePlayer
        videoId={entry.videoId}
        onPlaying={() => send({ type: 'playing', id: entry.id })}
        onEnded={() => send({ type: 'ended', id: entry.id })}
        onBroken={() => send({ type: 'broken', id: entry.id })}
      />
      <footer>
        <div className="now">
          <strong>{namesOf(singers)}</strong>
          <small>{note}</small>
        </div>
        <div className="reactions" aria-hidden="true">
          {reactions.map(({ n, kind }) => (
            <span
              key={n}
              style={{ left: `${(n * 37) % 86}%` }}
              onAnimationEnd={() => setReactions((now) => now.filter((r) => r.n !== n))}
            >
              {REACTIONS[kind]?.icon}
            </span>
          ))}
        </div>
        {heard.length ? (
          <>
            {heard.map((s) => <Meter key={s.id} level={voices[s.id]?.level ?? 0} label={heard.length > 1 ? s.name : 'Voz'} />)}
            <div className="gauge">
              <b className="live">{Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}</b>
              <small>Nota</small>
            </div>
          </>
        ) : (
          <small className="crowd-only">Celular sem escutar: a nota é só da galera</small>
        )}
        {state.url && <Join url={state.url} />}
      </footer>
    </div>
  );
}

function Voting({ stage }: { stage: Extract<Stage, { phase: 'voting' }> }) {
  const { entry } = stage;
  const left = useCountdown(stage.remainingMs, entry.id);
  useEffect(() => voteBell(), []);
  const count = `Vota pelo celular. ${stage.votes} de ${stage.voters} já votaram.`;
  if (entry.mode === 'duel') {
    return (
      <Split singers={entry.singers} badge={String(left)} footer={count} title="Galera, quem levou esse duelo?">
        {() => null}
      </Split>
    );
  }
  return (
    <div className="center">
      <h1 role="status">Galera, que nota {namesOf(entry.singers)} {entry.singers.length > 1 ? 'merecem' : 'merece'}?</h1>
      <p className="giant">{left}</p>
      <p className="lead">{count}</p>
    </div>
  );
}

function SoloResult({ result }: { result: Result }) {
  const p = result.performances[0]!;
  const revealed = useReveal(result.id, SUSPENSE_MS);
  useEffect(() => drumroll(SUSPENSE_MS), []);
  useEffect(() => {
    if (revealed && p.score !== null) fanfare(p.score);
  }, [revealed, p.score]);

  if (!revealed) {
    return (
      <div className="center">
        <h1>E a nota de {namesOf(p.singers)} é...</h1>
        <p className="giant shake" aria-hidden="true">?</p>
      </div>
    );
  }
  return (
    <div className="center revealed" role="status">
      {(p.score ?? 0) >= 90 && <Confetti />}
      <h1>{namesOf(p.singers)}</h1>
      <p className="giant">{p.score === null ? '--' : <CountUp to={p.score} />}</p>
      <p className="verdict">{verdict(p.score)}</p>
      <p className="lead">{breakdown(p)}</p>
    </div>
  );
}

type SettingsProps = { ref: React.RefObject<HTMLDialogElement | null>; send: Send; update: Update | null };

function Settings({ ref, send, update }: SettingsProps) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<'points' | 'all' | null>(null);

  async function saveKey(form: FormData) {
    setBusy(true);
    try {
      const res = await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: form.get('key') }),
      });
      setNote(res.ok ? 'Chave salva. A busca já funciona nos celulares.' : (await res.json()).error);
    } catch {
      setNote('Não consegui salvar. Tenta de novo.');
    }
    setBusy(false);
  }

  return (
    <dialog ref={ref} onClose={() => { setNote(''); setSure(null); }} aria-labelledby="settings-title">
      <h2 id="settings-title">Configurar</h2>
      <form onSubmit={(e) => { e.preventDefault(); void saveKey(new FormData(e.currentTarget)); }}>
        <label htmlFor="key">Chave da busca do YouTube</label>
        <p>
          Grátis e só precisa uma vez. Em console.cloud.google.com, cria um projeto, ativa a
          YouTube Data API v3 e gera uma chave de API. Sem ela, dá pra colar o link do vídeo.
        </p>
        <div className="row">
          <input id="key" name="key" type="password" autoComplete="off" required placeholder="Cola a chave aqui" />
          <button disabled={busy}>{busy ? 'Testando...' : 'Salvar'}</button>
        </div>
        <p role="status">{note}</p>
      </form>
      <div className="row between">
        {sure ? (
          <button className="danger" onClick={() => { void send({ type: 'reset', queue: sure === 'all' }); ref.current?.close(); }}>
            {sure === 'all' ? 'Apagar pessoas, pontos e fila mesmo' : 'Apagar todos os pontos mesmo'}
          </button>
        ) : (
          <>
            <button className="plain" onClick={() => setSure('points')}>Zerar só os pontos</button>
            <button className="plain" onClick={() => setSure('all')}>Começar festa nova</button>
          </>
        )}
        <button className="plain" onClick={() => ref.current?.close()}>Fechar</button>
      </div>
      <UpdateSettings update={update} />
    </dialog>
  );
}
