// Pure-browser folder/file scanner supporting:
// - Raw MP4/MOV/WEBM files or folders
// - 05素材 / videos / clips + _v2 multi-version grouping
// - 03分镜/*.md and flat/nested *.docx storyboards
// - 01剧本/*.docx bilingual dialogue maps (both full-width （） and half-width ())
// - .srt / .vtt sidecar subtitle files

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)$/i;
const SKIP_DIR_RE = /(^|\/)(08其他|整集预览|02资产|09剪辑工程|10封面|node_modules|\.git)(\/|$)/i;

function normEs(s) {
  return String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
}

async function unzipXmlFromDocx(file) {
  if (!file) return "";
  try {
    const buf = await file.arrayBuffer();
    const view = new DataView(buf);
    const td = new TextDecoder("utf-8");
    let eocdOff = -1;
    for (let i = Math.max(0, buf.byteLength - 65558); i <= buf.byteLength - 22; i++) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOff = i;
        break;
      }
    }
    if (eocdOff < 0) return "";
    const cdSize = view.getUint32(eocdOff + 12, true);
    const cdOff = view.getUint32(eocdOff + 16, true);
    let pos = cdOff;
    while (pos + 46 <= cdOff + cdSize && pos + 46 <= buf.byteLength) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const fnameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const lfhOff = view.getUint32(pos + 42, true);
      const fname = td.decode(new Uint8Array(buf, pos + 46, fnameLen));
      if (fname === "word/document.xml") {
        const lFnameLen = view.getUint16(lfhOff + 26, true);
        const lExtraLen = view.getUint16(lfhOff + 28, true);
        const dataStart = lfhOff + 30 + lFnameLen + lExtraLen;
        const slice = new Uint8Array(buf, dataStart, compSize);
        if (compMethod === 0) return td.decode(slice);
        if (compMethod === 8 && typeof DecompressionStream !== "undefined") {
          const ds = new DecompressionStream("deflate-raw");
          const stream = new Blob([slice]).stream().pipeThrough(ds);
          return await new Response(stream).text();
        }
        return "";
      }
      pos += 46 + fnameLen + extraLen + commentLen;
    }
  } catch (_e) {}
  return "";
}

async function readDocxParagraphs(file) {
  const xmlText = await unzipXmlFromDocx(file);
  if (!xmlText) return [];
  try {
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    const wNs = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const pEls = Array.from(doc.getElementsByTagNameNS(wNs, "p"));
    return pEls
      .map((pEl) => Array.from(pEl.getElementsByTagNameNS(wNs, "t")).map((t) => t.textContent || "").join("").trim())
      .filter(Boolean);
  } catch (_e) {
    return [];
  }
}

async function parseDocxBilingual(file) {
  const paras = await readDocxParagraphs(file);
  const map = {};
  const byEp = {};
  if (!paras.length) return { map, byEp };
  const sceneHdrRe = /^(?:\d+-\d+\s+)?(?:日|夜|晨|暮|黄昏|黎明)(?:[\/／](?:日|夜|晨|暮))?\s+(?:内|外)(?:[\/／](?:内|外))?\b/;
  let ep = 0;
  for (const ln of paras) {
    const mEp = ln.match(/^第(\d+)集$/);
    if (mEp) {
      ep = parseInt(mEp[1], 10);
      continue;
    }
    if (!ep || ln.startsWith("人物：") || ln.startsWith("出场人物：") || ln.startsWith("【字幕") || ln.startsWith("△") || sceneHdrRe.test(ln)) {
      continue;
    }
    const mDlg = ln.match(/^([^：:（(]+)(?:[（(]([^）)]+)[）)])?[：:](.+)$/);
    if (!mDlg) continue;
    const body = mDlg[3];
    const mEs = body.match(/[（(]([^（）()]*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][^（）()]*)[）)]\s*$/);
    if (!mEs) continue;
    const esTxt = mEs[1].trim();
    const zhTxt = body.slice(0, mEs.index).trim();
    const rec = { speaker: mDlg[1].trim(), note: (mDlg[2] || "").trim(), zh: zhTxt, es: esTxt };
    const k = normEs(esTxt);
    map[`${ep}::${k}`] = rec;
    if (!map[`0::${k}`]) map[`0::${k}`] = rec;
    if (!byEp[ep]) byEp[ep] = [];
    byEp[ep].push(rec);
  }
  return { map, byEp };
}

