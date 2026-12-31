import { detectPitch, hzToMidi, rms } from './pitch';
import { createGate, createScorer } from './score';

export type Voice = {
  /** Começa a valer nota (a música começou a tocar na TV). */
  start(): void;
  read(): { score: number; level: number };
  stop(): void;
};

/**
 * Abre o microfone e avalia a voz no próprio celular: nenhum áudio é enviado.
 * Precisa ser chamada dentro de um toque, senão o iOS deixa o áudio suspenso.
 */
export async function openVoice(): Promise<Voice> {
  const ctx = new AudioContext();
  void ctx.resume();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // Os filtros de chamada telefônica cortam canto e mexem no volume.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (cause) {
    void ctx.close();
    throw cause;
  }

  const analyser = new AnalyserNode(ctx, { fftSize: 2048 });
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  const scorer = createScorer();
  const gate = createGate();
  let scoring = false, level = 0;
  let last = performance.now();

  // Com a tela bloqueada o navegador para de ouvir, então segura ela acesa.
  let lock: WakeLockSentinel | undefined;
  const keepAwake = () => {
    if (document.visibilityState !== 'visible') return;
    void ctx.resume();
    navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {});
  };
  keepAwake();
  document.addEventListener('visibilitychange', keepAwake);

  const timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now;
    analyser.getFloatTimeDomainData(buffer);
    const loudness = rms(buffer);
    level = Math.max(Math.min(1, loudness * 5), level * 0.8);
    if (!scoring) return;
    const hz = gate(dt, loudness) ? detectPitch(buffer, ctx.sampleRate) : null;
    scorer.add(dt, hz === null ? null : hzToMidi(hz));
  }, 40);

  return {
    start() {
      scoring = true;
    },
    read: () => ({ score: scorer.value(), level }),
    stop() {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', keepAwake);
      void lock?.release();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
