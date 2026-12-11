// Pure-browser Jianying Pro 12.0 multi-timeline plaintext JSON writer & backup manager.
// Mirrors src/jyedit/jianying/schema.py + src/jyedit/bridge.py structures via File System Access API.

export const DRAFT_PATH_PLACEHOLDER = "##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##";

const ALL_MATERIAL_KEYS = [
  "ai_generate_holders",
  "ai_text_effects",
  "ai_translates",
  "audio_balances",
  "audio_effects",
  "audio_fades",
  "audio_pannings",
  "audio_pitch_shifts",
  "audio_track_indexes",
  "audios",
  "beats",
  "canvases",
  "chromas",
  "color_curves",
  "common_mask",
  "digital_human_model_dressing",
  "digital_humans",
  "drafts",
  "effects",
  "flowers",
  "green_screens",
  "handwrites",
  "hsl",
  "hsl_curves",
  "images",
  "log_color_wheels",
  "loudnesses",
  "manual_beautys",
  "manual_deformations",
  "material_animations",
  "material_colors",
  "multi_language_refs",
  "placeholder_infos",
  "placeholders",
  "plugin_effects",
  "primary_color_wheels",
  "realtime_denoises",
  "shapes",
  "smart_crops",
  "smart_relights",
  "sound_channel_mappings",
  "speeds",
  "stickers",
  "tail_leaders",
  "text_templates",
  "texts",
  "time_marks",
  "transitions",
  "video_effects",
  "video_radius",
  "video_shadows",
  "video_strokes",
  "video_trackings",
  "videos",
  "vocal_beautifys",
  "vocal_separations"
];

const BACKUP_FILE_RE = /^(timelines_project|timeline_layout|root_draft_info|tl_([0-9A-Za-z-]+)_draft_info)\.(\d{8}_\d{6})\.bak$/;
const TS_TAG_RE = /^\d{8}_\d{6}$/;
const UNSAFE_NAME_RE = /[\\/:*?"<>|\x00-\x1f]+/g;
const VERSION_SUFFIX_RE = /_v(\d+)$/i;
const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/;
const CJK_BREAK_PUNCT = new Set(["，", "。", "！", "？", "；", "：", "、", ",", ".", "!", "?", ";", ":"]);

function uid() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().toUpperCase();
    }
  } catch (_e) {}
  const hex = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-8${hex().slice(1)}-${hex()}${hex()}${hex()}`.toUpperCase();
}

function nowUs() {
  return Math.round(Date.now() * 1000);
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function makeTsTag(date = new Date()) {
  const p2 = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${p2(date.getMonth() + 1)}${p2(date.getDate())}_${p2(date.getHours())}${p2(date.getMinutes())}${p2(date.getSeconds())}`;
}

function formatTsDisplay(tsTag) {
  return `${tsTag.slice(0, 4)}-${tsTag.slice(4, 6)}-${tsTag.slice(6, 8)} ${tsTag.slice(9, 11)}:${tsTag.slice(11, 13)}:${tsTag.slice(13, 15)}`;
}

function detectClientOs() {
  try {
    const ua = String((typeof navigator !== "undefined" && (navigator.userAgent || navigator.platform)) || "");
    return /win/i.test(ua) ? "windows" : "mac";
  } catch (_e) {
    return "mac";
  }
}

export function sanitizeFolderName(raw, fallback = "短剧工程") {
  const cleaned = String(raw || "").trim().replace(UNSAFE_NAME_RE, "_").replace(/^[.\s]+|[.\s]+$/g, "");
  return cleaned || fallback;
}

function hexToRgb01(hexColor) {
  const h = String(hexColor || "").replace(/^#/, "");
  if (h.length !== 6) return [1.0, 1.0, 1.0];
  return [0, 2, 4].map((i) => Number((parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)));
}

function stripTrailingPeriod(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s || s.endsWith("...") || s.endsWith("..") || s.endsWith("…")) return s;
  if (s.endsWith(".") || s.endsWith("。")) return s.slice(0, -1).trimEnd();
  return s;
}

function sanitizeForeignSubtitle(text, forbidCjk = true) {
  let clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (forbidCjk && CJK_RE.test(clean)) {
    clean = clean.replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g, " ").replace(/\s+/g, " ").trim();
  }
  return clean;
}

function wrapForeignLines(text, maxChars = 28, maxLines = 2) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars || maxLines <= 1) return [clean];
  const words = clean.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ` ${w}`;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  const usedCount = lines.join(" ").split(" ").filter(Boolean).length;
  const remaining = lines.length >= maxLines - 1
    ? words.slice(usedCount).join(" ").trim()
    : cur;
  if (remaining) lines.push(remaining);
  return lines.slice(0, maxLines);
}

function wrapCjkLines(text, maxChars = 20, maxLines = 2) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars || maxLines <= 1) return [clean];
  if (clean.length <= maxChars * maxLines) {
    const mid = Math.floor(clean.length / 2);
    let bestPos = mid;
    let bestDist = 999;
    const lo = Math.max(1, mid - 5);
    const hi = Math.min(clean.length - 1, mid + 6);
    for (let i = lo; i < hi; i++) {
      if (CJK_BREAK_PUNCT.has(clean[i - 1]) || clean[i] === " ") {
        const dist = Math.abs(i - mid);
        if (dist < bestDist) {
          bestDist = dist;
          bestPos = i;
        }
      }
    }
    const left = clean.slice(0, bestPos).trim();
    const right = clean.slice(bestPos).trim();
    if (left && right && left.length <= maxChars && right.length <= maxChars) {
      return [left, right];
    }
  }
  return [clean.slice(0, maxChars).trim(), clean.slice(maxChars).trim()].filter(Boolean);
}

function clampTrackOverlaps(items) {
  items.sort((a, b) => a.startUs - b.startUs);
  for (let i = 0; i < items.length - 1; i++) {
    if (items[i].endUs > items[i + 1].startUs) {
      items[i].endUs = Math.max(items[i].startUs + 150_000, items[i + 1].startUs - 20_000);
    }
  }
}

function fmtSrtTimeUs(us) {
  const totalMs = Math.max(0, Math.round(us / 1000));
  const ms = totalMs % 1000;
  const s = Math.floor(totalMs / 1000) % 60;
  const m = Math.floor(totalMs / 60000) % 60;
  const h = Math.floor(totalMs / 3600000);
  const p2 = (n) => String(n).padStart(2, "0");
  const p3 = (n) => String(n).padStart(3, "0");
  return `${p2(h)}:${p2(m)}:${p2(s)},${p3(ms)}`;
}

function formatSrt(subs) {
  if (!subs || !subs.length) return "";
  return subs
    .map((s, idx) => `${idx + 1}\n${fmtSrtTimeUs(s.startUs)} --> ${fmtSrtTimeUs(s.endUs)}\n${s.text}\n`)
    .join("\n");
}

function resolveUniqueTimelineName(requestedName, existingNames, policy) {
  const cleanReq = String(requestedName || "").trim() || "EP01";
  if (policy === "overwrite") return cleanReq;
  const set = new Set(existingNames || []);
  if (!set.has(cleanReq)) return cleanReq;
  const base = cleanReq.replace(VERSION_SUFFIX_RE, "") || cleanReq;
  let ver = 2;
  while (set.has(`${base}_v${ver}`)) ver++;
  return `${base}_v${ver}`;
}

// ===== File System Access API Low-Level Helpers =====

async function optFile(dirHandle, name) {
  try {
    return await dirHandle.getFileHandle(name);
  } catch (_e) {
    return null;
  }
}

async function optDir(dirHandle, name) {
  try {
    return await dirHandle.getDirectoryHandle(name);
  } catch (_e) {
    return null;
  }
}

async function ensureDir(parentHandle, parts) {
  let cur = parentHandle;
  for (const part of parts) {
    if (!part) continue;
    cur = await cur.getDirectoryHandle(part, { create: true });
  }
  return cur;
}

async function readBytes(dirHandle, name) {
  const fh = await optFile(dirHandle, name);
  if (!fh) return null;
  const f = await fh.getFile();
  return new Uint8Array(await f.arrayBuffer());
}

async function readText(dirHandle, name) {
  const fh = await optFile(dirHandle, name);
  if (!fh) return null;
  const f = await fh.getFile();
  return await f.text();
}

async function readJson(dirHandle, name) {
  const txt = await readText(dirHandle, name);
  if (!txt || !txt.trimStart().startsWith("{")) return null;
  return JSON.parse(txt);
}

async function writeBytes(dirHandle, name, bytes) {
  const fh = await dirHandle.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try {
    await w.write(bytes);
    await w.close();
  } catch (err) {
    try { await w.abort(); } catch (_e) {}
    throw err;
  }
}

async function writeText(dirHandle, name, text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  await writeBytes(dirHandle, name, bytes);
}

async function writeJson(dirHandle, name, obj) {
  await writeText(dirHandle, name, JSON.stringify(obj, null, 2));
}

async function removeFileIfExists(dirHandle, name) {
  try {
    const existing = await optFile(dirHandle, name);
    if (existing && typeof dirHandle.removeEntry === "function") {
      await dirHandle.removeEntry(name);
    }
  } catch (_e) {}
}

