'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, Snapshot } from './types';

const TOKEN = 'karaoke.token';

export const readToken = () => {
  try {
    return localStorage.getItem(TOKEN);
  } catch {
    return null; // aba anônima com armazenamento bloqueado
  }
};
const writeToken = (token: string) => {
  try {
    localStorage.setItem(TOKEN, token);
  } catch {
    // segue só na memória
  }
};

export type Send = (action: Action) => Promise<string | null>;

/** Mantém o estado da festa sincronizado e envia ações. `send` devolve o texto do erro, ou null. */
export function useParty(withIdentity: boolean) {
  const [state, setState] = useState<Snapshot | null>(null);
  const [online, setOnline] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  useEffect(() => {
    if (withIdentity) setToken(readToken());
    setReady(true);
  }, [withIdentity]);

  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    void (async () => {
      let v = 0;
      while (!abort.signal.aborted) {
        try {
          const res = await fetch(`/api/state?v=${v}`, {
            headers: token ? { 'x-token': token } : {},
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(30_000)]),
          });
          if (!res.ok) throw new Error(String(res.status));
          const next: Snapshot = await res.json();
          v = next.v;
          setState(next);
          setOnline(true);
        } catch {
          if (abort.signal.aborted) return;
          setOnline(false);
          v = 0;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    })();
    return () => abort.abort();
  }, [ready, token]);

  const send: Send = useCallback(async (action) => {
    try {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(tokenRef.current ? { 'x-token': tokenRef.current } : {}) },
        body: JSON.stringify(action),
      });
      const data = await res.json();
      if (!res.ok) return data.error ?? 'Algo deu errado. Tenta de novo.';
      if (data.token) {
        writeToken(data.token);
        setToken(data.token);
      }
      return null;
    } catch {
      return 'Sem conexão com a festa. Tenta de novo.';
    }
  }, []);

  return { state, online, send };
}

/** Segundos restantes, contados a partir de quando o servidor informou `ms`. */
export function useCountdown(ms: number, key: string) {
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    const end = performance.now() + ms;
    const tick = () => setLeft(Math.max(0, end - performance.now()));
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
    // Reinicia só quando troca a etapa; cada voto também traz um `ms` novo, já descontado.
  }, [ms, key]);
  return Math.ceil(left / 1000);
}

export const SUSPENSE_MS = 3200;

/** A nota só aparece depois do rufar dos tambores, na TV e nos celulares. */
export function useSuspense(id: string) {
  const [revealed, setRevealed] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setRevealed(id), SUSPENSE_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return revealed === id;
}
