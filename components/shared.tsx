'use client';
import { useEffect, useState } from 'react';
import { namesOf, type Mode, type QueueItem, type RankingRow } from '@/lib/types';

export function Mic({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 420" aria-hidden="true">
      <path d="M66 168h68l-14 226a20 20 0 0 1-40 0z" fill="#14123a" />
      <path d="M104 168h30l-14 226a20 20 0 0 1-20 20z" fill="#2a2766" />
      <rect x="92" y="218" width="16" height="42" rx="8" fill="#ffd21f" />
      <rect x="52" y="138" width="96" height="38" rx="8" fill="#14123a" />
      <circle cx="100" cy="78" r="74" fill="#ff4b3e" />
      <path d="M100 4a74 74 0 0 1 0 148c30-18 44-44 44-74S130 22 100 4z" fill="#d9342b" />
      <g fill="none" stroke="#14123a" strokeWidth="5" opacity=".55">
        <path d="M28 60h144M28 96h144M72 10v136M128 10v136M100 4v148" />
      </g>
      <rect x="22" y="70" width="156" height="17" rx="6" fill="#fff" />
    </svg>
  );
}

const MEDALS = [
  { name: 'ouro', face: '#ffd21f', rim: '#d99a00' },
  { name: 'prata', face: '#e8ecf4', rim: '#9aa5ba' },
  { name: 'bronze', face: '#e8935a', rim: '#a8592a' },
];

export function Medal({ place }: { place: number }) {
  const { name, face, rim } = MEDALS[place - 1]!;
  return (
    <svg className="place medal" viewBox="0 0 40 52" role="img" aria-label={`${place}º lugar, medalha de ${name}`}>
      <path d="M6 0h12l8 22H14z" fill="#ff4b3e" />
      <path d="M34 0H22l-8 22h12z" fill="#fff" />
      <circle cx="20" cy="34" r="18" fill={rim} />
      <circle cx="20" cy="34" r="14" fill={face} />
      <text x="20" y="41.5" textAnchor="middle" fontSize="21" fill="#14123a">{place}</text>
    </svg>
  );
}

export function Ranking({ rows, meId, limit = 8 }: { rows: RankingRow[]; meId?: string; limit?: number }) {
  if (!rows.length) return <p className="empty">Ninguém cantou ainda. A primeira nota já sai em primeiro lugar!</p>;
  return (
    <ol className="ranking">
      {rows.slice(0, limit).map((row, i) => (
        <li key={row.playerId} aria-current={row.playerId === meId || undefined}>
          {i < MEDALS.length ? <Medal place={i + 1} /> : <b className="place">{i + 1}º</b>}
          <span className="who">
            <strong>{row.name}</strong>
            <small>{row.partner ? `Com ${row.partner}: ${row.title}` : row.title}</small>
          </span>
          <b className="points">{row.score}</b>
        </li>
      ))}
    </ol>
  );
}

const MODE_LABEL: Record<Mode, string> = { solo: '', duel: 'Duelo: ', duet: 'Dueto: ' };

type QueueProps = { items: QueueItem[]; meId?: string; host?: boolean; limit?: number; onRemove(id: string): void };

export function Queue({ items, meId, host, limit = 50, onRemove }: QueueProps) {
  const isMine = (item: QueueItem) => item.singers.some((s) => s.id === meId);
  return (
    <ol className="queue">
      {items.slice(0, limit).map((item) => (
        <li key={item.id} aria-current={isMine(item) || undefined}>
          <span className="who">
            <strong>{item.mode === 'duel' ? item.singers.map((s) => s.name).join(' x ') : namesOf(item.singers)}</strong>
            <small>{MODE_LABEL[item.mode]}{item.title}</small>
          </span>
          {(host || isMine(item)) && (
            <button className="plain" onClick={() => onRemove(item.id)} aria-label={`Tirar ${item.title} da fila`}>
              Tirar
            </button>
          )}
        </li>
      ))}
      {items.length > limit && <li className="more">e mais {items.length - limit}</li>}
    </ol>
  );
}

/** Conta de 0 até a nota. */
export function CountUp({ to }: { to: number }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setValue(to);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const p = Math.min(1, (now - start) / 1100);
      setValue(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return <span aria-label={String(to)}>{value}</span>;
}

const CONFETTI = ['#ffd21f', '#ff4b3e', '#ffffff', '#7fd8ff'];

/** Posições fixas (sem sorteio) para servidor e navegador desenharem igual. */
export function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 70 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: CONFETTI[i % CONFETTI.length],
            animationDelay: `${((i * 53) % 100) / 40}s`,
            animationDuration: `${2.6 + ((i * 29) % 20) / 10}s`,
          }}
        />
      ))}
    </div>
  );
}