export async function ensureLocalDirWritePermission(dirHandle) {
  if (!dirHandle) {
    throw new Error("尚未选择本地剪映草稿目录。");
  }
  if (typeof dirHandle.queryPermission === "function") {
    let state = await dirHandle.queryPermission({ mode: "readwrite" });
    if (state !== "granted" && typeof dirHandle.requestPermission === "function") {
      state = await dirHandle.requestPermission({ mode: "readwrite" });
    }
    if (state !== "granted") {
      throw new Error(`未获得本地目录「${dirHandle.name || "草稿目录"}」的读写权限，请在浏览器弹窗中允许写入后再试。`);
    }
  }
  return true;
}

async function isSingleProjectDir(dirHandle) {
  const tl = await optDir(dirHandle, "Timelines");
  if (tl) return true;
  const rd = await optFile(dirHandle, "draft_info.json");
  return Boolean(rd);
}

export async function resolveProjectDirHandle(rootHandle, projectName, { create = false } = {}) {
  if (!rootHandle) throw new Error("本地剪映草稿目录句柄无效。");
  const safeProjName = sanitizeFolderName(projectName, "短剧工程");
  const singleProj = await isSingleProjectDir(rootHandle);

  if (singleProj) {
    const rootSafe = sanitizeFolderName(rootHandle.name, rootHandle.name);
    if (rootHandle.name === projectName || rootHandle.name === safeProjName || rootSafe === safeProjName) {
      return { projHandle: rootHandle, resolvedProjName: rootHandle.name, isSingleDirPicked: true };
    }
    if (create) {
      throw new Error(
        `当前授权的是单个剪映工程目录「${rootHandle.name}」，无法在其内部新建另一工程《${safeProjName}》。请点上方「📂 选本地草稿目录」并选择上级「JianyingPro Drafts」或「com.lveditor.draft」目录。`
      );
    }
    return { projHandle: null, resolvedProjName: safeProjName, isSingleDirPicked: true };
  }

  // rootHandle is parent drafts folder
  let hit = await optDir(rootHandle, projectName);
  if (!hit && safeProjName !== projectName) {
    hit = await optDir(rootHandle, safeProjName);
  }
  if (!hit && create) {
    hit = await rootHandle.getDirectoryHandle(safeProjName, { create: true });
  }
  return {
    projHandle: hit,
    resolvedProjName: hit ? hit.name : safeProjName,
    isSingleDirPicked: false
  };
}

async function assertNotLocked(projHandle, projName) {
  if (!projHandle) return;
  const locked = await optFile(projHandle, ".locked");
  if (locked) {
    throw new Error(
      `无法写入，因为工程《${projName}》正在剪映里打开编辑（检测到 .locked 锁文件）。请先在剪映右上角/左上角点击「返回首页」或关闭剪映后再点一次写入；或启动本机桥接以支持自动关闭剪映。`
    );
  }
}

// ===== Jianying Schema Builder (1:1 match with jyedit/jianying/schema.py) =====

function emptyDraftDict({ draftId, draftName, width, height, fps, tsUs }) {
  const osName = detectClientOs();
  const materials = {};
  for (const k of ALL_MATERIAL_KEYS) materials[k] = [];
  return {
    canvas_config: {
      background: null,
      height,
      ratio: height > width ? "9:16" : "16:9",
      width
    },
    color_space: -1,
    config: {
      adjust_max_index: 1,
      attachment_info: [],
      combination_max_index: 1,
      export_range: null,
      extract_audio_last_index: 1,
      hdr_vivid: false,
      lyrics_recognition_id: "",
      lyrics_sync: true,
      lyrics_taskinfo: [],
      maintrack_adsorb: true,
      material_save_mode: 0,
      multi_language_current: "none",
      multi_language_list: [],
      multi_language_main: "none",
      multi_language_mode: "none",
      original_sound_last_index: 1,
      record_audio_last_index: 1,
      sticker_max_index: 1,
      subtitle_keywords_config: null,
      subtitle_recognition_id: "",
      subtitle_sync: true,
      subtitle_taskinfo: [],
      system_font_list: [],
      use_float_render: false,
      video_mute: false,
      voice_change_sync: false,
      zoom_info_params: null
    },
    cover: null,
    create_time: tsUs,
    draft_type: "video",
    duration: 0,
    extra_info: null,
    fps,
    free_render_index_mode_on: false,
    function_assistant_info: {
      audio_noise_segid_list: [],
      auto_adjust: false,
      auto_adjust_fixed: false,
      auto_adjust_fixed_value: 50.0,
      auto_adjust_segid_list: [],
      auto_caption: false,
      auto_caption_segid_list: [],
      auto_caption_template_id: "",
      caption_opt: false,
      caption_opt_segid_list: [],
      color_correction: false,
      color_correction_fixed: false,
      color_correction_fixed_value: 50.0,
      color_correction_segid_list: [],
      deflicker_segid_list: [],
      enhance_quality: false,
      enhance_quality_fixed: false,
      enhance_quality_segid_list: [],
      enhance_voice_segid_list: [],
      enhande_voice: false,
      enhande_voice_fixed: false,
      eye_correction: false,
      eye_correction_segid_list: [],
      fixed_rec_applied: false,
      fps: { den: 1, num: 0 },
      normalize_loudness: false,
      normalize_loudness_audio_denoise_segid_list: [],
      normalize_loudness_fixed: false,
      normalize_loudness_segid_list: [],
      retouch: false,
      retouch_fixed: false,
      retouch_segid_list: [],
      smart_rec_applied: false,
      smart_segid_list: [],
      smooth_slow_motion: false,
      smooth_slow_motion_fixed: false,
      video_noise_segid_list: []
    },
    group_container: null,
    id: draftId,
    is_drop_frame_timecode: false,
    keyframe_graph_list: [],
    keyframes: {
      adjusts: [],
      audios: [],
      effects: [],
      filters: [],
      handwrites: [],
      stickers: [],
      texts: [],
      videos: []
    },
    last_modified_platform: {
      app_id: 3704,
      app_source: "lv",
      app_version: "12.0.0",
      device_id: "",
      hard_disk_id: "",
      mac_address: "",
      os: osName,
      os_version: osName === "windows" ? "10.0" : "15.0"
    },
    lyrics_effects: [],
    materials,
    mixed_track_mode_on: false,
    mutable_config: null,
    name: draftName,
    new_version: "75.0.0",
    path: "",
    platform: {
      app_id: 3704,
      app_source: "lv",
      app_version: "12.0.0",
      device_id: "",
      hard_disk_id: "",
      mac_address: "",
      os: osName,
      os_version: osName === "windows" ? "10.0" : "15.0"
    },
    relationships: [],
    render_index_track_mode_on: false,
    retouch_cover: null,
    smart_ads_info: { draft_url: "", page_from: "", routine: "" },
    source: "default",
    static_cover_image_path: "",
    time_marks: null,
    tracks: [],
    uneven_animation_template_info: {
      composition: "",
      content: "",
      order: "",
      sub_template_info_list: []
    },
    update_time: tsUs,
    version: 360000
  };
}

function makeBaseSegment({
  segmentId,
  materialId,
  srcStartUs,
  srcDurUs,
  tlStartUs,
  tlDurUs,
  renderIndex,
  trackRenderIndex,
  volume = 1.0,
  posY = 0.0,
  extraRefs = []
}) {
  return {
    caption_info: null,
    cartoon: false,
    clip: {
      alpha: 1.0,
      flip: { horizontal: false, vertical: false },
      rotation: 0.0,
      scale: { x: 1.0, y: 1.0 },
      transform: { x: 0.0, y: posY }
    },
    common_keyframes: [],
    enable_adjust: true,
    enable_color_curves: true,
    enable_color_match_adjust: false,
    enable_color_wheels: true,
    enable_lut: true,
    enable_smart_color_adjust: false,
    extra_material_refs: extraRefs,
    group_id: "",
    hdr_settings: { intensity: 1.0, mode: 1, nits: 1000 },
    id: segmentId,
    intensifies_audio: false,
    is_placeholder: false,
    is_tone_modify: false,
    keyframe_refs: [],
    last_nonzero_volume: volume,
    material_id: materialId,
    render_index: renderIndex,
    responsive_layout: {
      enable: false,
      horizontal_pos_layout: 0,
      size_layout: 0,
      target_follow: "",
      vertical_pos_layout: 0
    },
    reverse: false,
    source_timerange: { duration: srcDurUs, start: srcStartUs },
    speed: 1.0,
    target_timerange: { duration: tlDurUs, start: tlStartUs },
    template_id: "",
    template_scene: "default",
    track_attribute: 0,
    track_render_index: trackRenderIndex,
    uniform_scale: { on: true, value: 1.0 },
    visible: true,
    volume
  };
}

function buildRichTextContent(text, cfg) {
  const baseRgb = hexToRgb01(cfg.baseColor);
  const strokeRgb = hexToRgb01(cfg.strokeColor);
  const n = String(text || "").length;
  return JSON.stringify({
    styles: [
      {
        bold: false,
        fill: {
          alpha: 1.0,
          content: {
            render_type: "solid",
            solid: { alpha: 1.0, color: baseRgb }
          }
        },
        font: { id: "", path: "" },
        range: [0, n],
        size: cfg.fontSize,
        strokes: [
          {
            content: {
              render_type: "solid",
              solid: { alpha: 1.0, color: strokeRgb }
            },
            width: cfg.strokeWidth
          }
        ],
        useLetterColor: true
      }
    ],
    text
  });
}

