'use client';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { SUSPENSE_MS, useCountdown, useParty, useSuspense, type Send } from '@/lib/client';
import { drumroll, fanfare } from '@/lib/fanfare';
import { verdict } from '@/lib/score';
import type { Performance, Snapshot, Stage } from '@/lib/types';
import { CountUp, Mic, Queue, Ranking } from './shared';
import { YouTubePlayer } from './YouTubePlayer';

export function Tv() {
  const { state, send } = useParty(false);
  const [lit, setLit] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);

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

  const { stage } = state;
  return (
    <main className={`tv ${stage.phase}`}>
      <Scene state={state} send={send} />
      <nav className="host" aria-label="Controles da TV">
        {stage.phase !== 'idle' && <button onClick={() => send({ type: 'skip' })}>Pular</button>}
        {!inApp && <button onClick={toggleFullscreen}>Tela cheia</button>}
        <button onClick={() => settings.current?.showModal()}>Configurar</button>
        {inApp && <button onClick={() => window.close()}>Sair</button>}
      </nav>
      <Settings ref={settings} send={send} />
    </main>
  );
}

const toggleFullscreen = () =>
  void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

function Scene({ state, send }: { state: Snapshot; send: Send }) {
  const { stage } = state;
  switch (stage.phase) {
    case 'singing':
      return <Singing key={stage.entry.id} state={state} stage={stage} send={send} />;
    case 'result':
      return <Result key={stage.performance.id} performance={stage.performance} />;
    case 'voting':
      return <Voting stage={stage} />;
    default:
      return <Lobby state={state} send={send} />;
  }
}

function Join({ url }: { url: string | null }) {
  return url ? (
    <QRCodeSVG className="qr" value={url} size={512} marginSize={2} title="QR Code para entrar na festa" />
  ) : (
    <div className="qr wait" role="status">Criando o link da festa. Leva até 1 minuto e precisa de internet.</div>
  );
}

function Lobby({ state, send }: { state: Snapshot; send: Send }) {
  const { stage, queue, ranking, url, players } = state;
  return (
    <div className="lobby">
      <section className="marquee">
        {stage.phase === 'calling' ? <Calling stage={stage} send={send} />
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
        <h2>Ranking da noite</h2>
        <Ranking rows={ranking} limit={queue.length ? 5 : 8} />
        {queue.length > 0 && (
          <>
            <h2>Próximos</h2>
            <Queue items={queue} host limit={4} onRemove={(id) => send({ type: 'remove', id })} />
          </>
        )}
        <p className="crowd">{players === 1 ? '1 pessoa na festa' : `${players} pessoas na festa`}</p>
      </section>
    </div>
  );
}

function Calling({ stage, send }: { stage: Extract<Stage, { phase: 'calling' }>; send: Send }) {
  const left = useCountdown(stage.remainingMs, stage.entry.id);
  return (
    <>
      <h1 role="status">{stage.entry.name}, é tua vez!</h1>
      <p className="lead">{stage.entry.title}</p>
      <p className="lead">
        Pega o microfone e toca em Cantar no celular. Faltam <b>{left}s</b>.{' '}
        <button className="plain" onClick={() => send({ type: 'ready', id: stage.entry.id, listening: false })}>
          Começar sem o celular
        </button>
      </p>
    </>
  );
}

const BARS = 9;

function Singing({ state, stage, send }: { state: Snapshot; stage: Extract<Stage, { phase: 'singing' }>; send: Send }) {
  const { entry, listening } = stage;
  const [live, setLive] = useState<{ score: number | null; level: number }>({ score: null, level: 0 });

  useEffect(() => {
    if (!listening) return;
    const timer = setInterval(async () => {
      try {
        setLive(await (await fetch('/api/live')).json());
      } catch {
        // próxima leitura resolve
      }
    }, 400);
    return () => clearInterval(timer);
  }, [listening]);

  const next = state.queue[0];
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
          <strong>{entry.name}</strong>
          <small>{next ? `Depois: ${next.name}` : 'Fila vazia: lê o QR Code e escolhe a próxima'}</small>
        </div>
        {listening ? (
          <>
            <div className="gauge" aria-hidden="true">
              <div className="meter">
                {Array.from({ length: BARS }, (_, i) => (
                  <i key={i} className={live.level > i / BARS ? 'on' : ''} style={{ height: `${30 + (70 * i) / (BARS - 1)}%` }} />
                ))}
              </div>
              <small>Voz</small>
            </div>
            <div className="gauge">
              <b className="live">{live.score ?? 0}</b>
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
  const left = useCountdown(stage.remainingMs, stage.entry.id);
  return (
    <div className="center">
      <h1 role="status">Galera, que nota {stage.entry.name} merece?</h1>
      <p className="giant">{left}</p>
      <p className="lead">Vota pelo celular. {stage.votes} de {stage.voters} já votaram.</p>
    </div>
  );
}

function Result({ performance: p }: { performance: Performance }) {
  const revealed = useSuspense(p.id);
  useEffect(() => drumroll(SUSPENSE_MS), []);
  useEffect(() => {
    if (revealed && p.score !== null) fanfare(p.score);
  }, [revealed, p.score]);

  if (!revealed) {
    return (
      <div className="center">
        <h1>E a nota de {p.name} é...</h1>
        <p className="giant shake" aria-hidden="true">?</p>
      </div>
    );
  }
  return (
    <div className="center revealed" role="status">
      <h1>{p.name}</h1>
      <p className="giant">{p.score === null ? '--' : <CountUp to={p.score} />}</p>
      <p className="verdict">{verdict(p.score)}</p>
      <p className="lead">
        {p.app !== null && `App ${p.app}`}
        {p.app !== null && p.crowd !== null && ' e '}
        {p.crowd !== null && `galera ${p.crowd}`}
      </p>
    </div>
  );
}

function Settings({ ref, send }: { ref: React.RefObject<HTMLDialogElement | null>; send: Send }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);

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
    <dialog ref={ref} onClose={() => { setNote(''); setSure(false); }} aria-labelledby="settings-title">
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
          <button className="danger" onClick={() => { void send({ type: 'reset' }); ref.current?.close(); }}>
            Apagar ranking e fila mesmo
          </button>
        ) : (
          <button className="plain" onClick={() => setSure(true)}>Começar festa nova</button>
        )}
        <button className="plain" onClick={() => ref.current?.close()}>Fechar</button>
      </div>
      <small>Versão {process.env.VERSAO}. As atualizações se instalam sozinhas quando o app fecha.</small>
    </dialog>
  );
}
