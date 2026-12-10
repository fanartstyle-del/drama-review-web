// Persistent multi-drama IndexedDB library supporting FileSystem handles (zero-copy) & cached File blobs.

const LIB_DB_NAME = "drama_review_library_db";
const LIB_DB_VERSION = 1;
const LIB_STORE = "dramas";
const ACTIVE_DRAMA_KEY = "drama_web_active_drama_id_v1";
export const MAX_BLOB_STORE_BYTES = 300 * 1024 * 1024;

function openLibDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(LIB_DB_NAME, LIB_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LIB_STORE)) {
        db.createObjectStore(LIB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open error"));
  });
}

function makeDramaId() {
  return `dr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getActiveDramaId() {
  try {
    return localStorage.getItem(ACTIVE_DRAMA_KEY) || "";
  } catch (_e) {
    return "";
  }
}

export function setActiveDramaId(id) {
  try {
    if (id) localStorage.setItem(ACTIVE_DRAMA_KEY, String(id));
    else localStorage.removeItem(ACTIVE_DRAMA_KEY);
  } catch (_e) {}
}

export async function libListDramas() {
  try {
    const db = await openLibDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(LIB_STORE, "readonly");
      const req = tx.objectStore(LIB_STORE).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result : [];
        list.sort((a, b) => Number(b.lastOpenedAt || 0) - Number(a.lastOpenedAt || 0));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch (_e) {
    return [];
  }
}

export async function libGetDrama(id) {
  if (!id) return null;
  try {
    const db = await openLibDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(LIB_STORE, "readonly");
      const req = tx.objectStore(LIB_STORE).get(String(id));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (_e) {
    return null;
  }
}

export async function libSaveDrama({
  existingId = "",
  name,
  kind,
  dirHandle = null,
  fileHandles = null,
  blobEntries = null,
  epCount = 0,
  segCount = 0,
  totalBytes = 0
}) {
  const cleanName = String(name || "本地短剧视频").trim() || "本地短剧视频";
  if (kind === "file_blobs") {
    if (!Array.isArray(blobEntries) || !blobEntries.length) {
      return { ok: false, skippedReason: "empty_blobs" };
    }
    if (totalBytes > MAX_BLOB_STORE_BYTES) {
      return { ok: false, skippedReason: "too_large", totalBytes };
    }
  }

  try {
    const existingList = await libListDramas();
    let match = existingId ? existingList.find((d) => d.id === existingId) : null;
    if (!match) {
      match = existingList.find((d) => d.name === cleanName) || null;
    }
    const now = Date.now();
    const normalizedBlobs = kind === "file_blobs"
      ? blobEntries.map((e) => ({
          file: e.file,
          name: e.file.name,
          lastModified: e.file.lastModified || now,
          relPath: e.relPath || e.file.name
        }))
      : null;

    const record = {
      id: match ? match.id : makeDramaId(),
      name: cleanName,
      kind,
      dirHandle: kind === "dir_handle" ? dirHandle : null,
      fileHandles: kind === "file_handles" ? (fileHandles || []) : null,
      blobEntries: normalizedBlobs,
      epCount: Number(epCount || 0),
      segCount: Number(segCount || 0),
      totalBytes: Number(totalBytes || 0),
      createdAt: match ? Number(match.createdAt || now) : now,
      lastOpenedAt: now
    };

    const db = await openLibDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LIB_STORE, "readwrite");
      tx.objectStore(LIB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
    });
    return { ok: true, record };
  } catch (err) {
    const msg = String((err && (err.name || err.message)) || err || "");
    const isQuota = /quota/i.test(msg);
    return { ok: false, skippedReason: isQuota ? "quota" : msg };
  }
}

export async function libTouchDrama(id) {
  const rec = await libGetDrama(id);
  if (!rec) return null;
  rec.lastOpenedAt = Date.now();
  try {
    const db = await openLibDb();
    await new Promise((resolve) => {
      const tx = db.transaction(LIB_STORE, "readwrite");
      tx.objectStore(LIB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_e) {}
  return rec;
}

export async function libRenameDrama(id, newName) {
  const clean = String(newName || "").trim();
  if (!id || !clean) return null;
  const rec = await libGetDrama(id);
  if (!rec) return null;
  rec.name = clean;
  try {
    const db = await openLibDb();
    await new Promise((resolve) => {
      const tx = db.transaction(LIB_STORE, "readwrite");
      tx.objectStore(LIB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_e) {}
  return rec;
}

export async function libDeleteDrama(id) {
  if (!id) return false;
  try {
    const db = await openLibDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LIB_STORE, "readwrite");
      tx.objectStore(LIB_STORE).delete(String(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Delete failed"));
    });
    if (getActiveDramaId() === id) setActiveDramaId("");
    return true;
  } catch (_e) {
    return false;
  }
}

export async function libClearAllDramas() {
  try {
    const db = await openLibDb();
    await new Promise((resolve) => {
      const tx = db.transaction(LIB_STORE, "readwrite");
      tx.objectStore(LIB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    setActiveDramaId("");
    return true;
  } catch (_e) {
    return false;
  }
}

export async function checkDramaPermission(record) {
  if (!record) return "denied";
  if (record.kind === "file_blobs") {
    return (Array.isArray(record.blobEntries) && record.blobEntries.length) ? "granted" : "denied";
  }
  try {
    if (record.kind === "dir_handle" && record.dirHandle) {
      if (typeof record.dirHandle.queryPermission === "function") {
        return await record.dirHandle.queryPermission({ mode: "read" });
      }
      return "prompt";
    }
    if (record.kind === "file_handles" && Array.isArray(record.fileHandles) && record.fileHandles.length) {
      const h = record.fileHandles[0].handle;
      if (h && typeof h.queryPermission === "function") {
        return await h.queryPermission({ mode: "read" });
      }
      return "prompt";
    }
  } catch (_e) {}
  return "denied";
}

export async function requestDramaEntries(record, { requestPermission = false, readDirFn = null } = {}) {
  if (!record) return { ok: false, error: "剧集记录不存在" };

  if (record.kind === "file_blobs") {
    const entries = (record.blobEntries || []).map((item) => {
      const f = item.file instanceof File
        ? item.file
        : new File([item.file], item.name || "video.mp4", {
            type: (item.file && item.file.type) || "video/mp4",
            lastModified: item.lastModified || Date.now()
          });
      return { file: f, relPath: item.relPath || f.name };
    });
    if (!entries.length) return { ok: false, error: "本地缓存的视频数据已失效" };
    return { ok: true, entries, rootLabel: record.name };
  }

  if (record.kind === "dir_handle" && record.dirHandle) {
    let perm = await checkDramaPermission(record);
    if (perm !== "granted") {
      if (!requestPermission) {
        return { ok: false, needsPermission: true, rootLabel: record.name };
      }
      try {
        perm = await record.dirHandle.requestPermission({ mode: "read" });
      } catch (_e) {
        return { ok: false, needsPermission: true, error: "文件夹读取授权被取消" };
      }
      if (perm !== "granted") {
        return { ok: false, needsPermission: true, error: "需要授予文件夹读取权限才能继续观看" };
      }
    }
    if (typeof readDirFn !== "function") {
      return { ok: false, error: "缺少目录读取器" };
    }
    try {
      const entries = await readDirFn(record.dirHandle);
      return { ok: true, entries, rootLabel: record.name };
    } catch (err) {
      return { ok: false, error: `读取文件夹失败（可能已被移动或重命名）：${err && err.message ? err.message : err}` };
    }
  }

  if (record.kind === "file_handles" && Array.isArray(record.fileHandles) && record.fileHandles.length) {
    let perm = await checkDramaPermission(record);
    if (perm !== "granted") {
      if (!requestPermission) {
        return { ok: false, needsPermission: true, rootLabel: record.name };
      }
      for (const fh of record.fileHandles) {
        try {
          const r = await fh.handle.requestPermission({ mode: "read" });
          if (r !== "granted") {
            return { ok: false, needsPermission: true, error: "需要授予视频文件读取权限" };
          }
        } catch (_e) {
          return { ok: false, needsPermission: true, error: "文件授权被取消" };
        }
      }
    }
    try {
      const entries = [];
      for (const fh of record.fileHandles) {
        const file = await fh.handle.getFile();
        entries.push({ file, relPath: fh.relPath || file.name });
      }
      return { ok: true, entries, rootLabel: record.name };
    } catch (err) {
      return { ok: false, error: `读取视频文件失败：${err && err.message ? err.message : err}` };
    }
  }

  return { ok: false, error: "未知的剧集存储类型" };
}