function buildDraftPayloads({
  draftName,
  draftId,
  width,
  height,
  fps,
  clips,
  mainSubs,
  refSubs,
  subtitleTrackName,
  refTrackName,
  language,
  totalDurationUs,
  audioCrossfadeMs = 60
}) {
  const did = draftId || uid();
  const tsUs = nowUs();
  const tsSec = nowSec();
  const draft = emptyDraftDict({ draftId: did, draftName, width, height, fps, tsUs });
  const materials = draft.materials;
  const videoMatByPath = new Map();
  const videoSegments = [];
  const metaVideoItems = [];
  let totalMediaBytes = 0;

  for (const clip of clips) {
    let matId = videoMatByPath.get(clip.sourcePath);
    if (!matId) {
      matId = uid();
      videoMatByPath.set(clip.sourcePath, matId);
      const fname = clip.fileName || "clip.mp4";
      materials.videos.push({
        aigc_type: "none",
        audio_fade: null,
        cartoon_path: "",
        category_id: "",
        category_name: "local",
        check_flag: 63487,
        crop: {
          lower_left_x: 0.0,
          lower_left_y: 1.0,
          lower_right_x: 1.0,
          lower_right_y: 1.0,
          upper_left_x: 0.0,
          upper_left_y: 0.0,
          upper_right_x: 1.0,
          upper_right_y: 0.0
        },
        crop_ratio: "free",
        crop_scale: 1.0,
        duration: clip.rawDurUs,
        extra_type_option: 0,
        formula_id: "",
        freeze: null,
        has_audio: true,
        height: clip.height || height,
        id: matId,
        intensifies_audio_path: "",
        intensifies_path: "",
        is_ai_generate_content: false,
        is_copyright: false,
        is_text_edit_overdub: false,
        is_unified_beauty_mode: false,
        local_id: "",
        local_material_id: matId,
        material_id: matId,
        material_name: fname,
        material_url: "",
        matting: {
          flag: 0,
          has_use_quick_brush: false,
          has_use_quick_eraser: false,
          interactiveTime: [],
          path: "",
          strokes: []
        },
        media_path: "",
        object_locked: null,
        origin_material_id: "",
        path: clip.sourcePath,
        picture_from: "none",
        picture_set_category_id: "",
        picture_set_category_name: "",
        request_id: "",
        reverse_intensifies_path: "",
        reverse_path: "",
        smart_motion: null,
        source: 0,
        source_platform: 0,
        stable: {
          matrix_path: "",
          stable_level: 0,
          time_range: { duration: 0, start: 0 }
        },
        team_id: "",
        type: "video",
        video_algorithm: {
          algorithms: [],
          deflicker: null,
          motion_blur_config: null,
          noise_reduction: null,
          path: "",
          quality_enhance: null,
          time_range: null
        },
        width: clip.width || width
      });
      totalMediaBytes += Number(clip.fileSize || 0);
      metaVideoItems.push({
        create_time: tsSec,
        duration: clip.rawDurUs,
        extra_info: fname,
        file_Path: clip.sourcePath,
        height: clip.height || height,
        id: matId,
        import_time: tsSec,
        import_time_ms: tsUs,
        md5: "",
        metetype: "video",
        roughcut_time_range: { duration: clip.rawDurUs, start: 0 },
        sub_time_range: { duration: -1, start: -1 },
        type: 0,
        width: clip.width || width
      });
    }

    const speedId = uid();
    const canvasId = uid();
    const scmId = uid();
    const refs = [speedId, canvasId, scmId];
    materials.speeds.push({ curve_speed: null, id: speedId, mode: 0, speed: 1.0, type: "speed" });
    materials.canvases.push({
      album_image: "",
      blur: 0.0,
      color: "",
      id: canvasId,
      image: "",
      image_id: "",
      image_name: "",
      source_platform: 0,
      team_id: "",
      type: "canvas_color"
    });
    materials.sound_channel_mappings.push({
      audio_channel_mapping: 0,
      id: scmId,
      is_config_open: false,
      type: ""
    });

    if (audioCrossfadeMs > 0) {
      const fadeUs = Math.min(audioCrossfadeMs * 1000, Math.max(1, Math.floor(clip.clipDurUs / 4)));
      const fadeId = uid();
      materials.audio_fades.push({
        fade_in_duration: fadeUs,
        fade_out_duration: fadeUs,
        fade_type: 0,
        id: fadeId,
        type: "audio_fade"
      });
      refs.push(fadeId);
    }

    videoSegments.push(
      makeBaseSegment({
        segmentId: uid(),
        materialId: matId,
        srcStartUs: clip.inUs,
        srcDurUs: clip.clipDurUs,
        tlStartUs: clip.tlStartUs,
        tlDurUs: clip.clipDurUs,
        renderIndex: 0,
        trackRenderIndex: 0,
        volume: 1.0,
        extraRefs: refs
      })
    );
  }

  draft.tracks.push({
    attribute: 0,
    flag: 0,
    id: uid(),
    is_default_name: true,
    name: "",
    segments: videoSegments,
    type: "video"
  });

  const appendSubTrack = (subs, cfg, lang, trackName, renderIdx) => {
    const segs = [];
    for (const sub of subs) {
      const txtId = uid();
      const animId = uid();
      materials.material_animations.push({
        animations: [],
        id: animId,
        multi_language_current: "none",
        type: "sticker_animation"
      });
      materials.texts.push({
        add_type: 0,
        alignment: 1,
        background_alpha: 1.0,
        background_color: "",
        background_height: 0.14,
        background_horizontal_offset: 0.0,
        background_round_radius: 0.0,
        background_style: 0,
        background_vertical_offset: 0.0,
        background_width: 0.14,
        base_content: "",
        bold_width: 0.0,
        border_alpha: 1.0,
        border_color: cfg.strokeColor,
        border_width: cfg.strokeWidth,
        check_flag: 7,
        combo_info: { text_templates: [] },
        content: buildRichTextContent(sub.text, cfg),
        fixed_height: -1.0,
        fixed_width: -1.0,
        font_category_id: "",
        font_category_name: "",
        font_id: "",
        font_name: "",
        font_path: "",
        font_resource_id: "",
        font_size: cfg.fontSize,
        font_source_platform: 0,
        font_team_id: "",
        font_title: "none",
        font_url: "",
        fonts: [],
        force_apply_line_max_width: false,
        global_alpha: 1.0,
        group_id: "",
        has_shadow: true,
        id: txtId,
        initial_scale: 1.0,
        inner_padding: -1.0,
        is_rich_text: false,
        italic_degree: 0,
        ktv_color: "",
        language: lang,
        layer_weight: 1,
        letter_spacing: 0.0,
        line_feed: 1,
        line_max_width: cfg.lineMaxWidth,
        line_spacing: 0.05,
        multi_language_current: "none",
        name: "",
        original_size: [],
        preset_category: "",
        preset_category_id: "",
        preset_has_set_alignment: false,
        preset_id: "",
        preset_index: 0,
        preset_name: "",
        recognize_task_id: "",
        recognize_type: 0,
        relevance_segment: [],
        shadow_alpha: 0.72,
        shadow_angle: -45.0,
        shadow_color: "#000000",
        shadow_distance: 3.5,
        shadow_point: { x: 0.6363961030678928, y: -0.6363961030678928 },
        shadow_smoothing: 0.35,
        shape_clip_x: false,
        shape_clip_y: false,
        source_from: "",
        style_name: "",
        sub_type: 0,
        subtitle_keywords: null,
        subtitle_template_original_fontsize: 0.0,
        text_alpha: 1.0,
        text_color: cfg.baseColor,
        text_curve: null,
        text_preset_resource_id: "",
        text_size: 30,
        text_to_audio_ids: [],
        tts_auto_update: false,
        type: "subtitle",
        typesetting: 0,
        underline: false,
        underline_offset: 0.22,
        underline_width: 0.05,
        use_effect_default_color: true,
        words: { end_time: [], start_time: [], text: [] }
      });
      const dur = Math.max(1, sub.endUs - sub.startUs);
      segs.push(
        makeBaseSegment({
          segmentId: uid(),
          materialId: txtId,
          srcStartUs: 0,
          srcDurUs: dur,
          tlStartUs: sub.startUs,
          tlDurUs: dur,
          renderIndex: renderIdx,
          trackRenderIndex: renderIdx,
          volume: 1.0,
          posY: cfg.positionY,
          extraRefs: [animId]
        })
      );
    }
    if (segs.length) {
      draft.tracks.push({
        attribute: 0,
        flag: 0,
        id: uid(),
        is_default_name: !trackName,
        name: trackName || "",
        segments: segs,
        type: "text"
      });
    }
  };

  const baseSubCfg = {
    fontSize: 6.5,
    positionY: -0.58,
    lineMaxWidth: 0.78,
    baseColor: "#FFFFFF",
    strokeColor: "#000000",
    strokeWidth: 0.07
  };

  appendSubTrack(mainSubs, baseSubCfg, language, subtitleTrackName, 14000);
  if (refSubs && refSubs.length) {
    appendSubTrack(
      refSubs,
      {
        ...baseSubCfg,
        positionY: -0.74,
        fontSize: Number(Math.max(4.8, baseSubCfg.fontSize * 0.82).toFixed(2)),
        baseColor: "#FFE58F"
      },
      "zh-CN",
      refTrackName || "中文参考轨",
      14001
    );
  }

  let computedDur = totalDurationUs;
  for (const t of draft.tracks) {
    for (const s of t.segments) {
      computedDur = Math.max(computedDur, (s.target_timerange.start || 0) + (s.target_timerange.duration || 0));
    }
  }
  draft.duration = computedDur;

  const metaInfo = {
    cloud_package_completed_time: "",
    draft_cloud_capcut_purchase_info: "",
    draft_cloud_last_action_download: false,
    draft_cloud_materials: [],
    draft_cloud_purchase_info: "",
    draft_cloud_template_id: "",
    draft_cloud_tutorial_info: "",
    draft_cloud_videocut_purchase_info: "",
    draft_cover: "draft_cover.jpg",
    draft_deeplink_url: "",
    draft_enterprise_info: {
      draft_enterprise_extra: "",
      draft_enterprise_id: "",
      draft_enterprise_name: "",
      enterprise_material: []
    },
    draft_fold_path: draftName,
    draft_id: did,
    draft_is_ai_packaging_used: false,
    draft_is_ai_shorts: false,
    draft_is_article_video_draft: false,
    draft_is_from_deeplink: "false",
    draft_is_invisible: false,
    draft_materials: [{ type: 0, value: metaVideoItems }],
    draft_materials_copied_info: [],
    draft_name: draftName,
    draft_new_version: "",
    draft_removable_storage_device: "",
    draft_root_path: "",
    draft_segment_extra_info: [],
    draft_timeline_materials_size_: totalMediaBytes,
    draft_type: "",
    tm_draft_cloud_completed: "",
    tm_draft_cloud_modified: 0,
    tm_draft_create: tsUs,
    tm_draft_modified: tsUs,
    tm_draft_removed: 0,
    tm_duration: computedDur
  };

  return { draft, metaInfo, computedDur };
}