function parseSrtTime(ts) {
  const parts = ts.trim().replace(",", ".").split(":");
  if (parts.length === 3) return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
  if (parts.length === 2) return parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
  return parseFloat(ts) || 0;
}

function parseSrtText(raw, durSec) {
  const blocks = String(raw || "").replace(/^\ufeff/, "").trim().split(/\r?\n\s*\r?\n/);
  const rows = [];
  let maxT = durSec > 0 ? durSec : 0;
  for (const blk of blocks) {
    const lines = blk.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length || lines[0].toUpperCase().startsWith("WEBVTT")) continue;
    const tsIdx = lines[0].includes("-->") ? 0 : (lines.length > 1 && lines[1].includes("-->") ? 1 : -1);
    if (tsIdx < 0) continue;
    const m = lines[tsIdx].match(/([^\s]+)\s*-->\s*([^\s]+)/);
    if (!m) continue;
    const t0 = parseSrtTime(m[1]);
    const t1 = Math.max(t0 + 0.3, parseSrtTime(m[2]));
    const txt = lines.slice(tsIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (txt) {
      rows.push({ t0, t1, txt });
      if (t1 > maxT) maxT = t1;
    }
  }
  const denom = maxT > 0 ? maxT : 1;
  return rows.map((r, i) => ({
    shot: i + 1,
    es: r.txt,
    zh: "",
    speaker: "",
    note: "",
    start_ratio: Number(Math.min(1, Math.max(0, r.t0 / denom)).toFixed(4)),
    end_ratio: Number(Math.min(1, Math.max(0, r.t1 / denom)).toFixed(4))
  }));
}

function extractAlignedDialogues(epNum, promptTxt, bilingualMap) {
  const cleanPrompt = String(promptTxt || "").split(/\r?\n/).map((l) => (l.startsWith("> ") ? l.slice(2) : l)).join("\n");
  const mSeq = cleanPrompt.match(/【分镜序列】\n([\s\S]*?)(?=\n【|$)/);
  const seqTxt = mSeq ? mSeq[1] : cleanPrompt;
  const blocks = seqTxt.split(/(?=^\[镜头\d+\])/m).map((s) => s.trim()).filter(Boolean);
  const rawShots = [];
  for (const sb of blocks) {
    const mNum = sb.match(/^\[镜头(\d+)\]/);
    if (!mNum) continue;
    const shotNum = parseInt(mNum[1], 10);
    const esList = Array.from(sb.matchAll(/\{([^}]+)\}/g)).map((m) => m[1].trim()).filter(Boolean);
    const w = esList.length ? Math.max(1.8, esList.reduce((a, b) => a + Math.max(1, b.split(/\s+/).length), 0) / 2.6 + 0.6) : 2.4;
    rawShots.push({ shotNum, w, esList });
  }
  const items = [];
  if (rawShots.length && rawShots.some((s) => s.esList.length)) {
    const totalW = rawShots.reduce((a, b) => a + b.w, 0) || 1;
    let acc = 0;
    for (const sh of rawShots) {
      const s0 = acc / totalW;
      acc += sh.w;
      const s1 = acc / totalW;
      if (!sh.esList.length) continue;
      const wcs = sh.esList.map((e) => Math.max(1, e.split(/\s+/).length));
      const subTot = wcs.reduce((a, b) => a + b, 0) || sh.esList.length;
      let subAcc = 0;
      const span = s1 - s0;
      sh.esList.forEach((esTxt, idx) => {
        const d0 = s0 + span * (subAcc / subTot);
        subAcc += wcs[idx];
        const d1 = s0 + span * (subAcc / subTot);
        items.push({ shot: sh.shotNum, es: esTxt, start_ratio: Number(d0.toFixed(4)), end_ratio: Number(d1.toFixed(4)) });
      });
    }
  } else {
    const allEs = Array.from(cleanPrompt.matchAll(/\{([^}]+)\}/g)).map((m) => m[1].trim()).filter(Boolean);
    const wcs = allEs.map((e) => Math.max(1, e.split(/\s+/).length));
    const tot = wcs.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    allEs.forEach((esTxt, idx) => {
      const d0 = acc / tot;
      acc += wcs[idx];
      const d1 = acc / tot;
      items.push({ shot: idx + 1, es: esTxt, start_ratio: Number(d0.toFixed(4)), end_ratio: Number(d1.toFixed(4)) });
    });
  }
  return items.map((it) => {
    const k = normEs(it.es);
    const rec = bilingualMap[`${epNum}::${k}`] || bilingualMap[`0::${k}`];
    return Object.assign(it, rec ? { speaker: rec.speaker, note: rec.note, zh: rec.zh } : { speaker: "", note: "", zh: "" });
  });
}

