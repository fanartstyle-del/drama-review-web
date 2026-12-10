// ES Module Web Worker running Whisper via @huggingface/transformers@3.8.1 (WebGPU + WASM fallback).
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriber = null;
let currentModelId = "";
let currentDevice = "";
let currentMirror = false;
let initPromise = null;

async function hasWebGpu() {
  try {
    if (typeof navigator !== "undefined" && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      return Boolean(adapter);
    }
  } catch (_err) {}
  return false;
}

function postProgress(info) {
  self.postMessage({
    type: "progress",
    status: info.status || "",
    file: info.file || "",
    progress: typeof info.progress === "number" ? info.progress : null,
    loaded: typeof info.loaded === "number" ? info.loaded : 0,
    total: typeof info.total === "number" ? info.total : 0
  });
}

async function createPipeline(modelId, useMirror, preferDevice) {
  env.remoteHost = useMirror ? "https://hf-mirror.com/" : "https://huggingface.co/";

  const canGpu = preferDevice !== "wasm" && (await hasWebGpu());
  if (canGpu) {
    try {
      const pipe = await pipeline("automatic-speech-recognition", modelId, {
        device: "webgpu",
        dtype: { encoder_model: "fp32", decoder_model_merged: "q4" },
        progress_callback: postProgress
      });
      return { pipe, device: "webgpu" };
    } catch (_gpuErr) {
      postProgress({ status: "fallback", file: "WebGPU 不可用，自动切换 WASM 模式" });
    }
  }

  const pipe = await pipeline("automatic-speech-recognition", modelId, {
    device: "wasm",
    dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
    progress_callback: postProgress
  });
  return { pipe, device: "wasm" };
}

async function ensureReady(modelId, useMirror, preferDevice) {
  if (
    transcriber &&
    currentModelId === modelId &&
    currentMirror === Boolean(useMirror) &&
    (!preferDevice || currentDevice === preferDevice)
  ) {
    return { modelId: currentModelId, device: currentDevice };
  }
  if (initPromise) {
    return await initPromise;
  }
  initPromise = (async () => {
    if (transcriber && typeof transcriber.dispose === "function") {
      try { await transcriber.dispose(); } catch (_e) {}
    }
    transcriber = null;
    const { pipe, device } = await createPipeline(modelId, Boolean(useMirror), preferDevice);
    transcriber = pipe;
    currentModelId = modelId;
    currentDevice = device;
    currentMirror = Boolean(useMirror);
    return { modelId, device };
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

function normalizeLanguage(langRaw) {
  const s = String(langRaw || "").trim().toLowerCase();
  if (!s || s === "auto") return "";
  return s.split(/[-_]/)[0];
}

function cleanChunks(output, duration) {
  const rawChunks = Array.isArray(output && output.chunks) ? output.chunks : [];
  if (!rawChunks.length && output && output.text) {
    const t = String(output.text).trim();
    return t ? [{ start: 0, end: Math.max(1.5, duration || 3), text: t }] : [];
  }
  const items = [];
  for (const c of rawChunks) {
    const text = String((c && c.text) || "").trim();
    if (!text) continue;
    const ts = Array.isArray(c.timestamp) ? c.timestamp : [0, null];
    const start = Math.max(0, Number(ts[0] || 0));
    const rawEnd = ts[1];
    const end = (typeof rawEnd === "number" && Number.isFinite(rawEnd))
      ? Math.max(start + 0.25, rawEnd)
      : Math.max(start + 1.2, duration || start + 2.0);
    items.push({
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text
    });
  }
  return items;
}

self.addEventListener("message", async (event) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === "init") {
    try {
      const info = await ensureReady(
        msg.modelId || "onnx-community/whisper-base",
        Boolean(msg.useMirror),
        msg.preferDevice || "auto"
      );
      self.postMessage({ type: "ready", modelId: info.modelId, device: info.device });
    } catch (err) {
      self.postMessage({
        type: "error",
        reqId: msg.reqId || "",
        error: String(err && err.message ? err.message : err)
      });
    }
    return;
  }

  if (msg.type === "transcribe") {
    const { reqId, audio, duration, language, modelId, useMirror } = msg;
    try {
      await ensureReady(
        modelId || currentModelId || "onnx-community/whisper-base",
        typeof useMirror === "boolean" ? useMirror : currentMirror,
        "auto"
      );
      const lang = normalizeLanguage(language);
      const opts = {
        return_timestamps: true,
        chunk_length_s: 30,
        stride_length_s: 5,
        task: "transcribe",
        ...(lang ? { language: lang } : {})
      };

      const t0 = performance.now();
      let output;
      try {
        output = await transcriber(audio, opts);
      } catch (inferErr) {
        if (currentDevice === "webgpu") {
          await ensureReady(currentModelId, currentMirror, "wasm");
          output = await transcriber(audio, opts);
        } else {
          throw inferErr;
        }
      }

      const elapsed = Number(((performance.now() - t0) / 1000).toFixed(2));
      const items = cleanChunks(output, duration || 0);
      self.postMessage({
        type: "result",
        reqId,
        items,
        elapsed,
        device: currentDevice
      });
    } catch (err) {
      self.postMessage({
        type: "error",
        reqId,
        error: String(err && err.message ? err.message : err)
      });
    }
  }
});