// ===== Media Path Resolution & Copy =====

function joinPhysicalMediaPath(mediaRoot, clip, dramaName) {
  const root = String(mediaRoot || "").trim();
  if (!root) return "";
  const isWin = root.includes("\\") || /^[A-Za-z]:/.test(root);
  const sep = isWin ? "\\" : "/";
  const cleanRoot = /^[A-Za-z]:[\\/]?$/.test(root)
    ? `${root.slice(0, 2)}${sep}`
    : root.replace(/[\\/]+$/, "");

  const rootLeaf = cleanRoot.split(/[\\/]+/).filter(Boolean).pop() || "";
  const rawRel = String(clip.relPath || clip.fileName || "").trim();
  const relParts = rawRel.split(/[\\/]+/).filter((p) => p && p !== "." && p !== "..");

  // Deduplicate top-level segment if mediaRoot already points to the drama root
  if (relParts.length > 1) {
    const first = relParts[0];
    const eq = isWin
      ? first.toLowerCase() === rootLeaf.toLowerCase() || (dramaName && first.toLowerCase() === dramaName.toLowerCase() && rootLeaf.toLowerCase() === dramaName.toLowerCase())
      : first === rootLeaf || (dramaName && first === dramaName && rootLeaf === dramaName);
    if (eq) relParts.shift();
  }

  const tail = relParts.length ? relParts.join(sep) : String(clip.fileName || "clip.mp4");
  if (cleanRoot.endsWith(sep)) return `${cleanRoot}${tail}`;
  return `${cleanRoot}${sep}${tail}`;
}

async function inferExistingMediaRoot(projHandle, clips, dramaName) {
  try {
    const metaDir = await optDir(projHandle, "jyedit_meta");
    const tlsDir = metaDir && await optDir(metaDir, "timelines");
    if (!tlsDir) return "";
    const clientIsWin = detectClientOs() === "windows";
    for await (const [, sub] of tlsDir.entries()) {
      if (!sub || sub.kind !== "directory") continue;
      const planJson = await readJson(sub, "episode_plan.json");
      const samplePath = planJson && Array.isArray(planJson.clips) && planJson.clips[0] && planJson.clips[0].source_path;
      if (!samplePath || typeof samplePath !== "string" || samplePath.startsWith(DRAFT_PATH_PLACEHOLDER)) continue;
      const sampleIsWin = samplePath.includes("\\") || /^[A-Za-z]:/.test(samplePath);
      if (sampleIsWin !== clientIsWin) continue; // Guard against macOS <-> Windows copied projects
      const normSample = samplePath.replace(/\\/g, "/");
      const firstClip = clips && clips[0];
      if (!firstClip) continue;
      const relClean = String(firstClip.relPath || firstClip.fileName || "").replace(/\\/g, "/").replace(/^\/+/, "");
      const segs = relClean.split("/").filter(Boolean);
      const markers = [
        segs.length >= 2 ? `/${segs[0]}/` : "",
        dramaName ? `/${dramaName}/` : ""
      ].filter(Boolean);
      for (const mk of markers) {
        const idx = clientIsWin
          ? normSample.toLowerCase().indexOf(mk.toLowerCase())
          : normSample.indexOf(mk);
        if (idx > 0) {
          let base = samplePath.slice(0, idx);
          if (mk === `/${dramaName}/`) {
            base = samplePath.slice(0, idx + mk.length - 1);
          }
          if (base) return base;
        }
      }
    }
  } catch (_e) {}
  return "";
}

async function copyClipIntoDraftMedia(projHandle, epCode, fileName, fileObj) {
  const safeEp = sanitizeFolderName(epCode || "EP01", "EP01");
  const safeName = sanitizeFolderName(fileName || (fileObj && fileObj.name) || "clip.mp4", "clip.mp4");
  const targetDir = await ensureDir(projHandle, ["jyedit_media", safeEp]);
  let needWrite = true;
  if (fileObj && Number.isFinite(fileObj.size) && fileObj.size > 0) {
    const existing = await optFile(targetDir, safeName);
    if (existing) {
      try {
        const ef = await existing.getFile();
        if (ef && ef.size === fileObj.size) needWrite = false;
      } catch (_e) {}
    }
  }
  if (needWrite) {
    if (!fileObj) throw new Error(`片段 ${safeName} 缺少浏览器文件句柄且未提供本地素材根目录。`);
    const fh = await targetDir.getFileHandle(safeName, { create: true });
    const writable = await fh.createWritable();
    try {
      const canPipe = typeof fileObj.stream === "function" && typeof WritableStream !== "undefined" && writable instanceof WritableStream;
      if (canPipe) {
        await fileObj.stream().pipeTo(writable);
      } else {
        await writable.write(await fileObj.arrayBuffer());
        await writable.close();
      }
    } catch (err) {
      try { await writable.abort(); } catch (_e) {}
      throw err;
    }
  }
  return `${DRAFT_PATH_PLACEHOLDER}/jyedit_media/${safeEp}/${safeName}`;
}

// ===== Timeline Compilation & Migration =====

function compileEpisodePlanData({
  dramaName,
  timelineName,
  clipsInput,
  resolvedPaths,
  subtitleMode = "bilingual",
  aspectRatio = "auto",
  stripTrailingPeriod: stripPeriod = true,
  asrLang = "es"
}) {
  const first = clipsInput[0];
  let canvasW = 1080;
  let canvasH = 1920;
  if (aspectRatio === "16:9") {
    canvasW = 1920;
    canvasH = 1080;
  } else if (aspectRatio === "9:16") {
    canvasW = 1080;
    canvasH = 1920;
  } else if ((first.width || 0) > (first.height || 0)) {
    canvasW = 1920;
    canvasH = 1080;
  }
  const fps = 30.0;

  const compiledClips = [];
  const foreignSubs = [];
  const zhSubs = [];
  let tlCursorUs = 0;

  clipsInput.forEach((c, idx) => {
    const rawDurUs = Math.max(200_000, Math.round(Number(c.durationSec || 5) * 1_000_000));
    const inS = Number(c.inSec || 0);
    const hasOut = c.outSec !== null && c.outSec !== undefined && Number(c.outSec) > inS + 0.1;
    const inUs = Math.max(0, Math.min(rawDurUs - 100_000, Math.round(inS * 1_000_000)));
    const outUs = hasOut ? Math.min(rawDurUs, Math.round(Number(c.outSec) * 1_000_000)) : rawDurUs;
    const clipDurUs = Math.max(100_000, outUs - inUs);

    compiledClips.push({
      clipIndex: idx,
      sceneId: c.segmentId || `CLIP-${String(idx + 1).padStart(2, "0")}`,
      fileName: c.fileName || "clip.mp4",
      fileSize: c.fileSize || 0,
      sourcePath: resolvedPaths[idx],
      width: c.width || canvasW,
      height: c.height || canvasH,
      rawDurUs,
      inUs,
      outUs,
      tlStartUs: tlCursorUs,
      clipDurUs
    });

    for (const cue of c.cues || []) {
      let localSUs;
      let localEUs;
      if (cue.startSec !== null && cue.startSec !== undefined && cue.endSec !== null && cue.endSec !== undefined) {
        localSUs = Math.round(Number(cue.startSec) * 1_000_000);
        localEUs = Math.round(Number(cue.endSec) * 1_000_000);
      } else if (cue.startRatio !== null && cue.startRatio !== undefined && cue.endRatio !== null && cue.endRatio !== undefined) {
        localSUs = Math.round(Number(cue.startRatio) * rawDurUs);
        localEUs = Math.round(Number(cue.endRatio) * rawDurUs);
      } else {
        continue;
      }

      if (localEUs <= inUs + 50_000 || localSUs >= outUs - 50_000) continue;
      const relSUs = Math.max(0, localSUs - inUs);
      let relEUs = Math.min(clipDurUs, localEUs - inUs);
      if (relEUs <= relSUs + 80_000) relEUs = Math.min(clipDurUs, relSUs + 250_000);

      const tlSUs = tlCursorUs + relSUs;
      const tlEUs = tlCursorUs + relEUs;

      const rawF = String(cue.foreignText || "").trim();
      const rawZ = String(cue.zhText || "").trim();
      if (rawF) {
        let cf = sanitizeForeignSubtitle(rawF, true);
        if (stripPeriod) cf = stripTrailingPeriod(cf);
        if (cf) {
          const fl = wrapForeignLines(cf, 28, 2);
          foreignSubs.push({ startUs: tlSUs, endUs: tlEUs, text: fl.join("\n") });
        }
      }
      if (rawZ) {
        const cz = rawZ.replace(/\s+/g, " ").trim();
        if (cz) {
          const zl = wrapCjkLines(cz, 20, 2);
          zhSubs.push({ startUs: tlSUs, endUs: tlEUs, text: zl.join("\n") });
        }
      }
    }

    tlCursorUs += clipDurUs;
  });

  clampTrackOverlaps(foreignSubs);
  clampTrackOverlaps(zhSubs);

  let mainSubs = foreignSubs;
  let refSubs = zhSubs;
  let subTrackName = "外语成片主轨";
  if (subtitleMode === "foreign_only") {
    refSubs = [];
  } else if (subtitleMode === "zh_only") {
    mainSubs = zhSubs;
    refSubs = [];
    subTrackName = "中文字幕轨";
  }

  return {
    dramaName,
    timelineName,
    canvasW,
    canvasH,
    fps,
    language: subtitleMode === "zh_only" ? "zh-CN" : (asrLang || "es"),
    subtitleTrackName: subTrackName,
    refTrackName: "中文参考副轨",
    compiledClips,
    mainSubs,
    refSubs,
    foreignSubCount: subtitleMode === "zh_only" ? 0 : foreignSubs.length,
    zhSubCount: subtitleMode === "foreign_only" ? 0 : zhSubs.length,
    totalDurationUs: tlCursorUs
  };
}

