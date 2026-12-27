import { fancyRuntime } from './runtime';

type ChimeKind = 'light' | 'burst' | 'seal' | 'soft';

let ctx: AudioContext | null = null;

const getCtx = (): AudioContext | null => {
  if (fancyRuntime.muted) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};

const bell = (ac: AudioContext, freq: number, at: number, dur: number, peak: number) => {
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  gain.connect(ac.destination);

  const o1 = ac.createOscillator();
  o1.type = 'sine';
  o1.frequency.setValueAtTime(freq, at);
  o1.connect(gain);

  const o2 = ac.createOscillator();
  const g2 = ac.createGain();
  o2.type = 'sine';
  o2.frequency.setValueAtTime(freq * 2.0, at);
  g2.gain.setValueAtTime(0.28, at);
  g2.gain.exponentialRampToValueAtTime(0.001, at + dur * 0.55);
  o2.connect(g2);
  g2.connect(gain);

  o1.start(at);
  o2.start(at);
  o1.stop(at + dur + 0.05);
  o2.stop(at + dur + 0.05);
};

export const playChime = (kind: ChimeKind) => {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  if (kind === 'light') {
    [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((f, i) => bell(ac, f, t + i * 0.095, 1.8, 0.055));
  } else if (kind === 'burst') {
    [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => bell(ac, f, t + i * 0.055, 1.3, 0.045));
  } else if (kind === 'seal') {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.14);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.2);
    bell(ac, 587.33, t + 0.08, 1.4, 0.05);
    bell(ac, 880.0, t + 0.16, 1.5, 0.045);
  } else {
    bell(ac, 880, t, 0.9, 0.03);
  }
};