export function readEntriesFromFileList(fileList) {
  return Array.from(fileList || []).map((file) => ({
    file,
    relPath: file.webkitRelativePath || file.name
  }));
}

export async function readEntriesFromDirectoryHandle(dirHandle, prefix = "") {
  const out = [];
  const base = prefix ? `${prefix}/${dirHandle.name}` : dirHandle.name;
  for await (const [, handle] of dirHandle.entries()) {
    if (handle.kind === "file") {
      const file = await handle.getFile();
      out.push({ file, relPath: `${base}/${handle.name}` });
    } else if (handle.kind === "directory") {
      if (handle.name.startsWith(".") || handle.name === "node_modules") continue;
      const sub = await readEntriesFromDirectoryHandle(handle, base);
      out.push(...sub);
    }
  }
  return out;
}

async function readFsEntry(entry, prefix = "") {
  if (!entry) return [];
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    return [{ file, relPath: prefix ? `${prefix}/${file.name}` : file.name }];
  }
  if (entry.isDirectory) {
    const dirName = entry.name;
    if (dirName.startsWith(".") || dirName === "node_modules") return [];
    const nextPrefix = prefix ? `${prefix}/${dirName}` : dirName;
    const reader = entry.createReader();
    const allEntries = [];
    while (true) {
      const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch || !batch.length) break;
      allEntries.push(...batch);
    }
    const out = [];
    for (const child of allEntries) {
      out.push(...(await readFsEntry(child, nextPrefix)));
    }
    return out;
  }
  return [];
}

export function snapshotDataTransfer(dataTransfer) {
  const items = Array.from((dataTransfer && dataTransfer.items) || []);
  const handlePromises = [];
  const fsEntries = [];
  for (const it of items) {
    if (!it || (it.kind && it.kind !== "file")) continue;
    if (typeof it.getAsFileSystemHandle === "function") {
      try {
        const p = it.getAsFileSystemHandle();
        if (p && typeof p.then === "function") handlePromises.push(p);
      } catch (_e) {}
    }
    if (typeof it.webkitGetAsEntry === "function") {
      try {
        const ent = it.webkitGetAsEntry();
        if (ent) fsEntries.push(ent);
      } catch (_e) {}
    }
  }
  const files = Array.from((dataTransfer && dataTransfer.files) || []);
  return { handlePromises, fsEntries, files };
}

function splitMultiDramaEntries(entries, fallbackLabel = "") {
  const withPrefix = (entries || []).filter((e) => e && e.file && (e.relPath || "").includes("/"));
  const topGroups = new Map();
  for (const e of withPrefix) {
    const top = String(e.relPath).split("/")[0];
    if (!top) continue;
    if (!topGroups.has(top)) topGroups.set(top, []);
    topGroups.get(top).push(e);
  }
  if (topGroups.size >= 2) {
    const out = [];
    for (const [topName, groupEntries] of topGroups.entries()) {
      if (groupEntries.some((x) => VIDEO_EXT_RE.test(x.file.name))) {
        out.push({ entries: groupEntries, rootLabel: topName, persistSource: null });
      }
    }
    if (out.length >= 2) return out;
  }
  const firstParts = ((entries[0] && entries[0].relPath) || "").split("/");
  const label = fallbackLabel || (firstParts.length > 1 ? firstParts[0] : "");
  return entries.length ? [{ entries, rootLabel: label, persistSource: null }] : [];
}