async function listProjectTimelineDetailsLocal(projHandle) {
  const tlRoot = await optDir(projHandle, "Timelines");
  if (tlRoot) {
    const pJson = await readJson(tlRoot, "project.json");
    if (pJson && Array.isArray(pJson.timelines)) {
      const mainId = String(pJson.main_timeline_id || "");
      const out = [];
      for (const t of pJson.timelines) {
        if (!t || t.is_marked_delete) continue;
        const tid = String(t.id || "");
        const tname = String(t.name || "").trim();
        if (!tid || !tname) continue;
        out.push({ id: tid, name: tname, isMain: tid === mainId });
      }
      return { projectData: pJson, details: out };
    }
  }
  return { projectData: null, details: [] };
}

async function migrateSingleTimelineIfNeededLocal(projHandle) {
  const tlRoot = await optDir(projHandle, "Timelines");
  const existingProj = tlRoot && await optFile(tlRoot, "project.json");
  if (existingProj) return;
  const rootData = await readJson(projHandle, "draft_info.json");
  if (!rootData || !Array.isArray(rootData.tracks) || !rootData.tracks.length) return;

  const origId = String(rootData.id || "").trim() || uid();
  const origName = String(rootData.name || "").trim() || "时间线01";
  const ts = nowUs();
  const newTlRoot = await ensureDir(projHandle, ["Timelines"]);
  const tlSub = await ensureDir(newTlRoot, [origId]);
  rootData.id = origId;
  rootData.name = origName;
  await writeJson(tlSub, "draft_info.json", rootData);

  const projectData = {
    config: {
      color_space: -1,
      hdr_vivid: false,
      mixed_track_mode_on: false,
      render_index_track_mode_on: false,
      use_float_render: false
    },
    create_time: Number(rootData.create_time || ts),
    id: origId,
    main_timeline_id: origId,
    timelines: [
      {
        create_time: Number(rootData.create_time || ts),
        id: origId,
        is_marked_delete: false,
        name: origName,
        update_time: ts
      }
    ],
    update_time: ts,
    version: 0
  };
  await writeJson(newTlRoot, "project.json", projectData);

  const layoutFile = await optFile(projHandle, "timeline_layout.json");
  if (!layoutFile) {
    await writeJson(projHandle, "timeline_layout.json", {
      activeTimeline: origId,
      dockItems: [{ dockIndex: 0, ratio: 1, timelineIds: [origId], timelineNames: [origName] }],
      layoutOrientation: 1
    });
  }
}

async function backupFileOnceForTag(srcDir, srcName, backupDir, bakName) {
  if (!srcDir || !backupDir) return false;
  // Avoid overwriting an earlier snapshot taken during the same batch second.
  const already = await optFile(backupDir, bakName);
  if (already) return false;
  const bytes = await readBytes(srcDir, srcName);
  if (!bytes) return false;
  await writeBytes(backupDir, bakName, bytes);
  return true;
}

async function writeTimelineSidecars(projHandle, compiled) {
  const safeName = sanitizeFolderName(compiled.timelineName, "EP01");
  const tlMetaDir = await ensureDir(projHandle, ["jyedit_meta", "timelines", safeName]);
  const fSrt = formatSrt(compiled.mainSubs);
  if (fSrt) await writeText(tlMetaDir, `${safeName}.srt`, fSrt);
  if (compiled.refSubs && compiled.refSubs.length) {
    const rSrt = formatSrt(compiled.refSubs);
    if (rSrt) await writeText(tlMetaDir, `${safeName}_ref.srt`, rSrt);
  }
  await writeJson(tlMetaDir, "episode_plan.json", {
    schema: "jyedit-browser-plan-v1",
    drama_name: compiled.dramaName,
    episode_id: compiled.timelineName,
    clips: compiled.compiledClips.map((c) => ({
      scene_id: c.sceneId,
      source_path: c.sourcePath,
      timeline_start_us: c.tlStartUs,
      timeline_duration_us: c.clipDurUs
    }))
  });
}

async function seedNewProjectRootFiles(projHandle, draftJson, metaInfo, language) {
  await writeJson(projHandle, "draft_info.json", draftJson);
  await writeJson(projHandle, "draft_content.json", draftJson);
  await writeJson(projHandle, "draft_meta_info.json", metaInfo);
  await writeJson(projHandle, "draft_virtual_store.json", {
    draft_materials: [],
    draft_virtual_store: [{ type: 0, value: [] }]
  });
  await writeJson(projHandle, "draft_agency_config.json", {
    is_auto_agency_enabled: false,
    is_auto_agency_popup: false,
    is_single_agency_mode: false,
    marterials: null,
    use_converter: false,
    video_resolution: 1080
  });
  await writeJson(projHandle, "draft_biz_config.json", {
    timeline_track_settings: {},
    track_settings: {}
  });
  const ts = nowSec();
  const langLabel = language === "es" ? "spanish,Auto" : "english,Auto";
  const settingsTxt = [
    "[General]",
    `cloud_last_modify_platform=${detectClientOs()}`,
    `draft_create_time=${ts}`,
    `draft_last_edit_time=${ts}`,
    "enable10bit=false",
    "real_edit_keys=1",
    "real_edit_seconds=1",
    `text_recognize_original_language="${langLabel}"`,
    ""
  ].join("\n");
  await writeText(projHandle, "draft_settings", settingsTxt);
}

async function safelyTouchPlaintextRootMeta(projHandle, durationUs) {
  const existingMeta = await optFile(projHandle, "draft_meta_info.json");
  if (!existingMeta) return;
  try {
    const raw = await (await existingMeta.getFile()).text();
    // Critical: Jianying 12.0 encrypts draft_meta_info.json once saved by desktop client. Never overwrite ciphertext!
    if (!raw.trimStart().startsWith("{")) return;
    const obj = JSON.parse(raw);
    obj.tm_draft_modified = nowUs();
    if (Number.isFinite(durationUs) && durationUs > 0) obj.tm_duration = durationUs;
    await writeJson(projHandle, "draft_meta_info.json", obj);
  } catch (_e) {}
}

