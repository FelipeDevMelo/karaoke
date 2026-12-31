'use client';
import { useState } from 'react';
import type { Send } from '@/lib/client';
import type { Mode, Singer } from '@/lib/types';
import { kindOf, parseVideoId, type VideoResult } from '@/lib/youtube';

export function Search({ people, send }: { people: Singer[]; send: Send }) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<VideoResult[] | null>(null);
  const [picked, setPicked] = useState<VideoResult | null>(null);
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
    setPicked(null);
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

  async function add({ videoId, title }: VideoResult, mode: Mode, partner?: Singer) {
    setBusy(true);
    const error = await send({ type: 'add', videoId, title, mode, partnerId: partner?.id });
    setBusy(false);
    setNote(error ?? (partner
      ? `Convite enviado. Quando ${partner.name} aceitar, vocês entram na fila.`
      : 'Tá na fila! Fica de olho na TV, ela chama na tua vez.'));
    if (error) return;
    setPicked(null);
    setResults(null);
    setText('');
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
          <button disabled={busy}>{busy ? 'Espera' : 'Buscar'}</button>
        </div>
      </form>
      {note && <p role="status">{note}</p>}
      {link && <a className="big" href={link} target="_blank" rel="noreferrer">Procurar no YouTube</a>}
      {picked && (
        <Pick key={picked.videoId} video={picked} people={people} busy={busy} onBack={() => setPicked(null)} onChoose={add} />
      )}
      {!picked && results && (
        <ul className="results">
          {results.map((r) => (
            <li key={r.videoId}>
              <button onClick={() => (setNote(null), setPicked(r))} disabled={busy}>
                <Video video={r} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Video({ video }: { video: VideoResult }) {
  const kind = kindOf(video);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={video.thumb} alt="" width={112} height={63} loading="lazy" />
      <span className="who">
        <strong>{video.title}</strong>
        <small>{video.channel}</small>
        {kind === 'karaoke' && <em className="tag">Karaokê</em>}
        {kind === 'voice' && <em className="tag voice">Tem a voz do cantor</em>}
      </span>
    </>
  );
}

type PickProps = {
  video: VideoResult;
  people: Singer[];
  busy: boolean;
  onBack(): void;
  onChoose(video: VideoResult, mode: Mode, partner?: Singer): void;
};

function Pick({ video, people, busy, onBack, onChoose }: PickProps) {
  const [mode, setMode] = useState<'duel' | 'duet' | null>(null);
  return (
    <div className="pick">
      <div className="video-card"><Video video={video} /></div>
      {kindOf(video) === 'voice' && <p>O celular pode ouvir o cantor original e a nota fica menos justa. Se achar uma versão karaokê, é melhor.</p>}
      {mode ? (
        <>
          <h3>{mode === 'duel' ? 'Desafiar quem?' : 'Cantar com quem?'}</h3>
          <div className="people">
            {people.map((p) => <button key={p.id} disabled={busy} onClick={() => onChoose(video, mode, p)}>{p.name}</button>)}
          </div>
          <button className="plain" onClick={() => setMode(null)}>Voltar</button>
        </>
      ) : (
        <>
          <button className="big" disabled={busy} onClick={() => onChoose(video, 'solo')}>Cantar sozinho</button>
          {people.length > 0 ? (
            <div className="modes">
              <button disabled={busy} onClick={() => setMode('duel')}>
                <strong>Duelo</strong>
                <small>Um depois do outro. A galera escolhe quem venceu.</small>
              </button>
              <button disabled={busy} onClick={() => setMode('duet')}>
                <strong>Dueto</strong>
                <small>Os dois juntos. A nota vale pra dupla.</small>
              </button>
            </div>
          ) : (
            <p>Quando mais gente entrar na festa, dá pra fazer duelo e dueto.</p>
          )}
          <button className="plain" onClick={onBack}>Escolher outra</button>
        </>
      )}
    </div>
  );
}