export async function resolveDroppedDramas(snapshot) {
  if (!snapshot) return [];

  // 1. Prefer File System Access handles (supports instant dir_handle persistence across reloads & >300MB)
  if (snapshot.handlePromises && snapshot.handlePromises.length) {
    try {
      const handles = (await Promise.all(snapshot.handlePromises)).filter(Boolean);
      const dirHandles = handles.filter((h) => h.kind === "directory");
      const fileHandles = handles.filter((h) => h.kind === "file");
      const dramas = [];

      for (const dirHandle of dirHandles) {
        const dirEntries = await readEntriesFromDirectoryHandle(dirHandle);
        if (!dirEntries.length) continue;
        // If user dragged one parent folder containing multiple sub-dramas (each with 05素材/ or videos/), split by child dir!
        if (dirHandles.length === 1 && !fileHandles.length) {
          const childHasMediaDir = new Set();
          for (const e of dirEntries) {
            const parts = String(e.relPath || "").split("/");
            if (parts.length >= 4 && /^(05素材|videos|clips)$/i.test(parts[2]) && VIDEO_EXT_RE.test(e.file.name)) {
              childHasMediaDir.add(parts[1]);
            }
          }
          if (childHasMediaDir.size >= 2) {
            try {
              for await (const [, childHandle] of dirHandle.entries()) {
                if (childHandle.kind === "directory" && childHasMediaDir.has(childHandle.name)) {
                  const subEntries = await readEntriesFromDirectoryHandle(childHandle);
                  if (subEntries.some((x) => VIDEO_EXT_RE.test(x.file.name))) {
                    dramas.push({
                      entries: subEntries,
                      rootLabel: childHandle.name,
                      persistSource: { kind: "dir_handle", dirHandle: childHandle }
                    });
                  }
                }
              }
              if (dramas.length >= 2) return dramas;
              dramas.length = 0;
            } catch (_e) {}
          }
        }
        dramas.push({
          entries: dirEntries,
          rootLabel: dirHandle.name,
          persistSource: { kind: "dir_handle", dirHandle }
        });
      }

      if (fileHandles.length) {
        const bareEntries = [];
        for (const fh of fileHandles) {
          const file = await fh.getFile();
          bareEntries.push({ file, relPath: file.name });
        }
        if (bareEntries.length) {
          dramas.push({
            entries: bareEntries,
            rootLabel: "",
            persistSource: {
              kind: "file_handles",
              fileHandles: fileHandles.map((fh) => ({ handle: fh, relPath: fh.name }))
            }
          });
        }
      }
      if (dramas.length) return dramas;
    } catch (_err) {}
  }

  // 2. Fallback to synchronously-captured webkitGetAsEntry items
  if (snapshot.fsEntries && snapshot.fsEntries.length) {
    const dirEntries = snapshot.fsEntries.filter((ent) => ent && ent.isDirectory);
    const fileEntries = snapshot.fsEntries.filter((ent) => ent && ent.isFile);
    const dramas = [];
    if (dirEntries.length >= 2) {
      for (const dEnt of dirEntries) {
        const items = await readFsEntry(dEnt, "");
        if (items.some((x) => VIDEO_EXT_RE.test(x.file.name))) {
          dramas.push({ entries: items, rootLabel: dEnt.name, persistSource: null });
        }
      }
      if (fileEntries.length) {
        const loose = [];
        for (const fEnt of fileEntries) loose.push(...(await readFsEntry(fEnt, "")));
        if (loose.length) dramas.push({ entries: loose, rootLabel: "", persistSource: null });
      }
      if (dramas.length) return dramas;
    }
    const allItems = [];
    for (const ent of snapshot.fsEntries) {
      allItems.push(...(await readFsEntry(ent, "")));
    }
    if (allItems.length) {
      return splitMultiDramaEntries(allItems, dirEntries.length === 1 ? dirEntries[0].name : "");
    }
  }

  // 3. Final fallback to FileList
  const rawList = readEntriesFromFileList(snapshot.files);
  return splitMultiDramaEntries(rawList, "");
}