async function writeSingleTimelineToProj({
  projHandle,
  projName,
  projectExisted,
  compiled,
  targetTimelineId = "",
  duplicatePolicy = "version",
  backupTsTag = ""
}) {
  const tsTag = backupTsTag || makeTsTag();
  const ts = nowUs();
  const backupDir = await ensureDir(projHandle, ["jyedit_meta", "backups"]);

  let resolvedTlId = String(targetTimelineId || "").trim();
  let actualTlName = compiled.timelineName;

  if (projectExisted) {
    await migrateSingleTimelineIfNeededLocal(projHandle);
  }
  const { projectData: loadedProjData, details } = projectExisted
    ? await listProjectTimelineDetailsLocal(projHandle)
    : { projectData: null, details: [] };

  if (resolvedTlId) {
    const hit = details.find((d) => d.id === resolvedTlId);
    if (!hit) {
      throw new Error(`在工程《${projName}》中未找到指定的时间线 (id=${resolvedTlId})`);
    }
    actualTlName = hit.name;
  } else if (projectExisted && details.length) {
    const reqLow = actualTlName.trim().toLowerCase();
    const hitSame = duplicatePolicy === "overwrite"
      ? details.find((d) => d.name.trim().toLowerCase() === reqLow)
      : null;
    if (hitSame) {
      resolvedTlId = hitSame.id;
      actualTlName = hitSame.name;
    } else {
      actualTlName = resolveUniqueTimelineName(
        actualTlName,
        details.map((d) => d.name),
        duplicatePolicy
      );
    }
  }

  const finalCompiled = { ...compiled, timelineName: actualTlName };
  const tlId = resolvedTlId || uid();
  const { draft: draftJson, metaInfo, computedDur } = buildDraftPayloads({
    draftName: actualTlName,
    draftId: tlId,
    width: finalCompiled.canvasW,
    height: finalCompiled.canvasH,
    fps: finalCompiled.fps,
    clips: finalCompiled.compiledClips,
    mainSubs: finalCompiled.mainSubs,
    refSubs: finalCompiled.refSubs,
    subtitleTrackName: finalCompiled.subtitleTrackName,
    refTrackName: finalCompiled.refTrackName,
    language: finalCompiled.language,
    totalDurationUs: finalCompiled.totalDurationUs
  });

  if (!projectExisted) {
    await seedNewProjectRootFiles(projHandle, draftJson, metaInfo, finalCompiled.language);
  }

  const tlRoot = await ensureDir(projHandle, ["Timelines"]);
  const tlSub = await ensureDir(tlRoot, [tlId]);
  const layoutExists = await optFile(projHandle, "timeline_layout.json");
  let projectData = loadedProjData;

  if (resolvedTlId && projectData) {
    // In-place replacement (preserving tab order & backing up old files)
    const isMainTl = String(projectData.main_timeline_id || "") === tlId;
    await backupFileOnceForTag(tlRoot, "project.json", backupDir, `timelines_project.${tsTag}.bak`);
    if (layoutExists) {
      await backupFileOnceForTag(projHandle, "timeline_layout.json", backupDir, `timeline_layout.${tsTag}.bak`);
    }
    await backupFileOnceForTag(tlSub, "draft_info.json", backupDir, `tl_${tlId.slice(0, 8)}_draft_info.${tsTag}.bak`);
    if (isMainTl) {
      await backupFileOnceForTag(projHandle, "draft_info.json", backupDir, `root_draft_info.${tsTag}.bak`);
    }

    await writeJson(tlSub, "draft_info.json", draftJson);
    await writeJson(tlSub, "draft_info.json.bak", draftJson);
    await removeFileIfExists(tlSub, "template-2.tmp");

    if (!(await optFile(tlSub, "attachment_pc_common.json"))) {
      await writeJson(tlSub, "attachment_pc_common.json", {
        ai_packaging_infos: [],
        broll: { ai_packaging_infos: [] },
        commercial_music_category_ids: [],
        pc_feature_flag: 0,
        recognize_tasks: [],
        template_item_infos: [],
        unlock_template_ids: []
      });
    }
    if (!(await optFile(tlSub, "attachment_editing.json"))) {
      await writeJson(tlSub, "attachment_editing.json", {
        editing_draft: { edit_type: 0, version: "1.0.0" }
      });
    }

    if (isMainTl) {
      await writeJson(projHandle, "draft_info.json", draftJson);
      await writeJson(projHandle, "draft_info.json.bak", draftJson);
      if (await optFile(projHandle, "draft_content.json")) {
        await writeJson(projHandle, "draft_content.json", draftJson);
      }
      await removeFileIfExists(projHandle, "template-2.tmp");
    }

    for (const item of projectData.timelines) {
      if (item && String(item.id || "") === tlId && !item.is_marked_delete) {
        item.name = actualTlName;
        item.update_time = ts;
      }
    }
    projectData.update_time = ts;
    await writeJson(tlRoot, "project.json", projectData);
    await writeJson(tlRoot, "project.json.bak", projectData);

    const layoutObj = await readJson(projHandle, "timeline_layout.json");
    if (layoutObj) {
      layoutObj.activeTimeline = tlId;
      await writeJson(projHandle, "timeline_layout.json", layoutObj);
    }

    await safelyTouchPlaintextRootMeta(projHandle, computedDur);
    await writeTimelineSidecars(projHandle, finalCompiled);

    const activeCnt = projectData.timelines.filter((t) => t && !t.is_marked_delete).length;
    return {
      mode: "updated_timeline",
      projectName: projName,
      actualTimelineName: actualTlName,
      requestedTimelineName: compiled.timelineName,
      renamedForDuplicate: false,
      timelineId: tlId,
      timelineCount: activeCnt,
      clipCount: finalCompiled.compiledClips.length,
      durationSec: Number((computedDur / 1_000_000).toFixed(2)),
      foreignSubCount: finalCompiled.foreignSubCount,
      zhSubCount: finalCompiled.zhSubCount
    };
  }

  // Append new timeline to existing or newly seeded project
  if (projectExisted) {
    await backupFileOnceForTag(tlRoot, "project.json", backupDir, `timelines_project.${tsTag}.bak`);
    if (layoutExists) {
      await backupFileOnceForTag(projHandle, "timeline_layout.json", backupDir, `timeline_layout.${tsTag}.bak`);
    }
  }

  await writeJson(tlSub, "draft_info.json", draftJson);
  await writeJson(tlSub, "draft_info.json.bak", draftJson);
  await writeJson(tlSub, "attachment_pc_common.json", {
    ai_packaging_infos: [],
    broll: { ai_packaging_infos: [] },
    commercial_music_category_ids: [],
    pc_feature_flag: 0,
    recognize_tasks: [],
    template_item_infos: [],
    unlock_template_ids: []
  });
  await writeJson(tlSub, "attachment_editing.json", {
    editing_draft: { edit_type: 0, version: "1.0.0" }
  });

  if (!projectData) {
    projectData = {
      config: {
        color_space: -1,
        hdr_vivid: false,
        mixed_track_mode_on: false,
        render_index_track_mode_on: false,
        use_float_render: false
      },
      create_time: ts,
      id: tlId,
      main_timeline_id: tlId,
      timelines: [],
      update_time: ts,
      version: 0
    };
  }

  const kept = (projectData.timelines || []).filter(
    (item) => !(item && item.name === actualTlName && !item.is_marked_delete)
  );
  kept.push({
    create_time: ts,
    id: tlId,
    is_marked_delete: false,
    name: actualTlName,
    update_time: ts
  });
  projectData.timelines = kept;
  projectData.update_time = ts;
  if (!projectData.main_timeline_id) projectData.main_timeline_id = tlId;
  await writeJson(tlRoot, "project.json", projectData);
  await writeJson(tlRoot, "project.json.bak", projectData);

  const layoutObj = (await readJson(projHandle, "timeline_layout.json")) || {
    activeTimeline: tlId,
    dockItems: [{ dockIndex: 0, ratio: 1, timelineIds: [], timelineNames: [] }],
    layoutOrientation: 1
  };
  const dockItems = Array.isArray(layoutObj.dockItems) && layoutObj.dockItems.length
    ? layoutObj.dockItems
    : [{ dockIndex: 0, ratio: 1, timelineIds: [], timelineNames: [] }];
  const primaryDock = dockItems[0];
  const oldIds = Array.isArray(primaryDock.timelineIds) ? primaryDock.timelineIds : [];
  const oldNames = Array.isArray(primaryDock.timelineNames) ? primaryDock.timelineNames : [];
  const fIds = [];
  const fNames = [];
  for (let i = 0; i < Math.max(oldIds.length, oldNames.length); i++) {
    const tid = oldIds[i];
    const tname = oldNames[i];
    if (tid === tlId || tname === actualTlName) continue;
    if (tid) fIds.push(tid);
    if (tname) fNames.push(tname);
  }
  fIds.push(tlId);
  fNames.push(actualTlName);
  primaryDock.timelineIds = fIds;
  primaryDock.timelineNames = fNames;
  layoutObj.dockItems = dockItems;
  layoutObj.activeTimeline = tlId;
  await writeJson(projHandle, "timeline_layout.json", layoutObj);

  await safelyTouchPlaintextRootMeta(projHandle, computedDur);
  await writeTimelineSidecars(projHandle, finalCompiled);

  return {
    mode: projectExisted ? "appended" : "created",
    projectName: projName,
    actualTimelineName: actualTlName,
    requestedTimelineName: compiled.timelineName,
    renamedForDuplicate: actualTlName !== compiled.timelineName,
    timelineId: tlId,
    timelineCount: kept.filter((t) => !t.is_marked_delete).length,
    clipCount: finalCompiled.compiledClips.length,
    durationSec: Number((computedDur / 1_000_000).toFixed(2)),
    foreignSubCount: finalCompiled.foreignSubCount,
    zhSubCount: finalCompiled.zhSubCount
  };
}

async function resolveClipPathsForEpisode({
  projHandle,
  dramaName,
  epCode,
  clipEntries,
  explicitMediaRoot,
  inferredMediaRoot,
  onCopyProgress
}) {
  const manualRoot = String(explicitMediaRoot || "").trim();
  const baseRoot = manualRoot || inferredMediaRoot || "";
  if (baseRoot) {
    return {
      mode: manualRoot ? "media_root" : "inferred_root",
      rootUsed: baseRoot,
      paths: clipEntries.map((entry) => joinPhysicalMediaPath(baseRoot, entry.payloadClip, dramaName))
    };
  }
  const paths = [];
  for (let i = 0; i < clipEntries.length; i++) {
    const entry = clipEntries[i];
    if (onCopyProgress) onCopyProgress(i + 1, clipEntries.length, entry.payloadClip.fileName);
    const placeholderPath = await copyClipIntoDraftMedia(
      projHandle,
      entry.payloadClip.epCode || epCode,
      entry.payloadClip.fileName,
      entry.file
    );
    paths.push(placeholderPath);
  }
  return { mode: "draft_media_copy", rootUsed: "jyedit_media", paths };
}

