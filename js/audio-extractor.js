// Pure browser audio extractor: decodes local video audio & resamples to 16kHz mono Float32Array.

const TARGET_SAMPLE_RATE = 16000;

export async function extractMono16kAudio(file) {
  if (!file) {
    return { audio: null, duration: 0, noAudio: true };
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("当前浏览器不支持 Web Audio API");
  }

  const buf = await file.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(buf);
    } catch (_err) {
      return { audio: null, duration: 0, noAudio: true };
    }

    const duration = decoded.duration || 0;
    if (!duration || decoded.numberOfChannels <= 0) {
      return { audio: null, duration: 0, noAudio: true };
    }

    const frameCount = Math.max(1, Math.ceil(duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    // 85Hz high-pass filter suppresses low-frequency BGM rumble, followed by gentle 2.6kHz presence boost for vocal consonant clarity.
    const highpass = offline.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 85;
    highpass.Q.value = 0.707;
    const vocalClarity = offline.createBiquadFilter();
    vocalClarity.type = "peaking";
    vocalClarity.frequency.value = 2600;
    vocalClarity.Q.value = 1.0;
    vocalClarity.gain.value = 2.5;
    src.connect(highpass);
    highpass.connect(vocalClarity);
    vocalClarity.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    const channelData = rendered.getChannelData(0);
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < channelData.length; i++) {
      const v = channelData[i];
      sumSq += v * v;
      const av = v < 0 ? -v : v;
      if (av > peak) peak = av;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
    if (rms < 0.0022 && peak < 0.015) {
      return { audio: null, duration, noAudio: true, silentSkipped: true };
    }

    // Copy into standalone Float32Array (apply soft vocal gain boost if recording is quiet).
    const out = new Float32Array(channelData);
    if (peak > 0 && peak < 0.25) {
      const gain = Math.min(4.0, 0.75 / peak);
      for (let i = 0; i < out.length; i++) {
        out[i] *= gain;
      }
    }
    return {
      audio: out,
      duration,
      noAudio: false,
      silentSkipped: false
    };
  } finally {
    try {
      await ctx.close();
    } catch (_e) {}
  }
}