export async function readHandlesFromDataTransfer(dataTransfer) {
  const items = Array.from((dataTransfer && dataTransfer.items) || []);
  if (!items.length || !items.some((it) => typeof it.getAsFileSystemHandle === "function")) {
    return null;
  }
  try {
    const handles = (
      await Promise.all(
        items.map((it) => (typeof it.getAsFileSystemHandle === "function" ? it.getAsFileSystemHandle() : null))
      )
    ).filter(Boolean);
    if (!handles.length) return null;
    if (handles.length === 1 && handles[0].kind === "directory") {
      return { kind: "dir_handle", dirHandle: handles[0] };
    }
    const fileHandles = [];
    async function walkHandle(h, prefix = "") {
      if (h.kind === "file") {
        fileHandles.push({ handle: h, relPath: prefix ? `${prefix}/${h.name}` : h.name });
      } else if (h.kind === "directory") {
        if (h.name.startsWith(".") || h.name === "node_modules") return;
        const nextPrefix = prefix ? `${prefix}/${h.name}` : h.name;
        for await (const [, child] of h.entries()) {
          await walkHandle(child, nextPrefix);
        }
      }
    }
    for (const h of handles) {
      await walkHandle(h, "");
    }
    if (!fileHandles.length) return null;
    return { kind: "file_handles", fileHandles };
  } catch (_e) {
    return null;
  }
}

export async function readEntriesFromDataTransfer(dataTransfer) {
  const items = Array.from((dataTransfer && dataTransfer.items) || []);
  const fsEntries = items
    .map((it) => (typeof it.webkitGetAsEntry === "function" ? it.webkitGetAsEntry() : null))
    .filter(Boolean);
  if (fsEntries.length) {
    const out = [];
    for (const ent of fsEntries) {
      out.push(...(await readFsEntry(ent, "")));
    }
    return out;
  }
  return readEntriesFromFileList(dataTransfer && dataTransfer.files);
}