// ===== Public High-Level Direct Export API =====

export async function exportEpisodeLocalDirect({
  rootHandle,
  payload,
  clipEntries,
  onProgress
}) {
  await ensureLocalDirWritePermission(rootHandle);
  const report = (percent, message) => {
    if (typeof onProgress === "function") onProgress({ percent, message });
  };
  const projectName = sanitizeFolderName(payload.projectName || payload.dramaName || "短剧工程");
  const { projHandle, resolvedProjName } = await resolveProjectDirHandle(rootHandle, projectName, { create: true });
  await assertNotLocked(projHandle, resolvedProjName);

  const projectExisted = Boolean(
    (await optDir(projHandle, "Timelines") && await optFile(await optDir(projHandle, "Timelines"), "project.json")) ||
    await optFile(projHandle, "draft_info.json")
  );
  if (payload.targetTimelineId && !projectExisted) {
    throw new Error(`目标剪映草稿工程《${resolvedProjName}》尚不存在，无法替换指定时间线。`);
  }

  report(15, `正在解析 ${clipEntries.length} 镜本地素材路径...`);
  const inferredRoot = !String(payload.mediaRoot || "").trim() && projectExisted
    ? await inferExistingMediaRoot(projHandle, clipEntries.map((c) => c.payloadClip), payload.dramaName || "")
    : "";

  const pathRes = await resolveClipPathsForEpisode({
    projHandle,
    dramaName: payload.dramaName || resolvedProjName,
    epCode: payload.timelineName || "EP01",
    clipEntries,
    explicitMediaRoot: payload.mediaRoot,
    inferredMediaRoot: inferredRoot,
    onCopyProgress: (idx, total, fname) => {
      const pct = 15 + Math.round((45 * idx) / Math.max(1, total));
      report(pct, `正在同步镜头素材至草稿 (${idx}/${total})：${fname}`);
    }
  });

  report(70, `正在编译时间线「${payload.timelineName || "EP01"}」与双语字幕...`);
  const compiled = compileEpisodePlanData({
    dramaName: payload.dramaName || resolvedProjName,
    timelineName: payload.timelineName || "EP01",
    clipsInput: clipEntries.map((e) => ({
      ...e.payloadClip,
      durationSec: e.durationSec,
      width: e.width,
      height: e.height
    })),
    resolvedPaths: pathRes.paths,
    subtitleMode: payload.subtitleMode || "bilingual",
    aspectRatio: payload.aspectRatio || "auto",
    stripTrailingPeriod: payload.stripTrailingPeriod !== false,
    asrLang: payload.asrLang || "es"
  });

  report(88, "正在安全写入剪映 12.0 草稿文件并生成备份...");
  const res = await writeSingleTimelineToProj({
    projHandle,
    projName: resolvedProjName,
    projectExisted,
    compiled,
    targetTimelineId: payload.targetTimelineId || "",
    duplicatePolicy: payload.duplicatePolicy || "version"
  });

  report(100, `✅ 已直接写入《${resolvedProjName} / ${res.actualTimelineName}》`);
  return {
    ...res,
    ok: true,
    localDirectWrite: true,
    projectDir: `${rootHandle.name}/${resolvedProjName}`,
    mediaPathMode: pathRes.mode,
    mediaRootUsed: pathRes.rootUsed,
    bgmCount: 0,
    sfxCount: 0,
    autoRefresh: {
      enabled: false,
      quitPerformed: false,
      reopened: false,
      message: "纯浏览器直写完成：在剪映首页点击进入该工程即可查看（若已打开此工程，退回首页重进即可刷新）。"
    },
    registrationNote: projectExisted
      ? `已跳过 Python 桥接，通过浏览器直接写入《${resolvedProjName} / ${res.actualTimelineName}》（如剪映停留在首页，直接点进工程；若已在工程内，退回首页再进即可刷新；原有内容已自动备份至 jyedit_meta/backups）。`
      : `已直接新建多时间线工程文件夹《${resolvedProjName}》（若未立即出现在剪映首页，可重启一次剪映或通过「本地导入/打开目录」加载）。`
  };
}

export async function exportBatchLocalDirect({
  rootHandle,
  payload,
  episodeEntries,
  onProgress
}) {
  await ensureLocalDirWritePermission(rootHandle);
  const report = (percent, message) => {
    if (typeof onProgress === "function") onProgress({ percent, message });
  };
  if (!Array.isArray(episodeEntries) || !episodeEntries.length) {
    throw new Error("请至少勾选 1 个含有效视频片段的分集再批量写入。");
  }

  const projectName = sanitizeFolderName(payload.projectName || payload.dramaName || "短剧工程");
  const { projHandle, resolvedProjName } = await resolveProjectDirHandle(rootHandle, projectName, { create: true });
  await assertNotLocked(projHandle, resolvedProjName);

  let projectExisted = Boolean(
    (await optDir(projHandle, "Timelines") && await optFile(await optDir(projHandle, "Timelines"), "project.json")) ||
    await optFile(projHandle, "draft_info.json")
  );
  if (projectExisted) {
    await migrateSingleTimelineIfNeededLocal(projHandle);
  }

  const batchTsTag = makeTsTag();
  const sampleClips = episodeEntries[0] && episodeEntries[0].clipEntries
    ? episodeEntries[0].clipEntries.map((c) => c.payloadClip)
    : [];
  const inferredRoot = !String(payload.mediaRoot || "").trim() && projectExisted
    ? await inferExistingMediaRoot(projHandle, sampleClips, payload.dramaName || "")
    : "";

  const results = [];
  const errors = [];
  let mediaPathMode = String(payload.mediaRoot || "").trim() ? "media_root" : (inferredRoot ? "inferred_root" : "draft_media_copy");
  const totalEps = episodeEntries.length;

  for (let idx = 0; idx < totalEps; idx++) {
    const epEntry = episodeEntries[idx];
    const epCode = epEntry.epCode || epEntry.timelineName || `EP${String(idx + 1).padStart(2, "0")}`;
    const basePct = 10 + Math.round((85 * idx) / Math.max(1, totalEps));
    report(basePct, `正在直写 ${epCode}（${idx + 1}/${totalEps} 集）...`);

    try {
      const pathRes = await resolveClipPathsForEpisode({
        projHandle,
        dramaName: payload.dramaName || resolvedProjName,
        epCode,
        clipEntries: epEntry.clipEntries,
        explicitMediaRoot: payload.mediaRoot,
        inferredMediaRoot: inferredRoot,
        onCopyProgress: (cIdx, cTotal, fname) => {
          const epSlice = Math.round(85 / Math.max(1, totalEps));
          const subPct = basePct + Math.round((epSlice * 0.65 * cIdx) / Math.max(1, cTotal));
          report(subPct, `${epCode} 同步素材 (${cIdx}/${cTotal})：${fname}`);
        }
      });
      mediaPathMode = pathRes.mode;

      const compiled = compileEpisodePlanData({
        dramaName: payload.dramaName || resolvedProjName,
        timelineName: epEntry.timelineName || epCode,
        clipsInput: epEntry.clipEntries.map((e) => ({
          ...e.payloadClip,
          durationSec: e.durationSec,
          width: e.width,
          height: e.height
        })),
        resolvedPaths: pathRes.paths,
        subtitleMode: payload.subtitleMode || "bilingual",
        aspectRatio: payload.aspectRatio || "auto",
        stripTrailingPeriod: payload.stripTrailingPeriod !== false,
        asrLang: payload.asrLang || "es"
      });

      const wRes = await writeSingleTimelineToProj({
        projHandle,
        projName: resolvedProjName,
        projectExisted,
        compiled,
        targetTimelineId: epEntry.targetTimelineId || "",
        duplicatePolicy: payload.duplicatePolicy || "version",
        backupTsTag: batchTsTag
      });
      projectExisted = true;
      results.push({
        ok: true,
        epCode,
        mode: wRes.mode,
        actualTimelineName: wRes.actualTimelineName,
        timelineId: wRes.timelineId,
        renamedForDuplicate: wRes.renamedForDuplicate,
        clipCount: wRes.clipCount,
        durationSec: wRes.durationSec,
        foreignSubCount: wRes.foreignSubCount,
        zhSubCount: wRes.zhSubCount,
        bgmCount: 0,
        sfxCount: 0,
        timelineCount: wRes.timelineCount
      });
    } catch (err) {
      errors.push({ epCode, error: (err && err.message) || String(err) });
    }
  }

  if (!results.length) {
    const firstErr = (errors[0] && errors[0].error) || "未知错误";
    throw new Error(`批量直写全部失败：${firstErr}`);
  }

  const last = results[results.length - 1];
  const totalClips = results.reduce((s, r) => s + Number(r.clipCount || 0), 0);
  const totalDur = Number(results.reduce((s, r) => s + Number(r.durationSec || 0), 0).toFixed(2));
  const replacedCount = results.filter((r) => r.mode === "updated_timeline").length;

  report(100, `✅ 免桥接批量直写完成：${results.length}/${totalEps} 集`);
  return {
    ok: true,
    localDirectWrite: true,
    projectName: resolvedProjName,
    projectDir: `${rootHandle.name}/${resolvedProjName}`,
    totalEpisodes: totalEps,
    succeededCount: results.length,
    failedCount: errors.length,
    replacedCount,
    totalClips,
    totalDurationSec: totalDur,
    totalBgmCues: 0,
    totalSfxCues: 0,
    timelineCount: last.timelineCount,
    mediaPathMode,
    results,
    errors,
    autoRefresh: {
      enabled: false,
      quitPerformed: false,
      reopened: false,
      message: replacedCount > 0
        ? `纯浏览器直写完成（含 ${replacedCount} 集原地替换，旧版已自动备份至 jyedit_meta/backups）。`
        : "纯浏览器直写完成（旧索引已自动备份至 jyedit_meta/backups）。"
    },
    registrationNote: `在剪映首页点击《${resolvedProjName}》即可一次查看全部 ${results.length} 集时间线；若剪映已停留在工程编辑页，请退回首页再重新点进即可刷新。`
  };
}

