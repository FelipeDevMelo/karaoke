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
    const stop = new AbortController();
    let request = new AbortController();
    let retry = () => {};
    void (async () => {
      let v = 0;
      while (!stop.signal.aborted) {
        request = new AbortController();
        try {
          const res = await fetch(`/api/state?v=${v}`, {
            headers: token ? { 'x-token': token } : {},
            signal: AbortSignal.any([stop.signal, request.signal, AbortSignal.timeout(20_000)]),
          });
          if (!res.ok) throw new Error(String(res.status));
          const next: Snapshot = await res.json();
          v = next.v;
          setState(next);
          setOnline(true);
        } catch {
          if (stop.signal.aborted) return;
          v = 0;
          if (request.signal.aborted) continue; // acordou: pede o estado de novo, sem esperar
          setOnline(false);
          await new Promise<void>((r) => {
            retry = r;
            setTimeout(r, 1500);
          });
        }
      }
    })();

    // Com a tela bloqueada a conexão morre em silêncio. Ao desbloquear, não dá para esperar ela expirar:
    // a votação dura menos que isso.
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      request.abort();
      retry();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
    return () => {
      stop.abort();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('online', wake);
    };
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
/** Pódio: instante em que cada lugar aparece, do 3º ao 1º. */
const PODIUM_MS = [2500, 6000, 11_000];
export const podiumDelay = (place: number, count: number) => PODIUM_MS[3 - place]! - PODIUM_MS[3 - count]! + PODIUM_MS[0]!;
/** Duelo: as notas aparecem e, um instante depois, o vencedor. */
export const WINNER_MS = SUSPENSE_MS + 1700;

/** Vira true `ms` depois que `id` entra em cena. Mantém TV e celulares no mesmo suspense. */
export function useReveal(id: string, ms: number) {
  const [revealed, setRevealed] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setRevealed(id), ms);
    return () => clearTimeout(timer);
  }, [id, ms]);
  return revealed === id;
}