export async function parseFileEntries(rawEntries, rootLabel = "") {
  const entries = (rawEntries || []).filter((e) => e && e.file && !e.file.name.startsWith("."));
  if (!entries.length) {
    return { ok: false, error: "未选择任何文件" };
  }
  const firstParts = (entries[0].relPath || entries[0].file.name).split("/");
  const rootName = rootLabel || (firstParts.length > 1 ? firstParts[0] : "本地短剧视频");

  let videoEntries = entries.filter(
    (e) => VIDEO_EXT_RE.test(e.file.name) && !SKIP_DIR_RE.test(e.relPath || e.file.name)
  );
  const hasSegDir = videoEntries.some((e) => /(^|\/)(05素材|videos|clips)\//i.test(e.relPath));
  if (hasSegDir) {
    videoEntries = videoEntries.filter((e) => /(^|\/)(05素材|videos|clips)\//i.test(e.relPath));
  }
  if (!videoEntries.length) {
    videoEntries = entries.filter((e) => VIDEO_EXT_RE.test(e.file.name));
  }
  if (!videoEntries.length) {
    return { ok: false, error: "未找到 .mp4 / .mov / .webm / .m4v 视频文件" };
  }

  const sidecarMap = {};
  const promptFiles = [];
  const docxScriptCandidates = [];

  for (const { file, relPath } of entries) {
    const low = relPath.toLowerCase();
    if (low.endsWith(".srt") || low.endsWith(".vtt")) {
      const stem = relPath.replace(/\.(srt|vtt)$/i, "");
      if (!sidecarMap[stem] || low.endsWith(".srt")) sidecarMap[stem] = file;
    } else if ((low.endsWith(".md") || low.endsWith(".docx")) && !file.name.startsWith("~$") && !file.name.startsWith(".~")) {
      if (/(^|\/)(03分镜|storyboards|prompts|04提示词)\//i.test(relPath) || file.name.includes("提示词")) {
        promptFiles.push({ file, relPath });
      }
      if (low.endsWith(".docx") && /(^|\/)(01剧本|00_剧本原文|script|scripts)\//i.test(relPath)) {
        docxScriptCandidates.push(file);
      }
    }
  }

  const fallbackDocx = entries.find(
    (e) =>
      e.file.name.toLowerCase().endsWith(".docx") &&
      !e.file.name.startsWith("~$") &&
      !e.file.name.startsWith(".~") &&
      !e.file.name.includes("提示词")
  );
  const docxFile = docxScriptCandidates[0] || (fallbackDocx && fallbackDocx.file) || null;
  const { map: bilingualMap, byEp } = docxFile ? await parseDocxBilingual(docxFile) : { map: {}, byEp: {} };

  const objectUrls = [];
  const videosByFolder = {};
  videoEntries.forEach(({ file, relPath }) => {
    const parts = relPath.split("/");
    const folder = parts.length >= 3 ? parts[parts.length - 2] : (parts.length === 2 ? parts[0] : rootName);
    const stem = file.name.replace(VIDEO_EXT_RE, "");
    const mVer = stem.match(/^(.+)_v(\d+)$/i);
    const baseId = mVer ? mVer[1] : stem;
    const verNum = mVer ? parseInt(mVer[2], 10) : 1;
    const url = URL.createObjectURL(file);
    objectUrls.push(url);
    const stemPath = relPath.replace(VIDEO_EXT_RE, "");
    if (!videosByFolder[folder]) videosByFolder[folder] = {};
    if (!videosByFolder[folder][baseId]) videosByFolder[folder][baseId] = [];
    videosByFolder[folder][baseId].push({ verNum, url, file, name: file.name, relPath, stemPath });
  });

  const hasFinalPromptName = promptFiles.some((x) => x.file.name.includes("最终优化视频提示词"));
  const promptByEp = {};
  for (const { file, relPath } of promptFiles) {
    if (hasFinalPromptName && !file.name.includes("最终优化视频提示词")) continue;
    if (relPath.includes("/00_")) continue;
    const isDocx = file.name.toLowerCase().endsWith(".docx");
    const txt = isDocx ? (await readDocxParagraphs(file)).join("\n") : await file.text();
    if (!txt.includes("MOTION-")) continue;
    const parts = relPath.split("/");
    const epDirName = parts.length >= 2 ? parts[parts.length - 2] : "";
    const mEp = `${epDirName} ${file.name}`.match(/(?:EP|ep|第)(\d{1,3})/);
    const epNum = mEp ? parseInt(mEp[1], 10) : 0;
    const epKey = epNum ? `EP${String(epNum).padStart(2, "0")}` : (epDirName || rootName);
    const mVer = file.name.match(/_v(\d+)/i);
    const ver = mVer ? parseInt(mVer[1], 10) : 0;
    const rank = ver * 10 + (isDocx ? 0 : 1);
    if (!promptByEp[epKey] || rank > promptByEp[epKey].rank) {
      promptByEp[epKey] = { rank, txt, epCode: epKey, epNum: epNum || 1 };
    }
  }

  const folderKeys = Object.keys(videosByFolder);
  const episodes = [];
  const epKeys = Object.keys(promptByEp).length
    ? Object.keys(promptByEp).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    : folderKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (let i = 0; i < epKeys.length; i++) {
    const epCode = epKeys[i];
    const mEp = epCode.match(/(?:EP|ep|第)(\d+)/);
    const epNum = mEp ? parseInt(mEp[1], 10) : i + 1;
    let vMap = videosByFolder[epCode];
    if (!vMap && epKeys.length > 1) {
      const altKey = folderKeys.find((k) => {
        const km = k.match(/(?:EP|ep|第)(\d+)/);
        return km && parseInt(km[1], 10) === epNum;
      });
      vMap = altKey ? videosByFolder[altKey] : {};
    } else if (!vMap && folderKeys.length === 1) {
      vMap = videosByFolder[folderKeys[0]];
    }
    vMap = vMap || {};

    if (promptByEp[epCode]) {
      const blocks = promptByEp[epCode].txt
        .split(/(?=^(?:##\s+)?MOTION-[A-Za-z0-9_-]+)/m)
        .filter((b) => b.trim() && b.split(/\r?\n/)[0].includes("MOTION-"));
      const segs = [];
      let ready = 0;
      for (const blk of blocks) {
        const hdr = blk.split(/\r?\n/)[0].replace(/^##\s+/, "").trim();
        const sid = hdr.split(/\s+/)[0];
        const title = hdr.includes("·") ? hdr.split("·", 2)[1].trim() : hdr;
        const mDur = blk.match(/分场时长：(\d+)\s*秒/);
        const dur = mDur ? parseInt(mDur[1], 10) : 0;
        const mSum = blk.match(/动作起止与分场收束[：:](.+)/);
        const summary = mSum ? mSum[1].trim() : "";
        const mP = blk.match(/(?:###\s*)?可复制提示词\n([\s\S]+)$/);
        const dlgs = mP ? extractAlignedDialogues(epNum, mP[1], bilingualMap) : [];
        const entriesSorted = (vMap[sid] || []).slice().sort((a, b) => a.verNum - b.verNum);
        const versions = entriesSorted.map((e) => ({
          label: e.verNum === 1 ? "原版" : `v${e.verNum} 新版`,
          src: e.url,
          file: e.file,
          relPath: e.relPath || e.name
        }));
        const available = versions.length > 0;
        if (available) ready++;
        segs.push({
          segment_id: sid,
          title,
          summary,
          duration: dur,
          dialogues: dlgs,
          src: versions[0] ? versions[0].src : "",
          versions,
          default_version_idx: Math.max(0, versions.length - 1),
          available
        });
      }
      episodes.push({ ep: epNum, ep_code: epCode, total_segments: segs.length, ready_segments: ready, segments: segs });
    } else {
      const sids = Object.keys(vMap).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const segs = [];
      for (const sid of sids) {
        const entriesSorted = vMap[sid].slice().sort((a, b) => a.verNum - b.verNum);
        const versions = entriesSorted.map((e) => ({
          label: e.verNum === 1 ? "原版" : `v${e.verNum} 新版`,
          src: e.url,
          file: e.file,
          relPath: e.relPath || e.name
        }));
        const lastEntry = entriesSorted[entriesSorted.length - 1];
        let dlgs = [];
        if (lastEntry && sidecarMap[lastEntry.stemPath]) {
          const srtRaw = await sidecarMap[lastEntry.stemPath].text();
          dlgs = parseSrtText(srtRaw, 0);
        } else if (byEp[epNum] && sids.length === 1) {
          const recs = byEp[epNum];
          const wcs = recs.map((r) => Math.max(1, r.es.split(/\s+/).length));
          const tot = wcs.reduce((a, b) => a + b, 0) || 1;
          let acc = 0;
          dlgs = recs.map((r, ri) => {
            const d0 = acc / tot;
            acc += wcs[ri];
            const d1 = acc / tot;
            return {
              shot: ri + 1,
              es: r.es,
              zh: r.zh,
              speaker: r.speaker,
              note: r.note,
              start_ratio: Number(d0.toFixed(4)),
              end_ratio: Number(d1.toFixed(4))
            };
          });
        }
        segs.push({
          segment_id: sid,
          title: sid,
          summary: "",
          duration: 0,
          dialogues: dlgs,
          src: versions[0] ? versions[0].src : "",
          versions,
          default_version_idx: Math.max(0, versions.length - 1),
          available: true
        });
      }
      if (segs.length) {
        episodes.push({ ep: epNum, ep_code: epCode, total_segments: segs.length, ready_segments: segs.length, segments: segs });
      }
    }
  }

  return { ok: true, rootName, episodes, objectUrls };
}
