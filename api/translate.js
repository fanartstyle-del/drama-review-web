// Vercel Serverless Function: POST /api/translate
async function translateGoogle(text, sl, tl) {
  const ua = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36" };
  const url1 =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(text)}`;
  try {
    const r = await fetch(url1, { headers: ua });
    if (!r.ok) throw new Error(`Google HTTP ${r.status}`);
    const data = await r.json();
    const translated = Array.isArray(data && data[0])
      ? data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("").trim()
      : "";
    const detectedLang = (Array.isArray(data) && typeof data[2] === "string") ? data[2] : "";
    return { translated: translated || text, detectedLang };
  } catch (_err) {
    const url2 =
      "https://clients5.google.com/translate_a/t?client=dict-chrome-ex" +
      `&sl=${encodeURIComponent(sl || "auto")}` +
      `&tl=${encodeURIComponent(tl || "zh-CN")}` +
      `&q=${encodeURIComponent(text)}`;
    const r2 = await fetch(url2, { headers: ua });
    if (!r2.ok) throw new Error(`Google-c5 HTTP ${r2.status}`);
    const data2 = await r2.json();
    if (Array.isArray(data2) && Array.isArray(data2[0])) {
      const tr2 = String(data2[0][0] || "").trim();
      const det2 = typeof data2[0][1] === "string" ? data2[0][1] : "";
      if (tr2) return { translated: tr2, detectedLang: det2 };
    } else if (Array.isArray(data2) && typeof data2[0] === "string") {
      return { translated: data2[0].trim() || text, detectedLang: sl || "" };
    }
    throw _err;
  }
}

async function translateMyMemory(text, sl, tl) {
  const src = (!sl || sl === "auto") ? "Autodetect" : sl.split("-")[0];
  const pair = `${src}|${tl || "zh-CN"}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`MyMemory HTTP ${r.status}`);
  const data = await r.json();
  const rd = data && data.responseData;
  const tr = String((rd && rd.translatedText) || "").trim();
  if (!tr) throw new Error("MyMemory empty");
  return { translated: tr, detectedLang: (rd && rd.detectedLanguage) || (src === "Autodetect" ? "" : src) };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const texts = Array.isArray(body.texts) ? body.texts : [];
    const sl = String(body.sl || "auto");
    const tl = String(body.tl || "zh-CN");
    const results = await Promise.all(
      texts.map(async (raw) => {
        const text = String(raw || "").trim();
        if (!text) return { translated: "", detectedLang: "" };
        try {
          return await translateGoogle(text, sl, tl);
        } catch (_e) {
          return await translateMyMemory(text, sl, tl);
        }
      })
    );
    const detectedLang = (results.find((x) => x.detectedLang) || {}).detectedLang || "";
    res.status(200).json({
      ok: true,
      detectedLang,
      translations: results.map((x) => x.translated)
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
