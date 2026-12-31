'use client';
import { useEffect, useRef, useState } from 'react';

type Player = { destroy(): void; playVideo(): void };
type YT = {
  Player: new (el: HTMLElement, options: object) => Player;
  PlayerState: { ENDED: number; PLAYING: number };
};
declare global {
  interface Window {
    YT?: YT;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let api: Promise<YT> | undefined;
function loadApi() {
  return (api ??= new Promise<YT>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      api = undefined; // permite tentar de novo na próxima música
      script.remove();
      reject(new Error('iframe_api'));
    };
    document.head.append(script);
  }));
}

const START_TIMEOUT = 25_000;

type Props = { videoId: string; onPlaying(): void; onEnded(): void; onBroken(): void };

export function YouTubePlayer(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const events = useRef(props);
  events.current = props;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let player: Player | undefined;
    let gone = false, started = false;
    // A API troca o elemento por um iframe; usa um filho fora do controle do React.
    const mount = document.createElement('div');
    host.current!.append(mount);

    const slowTimer = setTimeout(() => setSlow(!started), 6000);
    const deadTimer = setTimeout(() => !started && !gone && events.current.onBroken(), START_TIMEOUT);

    loadApi().then(
      (yt) => {
        if (gone) return;
        player = new yt.Player(mount, {
          width: '100%',
          height: '100%',
          videoId: props.videoId,
          playerVars: { autoplay: 1, controls: 1, disablekb: 1, rel: 0, playsinline: 1, iv_load_policy: 3, hl: 'pt' },
          events: {
            onReady: (e: { target: Player }) => e.target.playVideo(),
            onStateChange: ({ data }: { data: number }) => {
              if (gone) return;
              if (data === yt.PlayerState.PLAYING) {
                started = true;
                setSlow(false);
                events.current.onPlaying();
              }
              if (data === yt.PlayerState.ENDED) events.current.onEnded();
            },
            onError: () => !gone && events.current.onBroken(),
          },
        });
      },
      () => !gone && events.current.onBroken(),
    );

    return () => {
      gone = true;
      clearTimeout(slowTimer);
      clearTimeout(deadTimer);
      player?.destroy();
      mount.remove();
    };
  }, [props.videoId]);

  return (
    <div className="video">
      <div ref={host} />
      {slow && <p className="video-note" role="status">Carregando o vídeo. Se ele não começar, clica no play.</p>}
    </div>
  );
}
