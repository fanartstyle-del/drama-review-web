// ES Module Web Worker running Whisper via @huggingface/transformers@3.8.1 (WebGPU + WASM auto-heal fallback).
import { pipeline, env, Tensor } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriber = null;
let currentModelId = "";
let currentDevice = "";
let currentMirror = false;
let webgpuForcedOff = false;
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

async function loadPipelineWithHost(modelId, hostUrl, preferDevice) {
  env.remoteHost = hostUrl;

  const canGpu = !webgpuForcedOff && preferDevice !== "wasm" && (await hasWebGpu());
  if (canGpu) {
    try {
      const decoderDtype = modelId.includes("small") ? "q8" : "fp32";
      const pipe = await pipeline("automatic-speech-recognition", modelId, {
        device: "webgpu",
        dtype: { encoder_model: "fp32", decoder_model_merged: decoderDtype },
        progress_callback: postProgress
      });
      // Silent 1s warmup to initialize WebGPU shaders/KV-cache before first real clip.
      try {
        await pipe(new Float32Array(16000), {
          return_timestamps: false,
          language: "en",
          task: "transcribe",
          condition_on_previous_text: false
        });
      } catch (_warmErr) {}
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

async function createPipeline(modelId, useMirror, preferDevice) {
  const primaryHost = useMirror ? "https://hf-mirror.com/" : "https://huggingface.co/";
  const backupHost = useMirror ? "https://huggingface.co/" : "https://hf-mirror.com/";
  try {
    return await loadPipelineWithHost(modelId, primaryHost, preferDevice);
  } catch (primaryErr) {
    postProgress({ status: "fallback", file: "主下载源连接受限，正在自动切换备用高速镜像..." });
    try {
      return await loadPipelineWithHost(modelId, backupHost, preferDevice);
    } catch (_backupErr) {
      throw primaryErr;
    }
  }
}

async function ensureReady(modelId, useMirror, preferDevice) {
  if (
    transcriber &&
    currentModelId === modelId &&
    currentMirror === Boolean(useMirror) &&
    (!preferDevice || preferDevice === "auto" || currentDevice === preferDevice)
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
    self.postMessage({ type: "ready", modelId, device });
    return { modelId, device, fresh: true };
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

const HALLUCINATION_RE = /^(?:[\s\-–—•·*]*(?:\[[^\]]{1,90}\]|\([^)]{1,90}\)|（[^）]{1,90}）|\*[^*]{1,60}\*)[\s.!?,。！？]*|[\s\-–—•·*]*(?:speaking\s+in\s+(?:a\s+)?foreign\s+language|speaks?\s+(?:in\s+)?(?:a\s+)?(?:foreign\s+language|spanish|french|portuguese|german|italian|russian|japanese|korean|chinese|mandarin|arabic)|(?:foreign|unknown)\s+language|inaudible|unintelligible|indistinct\s+chatter|(?:dramatic\s+|suspenseful\s+|background\s+|upbeat\s+|soft\s+)?music(?:\s+playing)?|♪+|…+|\.+|-+)[\s.!?,。！？]*|.*(?:amara\.org|subt[ií]tulos?\s+(?:por|de|realizados)|suscr[ií]bete|gracias\s+por\s+ver|subtitles?\s+by|thanks?\s+for\s+watching|thank\s+you\s+for\s+watching|please\s+subscribe|transcribed\s+by|sous-titres|merci\s+d['’]avoir\s+regard[ée]|sottotitoli|untertitel|legendado\s+por|请不吝点赞|订阅频道|谢谢观看|字幕由).*)$/i;

const FOREIGN_LANG_MENTION_MAP = {
  spanish: "es",
  french: "fr",
  portuguese: "pt",
  german: "de",
  italian: "it",
  russian: "ru",
  japanese: "ja",
  korean: "ko",
  chinese: "zh",
  mandarin: "zh",
  arabic: "ar"
};

function detectForeignLangHallucination(rawText) {
  const txt = cleanText(rawText).trim();
  if (!txt) return { isHallucination: false, mentionedLang: "" };
  const body = txt.replace(/^[\s\-–—•·*(\[]+/, "").replace(/[\s)\].!?,。！？]+$/, "");
  const isForeignHalluc =
    /^(?:speaking\s+in\s+(?:a\s+)?foreign\s+language|(?:foreign|unknown)\s+language|speaks?\s+(?:in\s+)?(?:a\s+)?(?:foreign\s+language|spanish|french|portuguese|german|italian|russian|japanese|korean|chinese|mandarin|arabic))$/i.test(body);
  if (!isForeignHalluc) return { isHallucination: false, mentionedLang: "" };
  const langMatch = body.match(/\b(spanish|french|portuguese|german|italian|russian|japanese|korean|chinese|mandarin|arabic)\b/i);
  const mentionedLang = langMatch ? (FOREIGN_LANG_MENTION_MAP[langMatch[1].toLowerCase()] || "") : "";
  return { isHallucination: true, mentionedLang };
}

function extractActiveVocalWindow(audio, sampleRate = 16000, maxSec = 12) {
  if (!audio || !audio.length) return audio;
  const maxSamples = Math.min(audio.length, Math.round(sampleRate * maxSec));
  if (audio.length <= maxSamples) return audio;

  const frameLen = Math.round(sampleRate * 0.25);
  const numFrames = Math.floor(audio.length / frameLen);
  if (numFrames <= 0) return audio.subarray(0, maxSamples);

  const rmsList = new Float32Array(numFrames);
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    const base = f * frameLen;
    let sumSq = 0;
    for (let i = 0; i < frameLen; i++) {
      const v = audio[base + i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    rmsList[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const threshold = Math.max(0.012, maxRms * 0.22);
  let firstFrame = 0;
  for (let f = 0; f < numFrames; f++) {
    if (rmsList[f] >= threshold) {
      firstFrame = f;
      break;
    }
  }

  let start = Math.max(0, firstFrame * frameLen - Math.round(sampleRate * 0.4));
  if (start + maxSamples > audio.length) {
    start = Math.max(0, audio.length - maxSamples);
  }
  return audio.subarray(start, Math.min(audio.length, start + maxSamples));
}

async function detectSpokenLanguage(pipe, audio, hintLang = "") {
  const hint = normalizeLanguage(hintLang);
  try {
    const genCfg = pipe?.model?.generation_config;
    const langToId = genCfg?.lang_to_id;
    if (!genCfg || !genCfg.is_multilingual || !langToId || !pipe?.processor || typeof pipe?.model?.forward !== "function") {
      return { language: hint || "", prob: 0, candidates: [] };
    }

    const vocalSlice = extractActiveVocalWindow(audio);
    const procOut = await pipe.processor(vocalSlice);
    const inputFeatures = procOut?.input_features;
    if (!inputFeatures) {
      return { language: hint || "", prob: 0, candidates: [] };
    }

    const startId = genCfg.decoder_start_token_id ?? 50258;
    const decoderInputIds = new Tensor("int64", BigInt64Array.from([BigInt(startId)]), [1, 1]);
    let fwdOut = null;
    let rawData = null;
    try {
      fwdOut = await pipe.model.forward({
        input_features: inputFeatures,
        decoder_input_ids: decoderInputIds
      });
      const logitsTensor = fwdOut?.logits;
      rawData = typeof logitsTensor?.getData === "function"
        ? await logitsTensor.getData()
        : logitsTensor?.data;
    } finally {
      try { inputFeatures.dispose?.(); } catch (_e) {}
      try { decoderInputIds.dispose?.(); } catch (_e) {}
      if (fwdOut && typeof fwdOut === "object") {
        for (const val of Object.values(fwdOut)) {
          if (val && typeof val.dispose === "function") {
            try { val.dispose(); } catch (_e) {}
          }
        }
      }
    }

    if (!rawData || !rawData.length) {
      return { language: hint || "", prob: 0, candidates: [] };
    }

    // If logits shape is [batch, seqLen, vocab], take last position slice of length vocab
    const vocabSize = pipe?.model?.config?.vocab_size || 51865;
    const logitsVec = rawData.length > vocabSize ? rawData.subarray(rawData.length - vocabSize) : rawData;

    const entries = [];
    let maxLogit = -Infinity;
    for (const [tok, tokenId] of Object.entries(langToId)) {
      if (typeof tokenId !== "number" || tokenId < 0 || tokenId >= logitsVec.length) continue;
      const val = Number(logitsVec[tokenId]);
      if (!Number.isFinite(val)) continue;
      const code = normalizeLanguage(tok.replace(/^<\||\|>$/g, ""));
      if (!code) continue;
      if (val > maxLogit) maxLogit = val;
      entries.push({ lang: code, logit: val });
    }
    if (!entries.length) {
      return { language: hint || "", prob: 0, candidates: [] };
    }

    let sumExp = 0;
    for (const item of entries) {
      item.exp = Math.exp(item.logit - maxLogit);
      sumExp += item.exp;
    }
    const candidates = entries
      .map((item) => ({ lang: item.lang, prob: sumExp > 0 ? item.exp / sumExp : 0 }))
      .sort((a, b) => b.prob - a.prob);

    const top1 = candidates[0];
    let chosen = top1?.lang || "";
    let chosenProb = top1?.prob || 0;

    if (hint && top1 && top1.prob < 0.62) {
      const hintHit = candidates.slice(0, 3).find((c) => c.lang === hint);
      if (hintHit && hintHit.prob >= 0.12) {
        chosen = hintHit.lang;
        chosenProb = hintHit.prob;
      }
    }

    return {
      language: chosen || hint || "",
      prob: chosenProb,
      candidates: candidates.slice(0, 5)
    };
  } catch (_err) {
    return { language: hint || "", prob: 0, candidates: [] };
  }
}

function splitLongCue(row) {
  const txt = String(row && row.text || "").trim();
  const s = Number(row && row.start || 0);
  const e = Number(row && row.end || s + 0.5);
  const dur = Math.max(0.2, e - s);
  const isCjk = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(txt);
  const maxLen = isCjk ? 28 : 76;
  if (!txt || (txt.length <= maxLen && dur <= 5.5)) {
    return [{ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)), text: txt }];
  }

  // Stage 1: Split strictly by strong sentence terminators to preserve clause context for translation.
  const sentenceRe = isCjk ? /(?<=[。？！…])\s*/ : /(?<=[.!?…？！。])\s+/;
  const sentences = txt.split(sentenceRe).map((p) => p.trim()).filter(Boolean);

  // Stage 2: Only split individual over-long clauses by commas/semicolons.
  const softCap = isCjk ? 26 : 72;
  const clauseRe = isCjk ? /(?<=[，；、])\s*/ : /(?<=[,;，；])\s+/;
  const clauses = [];
  for (const sent of sentences) {
    if (sent.length <= softCap) {
      clauses.push(sent);
    } else {
      const sub = sent.split(clauseRe).map((p) => p.trim()).filter(Boolean);
      clauses.push(...(sub.length ? sub : [sent]));
    }
  }

  // Stage 3: Word/char wrap fallback only for extreme unpunctuated run-on segments.
  const hardCap = isCjk ? 24 : 64;
  let parts = [];
  for (const cl of clauses) {
    if (cl.length <= hardCap) {
      parts.push(cl);
      continue;
    }
    const tokens = isCjk ? Array.from(cl) : cl.split(" ");
    let cur = "";
    for (const tok of tokens) {
      const cand = (cur ? (isCjk ? `${cur}${tok}` : `${cur} ${tok}`) : tok).trim();
      if (cand.length > hardCap && cur) {
        parts.push(cur);
        cur = tok;
      } else {
        cur = cand;
      }
    }
    if (cur) parts.push(cur);
  }
  if (parts.length <= 1) {
    return [{ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)), text: txt }];
  }
  const totalChars = parts.reduce((acc, p) => acc + Math.max(1, p.length), 0);
  const out = [];
  let cursor = s;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || HALLUCINATION_RE.test(p)) continue;
    const span = i === parts.length - 1 ? (e - cursor) : dur * (Math.max(1, p.length) / totalChars);
    const nextCursor = Math.min(e, cursor + Math.max(0.25, span));
    out.push({
      start: Number(cursor.toFixed(3)),
      end: Number(Math.max(cursor + 0.2, nextCursor).toFixed(3)),
      text: p
    });
    cursor = nextCursor;
  }
  return out.length ? out : [{ start: Number(s.toFixed(3)), end: Number(e.toFixed(3)), text: txt }];
}

function cleanText(raw) {
  return String(raw || "")
    .replace(/<\|[^|>]+\|>/g, " ")
    .replace(/\uFFFD/g, "")
    .replace(/\b([A-Za-zÀ-ÖØ-öø-ÿ]{1,18})(?:[,\s]+\1){3,}\b/gi, "$1 $1")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanChunks(output, duration) {
  const rawChunks = Array.isArray(output && output.chunks) ? output.chunks : [];
  if (!rawChunks.length && output && output.text) {
    const t = cleanText(output.text);
    return t && !HALLUCINATION_RE.test(t) ? [{ start: 0, end: Math.max(1.5, duration || 3), text: t }] : [];
  }
  const items = [];
  let prevEnd = 0;
  for (const c of rawChunks) {
    const text = cleanText(c && c.text);
    if (!text || HALLUCINATION_RE.test(text)) continue;

    const ts = Array.isArray(c.timestamp) ? c.timestamp : [prevEnd, null];
    let start = Math.max(0, Number(ts[0] ?? prevEnd));
    if (start < prevEnd) start = prevEnd;
    const rawEnd = ts[1];
    let end = (typeof rawEnd === "number" && Number.isFinite(rawEnd))
      ? Math.max(start + 0.25, rawEnd)
      : Math.max(start + 1.2, duration || start + 2.0);
    if (duration > 0) {
      end = Math.min(duration + 0.2, end);
      if (end <= start) end = start + 0.25;
    }

    const norm = text.toLowerCase();
    const prev = items[items.length - 1];
    if (prev && prev.text.toLowerCase() === norm) {
      prev.end = Number(Math.max(prev.end, end).toFixed(3));
      prevEnd = prev.end;
      continue;
    }

    const row = {
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text
    };
    const splitRows = splitLongCue(row);
    for (const sr of splitRows) {
      if (sr.start < prevEnd) {
        sr.start = prevEnd;
        if (sr.end <= sr.start) sr.end = Number((sr.start + 0.2).toFixed(3));
      }
      items.push(sr);
      prevEnd = sr.end;
    }
  }
  return items;
}

function countDistinctScripts(text) {
  let scripts = 0;
  if (/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text)) scripts++;
  if (/[\u4e00-\u9fff]/.test(text)) scripts++;
  if (/[\u3040-\u30ff]/.test(text)) scripts++;
  if (/[\uac00-\ud7af]/.test(text)) scripts++;
  if (/[\u0400-\u04ff]/.test(text)) scripts++;
  if (/[\u0600-\u06ff]/.test(text)) scripts++;
  if (/[\u0e00-\u0e7f]/.test(text)) scripts++;
  if (/[\u0900-\u097f]/.test(text)) scripts++;
  return scripts;
}

function isGarbledOutput(items, duration, rawOutputText) {
  if (/\uFFFD|[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(String(rawOutputText || ""))) return true;
  if (!items.length) return false;
  if (items.length > Math.max(14, Math.ceil((duration || 10) * 1.4))) return true;

  let streak = 1;
  for (let i = 0; i < items.length; i++) {
    const t = items[i].text;
    if (countDistinctScripts(t) >= 3) return true;
    if (i > 0 && t.toLowerCase() === items[i - 1].text.toLowerCase()) {
      streak++;
      if (streak >= 3) return true;
    } else {
      streak = 1;
    }
  }
  return false;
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
      if (!info.fresh) {
        self.postMessage({ type: "ready", modelId: info.modelId, device: info.device });
      }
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
    const { reqId, audio, duration, language, hintLang, fastHint, modelId, useMirror } = msg;
    try {
      await ensureReady(
        modelId || currentModelId || "onnx-community/whisper-base",
        typeof useMirror === "boolean" ? useMirror : currentMirror,
        "auto"
      );
      const explicitLang = normalizeLanguage(language);
      const hintNorm = normalizeLanguage(hintLang);
      let detectedInfo = { language: explicitLang, prob: 1, candidates: [] };
      let finalLang = explicitLang;
      let skippedLangDetect = false;
      if (!finalLang) {
        if (fastHint && hintNorm) {
          finalLang = hintNorm;
          skippedLangDetect = true;
        } else {
          detectedInfo = await detectSpokenLanguage(transcriber, audio, hintNorm);
          finalLang = detectedInfo.language || hintNorm || "";
        }
      }

      const useChunking = Number(duration || 0) > 28;
      const buildOpts = (langCode) => ({
        return_timestamps: true,
        task: "transcribe",
        condition_on_previous_text: false,
        no_repeat_ngram_size: 3,
        repetition_penalty: 1.1,
        ...(useChunking ? { chunk_length_s: 30, stride_length_s: 5 } : {}),
        ...(langCode ? { language: langCode } : {})
      });

      const runWithFallback = async (inferOpts) => {
        try {
          const out = await transcriber(audio, inferOpts);
          const cleaned = cleanChunks(out, duration || 0);
          if (currentDevice === "webgpu" && isGarbledOutput(cleaned, duration || 0, out && out.text)) {
            throw new Error("WebGPU garbled output detected");
          }
          return { output: out, items: cleaned };
        } catch (inferErr) {
          if (currentDevice === "webgpu") {
            webgpuForcedOff = true;
            postProgress({ status: "fallback", file: "检测到 WebGPU 首帧异常，自动切至 WASM 稳定重译" });
            await ensureReady(currentModelId, currentMirror, "wasm");
            const out = await transcriber(audio, inferOpts);
            const cleaned = cleanChunks(out, duration || 0);
            return { output: out, items: cleaned };
          }
          throw inferErr;
        }
      };

      const t0 = performance.now();
      let { output, items } = await runWithFallback(buildOpts(finalLang));

      // Verify with full language detection if fastHint produced suspicious or hallucinated output
      const rawJoinedInitial = Array.isArray(output?.chunks) && output.chunks.length
        ? output.chunks.map((c) => cleanText(c?.text)).filter(Boolean).join(" ")
        : cleanText(output?.text || "");
      const initialHl = detectForeignLangHallucination(rawJoinedInitial);
      if (
        skippedLangDetect &&
        (initialHl.isHallucination || isGarbledOutput(items, duration || 0, output && output.text) || (!items.length && rawJoinedInitial.length > 0))
      ) {
        detectedInfo = await detectSpokenLanguage(transcriber, audio, "");
        const verifiedLang = initialHl.mentionedLang || detectedInfo.language;
        if (verifiedLang && verifiedLang !== finalLang) {
          finalLang = verifiedLang;
          skippedLangDetect = false;
          const verified = await runWithFallback(buildOpts(verifiedLang));
          output = verified.output;
          items = verified.items;
        }
      }

      // Self-heal if auto detection picked "en" and Whisper produced only a Netflix foreign-language hallucination
      if (!explicitLang && (finalLang === "en" || !finalLang)) {
        const rawJoined = Array.isArray(output?.chunks) && output.chunks.length
          ? output.chunks.map((c) => cleanText(c?.text)).filter(Boolean).join(" ")
          : cleanText(output?.text || "");
        const foreignHl = detectForeignLangHallucination(rawJoined);
        if (foreignHl.isHallucination || (!items.length && /foreign\s+language/i.test(rawJoined))) {
          if (skippedLangDetect && !detectedInfo.candidates.length) {
            detectedInfo = await detectSpokenLanguage(transcriber, audio, "");
          }
          const candAlt = detectedInfo.candidates.find((c) => c.lang && c.lang !== "en")?.lang || "";
          const retryLang = foreignHl.mentionedLang || (hintNorm && hintNorm !== "en" ? hintNorm : "") || candAlt;
          if (retryLang && retryLang !== finalLang) {
            postProgress({ status: "fallback", file: `检测到外语对白特征，自动切至 ${retryLang} 重试听译` });
            finalLang = retryLang;
            skippedLangDetect = false;
            const retried = await runWithFallback(buildOpts(retryLang));
            output = retried.output;
            items = retried.items;
          }
        }
      }

      const elapsed = Number(((performance.now() - t0) / 1000).toFixed(2));
      self.postMessage({
        type: "result",
        reqId,
        items,
        elapsed,
        device: currentDevice,
        language: finalLang,
        langFastLock: skippedLangDetect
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
