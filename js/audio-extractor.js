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
    src.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    const channelData = rendered.getChannelData(0);
    // Copy into standalone Float32Array so it can be transferred to the Web Worker.
    return {
      audio: new Float32Array(channelData),
      duration,
      noAudio: false
    };
  } finally {
    try {
      await ctx.close();
    } catch (_e) {}
  }
}