// ===== Pure-Browser Backup Inspection & Restore =====

export async function listLocalJianyingBackups(rootHandle, projectName, limit = 20) {
  await ensureLocalDirWritePermission(rootHandle);
  const { projHandle, resolvedProjName } = await resolveProjectDirHandle(rootHandle, projectName, { create: false });
  if (!projHandle) {
    return { ok: true, projectName: resolvedProjName, backups: [] };
  }
  const metaDir = await optDir(projHandle, "jyedit_meta");
  const backupDir = metaDir && await optDir(metaDir, "backups");
  if (!backupDir) {
    return { ok: true, projectName: resolvedProjName, backups: [] };
  }

  const groups = new Map();
  for await (const [fname, handle] of backupDir.entries()) {
    if (!handle || handle.kind !== "file") continue;
    const m = fname.match(BACKUP_FILE_RE);
    if (!m) continue;
    const [, kind, tlPrefix, tsTag] = m;
    let grp = groups.get(tsTag);
    if (!grp) {
      grp = {
        tsTag,
        filesCount: 0,
        totalSizeBytes: 0,
        tlPrefixes: [],
        projectBakName: null,
        hasProjectIndex: false,
        hasLayout: false,
        hasRootDraft: false
      };
      groups.set(tsTag, grp);
    }
    const f = await handle.getFile();
    grp.filesCount++;
    grp.totalSizeBytes += Number(f.size || 0);
    if (kind === "timelines_project") {
      grp.hasProjectIndex = true;
      grp.projectBakName = fname;
    } else if (kind === "timeline_layout") {
      grp.hasLayout = true;
    } else if (kind === "root_draft_info") {
      grp.hasRootDraft = true;
    } else if (tlPrefix) {
      grp.tlPrefixes.push(tlPrefix);
    }
  }

  const tlRoot = await optDir(projHandle, "Timelines");
  const liveProjJson = tlRoot && await readJson(tlRoot, "project.json");
  const liveMap = new Map();
  if (liveProjJson && Array.isArray(liveProjJson.timelines)) {
    for (const t of liveProjJson.timelines) {
      if (t && t.id) liveMap.set(String(t.id), String(t.name || t.id));
    }
  }
  const allTlDirs = [];
  if (tlRoot) {
    for await (const [name, h] of tlRoot.entries()) {
      if (h && h.kind === "directory") allTlDirs.push(name);
    }
  }

  const sortedTags = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a)).slice(0, limit);
  const backups = [];
  for (const tsTag of sortedTags) {
    const grp = groups.get(tsTag);
    const idToName = new Map(liveMap);
    if (grp.projectBakName) {
      const bakJson = await readJson(backupDir, grp.projectBakName);
      if (bakJson && Array.isArray(bakJson.timelines)) {
        for (const t of bakJson.timelines) {
          if (t && t.id && !idToName.has(String(t.id))) {
            idToName.set(String(t.id), String(t.name || t.id));
          }
        }
      }
    }
    const timelines = [];
    const seenIds = new Set();
    for (const pref of grp.tlPrefixes) {
      let fullId = null;
      for (const tid of idToName.keys()) {
        if (tid === pref || tid.startsWith(pref)) {
          fullId = tid;
          break;
        }
      }
      if (!fullId) {
        fullId = allTlDirs.find((d) => d === pref || d.startsWith(pref)) || pref;
      }
      if (seenIds.has(fullId)) continue;
      seenIds.add(fullId);
      timelines.push({ id: fullId, name: idToName.get(fullId) || fullId });
    }
    backups.push({
      tsTag,
      displayTime: formatTsDisplay(tsTag),
      filesCount: grp.filesCount,
      totalSizeBytes: grp.totalSizeBytes,
      timelines,
      hasProjectIndex: grp.hasProjectIndex,
      hasLayout: grp.hasLayout,
      hasRootDraft: grp.hasRootDraft
    });
  }

  return { ok: true, projectName: resolvedProjName, backups };
}

export async function restoreLocalJianyingBackup(rootHandle, projectName, tsTag) {
  await ensureLocalDirWritePermission(rootHandle);
  const cleanTag = String(tsTag || "").trim();
  if (!TS_TAG_RE.test(cleanTag)) {
    throw new Error(`备份时间戳格式无效：${tsTag}`);
  }
  const { projHandle, resolvedProjName } = await resolveProjectDirHandle(rootHandle, projectName, { create: false });
  if (!projHandle) {
    throw new Error(`未找到剪映草稿工程《${resolvedProjName}》`);
  }
  await assertNotLocked(projHandle, resolvedProjName);

  const metaDir = await optDir(projHandle, "jyedit_meta");
  const backupDir = metaDir && await optDir(metaDir, "backups");
  if (!backupDir) {
    throw new Error(`工程《${resolvedProjName}》没有备份目录`);
  }

  const matched = [];
  let projectBakName = null;
  for await (const [fname, handle] of backupDir.entries()) {
    if (!handle || handle.kind !== "file") continue;
    const m = fname.match(BACKUP_FILE_RE);
    if (!m || m[3] !== cleanTag) continue;
    matched.push({ kind: m[1], tlPrefix: m[2] || "", fname });
    if (m[1] === "timelines_project") projectBakName = fname;
  }
  if (!matched.length) {
    throw new Error(`未找到快照 ${cleanTag} 的备份文件`);
  }

  const tlRoot = await ensureDir(projHandle, ["Timelines"]);
  const idToName = new Map();
  for (const src of [
    projectBakName ? await readJson(backupDir, projectBakName) : null,
    await readJson(tlRoot, "project.json")
  ]) {
    if (src && Array.isArray(src.timelines)) {
      for (const t of src.timelines) {
        if (t && t.id && !idToName.has(String(t.id))) {
          idToName.set(String(t.id), String(t.name || t.id));
        }
      }
    }
  }
  const allTlDirs = [];
  for await (const [name, h] of tlRoot.entries()) {
    if (h && h.kind === "directory") allTlDirs.push(name);
  }

  const restoreOps = [];
  for (const item of matched) {
    if (item.kind === "timelines_project") {
      restoreOps.push({ bakName: item.fname, targetDir: tlRoot, targetName: "project.json", bakStem: "timelines_project", fullId: null });
    } else if (item.kind === "timeline_layout") {
      restoreOps.push({ bakName: item.fname, targetDir: projHandle, targetName: "timeline_layout.json", bakStem: "timeline_layout", fullId: null });
    } else if (item.kind === "root_draft_info") {
      restoreOps.push({ bakName: item.fname, targetDir: projHandle, targetName: "draft_info.json", bakStem: "root_draft_info", fullId: null });
    } else if (item.tlPrefix) {
      let fullId = null;
      for (const tid of idToName.keys()) {
        if (tid === item.tlPrefix || tid.startsWith(item.tlPrefix)) {
          fullId = tid;
          break;
        }
      }
      if (!fullId) fullId = allTlDirs.find((d) => d === item.tlPrefix || d.startsWith(item.tlPrefix)) || null;
      if (fullId) {
        const subDir = await ensureDir(tlRoot, [fullId]);
        restoreOps.push({
          bakName: item.fname,
          targetDir: subDir,
          targetName: "draft_info.json",
          bakStem: `tl_${fullId.slice(0, 8)}_draft_info`,
          fullId
        });
      }
    }
  }

  const preTag = makeTsTag();
  if (preTag !== cleanTag) {
    for (const op of restoreOps) {
      const curBytes = await readBytes(op.targetDir, op.targetName);
      if (curBytes) {
        await writeBytes(backupDir, `${op.bakStem}.${preTag}.bak`, curBytes);
      }
    }
  }

  const restoredTimelines = [];
  const seenTls = new Set();
  for (const op of restoreOps) {
    const raw = await readBytes(backupDir, op.bakName);
    if (!raw) continue;
    await writeBytes(op.targetDir, op.targetName, raw);
    if (op.targetName === "draft_info.json" || op.targetName === "project.json") {
      await writeBytes(op.targetDir, `${op.targetName}.bak`, raw);
    }
    await removeFileIfExists(op.targetDir, "template-2.tmp");
    if (op.fullId && !seenTls.has(op.fullId)) {
      seenTls.add(op.fullId);
      restoredTimelines.push({ id: op.fullId, name: idToName.get(op.fullId) || op.fullId });
    }
  }

  return {
    ok: true,
    localDirectWrite: true,
    projectName: resolvedProjName,
    tsTag: cleanTag,
    restoredTimelines,
    autoRefresh: {
      enabled: false,
      quitPerformed: false,
      reopened: false,
      message: `已从本地备份 ${cleanTag} 还原工程《${resolvedProjName}》`
    }
  };
}
