const SFX_STORAGE_KEY = "drama_battle_sfx_v1";

let audioCtx = null;
let sfxEnabled = true;

try {
  const saved = localStorage.getItem(SFX_STORAGE_KEY);
  if (saved === "0") sfxEnabled = false;
} catch (_e) {}

function ensureCtx() {
  if (!sfxEnabled) return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch (_e) {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration = 0.08, type = "sine", gainVal = 0.09, delay = 0, endFreq = 0) {
  const ctx = ensureCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
  }
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(gainVal, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.01);
}

export const sfx = {
  isEnabled() {
    return sfxEnabled;
  },
  setEnabled(flag) {
    sfxEnabled = !!flag;
    try {
      localStorage.setItem(SFX_STORAGE_KEY, sfxEnabled ? "1" : "0");
    } catch (_e) {}
  },
  play(kind) {
    if (!sfxEnabled) return;
    switch (kind) {
      case "click":
        tone(560, 0.05, "triangle", 0.07);
        break;
      case "drop":
        tone(340, 0.07, "sine", 0.08);
        tone(240, 0.07, "sine", 0.06, 0.03);
        break;
      case "merge":
        tone(520, 0.08, "triangle", 0.09);
        tone(780, 0.11, "triangle", 0.09, 0.05);
        break;
      case "clear":
      case "tetris_clear_1":
        tone(523, 0.08, "square", 0.06);
        tone(659, 0.08, "square", 0.06, 0.06);
        tone(784, 0.13, "square", 0.07, 0.12);
        break;
      case "tetris_clear_2":
        tone(587, 0.07, "triangle", 0.08);
        tone(740, 0.08, "triangle", 0.08, 0.05);
        tone(880, 0.1, "triangle", 0.09, 0.1);
        tone(1174, 0.14, "sine", 0.08, 0.15);
        break;
      case "tetris_clear_3":
        tone(659, 0.07, "triangle", 0.09);
        tone(830, 0.08, "triangle", 0.09, 0.05);
        tone(987, 0.1, "triangle", 0.1, 0.1);
        tone(1318, 0.16, "sine", 0.09, 0.15);
        break;
      case "tetris_clear_4":
        [523, 659, 784, 1046, 1318].forEach((f, idx) => tone(f, 0.14, "triangle", 0.1, idx * 0.055));
        break;
      case "tetris_drop":
        tone(175, 0.13, "sine", 0.16, 0, 44);
        tone(290, 0.045, "triangle", 0.08, 0, 90);
        break;
      case "tetris_lock":
        tone(240, 0.045, "triangle", 0.06, 0, 140);
        break;
      case "tetris_move":
        tone(420, 0.025, "sine", 0.032);
        break;
      case "tetris_tap":
        tone(760, 0.04, "sine", 0.055, 0, 960);
        break;
      case "tetris_levelup":
        [523, 659, 784, 1046].forEach((f, idx) => tone(f, 0.12, "triangle", 0.09, idx * 0.05));
        break;
      case "tetris_overtake":
        tone(784, 0.09, "triangle", 0.09, 0);
        tone(1174, 0.15, "sine", 0.09, 0.06);
        break;
      case "hit":
        tone(220, 0.06, "sawtooth", 0.07);
        break;
      case "score":
        tone(880, 0.09, "sine", 0.08);
        tone(1174, 0.12, "sine", 0.07, 0.06);
        break;
      case "win":
        [523, 659, 784, 1046].forEach((f, idx) => tone(f, 0.14, "triangle", 0.09, idx * 0.08));
        break;
      case "lose":
        [360, 300, 220].forEach((f, idx) => tone(f, 0.15, "sawtooth", 0.07, idx * 0.09));
        break;
      case "alarm":
        tone(440, 0.09, "square", 0.06);
        tone(330, 0.12, "square", 0.06, 0.09);
        break;
      case "countdown":
        tone(660, 0.1, "triangle", 0.09);
        break;
      case "go":
        tone(880, 0.18, "triangle", 0.1);
        tone(1318, 0.22, "triangle", 0.09, 0.04);
        break;
      case "emote":
        tone(740, 0.06, "sine", 0.07);
        tone(1046, 0.09, "sine", 0.06, 0.05);
        break;
      default:
        tone(480, 0.06, "sine", 0.06);
        break;
    }
  },
  playTetrisClear(cleared = 1, combo = 1, isB2B = false) {
    if (!sfxEnabled) return;
    const pentatonic = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const semi = pentatonic[Math.min(Math.max(0, combo - 1), pentatonic.length - 1)];
    const mult = Math.pow(2, semi / 12);
    if (cleared >= 4 || isB2B) {
      [523, 659, 784, 1046, 1318].forEach((f, idx) => {
        tone(f * mult, 0.15, "triangle", 0.11, idx * 0.048);
      });
      tone(130, 0.16, "sine", 0.13, 0, 55);
      return;
    }
    const baseSeq = cleared === 3
      ? [587, 740, 880, 1174]
      : cleared === 2
        ? [523, 659, 880]
        : [494, 659];
    baseSeq.forEach((f, idx) => {
      tone(f * mult, 0.11, "triangle", 0.09, idx * 0.045);
    });
  }
};
