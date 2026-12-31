let ctx: AudioContext | undefined;
const context = () => (ctx ??= new AudioContext());

function tone(freq: number, at: number, length: number, gain = 0.12, type: OscillatorType = 'square') {
  const c = context();
  const osc = new OscillatorNode(c, { type, frequency: freq });
  const amp = new GainNode(c, { gain: 0 });
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + 0.01);
  amp.gain.setValueAtTime(gain, at + length * 0.6);
  amp.gain.linearRampToValueAtTime(0, at + length);
  osc.connect(amp).connect(c.destination);
  osc.start(at);
  osc.stop(at + length);
}

/** Rufar de tambores: batidas de ruído cada vez mais fortes. */
export function drumroll(ms: number) {
  const c = context();
  void c.resume();
  const length = Math.floor(c.sampleRate * 0.05);
  const noise = new AudioBuffer({ length, sampleRate: c.sampleRate });
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const seconds = ms / 1000;
  for (let t = 0; t < seconds; t += 0.055) {
    const amp = new GainNode(c, { gain: 0.05 + 0.2 * (t / seconds) });
    const hit = new AudioBufferSourceNode(c, { buffer: noise });
    hit.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: 1400 })).connect(amp).connect(c.destination);
    hit.start(c.currentTime + t);
  }
}

const NOTE = { G3: 196, C4: 261.6, E4: 329.6, G4: 392, C5: 523.3, E5: 659.3, G5: 784 };

export function fanfare(score: number) {
  const c = context();
  void c.resume();
  const t = c.currentTime;
  if (score >= 60) {
    [NOTE.G4, NOTE.G4, NOTE.G4].forEach((f, i) => tone(f, t + i * 0.13, 0.11));
    [NOTE.C5, NOTE.E5, NOTE.G5].forEach((f) => tone(f, t + 0.4, 1.2, 0.08));
    [NOTE.C4, NOTE.G3].forEach((f) => tone(f, t + 0.4, 1.2, 0.08, 'sawtooth'));
  } else if (score >= 30) {
    [NOTE.C4, NOTE.E4, NOTE.G4].forEach((f, i) => tone(f, t + i * 0.16, 0.2));
  } else {
    [311, 293.7, 277.2, 261.6].forEach((f, i) => tone(f, t + i * 0.32, i === 3 ? 0.9 : 0.28, 0.12, 'sawtooth'));
  }
}

/** "Pam-pam-pam-paaam": chama a próxima pessoa ao palco. */
export function callJingle() {
  const c = context();
  void c.resume();
  const t = c.currentTime;
  [NOTE.C5, NOTE.G4, NOTE.C5].forEach((f, i) => tone(f, t + i * 0.16, 0.14, 0.1));
  [NOTE.E5, NOTE.C5, NOTE.G4].forEach((f) => tone(f, t + 0.48, 0.7, 0.07));
}

/** Duas batidas graves e um acorde tenso: vai ter duelo. */
export function duelJingle() {
  const c = context();
  void c.resume();
  const t = c.currentTime;
  [0, 0.28].forEach((at) => {
    tone(65.4, t + at, 0.24, 0.3, 'sawtooth');
    tone(98, t + at, 0.24, 0.2, 'sawtooth');
  });
  [220, 261.6, 311.1].forEach((f) => tone(f, t + 0.6, 1.1, 0.09, 'sawtooth'));
}

/** Sininho para a galera pegar o celular e votar. */
export function voteBell() {
  const c = context();
  void c.resume();
  [0, 0.5].forEach((at) => {
    tone(1046.5, c.currentTime + at, 0.4, 0.16, 'sine');
    tone(1318.5, c.currentTime + at + 0.12, 0.5, 0.16, 'sine');
  });
}

/** Revelação de cada degrau do pódio. */
export function step(place: number) {
  if (place === 1) return fanfare(100);
  const c = context();
  void c.resume();
  [NOTE.G4, NOTE.C5].forEach((f, i) => tone(f, c.currentTime + i * 0.14, 0.3, 0.1));
}
