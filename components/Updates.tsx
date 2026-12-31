'use client';
import { useEffect, useState } from 'react';
import { useReveal } from '@/lib/client';

export type Update = { updated: boolean } & (
  | { status: 'checking' | 'latest' | 'failed' }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready' | 'installing'; version: string }
);

declare global {
  interface Window {
    /** Só existe no executável (electron/preload.cjs). */
    updates?: { watch(listener: (update: Update) => void): () => void; check(): void; install(): void };
  }
}

export function useUpdate() {
  const [update, setUpdate] = useState<Update | null>(null);
  const old = useReveal('updated', 30_000);
  useEffect(() => window.updates?.watch(setUpdate), []);
  return update && { ...update, updated: update.updated && !old };
}

const InstallButton = () => <button onClick={() => window.updates?.install()}>Atualizar agora</button>;

function Download({ version, percent }: { version: string; percent: number }) {
  return (
    <div className="download">
      <span><strong>Baixando a versão {version}</strong> <b>{percent}%</b></span>
      <progress max={100} value={percent} aria-label={`Baixando a versão ${version}`} />
    </div>
  );
}

export const hasNews = (update: Update | null) =>
  Boolean(update && (update.updated || update.status === 'downloading' || update.status === 'ready'));

/** Aviso na tela inicial: só aparece quando há algo para contar. */
export function UpdateCard({ update }: { update: Update | null }) {
  if (update?.status === 'downloading') {
    return <div className="update"><Download {...update} /></div>;
  }
  if (update?.status === 'ready') {
    return (
      <div className="update ready" role="status">
        <p>
          <strong>Versão {update.version} pronta!</strong>
          <small>Fecha e abre sozinho. O QR Code muda.</small>
        </p>
        <InstallButton />
      </div>
    );
  }
  if (update?.updated) {
    return <p className="update" role="status"><strong>Tudo certo! O karaokê foi atualizado pra versão {process.env.VERSAO}.</strong></p>;
  }
  return null;
}

const NEWS = {
  checking: 'Procurando versão nova...',
  latest: 'É a mais nova.',
  failed: 'Não consegui buscar a versão nova. Confere a internet.',
};

export function UpdateSettings({ update }: { update: Update | null }) {
  return (
    <div className="version">
      <p role="status">
        Versão {process.env.VERSAO}. {update && (update.status in NEWS ? NEWS[update.status as keyof typeof NEWS]
          : update.status === 'ready' && `A ${update.version} está pronta: o app fecha e abre sozinho.`)}
      </p>
      {update?.status === 'downloading' && <Download {...update} />}
      {update?.status === 'ready' && <InstallButton />}
      {(update?.status === 'latest' || update?.status === 'failed') && (
        <button className="plain" onClick={() => window.updates?.check()}>
          {update.status === 'failed' ? 'Tentar de novo' : 'Procurar atualização'}
        </button>
      )}
    </div>
  );
}

export function Installing({ version }: { version: string }) {
  return (
    <div className="center" role="status">
      <h1>Atualizando o karaokê</h1>
      <p className="verdict">Versão {version}</p>
      <p className="lead">Ele fecha e abre sozinho daqui a pouco. Não precisa mexer em nada.</p>
    </div>
  );
}
