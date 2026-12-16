/**
 * app.js - 2027 寒假山陰鳥取冬遊（底版 kyushu-trip v47） (最終極致版 - Fix: Correct Google Maps URLs)
 * * 修復項目：
 * 1. [Critical] 修正所有地圖連結：移除錯誤的 googleusercontent 前綴，改用標準 https://www.google.com/maps/...
 * 2. [Feat] 保留所有 AI 票價估算 (排除飯店)、手動修改票價、行程連動、記帳功能。
 */

const { useState, useEffect, useMemo, useCallback, useRef } = React;

// ============================================================================
// SECTION 0: ICON POLYFILLS
// ============================================================================
(function ensureIcons() {
  if (!window.Icons) window.Icons = {};
  const e = React.createElement;
  const iconDef = (d) => (p) =>
    e(
      "svg",
      {
        xmlns: "http://www.w3.org/2000/svg",
        width: 24,
        height: 24,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        ...p,
      },
      d.map((path, i) =>
        typeof path === "string"
          ? e("path", { d: path, key: i })
          : e(path.tag, { ...path.attr, key: i })
      )
    );

  if (!window.Icons.Map)
    window.Icons.Map = iconDef([
      {
        tag: "polygon",
        attr: { points: "3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6" },
      },
      { tag: "line", attr: { x1: "9", x2: "9", y1: "3", y2: "18" } },
      { tag: "line", attr: { x1: "15", x2: "15", y1: "6", y2: "21" } },
    ]);
  if (!window.Icons.Image)
    window.Icons.Image = iconDef([
      {
        tag: "rect",
        attr: { width: "18", height: "18", x: "3", y: "3", rx: "2", ry: "2" },
      },
      { tag: "circle", attr: { cx: "9", cy: "9", r: "2" } },
      "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21",
    ]);
  if (!window.Icons.Loader2)
    window.Icons.Loader2 = iconDef(["M21 12a9 9 0 1 1-6.219-8.56"]);
  if (!window.Icons.AlertTriangle)
    window.Icons.AlertTriangle = iconDef([
      "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z",
      "M12 9v4",
      "M12 17h.01",
    ]);
  if (!window.Icons.Sparkles)
    window.Icons.Sparkles = iconDef([
      "m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z",
      "M5 3v4",
      "M9 3v4",
      "M3 5h4",
      "M3 9h4",
    ]);
  if (!window.Icons.Edit)
    window.Icons.Edit = iconDef([
      "M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z",
    ]);
  if (!window.Icons.Download)
    window.Icons.Download = iconDef(["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4","M7 10l5 5 5-5","M12 15V3"]);
  if (!window.Icons.Upload)
    window.Icons.Upload = iconDef(["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4","M17 8l-5-5-5 5","M12 3v12"]);
})();

// ==========================================
// 1. 工具函數 (Utilities)
// ==========================================

// [Helper] 判斷是否為住宿地點 (關鍵字過濾)
const isHotel = (name) => {
  const keywords = [
    "飯店",
    "酒店",
    "民宿",
    "旅店",
    "商旅",
    "行館",
    "會館",
    "渡假村",
    "度假村",
    "Hotel",
    "Resort",
    "Inn",
    "Villa",
    "Hostel",
    "溫暖的家",
    // 山陰版：溫泉旅館與連鎖品牌
    "旅館", "多美迎", "Dormy", "ドーミーイン", "萬翠樓", "ManSuiRou", "万翆楼", "里士滿", "Richmond", "Green Rich", "APA", "アパホテル", "Royal Art", "ホテル",
  ];
  if (keywords.some((kw) => name.includes(kw))) return true;
  if (window.HOTEL_INFO && window.HOTEL_INFO.some((h) => name.includes(h.name)))
    return true;
  return false;
};

// [Helper] 判斷是否為「本來就不用門票」的地點（商店/停車場/餐廳/交通）
// 這類地點永遠不該有門票金額，也不送去 AI 估價，避免估出天價
const FREE_SPOT_PATTERNS = [
  /BOOK\s*OFF/i, /HARD\s*OFF/i, /HOBBY\s*OFF/i, /OFF\s*HOUSE/i,
  /ハードオフ/, /ブックオフ/, /ホビーオフ/, /オフハウス/,
  /駿河屋/, /まんだらけ/, /おもちゃ/, /トイザらス/,
  /停車場/, /駐車場/, /パーキング/, /Parking/i, /Times/i, /タイムズ/,
  /機場/, /空港/, /Airport/i, /車站/, /駅$/,
  /レンタカー/, /租車/, /ORIX/i, /ＯＲＩＸ/, /Toyota Rent/i, /NIPPON/i, /ニッポンレンタカー/, /營業所/,
  /すき家/, /薩莉亞/, /サイゼリヤ/, /Saizeriya/i, /松屋/, /吉野家/,
  /超市/, /スーパー/, /藥妝/, /ドンキ/, /唐吉軻德/, /便利商店/, /ローソン/, /セブン/,
  /商店街/, /アーケード/, /Mall/i, /百貨/, /丸井/, /AEON/i, /イオン/,
  /2nd\s*Street/i, /セカンドストリート/, /Treasure Factory/i, /マンガ倉庫/, /Otakara/i, /お宝/, /御宝/,
  /LAMU/i, /MaxValu/i, /The Big/i, /youme/i, /HANDS/i, /LOFT/i, /Usagiya/i, /C-pla/i, /Shin Ajiso/i, /NAGASAWA/i,
  // 山陰版補充：商店、紀念品店、戶外用品店、接駁、免費戶外區
  /帆布/, /意匠/, /播産館/, /賣店/, /売店/, /茶店/, /ハイマートベルク/, /アウトドア/, /PenStyle/i, /接泊/, /接駁/, /綠洲/, /西松屋/, /BAZAAR/i, /永旺/, /馬場/,
];
const isFreeSpot = (name) => {
  if (!name) return false;
  return FREE_SPOT_PATTERNS.some((re) => re.test(name));
};

// [Helper] 門票估價的合理上限（日圓）。超過就視為 AI 估錯，直接丟棄。
const TICKET_SANITY_MAX = { spot: 6000, hotel: 60000 };
// 把 AI 回傳的估價過濾成「可信的那幾筆」

// --- 消費分類（記帳/明細/Email 共用）---
const CATEGORY_META = {
  food: { label: "餐飲", icon: "🍜" },
  shopping: { label: "購物", icon: "🛍️" },
  transport: { label: "交通", icon: "⛽" },
  parking: { label: "停車", icon: "🅿️" },
  ticket: { label: "門票", icon: "🎫" },
  lodging: { label: "住宿", icon: "🏨" },
  other: { label: "其他", icon: "📦" },
};
const catMeta = (key) => CATEGORY_META[key] || CATEGORY_META.other;

// 門票取得：config 設 locked:true 的票價為「確定價」（免費或已查證），AI 估算/手動覆蓋均不生效
// 商店／停車場／交通／餐廳一律視為免門票：只有使用者手動輸入（manual）的價格才算數，
// AI 估算或舊資料殘留的金額每次載入都直接忽略（等於自動清洗，不必跑遷移）
const isManualTicket = (o) => !!o && (o.manual === true || (!!o.currency && !o.est));
const getTicket = (spot, overrides) => {
  if (spot.ticket && spot.ticket.locked) return spot.ticket;
  const o = overrides[spot.id];
  if (isFreeSpot(spot.name) && !isHotel(spot.name)) return isManualTicket(o) ? o : null;
  return o || spot.ticket;
};

// ═══ Gemini Model Fallback Chain ═══
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.0-flash"];
let GEMINI_MODEL = localStorage.getItem("ft-gemini-model") || GEMINI_MODELS[0];

const generateGeminiContent = async (
  prompt,
  base64Image = null,
  useSearch = false,
  opts = {}
) => {
  const apiKey = localStorage.getItem("gemini_api_key") || "";
  if (!apiKey) throw new Error("NO_API_KEY");

  const contents = [{ role: "user", parts: [{ text: prompt }] }];
  if (base64Image) {
    const data = base64Image.split(",")[1] || base64Image;
    contents[0].parts.unshift({
      inlineData: { mimeType: "image/jpeg", data: data },
    });
  }

  const payload = {
    contents,
    tools: useSearch ? [{ google_search: {} }] : undefined,
  };
  // 系統層級指令：角色與「只輸出 JSON、不編造」等硬規則放這裡，模型遵守度比塞在 user 訊息高
  if (opts.systemInstruction) {
    payload.systemInstruction = { parts: [{ text: opts.systemInstruction }] };
  }
  if (opts.maxTokens) {
    payload.generationConfig = { maxOutputTokens: opts.maxTokens };
  }

  let lastErr = null;
  for (let mi = 0; mi < GEMINI_MODELS.length; mi++) {
    const model = mi === 0 ? GEMINI_MODEL : GEMINI_MODELS[mi];
    if (mi > 0 && model === GEMINI_MODEL) continue;
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    // Gemini 2.5 預設會先「思考」，查資料型任務不需要（實測 23 秒 → 3.5 秒）：
    // 一律預設關閉，只有明確傳 opts.thinking === true（活動雷達）才保留
    if ((opts.thinking !== true || opts.thinkingBudget) && /2\.5/.test(model)) {
      // thinkingBudget：有限額度的思考（雷達用 1024），思考 token 會算進 maxOutputTokens，所以要一起放大
      payload.generationConfig = Object.assign({}, payload.generationConfig, {
        thinkingConfig: { thinkingBudget: opts.thinking === true ? (opts.thinkingBudget || 0) : 0 },
      });
    } else if (payload.generationConfig) {
      delete payload.generationConfig.thinkingConfig;
    }

    for (let i = 0; i < 3; i++) {
      // 單次請求最多等 opts.timeoutMs（預設 45 秒），避免手機網路卡住時整個流程無限等待
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 45000);
      try {
        const response = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        }).finally(() => clearTimeout(timer));
        if (response.ok) {
          if (model !== GEMINI_MODEL) {
            GEMINI_MODEL = model;
            try { localStorage.setItem("ft-gemini-model", model); } catch(e) {}
            console.log("🔄 已切換到模型:", model);
          }
          const result = await response.json();
          const parts = result.candidates?.[0]?.content?.parts || [];
          const joined = parts.map((pt) => pt && pt.text).filter(Boolean).join("\n").trim();
          if (joined) return joined;
          const fr = result.candidates?.[0]?.finishReason;
          if (fr && fr !== "STOP") return `（回應被中斷：${fr}。請再按一次查詢，或把商品名寫得完整一點。）`;
          return "無內容生成";
        }
        const code = response.status;
        if (code === 429 && i < 2) {
          let waitMs = 2000 * (i + 1);
          try {
            const errData = await response.json();
            const ri = errData?.error?.details?.find(d => d["@type"]?.includes("RetryInfo"));
            if (ri?.retryDelay) { const m = ri.retryDelay.match(/(\d+(?:\.\d+)?)s/); if (m && parseFloat(m[1]) < 10) waitMs = Math.ceil(parseFloat(m[1]) * 1000) + 200; }
          } catch(e) {}
          console.log(`⏳ 429 retry ${i+1}/2, wait ${waitMs}ms`);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        if (code === 404) { lastErr = new Error(`MODEL_NOT_FOUND: ${model}`); break; }
        if (code === 429) { throw new Error("QUOTA_EXHAUSTED: 配額用完，請稍後再試"); }
        if (code === 400) {
          try { const ed = await response.json(); if (ed?.error?.message?.includes("API key")) throw new Error("BAD_API_KEY"); } catch(e) { if (e.message === "BAD_API_KEY") throw e; }
        }
        throw new Error(`API Error: ${code}`);
      } catch (error) {
        if (error.message === "NO_API_KEY" || error.message === "BAD_API_KEY" || error.message.startsWith("QUOTA_EXHAUSTED")) throw error;
        if (error.name === "AbortError") {
          // 逾時多半是網路問題，不是模型問題：重試一次就放棄，不再換模型空等
          lastErr = new Error("TIMEOUT: 等太久沒回應（可能訊號不好），請稍後再試");
          if (i >= 1) throw lastErr;
          continue;
        }
        lastErr = error;
        if (i === 2) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }
  throw lastErr || new Error("ALL_MODELS_FAILED");
};

// 免金鑰公開匯率（open.er-api.com，每日更新；逾時 6 秒）
const fetchPublicRate = async (from, to) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${from}`, { signal: ctrl.signal });
    const j = await res.json();
    const r = j && j.rates && j.rates[to];
    return typeof r === "number" && r > 0 ? r : null;
  } finally { clearTimeout(t); }
};

const timeToMinutes = (t) => {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const minutesToTimeStr = (m) => {
  let h = Math.floor(m / 60);
  let min = Math.floor(m % 60);
  h = h % 24;
  return `${h.toString().padStart(2, "0")}:${min.toString().padStart(2, "0")}`;
};
const parseStayDuration = (s) => {
  if (!s || s === "-" || s === "Overnight") return 0;
  if (s.includes("hr")) return parseFloat(s) * 60;
  if (s.includes("min")) return parseInt(s);
  return 0;
};
const formatTime = (ts) => {
  if (!ts) return "";
  const date = new Date(ts);
  if (isNaN(date.getTime())) return String(ts);
  return date.toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
};

function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return (R * c).toFixed(1);
}

// ==========================================
// 2. 共用 UI 組件 (Components)
// ==========================================

const MarkdownRenderer = ({ content, className = "" }) => {
  const html = marked.parse(content || "");
  return (
    <div
      className={`markdown-content ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

const ApiKeyModal = ({ isOpen, onClose }) => {
  const [tempKey, setTempKey] = useState(
    localStorage.getItem("gemini_api_key") || ""
  );
  const Icons = window.Icons;
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-stone-900/80 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
      <div className="glass-panel rounded-2xl p-6 w-full max-w-sm shadow-2xl bg-[#1e293b] text-slate-200 border border-slate-700">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <Icons.Settings size={20} className="text-[#4ECDC4]" /> 設定 AI 金鑰
          </h3>
          <button onClick={onClose}>
            <Icons.X size={20} className="text-slate-400 hover:text-white" />
          </button>
        </div>
        <input
          type="password"
          value={tempKey}
          onChange={(e) => setTempKey(e.target.value)}
          placeholder="Paste API Key"
          className="w-full bg-slate-800 p-3 rounded-xl mb-4 text-white outline-none border border-slate-600 focus:border-[#4ECDC4]"
        />
        <div className="flex gap-2">
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noreferrer"
            className="flex-1 text-center py-2.5 rounded-xl border border-slate-600 text-xs font-bold text-slate-400"
          >
            取得 Key
          </a>
          <button
            onClick={() => {
              localStorage.setItem("gemini_api_key", tempKey);
              onClose();
              window.location.reload();
            }}
            className="flex-1 bg-[#4ECDC4] text-white rounded-xl font-bold"
          >
            儲存
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <span>🤖 模型：<code className="text-[#4ECDC4]">{GEMINI_MODEL}</code></span>
          <button onClick={() => { GEMINI_MODEL = GEMINI_MODELS[0]; localStorage.setItem("ft-gemini-model", GEMINI_MODELS[0]); alert("已重設為 " + GEMINI_MODELS[0]); }} className="px-2 py-0.5 rounded border border-slate-600 text-slate-400 hover:text-white">重設</button>
        </div>
      </div>
    </div>
  );
};

// --- ExpenseModal ---
// 🧾 收據自動分站：用收據日期時間＋店名找出行程中的那一站
const RECEIPT_BRANDS = [
  ["BOOKOFF", "ブックオフ", "BOOK OFF"], ["HARDOFF", "ハードオフ", "HARD OFF"], ["HOBBYOFF", "ホビーオフ", "HOBBY OFF"], ["OFFHOUSE", "オフハウス", "OFF HOUSE"],
  ["AEON", "イオン", "永旺"], ["2NDSTREET", "セカンドストリート", "セカスト", "2ND STREET"], ["TREASUREFACTORY", "トレジャーファクトリー", "トレファク", "TREASURE FACTORY"],
  ["MAXVALU", "マックスバリュ"], ["YOUME", "ゆめタウン"], ["BICCAMERA", "ビックカメラ", "BIC CAMERA"], ["YAMADA", "ヤマダデンキ", "ヤマダ電機", "YAMADA DENKI"], ["EDION", "エディオン"], ["JOSHIN", "ジョーシン", "上新電機"], ["KSDENKI", "ケーズデンキ", "K'S DENKI"], ["YODOBASHI", "ヨドバシ"], ["MATSUKIYO", "マツモトキヨシ", "マツキヨ"], ["COCOKARA", "ココカラファイン"], ["TSURUHA", "ツルハ"], ["WELCIA", "ウエルシア"], ["SUGI", "スギ薬局"], ["COSMOS", "コスモス"], ["DAIKOKU", "ダイコクドラッグ"], ["LAMU", "ラ・ムー", "ラムー"], ["THEBIG", "ザ・ビッグ", "THE BIG"],
  ["お宝市番館", "OTAKARAICHIBANKAN", "OTAKARA ICHIBANKAN"], ["マンガ倉庫", "MANGASOKO", "MANGA SOKO"], ["めんたいパーク", "明太子", "かねふく"], ["御宝発見", "お宝発見"],
  ["NAGASAWA", "ナガサワ"], ["LOFT", "ロフト"], ["HANDS", "ハンズ"], ["ドーミーイン", "多美迎", "DORMY"], ["APA", "アパホテル"], ["ENEOS", "エネオス"],
];
const rcNorm = (t) => String(t || "").toUpperCase().replace(/[\s・･\-—_（）()［］\[\]「」【】,.。、]/g, "");
const rcBrands = (t) => { const n = rcNorm(t); return RECEIPT_BRANDS.map((g, i) => (g.some((w) => n.includes(rcNorm(w))) ? i : -1)).filter((i) => i >= 0); };
const rcDayIdx = (tripData, ts) => {
  if (!ts) return -1; const d = new Date(ts);
  return tripData.findIndex((day) => { const m = String(day.date || "").match(/(\d+)\/(\d+)/); return m && +m[1] === d.getMonth() + 1 && +m[2] === d.getDate(); });
};
const matchReceiptSpot = (tripData, store, ts, hasTime) => {
  const di = rcDayIdx(tripData, ts); if (di < 0) return null;
  const spots = tripData[di].spots; const b = rcBrands(store); const sn = rcNorm(store).replace(/(店|SHOP|STORE)$/, "");
  const t = new Date(ts); const min = t.getHours() * 60 + t.getMinutes();
  let best = null;
  spots.forEach((s, i) => {
    let sc = 0; const nm = rcNorm(s.name);
    const sb = rcBrands(s.name);
    if (b.length && b.some((x) => sb.includes(x))) sc += 10;
    if (sn.length >= 3 && (nm.includes(sn.slice(0, 6)) || sn.includes(nm.slice(0, 6)))) sc += 5;
    if (hasTime && s.time) {
      const a = timeToMinutes(s.time), dep = a + parseStayDuration(s.stay || "40 min");
      if (min >= a - 20 && min <= dep + 40) sc += 6; else sc -= Math.min(6, Math.abs(min - a) / 60);
    }
    if (!best || sc > best.sc) best = { sc, di, i, spot: s };
  });
  if (!best || best.sc < 6) return null;
  return best;
};
// 記帳明細：每個品項一列
const expenseRows = (tripData, expenses) => {
  const where = {}; tripData.forEach((d, di) => d.spots.forEach((s, i) => { where[s.id] = { di, i, spot: s, date: d.date }; }));
  const rows = [];
  Object.entries(expenses || {}).forEach(([sid, recs]) => (recs || []).forEach((r) => {
    const w = where[sid]; const sp = w ? w.spot : { name: sid, id: sid };
    const tx = typeof taxOf === "function" ? taxOf(sp) : null;
    const base = { recId: r.id, sid, day: w ? w.di + 1 : "", spot: sp.name, store: (r.note || "").replace(/^\d{4}\/\d{2}\/\d{2}( \d{2}:\d{2})?\s*/, "").split("・")[0].replace(/（.*$/, ""), ts: r.timestamp, by: r.by || "", tax: tx ? ({ yes: "免稅店", no: "非免稅", ask: "待確認" }[tx.s] || "") : "" };
    if (r.itemsFull && r.itemsFull.length) {
      const sum = r.itemsFull.reduce((a, it) => a + (+it.price || 0), 0);
      r.itemsFull.forEach((it) => rows.push({ ...base, item: it.name, price: Math.round((+it.price || 0) * (sum && r.amount ? r.amount / sum : 1)), cat: it.cat || r.category || "other" }));
    } else rows.push({ ...base, item: (r.note || "").split("・").slice(1).join("・") || r.note || "", price: r.amount || 0, cat: r.category || "other" });
  }));
  return rows.sort((a, b) => (a.ts || 0) - (b.ts || 0));
};
const CAT_LABEL = { food: "🍜 餐飲", shopping: "🛍️ 購物", transport: "🚃 交通", parking: "🅿️ 停車", other: "📦 其他" };
const ExpenseTable = ({ tripData, expenses, close }) => {
  const [day, setDay] = useState(0);
  const [group, setGroup] = useState("cat");
  const all = useMemo(() => expenseRows(tripData, expenses), [tripData, expenses]);
  const rows = all.filter((r) => !day || r.day === day);
  const total = rows.reduce((a, r) => a + r.price, 0);
  const groups = {}; rows.forEach((r) => { const k = group === "cat" ? (CAT_LABEL[r.cat] || r.cat) : group === "day" ? ("Day " + r.day) : (r.tax || "—"); groups[k] = (groups[k] || 0) + r.price; });
  const fmtD = (ts) => { if (!ts) return ""; const d = new Date(ts); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const table = () => [["日期", "Day", "站", "店", "品名", "價格(¥)", "分類", "免稅", "記帳人"], ...rows.map((r) => [fmtD(r.ts), r.day, r.spot, r.store, r.item, r.price, (CAT_LABEL[r.cat] || r.cat).replace(/^\S+\s/, ""), r.tax, r.by])];
  const dl = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const csv = () => { const t = table().map((r) => r.map((c) => '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"').join(",")).join("\r\n"); dl(new Blob(["﻿" + t], { type: "text/csv;charset=utf-8" }), "山陰冬遊記帳明細.csv"); };
  const xlsx = async () => {
    try {
      if (!window.XLSX) await new Promise((ok, ng) => { const sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; sc.onload = ok; sc.onerror = ng; document.head.appendChild(sc); });
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(table()), "明細");
      const sum = [["分組", "合計(¥)"], ...Object.entries(groups)];
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(sum), "統計");
      window.XLSX.writeFile(wb, "山陰冬遊記帳明細.xlsx");
    } catch (e) { csv(); }
  };
  const chip = (on) => ({ minHeight: 34, padding: "0 10px", borderRadius: 17, border: `2px solid ${on ? METRO.ink : METRO.line}`, background: on ? METRO.ink : "#fff", color: on ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 12, fontWeight: 700 });
  return (
    <Sheet title="📊 記帳明細（每個品項一列）" close={close}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {["全部", ...tripData.map((d, i) => "Day " + (i + 1))].map((t, i) => <button key={i} onClick={() => setDay(i)} style={chip(day === i)}>{t}</button>)}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
        統計：{[["cat", "分類"], ["day", "每天"], ["tax", "免稅"]].map(([k, t]) => <button key={k} onClick={() => setGroup(k)} style={chip(group === k)}>{t}</button>)}
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button onClick={csv} style={chip(false)}>⬇ CSV</button><button onClick={xlsx} style={chip(false)}>⬇ Excel</button>
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, background: "#F7F4EE", borderRadius: 12, padding: "8px 12px" }}>
        {Object.entries(groups).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
          <div key={k} style={{ display: "flex", fontSize: 13 }}><span style={{ flex: 1 }}>{k}</span><b style={{ fontFamily: MONO }}>¥{v.toLocaleString()}</b><span style={{ width: 48, textAlign: "right", color: METRO.sub, fontSize: 11 }}>{total ? Math.round((v / total) * 100) : 0}%</span></div>
        ))}
        <div style={{ display: "flex", fontSize: 14, fontWeight: 900, borderTop: `1px solid ${METRO.line}`, paddingTop: 4 }}><span style={{ flex: 1 }}>合計 {rows.length} 項</span><span style={{ fontFamily: MONO }}>¥{total.toLocaleString()}</span></div>
      </div>
      {rows.length === 0 ? <div style={{ fontSize: 13, color: METRO.sub }}>還沒有記帳。到站點按記帳，拍收據就會自動拆成明細。</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ textAlign: "left", color: METRO.sub }}>{["日期", "Day", "站／店", "品名", "¥", "分類", "免稅"].map((h) => <th key={h} style={{ padding: "4px 6px", borderBottom: `1px solid ${METRO.line}`, whiteSpace: "nowrap" }}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} style={{ borderBottom: `1px solid ${METRO.line}` }}>
                <td style={{ padding: "4px 6px", whiteSpace: "nowrap", fontFamily: MONO }}>{fmtD(r.ts).slice(5)}</td>
                <td style={{ padding: "4px 6px" }}>{r.day}</td>
                <td style={{ padding: "4px 6px", minWidth: 120 }}>{metroShort(r.spot)}<div style={{ color: METRO.sub, fontSize: 11 }}>{r.store}</div></td>
                <td style={{ padding: "4px 6px", minWidth: 120 }}>{r.item}</td>
                <td style={{ padding: "4px 6px", fontFamily: MONO, textAlign: "right" }}>{r.price.toLocaleString()}</td>
                <td style={{ padding: "4px 6px", whiteSpace: "nowrap" }}>{(CAT_LABEL[r.cat] || r.cat).split(" ")[0]}</td>
                <td style={{ padding: "4px 6px", whiteSpace: "nowrap", fontSize: 11 }}>{r.tax}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 11, color: METRO.sub }}>收據有逐項明細的會拆成多列（折扣已併入品項）；沒有明細的整張算一列。分類以 AI 判斷的品項分類為準，沒有就用整張收據的分類。</div>
    </Sheet>
  );
};
const ExpenseModal = ({
  isOpen,
  onClose,
  currentEditingSpot,
  expenseForm,
  setExpenseForm,
  handleImageUpload,
  pendingReceipts,
  togglePendingReceipt,
  removePendingReceipt,
  saveExpense,
  expenses,
  deleteExpense,
  isAnalyzingReceipt,
  quotaStatus,
  twdJpyRate,
  receiptTarget,
  spotOptions,
  setPendingTarget,
  openExpenseTable,
}) => {
  const Icons = window.Icons;
  const [sortConfig, setSortConfig] = useState({
    key: "date",
    direction: "desc",
  });
  const [detailRec, setDetailRec] = useState(null); // 點紀錄卡片 → 彈出完整明細

  if (!isOpen || !currentEditingSpot) return null;
  const safePendingReceipts = pendingReceipts || [];

  const currentSpotExpenses = expenses[currentEditingSpot.id] || [];
  const sortedExpenses = [...currentSpotExpenses].sort((a, b) => {
    const valA = sortConfig.key === "date" ? a.timestamp || a.id : a.amount;
    const valB = sortConfig.key === "date" ? b.timestamp || b.id : b.amount;
    return sortConfig.direction === "asc" ? valA - valB : valB - valA;
  });

  const toggleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc",
    }));
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[100] p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="glass-panel rounded-3xl p-6 w-full max-w-sm bg-white border border-gray-100 flex flex-col max-h-[85vh] shadow-2xl">
        <h3 className="font-bold text-lg mb-2 flex items-center gap-2 text-gray-800">
          <Icons.Wallet size={20} className="text-[#E4C2C1]" />{" "}
          {currentEditingSpot.name}
        </h3>
        {window.SHARED_ALBUM_URL && (
          <a
            href={window.SHARED_ALBUM_URL}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 mb-3 px-3 py-2 bg-[#F9F7F5] border border-[#A9BFA8]/40 rounded-xl text-xs font-bold text-[#A9BFA8] hover:bg-white"
          >
            📤 收據共享相簿
            <span className="text-gray-400 font-normal">看家人上傳的收據 → 用相簿鈕選圖入帳</span>
          </a>
        )}

        <div className="flex-1 overflow-y-auto pr-1 no-scrollbar">
          <input
            type="text"
            value={expenseForm.note}
            onChange={(e) =>
              setExpenseForm({ ...expenseForm, note: e.target.value })
            }
            className="w-full bg-gray-50 p-3 rounded-xl mb-3 text-sm outline-none border border-gray-200 text-gray-800 focus:border-[#E4C2C1]"
            placeholder="備註"
          />
          {/* 分類選擇（手動記帳；AI 收據會自動分類） */}
          <div className="flex flex-wrap gap-1.5 mb-4">
            {["food", "shopping", "transport", "parking", "other"].map((k) => (
              <button
                key={k}
                onClick={() => setExpenseForm({ ...expenseForm, category: k })}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border-2 transition-colors ${
                  (expenseForm.category || "food") === k
                    ? "bg-[#E4C2C1] text-white border-[#E4C2C1]"
                    : "bg-white text-gray-500 border-gray-200"
                }`}
              >
                {CATEGORY_META[k].icon} {CATEGORY_META[k].label}
              </button>
            ))}
            <span className="mx-1 border-l border-gray-200"></span>
            {[
              { c: "JPY", t: "¥ 日圓" },
              { c: "TWD", t: "NT$ 台幣" },
            ].map(({ c, t }) => (
              <button
                key={c}
                onClick={() => setExpenseForm({ ...expenseForm, currency: c })}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border-2 transition-colors ${
                  (expenseForm.currency || "JPY") === c
                    ? "bg-[#A9BFA8] text-white border-[#A9BFA8]"
                    : "bg-white text-gray-500 border-gray-200"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {(expenseForm.currency || "JPY") === "TWD" && (
            <div className="text-[11px] text-[#A9BFA8] font-bold -mt-2 mb-3 ml-1">
              台幣消費將以 1:{(twdJpyRate || 4.6).toFixed(2)} 自動轉為日圓入帳
            </div>
          )}
          <div className="relative mb-4">
            <input
              type="number"
              value={expenseForm.amount}
              onChange={(e) =>
                setExpenseForm({ ...expenseForm, amount: e.target.value })
              }
              className="w-full bg-gray-50 p-3 rounded-xl text-2xl font-mono border border-gray-200 outline-none text-gray-800 focus:border-[#E4C2C1] pr-12 font-bold placeholder-gray-300"
              placeholder="0"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
              <div className="relative">
                <input
                  type="file"
                  accept="image/*"
                  id="modal-gallery-upload"
                  className="hidden"
                  multiple
                  onChange={handleImageUpload}
                  disabled={isAnalyzingReceipt}
                />
                <label
                  htmlFor="modal-gallery-upload"
                  className={`p-1.5 rounded-lg cursor-pointer flex items-center justify-center transition-colors ${
                    isAnalyzingReceipt
                      ? "text-gray-400 cursor-not-allowed"
                      : "text-gray-400 hover:text-[#4ECDC4] hover:bg-gray-100"
                  }`}
                >
                  <Icons.Image size={20} />
                </label>
              </div>
              <div className="relative">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  id="modal-camera-upload"
                  className="hidden"
                  onChange={handleImageUpload}
                  disabled={isAnalyzingReceipt}
                />
                <label
                  htmlFor="modal-camera-upload"
                  className={`p-1.5 rounded-lg cursor-pointer flex items-center justify-center transition-colors ${
                    isAnalyzingReceipt
                      ? "text-[#E4C2C1] animate-pulse"
                      : "text-gray-400 hover:text-[#4ECDC4] hover:bg-gray-100"
                  }`}
                >
                  {isAnalyzingReceipt ? (
                    <Icons.Loader2 size={20} className="animate-spin" />
                  ) : (
                    <Icons.Camera size={20} />
                  )}
                </label>
              </div>
            </div>
          </div>

          {safePendingReceipts.length > 0 && (
            <div className="mb-6 space-y-2 bg-[#F9F7F5] p-3 rounded-xl border border-gray-200">
              <div className="text-xs font-bold text-[#A9BFA8] flex justify-between px-1">
                <span>AI 辨識結果</span>
                <span>{quotaStatus.text}</span>
              </div>
              {safePendingReceipts.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center gap-2 p-2 rounded-lg transition-colors ${
                    item.isChecked
                      ? "bg-white border border-[#E4C2C1]"
                      : "bg-gray-100 opacity-60"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.isChecked}
                    onChange={() => togglePendingReceipt(item.id)}
                    className="accent-[#E4C2C1] w-4 h-4 cursor-pointer rounded"
                  />
                  <div className="flex-1 min-w-0">
                    {item.isAnalyzing ? (
                      <div className="text-xs text-gray-500 flex items-center gap-1">
                        <Icons.Loader2 size={12} className="animate-spin" />{" "}
                        分析中...
                      </div>
                    ) : (
                      <>
                        <div className="text-sm truncate text-gray-800">
                          {item.note}
                        </div>
                        <div className="flex justify-between items-center mt-0.5">
                          <div className="text-xs text-[#E4C2C1] font-mono font-bold">
                            {item.currency === "TWD" ? "NT$" : "¥"}{(item.amount || 0).toLocaleString()}
                          </div>
                          {item.timestamp && (
                            <div className="text-[10px] text-gray-400">
                              {formatTime(item.timestamp)}
                            </div>
                          )}
                        </div>
                        {receiptTarget && (() => {
                          const t = receiptTarget(item);
                          return (
                            <div className="mt-1 flex items-center gap-1 text-[11px]">
                              <span className={t.auto ? "text-green-700 font-bold" : "text-amber-700 font-bold"}>{t.auto ? "→ 自動分到" : "⚠️ 找不到對應站，記在"}</span>
                              <select value={t.spotId} onChange={(e) => setPendingTarget && setPendingTarget(item.id, e.target.value)} className="flex-1 min-w-0 border border-gray-200 rounded px-1 py-0.5 text-[11px] bg-white">
                                {(spotOptions || []).map((g) => (
                                  <optgroup key={g.label} label={g.label}>{g.spots.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>
                                ))}
                              </select>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                  <button
                    onClick={() => removePendingReceipt(item.id)}
                    className="text-gray-400 hover:text-red-400"
                  >
                    <Icons.X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-dashed border-gray-200">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                歷史紀錄
                {openExpenseTable && <button onClick={openExpenseTable} className="ml-2 normal-case text-[11px] text-[#1767B3] font-bold">📊 全部明細</button>}
              </span>
              <div className="flex gap-1">
                <button
                  onClick={() => toggleSort("date")}
                  className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                    sortConfig.key === "date"
                      ? "bg-[#E4C2C1] text-white border-[#E4C2C1]"
                      : "bg-gray-50 text-gray-400 border-gray-200"
                  }`}
                >
                  時間{" "}
                  {sortConfig.key === "date" &&
                    (sortConfig.direction === "desc" ? "↓" : "↑")}
                </button>
                <button
                  onClick={() => toggleSort("amount")}
                  className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                    sortConfig.key === "amount"
                      ? "bg-[#A9BFA8] text-white border-[#A9BFA8]"
                      : "bg-gray-50 text-gray-400 border-gray-200"
                  }`}
                >
                  金額{" "}
                  {sortConfig.key === "amount" &&
                    (sortConfig.direction === "desc" ? "↓" : "↑")}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {sortedExpenses.length === 0 && (
                <div className="text-xs text-gray-400 text-center py-2">
                  無消費紀錄
                </div>
              )}
              {sortedExpenses.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setDetailRec(r)}
                  className="flex justify-between text-sm bg-gray-50 p-3 rounded-xl border border-gray-100 cursor-pointer active:bg-gray-100"
                >
                  <div className="flex flex-col">
                    <span className="text-gray-700 font-medium">
                      {r.note || "消費"}
                    </span>
                    <span className="text-[10px] text-gray-400">
                      {formatTime(r.timestamp || r.id)}
                      {r.itemsFull && r.itemsFull.length > 0 && (
                        <span className="ml-1 text-[#A9BFA8] font-bold">
                          📋 {r.itemsFull.length} 項
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex gap-3 items-center">
                    <span className="font-mono font-bold text-gray-800">
                      ¥{(r.amount || 0).toLocaleString()}
                      {r.currency === "TWD" && r.origAmount != null && (
                        <span className="block text-[9px] text-gray-400 text-right font-normal">
                          NT${r.origAmount.toLocaleString()}
                        </span>
                      )}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteExpense(currentEditingSpot.id, r.id);
                      }}
                      className="text-gray-400 hover:text-red-400"
                    >
                      <Icons.X size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex gap-2 mt-4 shrink-0 pt-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="flex-1 py-3 text-gray-500 hover:bg-gray-50 rounded-xl transition-colors font-medium"
          >
            取消
          </button>
          <button
            onClick={saveExpense}
            className="flex-1 bg-[#E4C2C1] text-white rounded-xl font-bold py-3 shadow-md hover:brightness-105 active:scale-95 transition-all"
          >
            儲存
          </button>
        </div>
        {/* 消費明細彈窗 */}
        {detailRec && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[150] p-4"
            onClick={() => setDetailRec(null)}
          >
            <div
              className="bg-white rounded-3xl p-5 w-full max-w-sm max-h-[75vh] flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start mb-1">
                <h4 className="font-bold text-gray-800 text-base leading-snug pr-2">
                  {detailRec.note || "消費"}
                </h4>
                <button
                  onClick={() => setDetailRec(null)}
                  className="text-gray-400 hover:text-gray-600 shrink-0"
                >
                  <Icons.X size={18} />
                </button>
              </div>
              <div className="text-[11px] text-gray-400 mb-3">
                {formatTime(detailRec.timestamp || detailRec.id)}
              </div>
              <div className="overflow-y-auto no-scrollbar flex-1">
                {detailRec.itemsFull && detailRec.itemsFull.length > 0 ? (
                  <div className="space-y-1.5">
                    {detailRec.itemsFull.map((it, i) => (
                      <div
                        key={i}
                        className="flex justify-between gap-3 text-sm py-1.5 border-b border-dashed border-gray-100"
                      >
                        <span className="text-gray-700">{it.name}</span>
                        <span className="font-mono text-gray-800 shrink-0">
                          ¥{(it.price || 0).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-gray-400 leading-relaxed">
                    這筆紀錄沒有逐項明細（舊紀錄或手動記帳）。
                    之後用「AI 掃收據」入帳的消費，會自動保留完整品項。
                  </div>
                )}
              </div>
              <div className="flex justify-between items-center pt-3 mt-2 border-t border-gray-200">
                <span className="text-xs font-bold text-gray-500">
                  合計（實付為準）
                </span>
                <span className="font-mono font-black text-lg text-gray-900">
                  ¥{(detailRec.amount || 0).toLocaleString()}
                  {detailRec.currency === "TWD" &&
                    detailRec.origAmount != null && (
                      <span className="block text-[10px] text-gray-400 text-right font-normal">
                        NT${detailRec.origAmount.toLocaleString()}
                      </span>
                    )}
                </span>
              </div>
            </div>
          </div>
        )}
        <div className="hidden">
        </div>
      </div>
    </div>
  );
};

// --- Email 發送彈窗 ---
const EmailModal = ({
  isOpen,
  onClose,
  emailInput,
  setEmailInput,
  handleSendEmail,
  isSendingEmail,
}) => {
  const Icons = window.Icons;
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[130] p-4">
      <div className="glass-panel rounded-3xl p-6 w-full max-w-sm bg-white border border-gray-100 shadow-xl">
        <h3 className="font-bold text-lg mb-2 flex items-center gap-2 text-gray-800">
          <Icons.Mail size={20} className="text-[#A9BFA8]" /> 寄送報表
        </h3>
        <p className="text-xs text-gray-400 mb-4">
          將本次旅程的詳細花費清單 (HTML 表格) 發送至您的信箱。
        </p>
        <input
          type="email"
          value={emailInput}
          onChange={(e) => setEmailInput(e.target.value)}
          placeholder="Email"
          className="w-full bg-gray-50 p-3 rounded-xl mb-4 border border-gray-200 outline-none focus:border-[#E4C2C1] text-gray-800"
        />
        <button
          onClick={handleSendEmail}
          className="w-full bg-[#E4C2C1] text-white rounded-xl font-bold py-3 shadow-md flex items-center justify-center gap-2 hover:brightness-105"
          disabled={isSendingEmail}
        >
          {isSendingEmail ? (
            <Icons.Loader2 size={16} className="animate-spin" />
          ) : (
            "確認發送"
          )}
        </button>
        <button
          onClick={onClose}
          className="w-full mt-2 text-gray-400 py-2 hover:text-gray-600"
        >
          取消
        </button>
      </div>
    </div>
  );
};

// --- 每日明細彈窗 ---
const DailyDetailModal = ({
  isOpen,
  onClose,
  dayData,
  allExpenses,
  spotTicketCounts = {},
  selectedCurrency,
  exchangeRate,
  tripData,
  ticketOverrides = {},
  getTicketCounts,
}) => {
  const Icons = window.Icons;
  const [sortConfig, setSortConfig] = useState({
    key: "date",
    direction: "desc",
  });

  if (!isOpen || !dayData) return null;
  const isTotalSummary = dayData.isTotalSummary;
  const filteredDays = isTotalSummary ? tripData : [dayData];
  const dayExpensesList = [];

  filteredDays.forEach((day) => {
    [...day.spots, ...(day.skippedSpots || [])].forEach((spot) => {
      const expenses = allExpenses[spot.id] || [];
      expenses.forEach((r) =>
        dayExpensesList.push({ ...r, spotName: spot.name })
      );

      // 門票/住宿邏輯：有價格才列出（與 dailyStats 計算一致）
      const currentTicket = getTicket(spot, ticketOverrides);
      if (
        currentTicket &&
        (currentTicket.adult > 0 || currentTicket.child > 0)
      ) {
        const counts = getTicketCounts
          ? getTicketCounts(spot.id)
          : { adult: 2, child: 2 };
        if (isHotel(spot.name)) {
          // 住宿：房價 × 房數（原版漏列，造成明細加總 < 卡片總額）
          const cost = currentTicket.adult * counts.adult;
          if (cost > 0)
            dayExpensesList.push({
              id: `h-${spot.id}`,
              amount: cost,
              note: `住宿 (${counts.adult} 房)`,
              spotName: spot.name,
              timestamp: 0,
              category: "lodging",
            });
        } else {
          const cost =
            currentTicket.adult * counts.adult +
            currentTicket.child * counts.child;
          if (cost > 0)
            dayExpensesList.push({
              id: `t-${spot.id}`,
              amount: cost,
              note: `門票 (大${counts.adult} 小${counts.child})`,
              spotName: spot.name,
              timestamp: 0,
              category: "ticket",
            });
        }
      }
    });
  });

  const totalTWD = dayExpensesList.reduce((sum, item) => sum + item.amount, 0);

  // 類別小計
  const catTotals = {};
  dayExpensesList.forEach((item) => {
    const k = CATEGORY_META[item.category] ? item.category : "other";
    catTotals[k] = (catTotals[k] || 0) + item.amount;
  });

  const sortedList = [...dayExpensesList].sort((a, b) => {
    const valA = sortConfig.key === "date" ? a.timestamp || 0 : a.amount;
    const valB = sortConfig.key === "date" ? b.timestamp || 0 : b.amount;
    return sortConfig.direction === "asc" ? valA - valB : valB - valA;
  });

  const toggleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc",
    }));
  };

  return (
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[130] p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="glass-panel rounded-3xl p-6 w-full max-w-sm shadow-2xl max-h-[85vh] flex flex-col bg-white border border-gray-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-4 border-b border-gray-100 pb-3">
          <div>
            <div className="text-xs font-bold text-gray-400">
              {isTotalSummary ? "整個行程" : dayData.date}
            </div>
            <h3 className="font-black text-xl text-gray-800">
              {isTotalSummary ? "總花費明細" : dayData.title}
            </h3>
          </div>
          <button onClick={onClose}>
            <Icons.X size={20} className="text-gray-400 hover:text-gray-600" />
          </button>
        </div>

        {Object.keys(catTotals).length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {Object.entries(catTotals)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => (
                <span
                  key={k}
                  className="px-2 py-1 rounded-full text-[10px] font-bold bg-gray-50 border border-gray-200 text-gray-600"
                >
                  {catMeta(k).icon} {catMeta(k).label} ¥{v.toLocaleString()}
                </span>
              ))}
          </div>
        )}

        <div className="flex justify-between items-center mb-2 px-1">
          <span className="text-xs font-bold text-gray-400 uppercase">
            消費列表
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => toggleSort("date")}
              className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                sortConfig.key === "date"
                  ? "bg-[#E4C2C1] text-white border-[#E4C2C1]"
                  : "bg-gray-50 text-gray-400 border-gray-200"
              }`}
            >
              時間{" "}
              {sortConfig.key === "date" &&
                (sortConfig.direction === "desc" ? "↓" : "↑")}
            </button>
            <button
              onClick={() => toggleSort("amount")}
              className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                sortConfig.key === "amount"
                  ? "bg-[#A9BFA8] text-white border-[#A9BFA8]"
                  : "bg-gray-50 text-gray-400 border-gray-200"
              }`}
            >
              金額{" "}
              {sortConfig.key === "amount" &&
                (sortConfig.direction === "desc" ? "↓" : "↑")}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3 no-scrollbar pr-1">
          {sortedList.length === 0 && (
            <div className="text-center text-gray-400 py-10">尚無紀錄</div>
          )}
          {sortedList.map((item, idx) => (
            <div
              key={item.id || idx}
              className="bg-gray-50 p-3 rounded-xl border border-gray-100 flex justify-between items-center"
            >
              <div className="flex flex-col">
                <div className="text-xs text-[#A9BFA8] font-bold mb-0.5">
                  {item.spotName}
                  {item.by && (
                    <span className="text-gray-400 font-normal">・{item.by}</span>
                  )}
                </div>
                <div className="text-sm font-bold text-gray-600">
                  {catMeta(item.category).icon} {item.note}
                </div>
                {item.timestamp > 0 && (
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    {formatTime(item.timestamp)}
                  </div>
                )}
              </div>
              <div className="font-mono font-bold text-[#E4C2C1] text-lg text-right">
                ¥{item.amount.toLocaleString()}
                {item.currency === "TWD" && item.origAmount != null && (
                  <div className="text-[9px] text-gray-400 font-normal">
                    NT${item.origAmount.toLocaleString()}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-4 border-t border-gray-100 space-y-1">
          <div className="flex justify-between">
            <span className="text-sm font-bold text-gray-500">總計 (JPY)</span>
            <span className="text-xl font-mono font-black text-[#E4C2C1]">
              ¥{totalTWD.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-xs font-bold text-gray-400">
              約合 ({selectedCurrency.code})
            </span>
            <span className="text-sm font-mono font-bold text-gray-500">
              {selectedCurrency.symbol}{" "}
              {(totalTWD * exchangeRate).toFixed(0).toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- CurrencySwitcher ---
const CurrencySwitcher = ({
  selectedCurrency,
  exchangeRate,
  isRateLoading,
  setSelectedCurrency,
}) => {
  const Icons = window.Icons;
  return (
    <div className="flex items-center gap-2">
      <div className="text-[10px] sm:text-xs font-bold text-gray-400 italic whitespace-nowrap hidden sm:block">
        {isRateLoading
          ? "..."
          : `1 JPY ≈ ${exchangeRate.toFixed(4)} ${selectedCurrency.code}`}
      </div>
      <div className="bg-white p-1.5 sm:p-2 rounded-xl shadow-sm border border-gray-200 relative group hover:border-[#A9BFA8] transition-colors">
        <select
          value={selectedCurrency.code}
          onChange={(e) => {
            const f = window.CURRENCY_OPTIONS.find(
              (c) => c.code === e.target.value
            );
            if (f) setSelectedCurrency(f);
          }}
          className="bg-transparent outline-none cursor-pointer text-sm font-bold appearance-none pr-5 text-gray-600"
          disabled={isRateLoading}
        >
          {(window.CURRENCY_OPTIONS || []).map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </select>
        <Icons.ArrowDown
          size={12}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400 group-hover:text-[#A9BFA8]"
        />
      </div>
    </div>
  );
};

// ==========================================
// 2.9 每日行程進度環（已動身 X/Y · 還剩 N 站）
// ==========================================

const DayProgress = ({ spots }) => {
  const total = spots.length;
  const done = spots.filter((s) => s.isDeparted).length;
  const remaining = total - done;
  const pct = total > 0 ? done / total : 0;
  const R = 16;
  const C = 2 * Math.PI * R;
  const isDone = remaining === 0 && total > 0;
  const color = isDone ? "#22C55E" : "#6366F1";
  return (
    <div className="ml-auto flex items-center gap-2.5 bg-white rounded-2xl pl-3 pr-4 py-2 shadow-md border-2 border-gray-100 shrink-0">
      <div className="relative w-11 h-11">
        <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90">
          <circle cx="22" cy="22" r={R} fill="none" stroke="#E5E7EB" strokeWidth="5" />
          <circle
            cx="22"
            cy="22"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - pct)}
            style={{ transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center text-[11px] font-black"
          style={{ color }}
        >
          {isDone ? "✓" : `${Math.round(pct * 100)}%`}
        </span>
      </div>
      <div className="text-right leading-tight">
        <div className="text-base font-black text-gray-800 font-mono">
          {done}/{total}
        </div>
        <div
          className={`text-[10px] font-bold whitespace-nowrap ${
            isDone ? "text-green-600" : "text-gray-400"
          }`}
        >
          {isDone ? "今日完成 🎉" : `還剩 ${remaining} 站`}
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 路線縮圖（瑪利歐賽車風格的完成度小地圖）
// 淡灰 = 五天全部路線；莫蘭迪咖啡 = 已完成（樹枝）；莫蘭迪綠 = 本日（新芽）
// ==========================================
const RT_W = 72;
const RT_H = 40;
const RT_PAD = 6;
const RT_GRAY = "#d9dde2";
const RT_BRANCH = "#a1897a";
const RT_SPROUT = "#8fae9b";


// ==========================================
// 3. 分頁組件 (Tabs)
// ==========================================

// ------------------------------------------
// 景點／住宿 AI 掃雷（原本在「防雷」頁的住宿防雷＋每日景點防雷，合併成景點名稱右邊的一顆按鈕）
// ------------------------------------------
const _spotScanCache = (() => {
  try {
    return JSON.parse(localStorage.getItem("spot_scan_cache") || "{}");
  } catch (e) {
    return {};
  }
})();

// 依名稱關鍵字判斷景點類型，決定要追加哪一組問題
const SCAN_SHOP_RE =
  /(BOOK\s*OFF|BOOKOFF|HARD\s*OFF|HARDOFF|ハードオフ|ブックオフ|HOBBY\s*OFF|ホビーオフ|OFF\s*HOUSE|オフハウス|イオン|AEON|モール|MALL|アウトレット|OUTLET|唐吉訶德|ドン・キホーテ|驛|商店|店)/i;
const SCAN_MUSEUM_RE =
  /(博物館|美術館|科學館|科学館|水族館|動物園|植物園|資料館|記念館|紀念館|展示館|美術センター|展（|展\(|MUSEUM|AQUARIUM|ZOO|館)/i;

// 先判館所再判商店：館所關鍵字較明確，避免「○○館」被「店」規則搶走
const scanKindOf = (name) => {
  if (SCAN_MUSEUM_RE.test(name)) return "museum";
  if (SCAN_SHOP_RE.test(name)) return "shop";
  return "spot";
};

const SpotScanRow = ({ spot, isAccommodation, openKeyModal }) => {
  const Icons = window.Icons;
  const scanKey = spot.sid || spot.name;
  const [result, setResult] = useState(_spotScanCache[scanKey] || "");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  const run = async () => {
    if (loading) return;
    setLoading(true);
    setOpen(true);
    try {
      const hotels = window.HOTEL_INFO || [];
      const h = isAccommodation
        ? hotels.find(
            (x) =>
              x.name === spot.name ||
              spot.name.indexOf(x.name) >= 0 ||
              x.name.indexOf(spot.name) >= 0
          )
        : null;
      const prompt = isAccommodation
        ? `請查詢「${spot.name}」${h && h.location ? "(" + h.location + ")" : ""} 的【最新資訊】：
1. Google Maps 最新評分與近期評價摘要（1個月內）
2. 周邊治安與機能（便利商店、餐廳、停車場）
3. 住客常見正面/負面回饋
4. 入住/退房注意事項
請用繁體中文回答，標注資訊來源。`
        : (() => {
            // 第一層：所有景點共用的定位資訊與核心問題
            const kind = scanKindOf(spot.name);
            const head = `請查詢下列地點的【最新即時資訊】。

地點名稱：${spot.name}
GPS 座標：${spot.lat}, ${spot.lon}${
              spot.mapCode ? "\nMapCode：" + spot.mapCode : ""
            }${spot.desc ? "\n行程備註：" + spot.desc : ""}
造訪期間：2027 年 1 月 25 日～1 月 30 日（冬季自駕，注意雪季營業時間縮短、冬季休館）

※ 重要：若名稱是連鎖品牌或名稱不完整，請「以 GPS 座標為準」判斷是哪一家分店，
   並先明確寫出該分店的官方全名（含日文）與完整住所、電話。
   若無法完全確定，請列出座標 500 公尺內最可能的 1～2 家並註明，
   不要反問我、不要要求我補充地址。
※ 查不到的項目請直接寫「官網未載明」，不要臆測。

請回答：
1. 該地點的官方名稱、住所、電話
2. 目前營業狀態（是否正常營業、臨時公告）
3. 近期 Google 評價重點（好評 2 條、雷點 2 條）`;
            const tail =
              kind === "shop"
                ? `4. 營業時間與公休日（造訪期間當天是否營業）
5. 停車場（免費/收費、車位數）
6. 主打商品線：樂高／玩具／模型／公仔／家電／樂器／服飾，
   以及是否有 Hobby Off、Off House、BOOKOFF 等同址併設店
7. 是否可免稅（Tax Free）、是否收信用卡／IC 卡
8. 步行 5 分鐘內的用餐或便利商店`
                : kind === "museum"
                  ? `4. 休館日（日本館所多為週一休；若遇國定假日是否順延至隔天，請明確說明）
5. 開館時間與【最後入館時間】（常比閉館早 30～60 分鐘）
6. 最新門票價格（成人/兒童/優惠），以及造訪期間是否有特別展／企劃展影響票價
7. 是否需要事先線上預約或指定入館時段
8. 若為水族館／動物園：餵食秀、海豚或動物表演的每日時間表
9. 建議停留時間與周邊 2 個平價用餐選擇`
                  : `4. 最新門票價格（成人/兒童/優惠）
5. 建議停留時間與最佳到訪時段
6. 雪天備案（若為戶外景點：積雪、冬季休館、縮短營業）
7. 周邊 3 個高評價平價美食推薦（含 Google 評分）`;
            return head + "\n" + tail + "\n請用繁體中文回答，標注查詢日期與資訊來源。";
          })();
      const res = await generateGeminiContent(prompt, null, true);
      setResult(res);
      _spotScanCache[scanKey] = res;
      try {
        localStorage.setItem("spot_scan_cache", JSON.stringify(_spotScanCache));
      } catch (e) {}
    } catch (e) {
      setResult("分析失敗");
      if (e.message.indexOf("NO_API_KEY") >= 0 || e.message === "BAD_API_KEY") {
        if (openKeyModal) openKeyModal(true);
      } else if (e.message.indexOf("QUOTA_EXHAUSTED") === 0) {
        alert("⏳ Gemini 配額用完，請稍後再試或明天 16:00 重置");
      }
    }
    setLoading(false);
  };

  const accent = isAccommodation ? "#E4C2C1" : "#E8D595";

  return (
    <div className="mb-2">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-2xl font-black text-gray-900">{spot.name}</h3>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={run}
            disabled={loading}
            title={isAccommodation ? "AI 住宿防雷" : "AI 景點防雷"}
            className="flex items-center gap-1 bg-white border border-gray-200 px-2.5 py-1.5 rounded-lg font-bold text-[11px] shadow-sm transition-all hover:text-white"
            style={{ color: accent, borderColor: accent + "88" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = accent)}
            onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}
          >
            {loading ? (
              <Icons.Loader2 size={12} className="animate-spin" />
            ) : (
              <Icons.Shield size={12} />
            )}
            AI 掃雷
          </button>
          {result && !loading ? (
            <button
              onClick={() => setOpen((v) => !v)}
              className="text-[11px] font-bold text-gray-400 px-1.5 py-1.5"
            >
              {open ? "收合" : "展開"}
            </button>
          ) : null}
        </div>
      </div>
      {open && (loading || result) ? (
        <div className="mt-2 p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-600 leading-relaxed">
          {loading ? (
            <span className="flex items-center gap-2">
              <Icons.Loader2 size={12} className="animate-spin" /> 分析中...
            </span>
          ) : (
            <MarkdownRenderer content={result} />
          )}
        </div>
      ) : null}
    </div>
  );
};


// --- 出發前核對清單 ---
const TripChecklist = () => {
  const Icons = window.Icons;
  const groups = window.CHECKLIST || [];
  const [checked, setChecked] = React.useState(() => {
    try {
      return JSON.parse(localStorage.getItem("checklist_state") || "{}");
    } catch (e) {
      return {};
    }
  });
  const [openGroup, setOpenGroup] = React.useState(groups[0] ? groups[0].id : "");

  React.useEffect(() => {
    localStorage.setItem("checklist_state", JSON.stringify(checked));
  }, [checked]);

  const toggle = (key) =>
    setChecked((prev) => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      return next;
    });

  const allItems = groups.reduce((n, g) => n + g.items.length, 0);
  const doneItems = groups.reduce(
    (n, g) => n + g.items.filter((it) => checked[g.id + "." + it.id]).length,
    0
  );
  const pct = allItems ? Math.round((doneItems / allItems) * 100) : 0;
  const missingCritical = groups
    .flatMap((g) =>
      g.items
        .filter((it) => it.critical && !checked[g.id + "." + it.id])
        .map((it) => it.text)
    );

  return (
    <div className="glass-panel p-6 rounded-3xl bg-white border-gray-100 shadow-lg">
      <div className="flex items-center justify-between mb-1">
        <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
          ✅ 出發前核對清單
        </h3>
        <span className="text-sm font-black text-gray-700">
          {doneItems}/{allItems}
        </span>
      </div>
      <div className="h-2 rounded-full bg-gray-100 overflow-hidden mb-3">
        <div
          className="h-full bg-[#A9BFA8] transition-all duration-500"
          style={{ width: pct + "%" }}
        />
      </div>

      {missingCritical.length > 0 && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-[13px] text-red-700 leading-relaxed">
          <div className="font-black mb-1">
            ⚠️ 還有 {missingCritical.length} 項關鍵物品未確認
          </div>
          {missingCritical.slice(0, 3).map((t, i) => (
            <div key={i}>・{t}</div>
          ))}
          {missingCritical.length > 3 && (
            <div className="text-red-500">…等 {missingCritical.length} 項</div>
          )}
        </div>
      )}

      <div className="space-y-2">
        {groups.map((g) => {
          const done = g.items.filter((it) => checked[g.id + "." + it.id]).length;
          const open = openGroup === g.id;
          return (
            <div
              key={g.id}
              className="border border-gray-200 rounded-2xl overflow-hidden"
            >
              <button
                onClick={() => setOpenGroup(open ? "" : g.id)}
                className="w-full flex items-center justify-between p-3 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
              >
                <span className="font-bold text-[13px] text-gray-800">
                  {g.icon} {g.title}
                </span>
                <span
                  className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                    done === g.items.length
                      ? "bg-[#A9BFA8] text-white"
                      : "bg-gray-200 text-gray-600"
                  }`}
                >
                  {done}/{g.items.length}
                </span>
              </button>
              {open && (
                <div className="p-2 space-y-1">
                  {g.items.map((it) => {
                    const key = g.id + "." + it.id;
                    const on = !!checked[key];
                    return (
                      <label
                        key={it.id}
                        className={`flex items-start gap-3 p-2.5 rounded-xl cursor-pointer transition-colors ${
                          on ? "bg-green-50" : "hover:bg-gray-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(key)}
                          className="mt-0.5 w-5 h-5 accent-[#A9BFA8] shrink-0"
                        />
                        <span
                          className={`text-[13px] leading-relaxed ${
                            on
                              ? "line-through text-gray-400"
                              : it.critical
                              ? "text-gray-800 font-bold"
                              : "text-gray-700"
                          }`}
                        >
                          {it.critical && !on && (
                            <span className="text-red-500 mr-1">必備</span>
                          )}
                          {it.text}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        onClick={() => {
          if (confirm("確定要清空所有勾選嗎？")) setChecked({});
        }}
        className="mt-4 text-[11px] text-gray-400 underline"
      >
        清空全部勾選
      </button>
    </div>
  );
};

// --- 租車臨櫃填寫用：飯店日文資料 ---
const HotelDeskCard = () => {
  const hotels = window.HOTEL_INFO || [];
  const [copiedKey, setCopiedKey] = React.useState("");

  const copyText = (text, key) => {
    const done = () => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallback(text, done));
    } else fallback(text, done);
  };
  const fallback = (text, done) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch (e) {}
    document.body.removeChild(ta);
  };

  return (
    <div className="glass-panel p-6 rounded-3xl bg-white border-2 border-[#E4C2C1] shadow-lg">
      <h3 className="font-bold text-lg mb-1 text-gray-800">
        🚗 租車櫃檯填表用｜飯店日文資料
      </h3>
      <p className="text-[12px] text-gray-500 leading-relaxed mb-4">
        ORIX 租車契約書會要求填「日本國內聯絡處」。<b>只要填第一晚（1/25 神戶元町）即可</b>，
        其餘備查。日文名稱與住址可直接照抄給櫃檯。
      </p>
      <div className="space-y-3">
        {hotels.map((h, i) => (
          <div
            key={i}
            className={`p-4 rounded-2xl border ${
              i === 0
                ? "bg-[#FDF6F5] border-[#E4C2C1]"
                : "bg-gray-50 border-gray-200"
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded text-white ${
                  i === 0 ? "bg-[#D89B99]" : "bg-gray-400"
                }`}
              >
                {h.day}
                {i === 0 ? "・租車填這個" : ""}
              </span>
              <span className="text-[12px] font-bold text-gray-600">
                {h.name}
              </span>
            </div>
            <div className="space-y-1.5 text-[13px] text-gray-800 leading-relaxed select-all">
              <div>
                <span className="text-gray-400 text-[11px] mr-1">ホテル名</span>
                <b>{h.jpName}</b>
              </div>
              <div>
                <span className="text-gray-400 text-[11px] mr-1">住所</span>
                {h.zip} {h.jpAddress}
              </div>
              <div>
                <span className="text-gray-400 text-[11px] mr-1">TEL</span>
                <a href={`tel:${h.tel}`} className="text-blue-600 underline">
                  {h.tel}
                </a>
              </div>
              {h.booking ? (
                <div className="mt-2 p-2 rounded-lg bg-green-50 border border-green-200 text-[11px] text-green-900 leading-relaxed">
                  ✅ 已訂（{h.booking.via}）{h.booking.room}・{h.booking.guests}<br />入住 {h.booking.checkIn} 起・退房 {h.booking.checkOut} 前{h.booking.price ? <>・<b>¥{h.booking.price.toLocaleString()}</b></> : null}<br />{h.booking.pay}・{h.booking.cancelBy}
                </div>
              ) : (
                <div className="mt-2 p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-800 font-bold">❗ 尚未訂房</div>
              )}
              {h.note && (
                <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-bold leading-relaxed">
                  📌 {h.note}
                </div>
              )}
            </div>
            <div className="flex gap-2 mt-3">
              <button
                onClick={() =>
                  copyText(
                    h.jpName + "\n" + h.zip + " " + h.jpAddress + "\nTEL " + h.tel,
                    "h" + i
                  )
                }
                className="flex-1 py-2 rounded-xl bg-gray-800 text-white text-[12px] font-bold hover:bg-gray-700 transition-colors"
              >
                {copiedKey === "h" + i ? "✓ 已複製" : "複製全部"}
              </button>
              <button
                onClick={() =>
                  window.open(
                    `https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lon}`,
                    "_blank"
                  )
                }
                className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 text-[12px] font-bold hover:bg-gray-200 transition-colors"
              >
                地圖
              </button>
            </div>
            {h.mapCode && (
              <div className="mt-2 text-[11px] text-gray-500">
                車機 MapCode：<b className="text-gray-700">{h.mapCode}</b>
              </div>
            )}
            {h.parking && (
              <div className="mt-1 text-[11px] text-gray-500 leading-relaxed">🅿️ {h.parking}</div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[12px] text-amber-800 leading-relaxed">
        櫃檯還會要求填「台灣的地址與電話」。建議出發前先把中英文住址與手機號碼
        （國際碼寫成 +886-9xx-xxx-xxx）存進手機備忘錄，臨櫃直接抄。
      </div>
    </div>
  );
};

// --- ❄️ 雪況預警：氣象廳警報注意報 + 沿線降雪預報（取代九州版颱風模組） ---
const DAY_COLORS = ["#4C86C6", "#E4735A", "#5FA86E", "#E0A94F", "#8E6BC6", "#3AA6A0"];

const haversineKm = (a, b, c, d) => {
  const R = 6371;
  const t = Math.PI / 180;
  const dLat = (c - a) * t;
  const dLon = (d - b) * t;
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a * t) * Math.cos(c * t) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};

const TRIP_YEAR = 2027;

// "1/26 (二)" -> "2027-01-26"
const ymdOfTripDate = (s) => {
  const m = String(s || "").match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (!m) return null;
  return `${TRIP_YEAR}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
};

const todayYmdJst = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
};
const addDaysYmd = (ymd, n) => {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// 氣象廳 警報・注意報代碼（令和8年新制 r8 JSON 沿用的氣象警報代碼）
const JMA_WARN_CODES = {
  "02": { t: "暴風雪警報", lv: 3, snow: true },
  "03": { t: "大雨警報", lv: 3 },
  "04": { t: "洪水警報", lv: 3 },
  "05": { t: "暴風警報", lv: 3 },
  "06": { t: "大雪警報", lv: 3, snow: true },
  "07": { t: "波浪警報", lv: 3 },
  "08": { t: "高潮警報", lv: 3 },
  "10": { t: "大雨注意報", lv: 2 },
  "12": { t: "大雪注意報", lv: 2, snow: true },
  "13": { t: "風雪注意報", lv: 2, snow: true },
  "14": { t: "雷注意報", lv: 1 },
  "15": { t: "強風注意報", lv: 2 },
  "16": { t: "波浪注意報", lv: 1 },
  "17": { t: "融雪注意報", lv: 1, snow: true },
  "18": { t: "洪水注意報", lv: 1 },
  "19": { t: "高潮注意報", lv: 1 },
  "20": { t: "濃霧注意報", lv: 1 },
  "21": { t: "乾燥注意報", lv: 1 },
  "22": { t: "なだれ注意報", lv: 2, snow: true },
  "23": { t: "低温注意報", lv: 2, snow: true },
  "24": { t: "霜注意報", lv: 1, snow: true },
  "25": { t: "着氷注意報", lv: 2, snow: true },
  "26": { t: "着雪注意報", lv: 2, snow: true },
  "32": { t: "暴風雪特別警報", lv: 4, snow: true },
  "33": { t: "大雨特別警報", lv: 4 },
  "35": { t: "暴風特別警報", lv: 4 },
  "36": { t: "大雪特別警報", lv: 4, snow: true },
};
const warnMeta = (code) => JMA_WARN_CODES[code] || { t: "警報・注意報(" + code + ")", lv: 1 };
const JMA_OFFICE_NAME = { "280000": "兵庫縣", "310000": "鳥取縣", "330000": "岡山縣" };
const jmaWarnPage = (office) =>
  `https://www.jma.go.jp/bosai/warning/#area_type=offices&area_code=${office}&lang=ja`;

// 抓氣象廳 r8 警報 JSON（新版；舊版 /data/warning/ 已於 2026/5 停止更新）
const fetchJmaWarnings = async (offices) => {
  const out = {};
  for (const off of offices) {
    try {
      const r = await fetch(`https://www.jma.go.jp/bosai/warning/data/r8/${off}.json`, { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      const reports = Array.isArray(j) ? j : Object.values(j || {});
      const latest = reports
        .filter((x) => x && x.reportDatetime && x.warning)
        .sort((a, b) => (a.reportDatetime < b.reportDatetime ? 1 : -1))[0];
      const areas = {};
      ((latest && latest.warning && latest.warning.class10Items) || []).forEach((it) => {
        areas[it.areaCode] = (it.kinds || [])
          .filter((k) => k.code && (k.status === "発表" || k.status === "継続"))
          .map((k) => ({ code: k.code, status: k.status, ...warnMeta(k.code) }));
      });
      out[off] = {
        ok: true,
        time: latest ? latest.reportDatetime : "",
        headline: latest ? latest.headlineText || "" : "",
        areas,
      };
    } catch (e) {
      out[off] = { ok: false, err: String((e && e.message) || e), areas: {} };
    }
  }
  return out;
};

// Open-Meteo：沿線檢查點的降雪／氣溫預報（免金鑰、允許跨網域）
const fetchSnowForecast = async (points) => {
  if (!points.length) return [];
  const lat = points.map((p) => p.lat).join(",");
  const lon = points.map((p) => p.lon).join(",");
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&daily=snowfall_sum,temperature_2m_min,temperature_2m_max,precipitation_sum` +
    `&current=temperature_2m,snow_depth,snowfall&timezone=Asia%2FTokyo&forecast_days=16`;
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error("Open-Meteo " + r.status);
  const j = await r.json();
  const arr = Array.isArray(j) ? j : [j];
  return arr.map((x, i) => ({ ...points[i], daily: x.daily || {}, current: x.current || {} }));
};

const snowLevel = ({ snowCm, tmin, warnLv, warnSnow }) => {
  if ((warnSnow && warnLv >= 3) || snowCm >= 10) return "high";
  if ((warnSnow && warnLv >= 2) || snowCm >= 3 || (tmin != null && tmin <= -2)) return "medium";
  if (snowCm > 0 || (tmin != null && tmin <= 0)) return "watch";
  return "low";
};
const LEVEL_STYLE = {
  high: { dot: "🔴", label: "高風險", cls: "bg-red-50 border-red-300 text-red-800", color: "#dc2626" },
  medium: { dot: "🟡", label: "注意", cls: "bg-amber-50 border-amber-300 text-amber-800", color: "#f59e0b" },
  watch: { dot: "🔵", label: "留意結冰", cls: "bg-sky-50 border-sky-200 text-sky-800", color: "#0ea5e9" },
  low: { dot: "🟢", label: "大致安全", cls: "bg-emerald-50 border-emerald-200 text-emerald-800", color: "#10b981" },
  static_high: { dot: "🔴", label: "高風險（歷年）", cls: "bg-red-50 border-red-200 text-red-800", color: "#dc2626" },
  static_medium: { dot: "🟡", label: "中風險（歷年）", cls: "bg-amber-50 border-amber-200 text-amber-800", color: "#f59e0b" },
  static_low: { dot: "🟢", label: "低風險（歷年）", cls: "bg-emerald-50 border-emerald-200 text-emerald-800", color: "#10b981" },
};

const SnowRiskMap = () => {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const ptLayer = useRef(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState("loading"); // loading | ok | error
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState({});
  const [fc, setFc] = useState([]);
  const [stamp, setStamp] = useState("");

  const routes = window.WINTER_ROUTES || [];
  const days = (window.RAW_KML_DATA || []).map((d, i) => ({
    dayId: d.dayId,
    date: d.date,
    title: d.title,
    color: DAY_COLORS[i % DAY_COLORS.length],
    pts: (d.spots || []).filter((s) => s.lat && s.lon).map((s) => ({ lat: s.lat, lon: s.lon, name: s.name })),
  }));

  const checkpoints = useMemo(() => {
    const seen = {};
    const list = [];
    routes.forEach((r) =>
      (r.checkpoints || []).forEach((c) => {
        const k = c.lat.toFixed(3) + "," + c.lon.toFixed(3);
        if (!seen[k]) {
          seen[k] = true;
          list.push({ n: c.n, lat: c.lat, lon: c.lon });
        }
      })
    );
    return list;
  }, []);

  const offices = useMemo(() => {
    const s = {};
    routes.forEach((r) => (r.jmaAreas || []).forEach((a) => (s[a.office] = true)));
    return Object.keys(s);
  }, []);

  // 地圖（只建一次）
  useEffect(() => {
    if (!window.L || !mapEl.current || mapRef.current) return;
    const L = window.L;
    const map = L.map(mapEl.current, { scrollWheelZoom: true, wheelPxPerZoomLevel: 90 });
    mapRef.current = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
      maxZoom: 18,
    }).addTo(map);
    const all = [];
    days.forEach((d) => {
      const ll = d.pts.map((p) => [p.lat, p.lon]);
      if (!ll.length) return;
      all.push(...ll);
      L.polyline(ll, { color: d.color, weight: 4, opacity: 0.8 }).addTo(map);
    });
    if (all.length) map.fitBounds(all, { padding: [20, 20] });
    else map.setView([35.1, 134.3], 8);
    setReady(true);
    setTimeout(() => map.invalidateSize(), 200);
  }, []);

  const load = React.useCallback(() => {
    setState("loading");
    setErr("");
    Promise.allSettled([fetchJmaWarnings(offices), fetchSnowForecast(checkpoints)]).then(([w, f]) => {
      if (w.status === "fulfilled") setWarn(w.value);
      if (f.status === "fulfilled") setFc(f.value);
      if (w.status === "rejected" && f.status === "rejected") {
        setErr(String(f.reason && f.reason.message));
        setState("error");
      } else setState("ok");
      setStamp(new Date().toLocaleString("zh-TW", { hour12: false }));
    });
  }, [offices, checkpoints]);

  useEffect(() => {
    load();
  }, [load]);

  const today = todayYmdJst();
  const horizon = addDaysYmd(today, 15);
  const tripStart = ymdOfTripDate((window.RAW_KML_DATA || [])[0] && window.RAW_KML_DATA[0].date);
  const daysToTrip = tripStart
    ? Math.round((new Date(tripStart + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 86400000)
    : null;
  const fcStart = tripStart ? addDaysYmd(tripStart, -15) : "";

  const fcOf = (c) => fc.find((x) => Math.abs(x.lat - c.lat) < 1e-3 && Math.abs(x.lon - c.lon) < 1e-3);
  const dayVal = (f, ymd, key) => {
    if (!f || !f.daily || !f.daily.time) return null;
    const i = f.daily.time.indexOf(ymd);
    return i < 0 ? null : f.daily[key][i];
  };

  const rows = routes.map((r) => {
    const ymd = ymdOfTripDate(r.date);
    const inRange = ymd && ymd >= today && ymd <= horizon;
    let snowCm = 0;
    let tmin = null;
    const pts = (r.checkpoints || []).map((c) => {
      const f = fcOf(c);
      const s = inRange ? dayVal(f, ymd, "snowfall_sum") : null;
      const t = inRange ? dayVal(f, ymd, "temperature_2m_min") : null;
      if (s != null) snowCm = Math.max(snowCm, s);
      if (t != null) tmin = tmin == null ? t : Math.min(tmin, t);
      return { ...c, snow: s, tmin: t, now: f && f.current };
    });
    let warnLv = 0;
    let warnSnow = false;
    const warns = [];
    (r.jmaAreas || []).forEach((a) => {
      const w = warn[a.office];
      const list = (w && w.areas && w.areas[a.code]) || [];
      list.forEach((x) => {
        warns.push({ ...x, area: a.name });
        if (x.snow) warnSnow = true;
        if (x.lv > warnLv) warnLv = x.lv;
      });
    });
    const RANK = { low: 0, static_low: 0, watch: 1, medium: 2, static_medium: 2, high: 3, static_high: 3 };
    const live = snowLevel({ snowCm, tmin, warnLv, warnSnow });
    const stat = "static_" + (r.risk || "low");
    // 已進入預報範圍：以預報＋警報為主；尚未進入：取「歷年風險」與「現在警報」較嚴重者
    const level = inRange ? live : warns.length && RANK[live] > RANK[stat] ? live : stat;
    return { r, ymd, inRange, pts, snowCm, tmin, warns, level };
  });

  // 檢查點標記（顏色＝目前積雪／低溫）
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;
    if (ptLayer.current) map.removeLayer(ptLayer.current);
    const g = L.layerGroup().addTo(map);
    ptLayer.current = g;
    checkpoints.forEach((c) => {
      const f = fcOf(c);
      const cur = (f && f.current) || {};
      const depthCm = cur.snow_depth != null ? Math.round(cur.snow_depth * 100) : null;
      const color = depthCm >= 10 ? "#dc2626" : depthCm > 0 ? "#f59e0b" : cur.temperature_2m <= 0 ? "#0ea5e9" : "#10b981";
      L.circleMarker([c.lat, c.lon], { radius: 8, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 })
        .addTo(g)
        .bindPopup(
          `<b>❄️ ${c.n}</b><br>` +
            (cur.temperature_2m != null ? `現在 ${cur.temperature_2m}°C` : "") +
            (depthCm != null ? `｜積雪 ${depthCm} cm` : "")
        );
    });
  }, [fc, ready]);

  const officeList = offices.map((o) => ({ o, w: warn[o] }));

  return (
    <div className="glass-panel p-5 rounded-3xl bg-white border-gray-100 shadow-lg space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="font-bold text-lg text-gray-800">❄️ 沿線雪況預警</h3>
        <button
          onClick={load}
          className="ml-auto shrink-0 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-black"
        >
          {state === "loading" ? "抓取中…" : "🔄 重新抓取"}
        </button>
      </div>
      <div className="text-[11px] text-gray-400 font-bold leading-relaxed">
        自動抓取①日本氣象廳 鳥取・岡山・兵庫的警報／注意報（大雪、風雪、著雪、なだれ、低溫…）②Open-Meteo 沿線檢查點（六甲山、和田山、人形峠…）的降雪量與最低氣溫，逐日判斷路段風險。
        {daysToTrip != null && daysToTrip > 15 && (
          <span className="block mt-1 text-indigo-500">
            ⏳ 距出發還有 {daysToTrip} 天，降雪預報最遠只到 16 天後；約 {Number(fcStart.slice(5, 7))}/{Number(fcStart.slice(8, 10))} 起會自動顯示行程當天的預報。在那之前先顯示歷年風險＋目前沿線實況。
          </span>
        )}
      </div>

      <div
        ref={mapEl}
        className="w-full rounded-2xl overflow-hidden border-2 border-gray-200 bg-gray-100"
        style={{ height: "300px" }}
      />
      {!ready && <div className="text-[11px] text-gray-400 font-bold">地圖載入中…（需要連網）</div>}
      <div className="flex flex-wrap gap-2 text-[10px] font-bold text-gray-500">
        <span>● 檢查點顏色＝目前狀況：</span>
        <span className="text-red-600">● 積雪 ≥10cm</span>
        <span className="text-amber-500">● 有積雪</span>
        <span className="text-sky-500">● 0°C 以下</span>
        <span className="text-emerald-500">● 無雪</span>
      </div>

      {/* 氣象廳 警報・注意報 */}
      <div className="space-y-2">
        {officeList.map(({ o, w }) => {
          const active = w && w.ok ? Object.values(w.areas).flat() : [];
          const snowy = active.filter((x) => x.snow);
          return (
            <div
              key={o}
              className={`p-3 rounded-2xl border-2 ${
                snowy.some((x) => x.lv >= 3)
                  ? "bg-red-50 border-red-300"
                  : snowy.length
                  ? "bg-amber-50 border-amber-300"
                  : "bg-gray-50 border-gray-200"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="font-black text-sm text-gray-800">🇯🇵 {JMA_OFFICE_NAME[o] || o}</span>
                {w && w.time && (
                  <span className="text-[10px] text-gray-400 font-bold">發表 {w.time.slice(5, 16).replace("T", " ")}</span>
                )}
                <a
                  href={jmaWarnPage(o)}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto text-[10px] font-black text-indigo-600 underline"
                >
                  氣象廳原文
                </a>
              </div>
              {!w ? (
                <div className="text-[11px] text-gray-400 font-bold mt-1">讀取中…</div>
              ) : !w.ok ? (
                <div className="text-[11px] text-gray-500 font-bold mt-1">⚠️ 讀取失敗（{w.err}），請點「氣象廳原文」。</div>
              ) : (
                <div className="mt-1 space-y-1">
                  {(window.WINTER_ROUTES || [])
                    .flatMap((r) => r.jmaAreas || [])
                    .filter((a, i, arr) => a.office === o && arr.findIndex((b) => b.code === a.code) === i)
                    .map((a) => {
                      const list = w.areas[a.code] || [];
                      return (
                        <div key={a.code} className="text-[11px] font-bold text-gray-700 flex flex-wrap gap-1 items-center">
                          <span className="text-gray-500 mr-1">{a.name}</span>
                          {list.length ? (
                            list.map((x) => (
                              <span
                                key={x.code}
                                className={`px-2 py-0.5 rounded-full text-white ${
                                  x.lv >= 3 ? "bg-red-600" : x.snow ? "bg-amber-500" : "bg-gray-400"
                                }`}
                              >
                                {x.snow ? "❄️" : ""}
                                {x.t}
                              </span>
                            ))
                          ) : (
                            <span className="text-emerald-600">✅ 無發表中的警報・注意報</span>
                          )}
                        </div>
                      );
                    })}
                  {w.headline && (
                    <div className="text-[10px] text-gray-500 leading-relaxed mt-1">📄 {w.headline}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 每日路段 */}
      <div className="space-y-2">
        {rows.map(({ r, inRange, pts, snowCm, tmin, warns, level }) => {
          const st = LEVEL_STYLE[level] || LEVEL_STYLE.low;
          return (
            <div key={r.day} className={`p-3 rounded-2xl border-2 ${st.cls}`}>
              <div className="flex items-center gap-2 font-black text-sm">
                <span>{st.dot}</span>
                <span>
                  {r.day}・{r.date}
                </span>
                <span className="ml-auto text-[11px] px-2 py-0.5 rounded-full bg-white/80">{st.label}</span>
              </div>
              <div className="text-[11px] font-bold mt-1">{r.route}</div>
              {inRange ? (
                <div className="text-[11px] mt-1">
                  🌨️ 當天最大降雪 <b>{Math.round(snowCm * 10) / 10} cm</b>
                  {tmin != null && (
                    <>
                      ｜🌡️ 最低 <b>{tmin}°C</b>
                    </>
                  )}
                </div>
              ) : (
                <div className="text-[11px] mt-1 opacity-80">📅 行程日期尚未進入 16 天預報範圍，先依歷年風險判斷。</div>
              )}
              <div className="flex flex-wrap gap-1 mt-1">
                {pts.map((p) => {
                  const cur = p.now || {};
                  const depth = cur.snow_depth != null ? Math.round(cur.snow_depth * 100) : null;
                  return (
                    <span key={p.n} className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 border border-white">
                      {p.n}
                      {inRange && p.snow != null ? ` ${p.snow}cm/${p.tmin}°C` : ""}
                      {!inRange && cur.temperature_2m != null
                        ? `｜現在 ${cur.temperature_2m}°C${depth ? "・積雪" + depth + "cm" : ""}`
                        : ""}
                    </span>
                  );
                })}
              </div>
              {warns.length > 0 && (
                <div className="text-[11px] font-black mt-1">
                  ⚠️ 現在發表中：{warns.map((w) => w.area + " " + w.t).join("、")}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {state === "error" && (
        <div className="text-[11px] text-red-600 font-bold">抓取失敗：{err}（離線時可用下方官方連結）</div>
      )}
      {stamp && (
        <div className="text-[10px] text-gray-400 font-bold">
          更新於 {stamp}｜資料：氣象廳 bosai、Open-Meteo。警報為「現在」狀態，非行程當天預報；實際以氣象廳與 NEXCO 公告為準。
        </div>
      )}
    </div>
  );
};

// --- 即時天氣／降雪雷達 ---
const WeatherSnowCard = () => {
  const [show, setShow] = useState(false);
  const [layer, setLayer] = useState("snowAccu");
  // 山陰～中國山地中心點
  const LAT = 35.15;
  const LON = 134.2;
  const LAYERS = [
    { k: "snowAccu", label: "🌨️ 新雪" },
    { k: "snowcover", label: "⛄ 積雪深" },
    { k: "temp", label: "🌡️ 氣溫" },
    { k: "wind", label: "🌬️ 風速" },
  ];
  const embedSrc =
    `https://embed.windy.com/embed2.html?lat=${LAT}&lon=${LON}` +
    `&detailLat=${LAT}&detailLon=${LON}&width=650&height=450&zoom=7` +
    `&level=surface&overlay=${layer}&menu=&message=true&marker=` +
    `&calendar=now&pressure=&type=map&location=coordinates&detail=` +
    `&metricWind=km%2Fh&metricTemp=%C2%B0C&radarRange=-1`;

  const ess = window.WINTER_ESSENTIALS || {};
  const OUT_LINKS = [
    { t: "🌨️ 氣象廳 今後の雪", u: "https://www.jma.go.jp/bosai/snow/", c: "bg-sky-50 border-sky-200 text-sky-700" },
    { t: "⚠️ 鳥取 警報・注意報", u: jmaWarnPage("310000"), c: "bg-rose-50 border-rose-200 text-rose-700" },
    { t: "⚠️ 岡山 警報・注意報", u: jmaWarnPage("330000"), c: "bg-rose-50 border-rose-200 text-rose-700" },
    { t: "⚠️ 兵庫 警報・注意報", u: jmaWarnPage("280000"), c: "bg-rose-50 border-rose-200 text-rose-700" },
    {
      t: "☁️ 氣象廳 雨雲・雪雲動態",
      u: "https://www.jma.go.jp/bosai/nowc/#zoom:8/lat:35.200000/lon:134.000000/colordepth:normal/elements:hrpns",
      c: "bg-indigo-50 border-indigo-200 text-indigo-700",
    },
    ...((ess.links || []).filter((l) => !/jma\.go\.jp\/bosai\/snow/.test(l.url)).map((l) => ({
      t: l.icon + " " + l.name,
      u: l.url,
      c: "bg-gray-50 border-gray-200 text-gray-700",
    }))),
  ];

  return (
    <div className="glass-panel p-5 rounded-3xl bg-white border-gray-100 shadow-lg space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">🌨️ 即時天氣／降雪</h3>
        <span className="text-[11px] font-bold text-gray-400">1 月山陰・中國山地是降雪高峰</span>
      </div>

      <div className="flex flex-wrap gap-2">
        {OUT_LINKS.map((l) => (
          <a key={l.t} href={l.u} target="_blank" rel="noreferrer" className={`px-3 py-2 rounded-full border-2 text-xs font-black ${l.c}`}>
            {l.t}
          </a>
        ))}
      </div>

      <button
        onClick={() => setShow(!show)}
        className="w-full py-2.5 rounded-2xl border-2 border-gray-200 bg-white text-gray-700 text-xs font-black"
      >
        {show ? "▲ 收起即時降雪圖" : "▼ 展開即時降雪圖（需連網）"}
      </button>

      {show && (
        <div className="space-y-2">
          <div className="flex gap-2">
            {LAYERS.map((l) => (
              <button
                key={l.k}
                onClick={() => setLayer(l.k)}
                className={`flex-1 py-2 rounded-xl border-2 text-[11px] font-black ${
                  layer === l.k ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-200 text-gray-500"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <div className="rounded-2xl overflow-hidden border-2 border-gray-200">
            <iframe key={layer} src={embedSrc} title="Windy 即時降雪" width="100%" height="320" frameBorder="0" loading="lazy" />
          </div>
          <div className="text-[10px] text-gray-400 font-bold">
            畫面對準鳥取～岡山北部。資料來源 Windy.com。離線時這張圖不會載入，其他頁面照常可用。
          </div>
        </div>
      )}
    </div>
  );
};

// --- 🚗 租車資訊卡 ---
const RentalCard = () => {
  const c = window.CAR_RENTAL_INFO;
  if (!c) return null;
  const nav = () =>
    window.open("https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent("オリックスレンタカー 三宮駅前店 神戸市中央区八幡通3-2-23"), "_blank");
  return (
    <div className="glass-panel p-5 rounded-3xl bg-white border-2 border-[#A2C4C9] shadow-lg space-y-2">
      <h3 className="font-bold text-lg text-gray-800">🚗 租車｜{c.company}</h3>
      <div className="text-[13px] text-gray-700 leading-relaxed space-y-1">
        <div>🚙 <b>{c.carType}</b></div>
        <div>📥 取車 <b>{c.pickupDate} {c.pickupTime}</b>｜{c.pickupLocation}</div>
        <div>📤 還車 <b>{c.returnDate} {c.returnTime}</b>｜{c.returnLocation}</div>
        {c.reservation && <div>🔖 預約號碼 <b>{c.reservation}</b>{c.tel && <>｜📞 <a href={"tel:" + c.tel.replace(/-/g, "")} className="underline font-bold">{c.tel}</a></>}</div>}
        {c.note && <div className="p-2 rounded-lg bg-sky-50 border border-sky-200 text-[12px] text-sky-800 font-bold">📌 {c.note}</div>}
      </div>
      <button onClick={nav} className="w-full py-2 rounded-xl bg-gray-800 text-white text-[12px] font-bold">
        🧭 導航到 ORIX 三宮駅前店（八幡通3-2-23 B1）
      </button>
    </div>
  );
};

// --- InfoTab ---
const InfoTab = () => {
  const Icons = window.Icons;
  const flightInfo = window.FLIGHT_INFO || { outbound: {}, inbound: {} };
  const hotelInfo = window.HOTEL_INFO || [];


  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-6 duration-700 pb-20">
      <TripChecklist />
      <WeatherSnowCard />
      <SnowRiskMap />
      <RentalCard />
      <HotelDeskCard />

      <div className="glass-panel p-6 rounded-3xl bg-white border-gray-100 shadow-lg">
        <h3 className="font-bold text-lg mb-4 text-gray-800 flex items-center gap-2">
          <Icons.Plane size={20} className="text-[#E4C2C1]" /> 航班資訊
        </h3>
        <div className="space-y-4">
          <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
            <div className="flex justify-between mb-2">
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded text-white bg-[#A9BFA8]`}
              >
                去程
              </span>
              <span className="text-[10px] font-bold text-gray-400">
                {flightInfo.outbound?.date}
              </span>
            </div>
            <div className="flex justify-between items-center text-gray-800">
              <div className="text-center">
                <div className="text-xl font-black">
                  {flightInfo.outbound?.dep}
                </div>
                <div className="text-[10px] text-gray-500">
                  {flightInfo.outbound?.from}
                </div>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-gray-400">
                  {flightInfo.outbound?.flight}
                </span>
                <div className="w-10 h-px bg-gray-300 my-1"></div>
              </div>
              <div className="text-center">
                <div className="text-xl font-black">
                  {flightInfo.outbound?.arr}
                </div>
                <div className="text-[10px] text-gray-500">
                  {flightInfo.outbound?.to}
                </div>
              </div>
            </div>
          </div>
          <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
            <div className="flex justify-between mb-2">
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded text-white bg-[#E4C2C1]`}
              >
                回程
              </span>
              <span className="text-[10px] font-bold text-gray-400">
                {flightInfo.inbound?.date}
              </span>
            </div>
            <div className="flex justify-between items-center text-gray-800">
              <div className="text-center">
                <div className="text-xl font-black">
                  {flightInfo.inbound?.dep}
                </div>
                <div className="text-[10px] text-gray-500">
                  {flightInfo.inbound?.from}
                </div>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-gray-400">
                  {flightInfo.inbound?.flight}
                </span>
                <div className="w-16 h-px bg-gray-300 relative">
                  <Icons.Plane
                    size={14}
                    className="absolute -top-1.5 left-1/2 -translate-x-1/2 text-slate-400 rotate-90"
                  />
                </div>
              </div>
              <div className="text-center">
                <div className="text-xl font-black">
                  {flightInfo.inbound?.arr}
                </div>
                <div className="text-[10px] text-gray-500">
                  {flightInfo.inbound?.to}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 行李限額 */}
      {flightInfo.baggage && (
      <div className="glass-panel p-6 rounded-3xl bg-white border-gray-100 shadow-lg">
        <h3 className="font-bold text-lg mb-4 text-gray-800 flex items-center gap-2">
          <Icons.ShoppingBag size={20} className="text-[#A2C4C9]" /> 行李限額
        </h3>
        <div className="space-y-3">
          <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
            <div className="text-xs font-bold text-blue-700 mb-2">每人託運額度（{flightInfo.baggage.cabin}）</div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-700">託運行李</span>
              <span className="font-black text-gray-900">{flightInfo.baggage.checkedPerPerson}</span>
            </div>
            <div className="flex justify-between items-center mt-1">
              <span className="text-sm text-gray-700">尺寸限制</span>
              <span className="text-xs text-gray-500">{flightInfo.baggage.checkedSizeLimit}</span>
            </div>
            <div className="flex justify-between items-center mt-1">
              <span className="text-sm text-gray-700">隨身行李</span>
              <span className="text-xs text-gray-500">{flightInfo.baggage.carryOnPerPerson}</span>
            </div>
          </div>
          <div className="bg-green-50 p-4 rounded-xl border border-green-100">
            <div className="text-xs font-bold text-green-700 mb-2">全家行李總額（{flightInfo.baggage.family?.reduce((s,f)=>s+f.count,0)}人）</div>
            {flightInfo.baggage.family?.map((f, i) => (
              <div key={i} className="flex justify-between items-center mt-1">
                <span className="text-sm text-gray-700">{f.type} ×{f.count}</span>
                <span className="font-bold text-gray-800">{f.checkedPieces}件 {f.checkedKg}kg</span>
              </div>
            ))}
            <div className="border-t border-green-200 mt-2 pt-2 flex justify-between items-center">
              <span className="font-bold text-green-800">託運合計</span>
              <span className="font-black text-lg text-green-800">{flightInfo.baggage.totalCheckedPieces}件 {flightInfo.baggage.totalCheckedKg}kg</span>
            </div>
            <div className="flex justify-between items-center mt-1">
              <span className="text-sm text-gray-600">隨身合計</span>
              <span className="font-bold text-gray-600">{flightInfo.baggage.totalCarryOnKg}kg</span>
            </div>
          </div>
          {flightInfo.baggage.note && (
            <div className="text-xs text-gray-400 italic px-1">{flightInfo.baggage.note}</div>
          )}
        </div>
      </div>
      )}

      <div className="glass-panel p-6 rounded-3xl bg-white border-gray-100 shadow-lg">
        <h3 className="font-bold text-lg mb-4 text-gray-800 flex items-center gap-2">
          <Icons.Hotel size={20} className="text-[#E8D595]" /> 住宿安排
        </h3>
        <div className="space-y-3">
          {hotelInfo.map((h, i) => {
            // 修正網址並補上遺漏的 $ 符號
            const safeLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              h.name + " " + (h.location || "")
            )}`;
            return (
              <div
                key={i}
                className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100 mb-2 last:mb-0"
              >
                <div className="bg-[#A9BFA8] text-white font-bold text-xs h-10 w-10 flex items-center justify-center rounded-lg">
                  {h.day.split("/")[1]}日
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-gray-800 truncate">
                    {h.name}
                  </div>
                  <div className="text-[10px] text-gray-500 truncate">
                    {h.location}
                  </div>
                </div>
                <a
                  href={safeLink}
                  target="_blank"
                  className="p-2 bg-white border border-gray-200 rounded-full text-gray-400 hover:text-[#E4C2C1]"
                >
                  <Icons.Navigation size={14} />
                </a>
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
};
const StatsTab = ({
  dailyStats,
  handleOpenDailyDetail,
  handleOpenEmailClick,
  stats,
  selectedCurrency,
  exchangeRate,
  syncStatus,
  onSyncNow,
  syncEnabled,
}) => {
  const Icons = window.Icons;
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-6 duration-700 pb-20">
      <div className="glass-panel p-6 rounded-3xl bg-white border-gray-100 shadow-lg text-center relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-[#E4C2C1] to-[#E8D595]"></div>
        <div className="text-sm font-bold text-gray-400 mb-1">總花費估算</div>
        <div className="text-4xl font-black text-gray-800 mb-2 tracking-tight">
          {selectedCurrency.symbol}{" "}
          {(stats.totalJpy * exchangeRate).toLocaleString(undefined, {
            maximumFractionDigits: 0,
          })}
        </div>
        <div className="text-xs text-gray-400 font-mono mb-6">
          ( ¥{stats.totalJpy.toLocaleString()} )
        </div>
        <button
          onClick={handleOpenEmailClick}
          className="w-full py-3 bg-[#F9F7F5] border border-gray-200 text-[#A9BFA8] rounded-xl text-sm font-bold flex items-center justify-center gap-2 hover:bg-white hover:shadow-md transition-all"
        >
          <Icons.Mail size={16} /> 發送詳細報表
        </button>
        {window.SHARED_ALBUM_URL && (
          <a
            href={window.SHARED_ALBUM_URL}
            target="_blank"
            rel="noreferrer"
            className="w-full mt-2 py-3 bg-[#F9F7F5] border border-gray-200 text-[#E4C2C1] rounded-xl text-sm font-bold flex items-center justify-center gap-2 hover:bg-white hover:shadow-md transition-all"
          >
            📤 收據共享相簿（全家上傳）
          </a>
        )}
        {syncEnabled && (
          <div className="mt-2">
            <button
              onClick={onSyncNow}
              disabled={syncStatus.state === "syncing"}
              className="w-full py-3 bg-[#F9F7F5] border border-gray-200 text-[#A2C4C9] rounded-xl text-sm font-bold flex items-center justify-center gap-2 hover:bg-white hover:shadow-md transition-all disabled:opacity-50"
            >
              ☁️ {syncStatus.state === "syncing" ? "同步中..." : "同步全家帳（Firebase）"}
            </button>
            <div
              className={`text-[11px] mt-1.5 font-bold ${
                syncStatus.state === "err"
                  ? "text-red-500"
                  : syncStatus.state === "warn"
                  ? "text-amber-500"
                  : "text-gray-400"
              }`}
            >
              {syncStatus.text}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-bold text-gray-400 uppercase ml-1">
          每日明細
        </h3>
        {dailyStats.map((day) => (
          <div
            key={day.dayId}
            onClick={() => handleOpenDailyDetail(day)}
            className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex justify-between items-center hover:translate-y-[-2px] transition-transform cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className={`${day.themeColor} w-1.5 h-8 rounded-full`}></div>
              <div>
                <div className="text-sm font-bold text-gray-800">
                  {day.date}
                </div>
                <div className="text-xs text-gray-500">{day.title}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-mono font-bold text-[#E4C2C1]">
                {selectedCurrency.symbol}{" "}
                {(day.totalTwd * exchangeRate).toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};


// --- 緊急查核：把災情新聞轉成一段可貼進 Claude 外掛的查核提問 ---
const EmergencyCheck = ({ tripData, flightInfo, hotelInfo }) => {
  const [news, setNews] = useState("");
  const [copied, setCopied] = useState(false);

  const days = (tripData || [])
    .map(function (d) {
      var date = String(d.date || "").split(" ")[0];
      var names = (d.spots || []).map(function (sp) { return sp.name; }).join("、");
      return date + "：" + names;
    })
    .join("\n");

  const hotels = (hotelInfo || [])
    .map(function (h) { return h.name + "（" + (h.location || "") + "）"; })
    .join("；");

  const ob = (flightInfo && flightInfo.outbound) || {};
  const ib = (flightInfo && flightInfo.inbound) || {};
  const flights =
    "去程 " + (ob.date || "") + " " + (ob.flight || "") + " " + (ob.from || "") + "→" + (ob.to || "") +
    "；回程 " + (ib.date || "") + " " + (ib.flight || "") + " " + (ib.from || "") + "→" + (ib.to || "");

  const prompt =
    "我要去日本山陰（鳥取）・岡山・兵庫冬季自駕旅遊（1 月，雪季），以下是我的行程與剛發生的災情新聞。請你【實際上網查證】，再逐日告訴我哪幾段受阻、哪幾段沒事。不要只複述我的行程。\n\n" +
    "===== 災情新聞（我貼上的） =====\n" +
    (news.trim() || "（尚未貼上新聞）") + "\n" +
    "===== 新聞結束 =====\n\n" +
    "【我的航班】" + flights + "\n" +
    "【我的住宿】" + hotels + "\n" +
    "【每日行程】\n" + days + "\n\n" +
    "【請查證這五項，每項都要附上你查到的頁面連結與資料時間】\n" +
    "1. 氣象廳（jma.go.jp）對鳥取・岡山・兵庫三縣的警報、注意報（大雪、暴風雪、著雪、なだれ）與降雪預報\n" +
    "2. 上面那兩班飛機的航空公司運航情報頁，該日是否正常運航\n" +
    "3. 中國電力／關西電力停電情報（teideninfo.energia.co.jp、kepco），特別是我住宿所在的市町\n" +
    "4. NEXCO 西日本（ihighway.jp）的高速公路通行止、チェーン規制、冬用タイヤ規制\n" +
    "5. JARTIC（jartic.or.jp）鳥取・岡山・兵庫三縣的一般道路通行止（特別是人形峠 國道179號、國道9號、國道53號）\n\n" +
    "【輸出格式】\n" +
    "先用一段話講整體影響程度；接著逐日列出「日期｜受影響的景點或路段｜原因｜建議」，沒受影響的日期也要寫一行「無影響」；最後給我一句結論：需不需要調整行程。請用繁體中文。";

  const copy = function () {
    var done = function () { setCopied(true); setTimeout(function () { setCopied(false); }, 1800); };
    try {
      navigator.clipboard.writeText(prompt).then(done, function () {
        var ta = document.createElement("textarea");
        ta.value = prompt; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); done(); } catch (e) { alert("複製失敗，請長按下方文字手動複製"); }
        document.body.removeChild(ta);
      });
    } catch (e) {
      alert("複製失敗，請長按下方文字手動複製");
    }
  };

  return (
    <div className="glass-panel p-6 rounded-3xl bg-white border-2 border-red-200 shadow-lg">
      <h3 className="font-bold text-red-600 mb-1 flex items-center gap-2">
        🚨 緊急查核（大雪／地震）
      </h3>
      <p className="text-xs text-gray-500 mb-3 leading-relaxed">
        貼上新聞報導 → 按複製 → 在 Chrome 打開 Claude 外掛貼上，它會實際上網查證並逐日告訴你哪幾段受阻。
      </p>
      <textarea
        value={news}
        onChange={(e) => setNews(e.target.value)}
        rows={5}
        placeholder="在這裡貼上災情的新聞報導全文（大雪、通行止め、停電、停飛、地震等）"
        className="w-full min-w-0 p-3 border-2 border-gray-200 rounded-xl text-sm leading-relaxed focus:border-red-300 outline-none"
      />
      <button
        onClick={copy}
        className={`mt-3 w-full py-3 rounded-xl font-black text-white shadow-md ${copied ? "bg-emerald-500" : "bg-red-500 hover:brightness-105"}`}
      >
        {copied ? "✅ 已複製，去 Claude 外掛貼上" : "📋 複製查核提問"}
      </button>
      {news.trim() && (
        <details className="mt-3">
          <summary className="text-xs text-gray-400 cursor-pointer">預覽會複製的內容</summary>
          <pre className="mt-2 p-3 bg-gray-50 border border-gray-200 rounded-xl text-[11px] text-gray-600 whitespace-pre-wrap break-words">
            {prompt}
          </pre>
        </details>
      )}
    </div>
  );
};

// --- ❄️ 冬季路況防雷（每日路段＋AI 查即時雪況） ---
const WinterRouteGuard = ({ openKeyModal, aiLoading, setAiLoading }) => {
  const Icons = window.Icons;
  const [snowAnalysis, setSnowAnalysis] = useState({});
  const winterRoutes = window.WINTER_ROUTES || [];
  const winterEssentials = window.WINTER_ESSENTIALS || null;
  if (!winterRoutes.length) return null;

  const checkSnowRoute = async (route) => {
    setAiLoading(true);
    setSnowAnalysis((p) => ({ ...p, [route.day]: "分析中..." }));
    try {
      const prompt = `請查詢【2027年${route.date} ${route.route}】的冬季路況與降雪預報：

翻越路段：${route.passes.length ? route.passes.join("、") : "無山區"}
使用道路：${route.roads.join("、")}
氣象廳區域：${(route.jmaAreas || []).map((a) => a.name).join("、") || route.jmaArea}
自駕車：ORIX 租車 WA 級廂型車（2WD、雪胎）

請用 Google Search 查詢並提供：
1. 該區域 ${route.date} 前後 3 日的降雪預報（氣象廳、tenki.jp）
2. 上述高速公路／國道目前是否有冬季封閉、チェーン規制、通行止め（NEXCO 西日本、各縣道路情報）
3. 已知的積雪／凍結危險路段
4. 建議出發時間（避開清晨結冰與傍晚風雪）
5. 若主要路線封閉的替代路線
請用繁體中文回答，標注資訊查詢時間。若查不到即時資料，請根據該區域 1 月歷史氣候給出一般性建議。`;
      const res = await generateGeminiContent(prompt, null, true);
      setSnowAnalysis((p) => ({ ...p, [route.day]: res }));
    } catch (e) {
      setSnowAnalysis((p) => ({ ...p, [route.day]: "分析失敗" }));
      if (e.message.includes("NO_API_KEY") || e.message === "BAD_API_KEY") openKeyModal(true);
      else if (e.message.startsWith("QUOTA_EXHAUSTED")) alert("⏳ Gemini 配額用完，請稍後再試或明天 16:00 重置");
    }
    setAiLoading(false);
  };

  return (
    <div className="space-y-4">
      <h3 className="font-bold text-gray-800 flex items-center gap-2 px-1 text-lg">❄️ 雪況路況防雷</h3>

      {winterEssentials && (
        <div className="glass-panel p-5 rounded-3xl bg-gradient-to-br from-blue-50 to-white border-blue-100 shadow-lg">
          <h4 className="font-bold text-blue-700 mb-3 flex items-center gap-2">🚗 冬季駕駛必備</h4>
          <div className="space-y-2.5 mb-4">
            {["tire", "chain", "fuel", "emergency", "gear"].map(
              (k) =>
                winterEssentials[k] && (
                  <div key={k} className="flex gap-2.5 text-sm">
                    <span className="text-lg flex-shrink-0">{winterEssentials[k].icon}</span>
                    <div>
                      <span className="font-bold text-gray-800">{winterEssentials[k].title}：</span>
                      <span className="text-gray-600">{winterEssentials[k].detail}</span>
                    </div>
                  </div>
                )
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {(winterEssentials.links || []).map((l, i) => (
              <a
                key={i}
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-white border border-blue-200 rounded-full text-xs font-bold text-blue-700 hover:bg-blue-50 transition"
              >
                {l.icon} {l.name}
              </a>
            ))}
          </div>
        </div>
      )}

      {winterRoutes.map((r) => {
        const riskStyle =
          r.risk === "high"
            ? { bg: "bg-red-50", border: "border-red-200", badge: "bg-red-500", label: "高風險", dot: "🔴" }
            : r.risk === "medium"
            ? { bg: "bg-amber-50", border: "border-amber-200", badge: "bg-amber-500", label: "中風險", dot: "🟡" }
            : { bg: "bg-green-50", border: "border-green-200", badge: "bg-green-500", label: "低風險", dot: "🟢" };
        return (
          <div key={r.day} className={`glass-panel p-5 rounded-3xl ${riskStyle.bg} ${riskStyle.border} border-2 shadow-lg`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">{riskStyle.dot}</span>
                <span className="font-black text-gray-800">{r.day}</span>
                <span className="text-sm text-gray-500">{r.date}</span>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold text-white ${riskStyle.badge}`}>
                {riskStyle.label}（歷年）
              </span>
            </div>
            <div className="font-bold text-sm text-gray-800 mb-2">{r.route}</div>
            {r.passes.length > 0 && <div className="text-xs text-gray-600 mb-1.5">⛰️ {r.passes.join(" / ")}</div>}
            <div className="text-xs text-gray-500 mb-2">🛣️ {r.roads.join(" → ")}</div>
            <div className="text-xs text-gray-700 bg-white/70 rounded-xl p-3 mb-3 leading-relaxed">💬 {r.notes}</div>
            {snowAnalysis[r.day] && (
              <div className="mb-3 p-3 bg-white border border-gray-200 rounded-xl text-xs text-gray-600 leading-relaxed">
                {snowAnalysis[r.day] === "分析中..." ? (
                  <Icons.Loader2 size={14} className="animate-spin" />
                ) : (
                  <MarkdownRenderer content={snowAnalysis[r.day]} />
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => checkSnowRoute(r)}
                disabled={aiLoading}
                className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-blue-700 disabled:opacity-50 shadow-md"
              >
                {aiLoading && snowAnalysis[r.day] === "分析中..." ? <Icons.Loader2 size={14} className="animate-spin" /> : "🤖"} AI 查即時雪況
              </button>
              <a
                href="https://ihighway.jp/"
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2.5 bg-white border border-gray-300 rounded-xl font-bold text-xs text-gray-700 flex items-center gap-1.5 hover:bg-gray-50 shadow-sm"
              >
                📍 NEXCO
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// --- GuardTab ---
const GuardTab = ({
  tripData,
  flightInfo,
  hotelInfo,
  openKeyModal,
  aiLoading,
  setAiLoading,
}) => {
  const Icons = window.Icons;
  const [flightAnalysis, setFlightAnalysis] = useState("");


  const checkFlight = async () => {
    setAiLoading(true);
    setFlightAnalysis("分析中...");
    try {
      const prompt = `請查詢以下交通資訊的【最新即時狀態】：
去程：${flightInfo.outbound?.date} ${flightInfo.outbound?.flight} 從${flightInfo.outbound?.from}到${flightInfo.outbound?.to}
回程：${flightInfo.inbound?.date} ${flightInfo.inbound?.flight} 從${flightInfo.inbound?.from}到${flightInfo.inbound?.to}

請提供：
1. 當日天氣預報（冬季重點：降雪、強風、跑道除雪對神戶機場航班的影響）
2. 神戶機場聯絡橋／Port Liner 運行與路況資訊
3. 預估交通時間與建議出發時段
4. 替代路線建議
請用繁體中文回答，標注資訊查詢時間。`;
      const res = await generateGeminiContent(prompt, null, true);
      setFlightAnalysis(res);
    } catch (e) {
      setFlightAnalysis("分析失敗");
      if (e.message.includes("NO_API_KEY") || e.message === "BAD_API_KEY") openKeyModal(true); else if (e.message.startsWith("QUOTA_EXHAUSTED")) alert("⏳ Gemini 配額用完，請稍後再試或明天 16:00 重置");
    }
    setAiLoading(false);
  };




  return (
    <div className="space-y-8 pb-20 animate-in fade-in duration-700">
      <h1 className="text-2xl font-black text-gray-800 flex items-center gap-2">
        <Icons.Shield className="text-[#A9BFA8]" /> 全線雪況與應變
      </h1>
      <EmergencyCheck tripData={tripData} flightInfo={flightInfo} hotelInfo={hotelInfo} />
      <WinterRouteGuard openKeyModal={openKeyModal} aiLoading={aiLoading} setAiLoading={setAiLoading} />
      <div className="glass-panel p-6 rounded-3xl bg-white border-gray-100 shadow-lg">
        <h3 className="font-bold text-[#A9BFA8] mb-4 flex items-center gap-2">
          <Icons.Plane size={20} /> 交通防雷
        </h3>
        <button
          onClick={checkFlight}
          disabled={aiLoading}
          className="w-full bg-[#A9BFA8] text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:brightness-105 shadow-md"
        >
          {aiLoading && flightAnalysis === "分析中..." ? (
            <Icons.Loader2 className="animate-spin" />
          ) : (
            <Icons.Search size={16} />
          )}{" "}
          開始分析
        </button>
        {flightAnalysis && flightAnalysis !== "分析中..." && (
          <div className="mt-4 p-4 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-600 leading-relaxed">
            <MarkdownRenderer content={flightAnalysis} />
          </div>
        )}
      </div>
    </div>
  );
};


// --- CompareTab (現場比價：文具新品／二手家電3C古著) ---
const CMP_MODES = [
  { k: "shin", label: "文具・新品", icon: "🖊️" },
  { k: "used", label: "二手 3C／家電／古著", icon: "📻" },
];

const PriceCompare = ({ mode, aiLoading, setAiLoading, openKeyModal, twdJpyRate }) => {
  const [name, setName] = useState("");
  const [yen, setYen] = useState("");
  const [taxFree, setTaxFree] = useState(false);
  const [bookoffFee, setBookoffFee] = useState(false);
  const [ans, setAns] = useState("");
  const [img, setImg] = useState(null);
  const [imgKind, setImgKind] = useState("tag");
  const [copied, setCopied] = useState(false);
  const [secs, setSecs] = useState(0);
  const fileRef = useRef(null);
  const galleryRef = useRef(null);
  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("compare_saved") || "[]");
    } catch (e) {
      return [];
    }
  });
  const [justSaved, setJustSaved] = useState(false);

  const rate = twdJpyRate && twdJpyRate > 0 ? twdJpyRate : 4.6;
  const yenNum = parseInt(String(yen).replace(/[^\d]/g, ""), 10);
  const effYen = isNaN(yenNum)
    ? null
    // 2026/11 起日本免税改「店內付含税價、出境退税」：輸入含税標價；免税＝÷1.1（BOOKOFF 再收 3% 手續費）
    : Math.round(taxFree ? (yenNum / 1.1) * (bookoffFee ? 1.03 : 1) : yenNum);
  const twd = effYen == null ? null : Math.round(effYen / rate);

  // src: "camera" 直接開相機（手機）／"gallery" 開圖庫或檔案（手機、筆電都可）
  const pickImg = (kind, src) => {
    setImgKind(kind);
    const ref = src === "gallery" ? galleryRef : fileRef;
    if (ref.current) ref.current.click();
  };

  // 手機原圖動輒 3~5MB，base64 後更大，上傳就吃掉大半時間。
  // 縮到長邊 1024px、JPEG 0.75，辨識力幾乎不變但體積剩 5~10%。
  const shrink = (file) =>
    new Promise((resolve) => {
      const r = new FileReader();
      r.onload = (ev) => {
        const im = new Image();
        im.onload = () => {
          try {
            const MAX = 1024;
            const sc = Math.min(1, MAX / Math.max(im.width, im.height));
            const cv = document.createElement("canvas");
            cv.width = Math.round(im.width * sc);
            cv.height = Math.round(im.height * sc);
            cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
            resolve(cv.toDataURL("image/jpeg", 0.75));
          } catch (err) {
            resolve(ev.target.result);
          }
        };
        im.onerror = () => resolve(ev.target.result);
        im.src = ev.target.result;
      };
      r.readAsDataURL(file);
    });

  const readImg = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setImg(await shrink(f));
  };

  const modeBrief = {
    shin:
      "這是日本文具店（LOFT／ハンズ／伊東屋／ドンキ）的【全新】商品。台灣比價基準請用 momo／PChome／蝦皮的【全新品】售價。",
    used:
      "這是日本二手店（BOOKOFF／ハードオフ／駿河屋）的【二手】商品（家電／3C／古著）。台灣比價基準請優先用【二手行情】（蝦皮二手、旋轉拍賣、Y拍），並另外附上台灣全新價當參考；不可只拿台灣新品價來比。古著請以同品牌同年代的台灣二手成交價為準。",
  }[mode];

  const ask = async () => {
    const q = (name || "").trim();
    if (!q && !img) return;
    setAiLoading(true);
    setAns("");
    setSecs(0);
    const t0 = Date.now();
    const tick = setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    try {
      const hasYen = !isNaN(yenNum);
      const prompt = `你是台日購物比價專家，使用者人在日本店裡現場，需要 30 秒內決定買不買。
${modeBrief}

===== 以下是背景資料，只供你參考，絕對不要在回答中複述 =====
${q ? `使用者輸入的商品：${q}` : "使用者沒有輸入商品名稱。"}
${img ? (imgKind === "item"
  ? "使用者附了【商品實物照片】。請先辨識這是什麼商品：品牌、系列、型號、容量／尺寸盡量認出來；認不出來就說認不出來，不要猜一個像的。"
  : "使用者附了【店家價格標照片】。請讀出商品名稱與日圓價格，日文一併翻成中文。") : ""}
${hasYen ? `日本標價：¥${yenNum.toLocaleString()}（含税 税込）` : "使用者沒有提供日本標價，照片上可能也沒有。"}
${taxFree && hasYen ? `此店可免税（2026/11 起店內先付含税、機場退 10% 消費税），退税後實質約 ¥${effYen.toLocaleString()}${bookoffFee ? "（已含 BOOKOFF 3% 手續費）" : ""}。` : ""}
匯率：1 TWD ≈ ${rate} JPY${twd ? `，日本實付約 NT$${twd.toLocaleString()}` : ""}。
===== 背景資料結束 =====

【最重要】請務必實際用 Google 搜尋查證「台灣現在的售價」。就算使用者沒給日本標價，台灣售價也一定要查出來給他 —— 那正是他最需要知道的數字。不要因為缺日本價就跳過。

【輸出規則】每點一行，格式為「編號. 短標題：答案」。不要開場白、不要總結、不要 ** 粗體、不要把括號說明寫進答案、不要只寫標題就換行。答案簡短，每點最多 30 字。

【格式】照抄這 8 個標題，冒號後填答案：
1. 商品名稱：（中文名 ／ 日文名，含型號與容量。這是要拿去台灣購物網搜尋用的，寫成可直接貼進搜尋框的字串）
2. 台灣售價：（NT$ 區間，並註明 momo／PChome／蝦皮 哪一家。${mode === "shin" ? "查全新品" : "以二手行情為主、全新價為輔"}）
3. 資料來源：（至少一個實際網址。真的查不到就寫「查不到，以下為推估」，絕對不要編造）
4. 日本行情：（日圓。使用者沒給標價時，查這件商品在日本一般賣多少）
5. 價差：（在日本買省多少 NT$、省幾 %）
6. 結論：（🟢現場買 ／ 🟡再想想 ／ 🔴台灣買就好，加一句話理由）
7. 門檻：（日本標價低於 ¥____ 才值得帶回去）
8. ${mode !== "shin" ? "現場檢查：（這件二手品最該檢查的一個重點）" : "台灣有貨嗎：（若台灣根本沒進，直接說「台灣買不到，這是加分項」）"}

括號裡是給你的說明，不要寫進答案裡。某一點查不到就寫「查不到」，但不要整段跳過，也不要編造。`;
      const res = await generateGeminiContent(prompt, img, true, {
        noThinking: true,
        maxTokens: 900,
      });
      setAns(res);
    } catch (e) {
      setAns("查詢失敗，請確認 API Key。");
      if (e.message.includes("NO_API_KEY") || e.message === "BAD_API_KEY") openKeyModal(true);
      else if (e.message.startsWith("QUOTA_EXHAUSTED")) alert("⏳ Gemini 配額用完，請稍後再試");
    }
    clearInterval(tick);
    setAiLoading(false);
  };

  // 從 AI 回答裡抓出商品名稱（第 1 點），沒有就退回使用者輸入
  const stripMd = (t) =>
    (t || "").replace(/\*\*/g, "").replace(/^[*\-•]\s*/, "").trim();

  const pickName = () => {
    const typed = (name || "").trim();
    if (!ans) return typed;
    const lines = ans.split("\n").map(stripMd).filter(Boolean);

    let idx = lines.findIndex((l) => /^1[.、)]/.test(l));
    if (idx < 0) idx = lines.findIndex((l) => /商品(正式)?名稱/.test(l));
    if (idx < 0) return typed;

    const clean = (t) =>
      stripMd(t)
        .replace(/^1[.、)]\s*/, "")
        .replace(/^商品(正式)?名稱\s*[：:]?\s*/, "")
        .replace(/^(中文|日文)\s*[：:]\s*/, "")
        .replace(/^[（(][^）)]*[）)]\s*[：:]?\s*/, "")
        .replace(/^此商品為\s*/, "")
        .replace(/[。，,]\s*$/, "")
        .trim();

    // 候選：第 1 點該行，以及它後面兩行（AI 常把標題和答案拆開）
    const cands = [];
    for (let i = idx; i < Math.min(idx + 3, lines.length); i++) {
      if (i > idx && /^[2-8][.、)]/.test(lines[i])) break;
      const c = clean(lines[i]);
      // 只剩標題字樣、或整行都是說明括號的，不算答案
      if (!c) continue;
      if (/^[（(].*[）)]$/.test(c)) continue;
      if (/^(含型號容量|中／日文|中\/日文)$/.test(c)) continue;
      cands.push({ raw: lines[i], txt: c });
    }
    if (!cands.length) return typed;
    // 優先拿標了「中文：」的那行，其次拿最長的（資訊最多）
    const zh = cands.find((c) => /^\s*[*\-•]?\s*中文\s*[：:]/.test(c.raw));
    const best = zh || cands.sort((a, b) => b.txt.length - a.txt.length)[0];
    let t = best.txt;
    // 只取「／」之前的中文段，避免中日文一起貼進搜尋框
    if (t.includes(" / ")) t = t.split(" / ")[0].trim();
    else if (t.includes("／")) t = t.split("／")[0].trim();
    return t || typed;
  };

  const bestName = pickName();

  const copyName = async () => {
    const t = bestName;
    if (!t) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(t);
      } else {
        const ta = document.createElement("textarea");
        ta.value = t;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      alert("複製失敗，請長按文字手動複製：\n" + t);
    }
  };

  // 從 AI 回答裡抓第 N 點的答案（例：2 台灣售價、6 結論、7 門檻）
  const pickPoint = (n) => {
    if (!ans) return "";
    const lines = ans.split("\n").map(stripMd).filter(Boolean);
    const i = lines.findIndex((l) => new RegExp("^" + n + "[.、)]").test(l));
    if (i < 0) return "";
    let t = lines[i].replace(new RegExp("^" + n + "[.、)]\\s*"), "");
    const c = t.indexOf("：") >= 0 ? t.indexOf("：") : t.indexOf(":");
    if (c >= 0) t = t.slice(c + 1);
    t = t.trim();
    // 標題與答案被拆成兩行時，往下抓一行
    if (!t && lines[i + 1] && !/^[1-8][.、)]/.test(lines[i + 1]))
      t = stripMd(lines[i + 1]);
    return t.trim();
  };

  const persistSaved = (list) => {
    setSaved(list);
    try {
      localStorage.setItem("compare_saved", JSON.stringify(list));
    } catch (e) {
      alert("儲存空間已滿，請先刪掉幾筆舊紀錄。");
    }
  };

  const saveItem = () => {
    if (!bestName) return;
    const d = new Date();
    const item = {
      id: String(d.getTime()),
      name: bestName,
      mode,
      yen: isNaN(yenNum) ? null : yenNum,
      effYen: effYen,
      twd: twd,
      tw: pickPoint(2),
      verdict: pickPoint(6),
      threshold: pickPoint(7),
      bought: false,
      date: `${d.getMonth() + 1}/${d.getDate()}`,
    };
    persistSaved([item, ...saved.filter((s) => s.name !== item.name)]);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1800);
  };

  const toggleBought = (id) =>
    persistSaved(
      saved.map((s) => (s.id === id ? { ...s, bought: !s.bought } : s))
    );
  const removeItem = (id) => persistSaved(saved.filter((s) => s.id !== id));

  const copyAllSaved = () => {
    const txt = saved
      .map(
        (s, i) =>
          `${i + 1}. ${s.name}${s.bought ? "（已買）" : ""}\n   日本 ${
            s.yen ? "¥" + s.yen.toLocaleString() : "—"
          }${s.twd ? " ≈ NT$" + s.twd.toLocaleString() : ""}\n   台灣 ${
            s.tw || "—"
          }\n   ${s.verdict || ""}`
      )
      .join("\n\n");
    const done = () => alert("清單已複製，可以貼到 LINE 或備忘錄。");
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(txt).then(done, () => alert(txt));
    else alert(txt);
  };

  const modeIcon = { shin: "🖊️", used: "📻" };

  const q = encodeURIComponent(bestName);
  const links = [
    { t: "momo", u: `https://www.momoshop.com.tw/search/searchShop.jsp?keyword=${q}`, c: "bg-pink-50 border-pink-200 text-pink-700" },
    { t: "PChome", u: `https://24h.pchome.com.tw/search/?q=${q}`, c: "bg-sky-50 border-sky-200 text-sky-700" },
    { t: "蝦皮", u: `https://shopee.tw/search?keyword=${q}`, c: "bg-orange-50 border-orange-200 text-orange-700" },
    { t: "Google購物", u: `https://www.google.com/search?tbm=shop&q=${q}`, c: "bg-gray-50 border-gray-200 text-gray-700" }
  ];

  return (
    <div className="space-y-4">
      <div className="glass-panel p-5 rounded-3xl bg-white border-gray-100 shadow-lg space-y-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={mode === "shin" ? "商品名，例：Pentel Ain 替芯 0.5" : mode === "used" ? "商品名／型號，例：SONY WH-1000XM4" : "品牌型號，例：JUKI HZL-F600"}
          className="w-full px-4 py-3 rounded-2xl border-2 border-gray-200 text-base font-bold text-gray-800 focus:border-indigo-400 outline-none"
        />
        <input
          value={yen}
          onChange={(e) => setYen(e.target.value)}
          inputMode="numeric"
          placeholder="日本標價（¥，含税 税込）"
          className="w-full min-w-0 px-4 py-3 rounded-2xl border-2 border-gray-200 text-base font-bold text-gray-800 focus:border-indigo-400 outline-none"
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => pickImg("item", "camera")}
            className="min-w-0 px-3 py-3 rounded-2xl border-2 border-indigo-200 bg-indigo-50 text-indigo-700 font-black text-sm"
          >
            📷 拍實物
          </button>
          <button
            onClick={() => pickImg("tag", "camera")}
            className="min-w-0 px-3 py-3 rounded-2xl border-2 border-indigo-200 bg-indigo-50 text-indigo-700 font-black text-sm"
          >
            🏷️ 拍價格標
          </button>
          <button
            onClick={() => pickImg("item", "gallery")}
            className="min-w-0 px-3 py-2.5 rounded-2xl border-2 border-gray-200 bg-white text-gray-600 font-black text-[13px]"
          >
            🖼️ 選實物圖
          </button>
          <button
            onClick={() => pickImg("tag", "gallery")}
            className="min-w-0 px-3 py-2.5 rounded-2xl border-2 border-gray-200 bg-white text-gray-600 font-black text-[13px]"
          >
            🖼️ 選價格標圖
          </button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={readImg} className="hidden" />
          <input ref={galleryRef} type="file" accept="image/*" onChange={readImg} className="hidden" />
        </div>

        {img && (
          <div className="flex items-center gap-2">
            <img src={img} alt="價格標" className="w-16 h-16 object-cover rounded-xl border-2 border-gray-200" />
            <span className="text-xs text-gray-500 font-bold">
              {imgKind === "item" ? "已附商品實物照，AI 會先認出這是什麼" : "已附價格標照，AI 會讀出品名與日圓價"}
            </span>
            <button onClick={() => setImg(null)} className="ml-auto text-xs font-black text-rose-500">移除</button>
          </div>
        )}

        <div className="text-[11px] text-gray-400 font-bold leading-relaxed">
          品名／價格可以只填一個，或完全不填直接拍照讓 AI 認。上排開相機（手機現場用），下排從圖庫／檔案選圖（筆電也能用）。
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTaxFree(!taxFree)}
            className={`px-3 py-2 rounded-full border-2 text-xs font-black ${taxFree ? "bg-emerald-50 border-emerald-300 text-emerald-700" : "bg-gray-50 border-gray-200 text-gray-500"}`}
          >
            {taxFree ? "✅" : "⬜"} 這家可免税（含税滿 ¥5,500，機場退税）
          </button>
          {taxFree && (
            <button
              onClick={() => setBookoffFee(!bookoffFee)}
              className={`px-3 py-2 rounded-full border-2 text-xs font-black ${bookoffFee ? "bg-amber-50 border-amber-300 text-amber-700" : "bg-gray-50 border-gray-200 text-gray-500"}`}
            >
              {bookoffFee ? "✅" : "⬜"} BOOKOFF 扣 3% 手續費
            </button>
          )}
        </div>

        {twd != null && (
          <div className="p-3 rounded-2xl bg-indigo-50 border-2 border-indigo-100 text-sm font-black text-indigo-800">
            {taxFree ? "退税後實質約" : "實付約"} ¥{effYen.toLocaleString()} ≈ NT${twd.toLocaleString()}
            <span className="text-[11px] font-bold text-indigo-400 ml-2">（1 TWD ≈ {rate} JPY）</span>
          </div>
        )}

        <button
          onClick={ask}
          disabled={aiLoading}
          className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-black text-sm disabled:opacity-40"
        >
          {aiLoading ? `查詢中… ${secs}s` : "🔍 查台灣售價並給建議"}
        </button>
      </div>

      {ans && (
        <div className="glass-panel p-5 rounded-3xl bg-white border-gray-100 shadow-lg space-y-3">
          {bestName && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-indigo-50 border-2 border-indigo-100">
              <div className="flex-1 min-w-0 text-sm font-black text-indigo-900 break-words">{bestName}</div>
              <button
                onClick={copyName}
                className={`shrink-0 px-3 py-2 rounded-xl border-2 text-xs font-black ${
                  copied ? "bg-emerald-500 border-emerald-500 text-white" : "bg-white border-indigo-200 text-indigo-700"
                }`}
              >
                {copied ? "✓ 已複製" : "📋 複製"}
              </button>
            </div>
          )}
          <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed break-words">
            {ans
              .replace(/\*\*/g, "")
              .replace(/\[([^\]]+)\]\((https?:\/\/[^)]*vertexaisearch[^)]*)\)/g, "$1")
              .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 → $2")}
          </div>
          {bestName && (
            <button
              onClick={saveItem}
              className={`w-full py-3 rounded-2xl border-2 font-black text-sm ${
                justSaved
                  ? "bg-emerald-500 border-emerald-500 text-white"
                  : "bg-white border-indigo-300 text-indigo-700"
              }`}
            >
              {justSaved ? "✓ 已存入待買清單" : "💾 存進待買清單（回台灣繼續買）"}
            </button>
          )}
        </div>
      )}

      {bestName && (
        <div>
          <div className="text-xs font-black text-gray-500 mb-2">👀 自己再確認一下（已帶入關鍵字，會開新分頁）</div>
          <div className="flex flex-wrap gap-2">
            {links.map((l) => (
              <a key={l.t} href={l.u} target="_blank" rel="noreferrer"
                className={`px-3 py-2 rounded-full border-2 text-xs font-black ${l.c}`}>
                {l.t}
              </a>
            ))}
          </div>
        </div>
      )}

      {saved.length > 0 && (
        <div className="glass-panel p-5 rounded-3xl bg-white border-gray-100 shadow-lg space-y-3">
          <div className="flex items-center gap-2">
            <div className="text-sm font-black text-gray-800">
              🛒 待買清單
              <span className="ml-2 text-[11px] font-bold text-gray-400">
                {saved.filter((s) => !s.bought).length} 待買 / {saved.length} 筆
              </span>
            </div>
            <button
              onClick={copyAllSaved}
              className="ml-auto shrink-0 px-3 py-1.5 rounded-xl border-2 border-gray-200 bg-white text-gray-600 text-[11px] font-black"
            >
              📋 複製整份
            </button>
          </div>

          <div className="space-y-2">
            {saved.map((s) => {
              const sq = encodeURIComponent(s.name);
              return (
                <div
                  key={s.id}
                  className={`p-3 rounded-2xl border-2 ${
                    s.bought ? "bg-gray-50 border-gray-150 opacity-60" : "bg-white border-gray-200"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <button
                      onClick={() => toggleBought(s.id)}
                      className="shrink-0 text-lg leading-none pt-0.5"
                    >
                      {s.bought ? "✅" : "⬜"}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div
                        className={`text-sm font-black text-gray-800 break-words ${
                          s.bought ? "line-through" : ""
                        }`}
                      >
                        <span className="mr-1">{modeIcon[s.mode] || "🛍️"}</span>
                        {s.name}
                      </div>
                      <div className="text-[11px] font-bold text-gray-500 mt-0.5">
                        日本 {s.yen ? "¥" + s.yen.toLocaleString() : "—"}
                        {s.twd ? ` ≈ NT$${s.twd.toLocaleString()}` : ""}
                        <span className="text-gray-300 mx-1">·</span>
                        {s.date}
                      </div>
                      {s.tw && (
                        <div className="text-[11px] font-bold text-gray-500 break-words">
                          台灣 {s.tw}
                        </div>
                      )}
                      {s.verdict && (
                        <div className="text-[11px] font-black text-indigo-600 break-words mt-0.5">
                          {s.verdict}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        <a
                          href={`https://www.momoshop.com.tw/search/searchShop.jsp?keyword=${sq}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-full border-2 border-pink-200 bg-pink-50 text-pink-700 text-[10px] font-black"
                        >
                          momo
                        </a>
                        <a
                          href={`https://shopee.tw/search?keyword=${sq}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-full border-2 border-orange-200 bg-orange-50 text-orange-700 text-[10px] font-black"
                        >
                          蝦皮
                        </a>
                        <a
                          href={`https://www.google.com/search?tbm=shop&q=${sq}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-full border-2 border-gray-200 bg-gray-50 text-gray-600 text-[10px] font-black"
                        >
                          Google購物
                        </a>
                      </div>
                    </div>
                    <button
                      onClick={() => removeItem(s.id)}
                      className="shrink-0 text-[11px] font-black text-rose-400 pt-0.5"
                    >
                      刪除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="text-[10px] text-gray-400 font-bold">
            清單存在這支手機／這台電腦的瀏覽器裡，換裝置不會同步。要帶走請按「複製整份」貼到 LINE。
          </div>
        </div>
      )}

      <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-200 text-[11px] text-amber-800 leading-relaxed font-bold">
        ⚠️ AI 給的台灣價是「查證後的估算」，不是即時報價。金額大的東西，請按下面的連結自己看一眼再決定。
        {mode === "used" && " 二手品請用台灣二手行情比，不要拿新品價騙自己。"}
      </div>
    </div>
  );
};

const CompareTab = ({ aiLoading, setAiLoading, openKeyModal, twdJpyRate }) => {
  const [mode, setMode] = useState("shin");
  return (
    <div className="space-y-5 animate-in fade-in duration-700 pb-24">
      <h1 className="text-2xl font-black text-gray-800 flex items-center gap-2">
        <span className="text-2xl">💱</span> 現場比價
      </h1>
      <p className="text-sm text-gray-400 -mt-3 leading-relaxed">
        站在架子前輸入品名與日圓標價（或直接拍價格標），馬上算出台灣價差與買不買。
      </p>

      <div className="flex gap-2">
        {CMP_MODES.map((m) => (
          <button
            key={m.k}
            onClick={() => setMode(m.k)}
            className={`flex-1 py-2.5 rounded-2xl border-2 text-xs font-black leading-tight ${
              mode === m.k ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-200 text-gray-500"
            }`}
          >
            <div className="text-base">{m.icon}</div>
            {m.label}
          </button>
        ))}
      </div>

      <PriceCompare
        mode={mode}
        aiLoading={aiLoading}
        setAiLoading={setAiLoading}
        openKeyModal={openKeyModal}
        twdJpyRate={twdJpyRate}
      />
    </div>
  );
};



// ------------------------------------------
// 清掉 AI 估價估錯的門票（商店被估成飯店價、館所被估成天價）
// 每支手機第一次載入新版時會自動跑一次，並先備份
// ------------------------------------------
(function cleanBogusTickets() {
  var FLAG = "ticket_sanity_v1";
  try {
    if (localStorage.getItem(FLAG)) return;
    var raw = localStorage.getItem("ticket_overrides");
    if (!raw) {
      localStorage.setItem(FLAG, "1");
      return;
    }
    var obj;
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      localStorage.setItem(FLAG, "1");
      return;
    }
    if (!obj || typeof obj !== "object") {
      localStorage.setItem(FLAG, "1");
      return;
    }

    var bySid = {};
    (window.RAW_KML_DATA || []).forEach(function (d) {
      (d.spots || []).forEach(function (sp) {
        if (sp && sp.sid) bySid[sp.sid] = sp;
      });
    });

    var out = {},
      removed = [],
      fixed = [];
    Object.keys(obj).forEach(function (k) {
      var v = obj[k] || {};
      var sp = bySid[k];
      var a = Number(v.adult) || 0;
      if (v.currency && !v.est) {
        out[k] = v; // 手動輸入的價格一律保留
        return;
      }
      if (sp && isFreeSpot(sp.name)) {
        removed.push(sp.name + " ¥" + a); // 商店/停車場/餐廳不該有門票
        return;
      }
      var base = sp && sp.ticket ? Number(sp.ticket.adult) || 0 : 0;
      if (base > 0 && a > base * 1.5) {
        // config 是查證過的公告票價，AI 估得離譜就拉回公告價
        fixed.push(sp.name + " ¥" + a + "→¥" + base);
        out[k] = {
          adult: base,
          child: Number(sp.ticket.child) || 0,
          currency: "JPY",
        };
        return;
      }
      var isHtl = sp ? isHotel(sp.name) : false;
      if (a > (isHtl ? 60000 : 6000)) {
        removed.push((sp ? sp.name : k) + " ¥" + a);
        return;
      }
      out[k] = v;
    });

    if (removed.length || fixed.length) {
      try {
        localStorage.setItem("ticket_overrides_bogus_backup", raw);
      } catch (e) {}
      localStorage.setItem("ticket_overrides", JSON.stringify(out));
      console.log("[ticket-sanity] 移除:", removed, " 修正:", fixed);
    }
    localStorage.setItem(FLAG, "1");
  } catch (e) {
    console.warn("[ticket-sanity] 清理失敗，維持原資料", e);
  }
})();

// ==========================================
// 4. 主應用程式 (App) - 整合所有邏輯
// ==========================================

// ============================================================================
// 🚇 METRO HOME（捷運路線圖首頁：環狀路線 → 當日直線 → 站點提醒）
//    針對 Pixel 9a（Chrome Android，CSS 視窗約 412×915、DPR 2.625、手勢返回）調校
// ============================================================================
const METRO = {
  bg: "#F7F4EE",
  ink: "#1F1D1A",
  sub: "#5E584E",
  line: "#E6E0D5",
  here: "#E2342F",
  past: "#CFC9BE",
  colors: ["#1767B3", "#D61F35", "#13804A", "#E89B00", "#7B52AE", "#A86B25"],
  tints: ["#B9D2EA", "#F2B7BF", "#A9D6BB", "#F6D899", "#CDBCE2", "#E2CBAE"],
  onColor: ["#FFFFFF", "#FFFFFF", "#FFFFFF", "#1F1D1A", "#FFFFFF", "#FFFFFF"],
  tripStart: [2027, 0, 25], // 1/25（月份 0 起算）
  returnFlight: "19:00",
};
const MONO = "'Roboto Mono', 'JetBrains Mono', ui-monospace, monospace";
const SUPERMARKET_RE = /AEON|永旺|イオン|MaxValu|マックスバリュ|The Big|ザ・ビッグ|LAMU|ラ・ムー|Ajiso|新鮮館|youme|ゆめタウン|umie|スーパー|超市|業務/i;
const MINOR_RE = /^步行到|^接泊到|停車場|駐車場|[Pp]arking/;
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const metroShort = (name) => {
  let n = (name || "").replace(/^步行到\s*|^接泊到\s*/, "").replace(/#/g, "");
  n = n.replace(/\s*[\(（｜|].*$/, "").trim();
  return n.length > 12 ? n.slice(0, 11) + "…" : n;
};
const haptic = (ms = 12) => {
  try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {}
};
// 📸 一鍵把比價指令複製到剪貼簿，再喚醒手機的 Gemini App（Pixel 9a 也可長按電源鍵叫出 Gemini）
const GEMINI_PRICE_PROMPT_DEFAULT = `你是我的日本旅遊尋寶與比價助手。請分析我接下來上傳的商品或標價照片：
1.【匯率換算】抓出日幣價格（分清稅拔／稅込），以 1 日圓 ≈ 0.215 台幣換算，並提示同店消費是否已達含稅 5,500 日圓（未稅 5,000）可於機場退稅（2026/11 起店內先付含稅價）。
2.【行情比價】辨識商品型號／番號，比對台灣網拍或二手行情，直接告訴我「值得買」「普通」或「台灣買就好」。
3.【防雷提醒】若是二手玩具、樂高、動漫周邊或電子產品，用一句話提醒常見缺件、盜版特徵或通病。
請用極簡條列回答，讓我在店內 3 秒看完做決定。`;
const launchGemini = async (prompt) => {
  haptic(20);
  let copied = false;
  try { await navigator.clipboard.writeText(prompt); copied = true; } catch (e) {}
  const isAndroid = /Android/i.test(navigator.userAgent);
  if (isAndroid) {
    // 有裝 Gemini App 就開 App，沒有就退回網頁版
    window.location.href = "intent://gemini.google.com/app#Intent;scheme=https;package=com.google.android.apps.bard;S.browser_fallback_url=https%3A%2F%2Fgemini.google.com%2Fapp;end";
  } else {
    window.open("https://gemini.google.com/app", "_blank");
  }
  return copied;
};
// 不帶 origin，Google 地圖用當下 GPS 當起點；dir_action=navigate 直接進導航模式（不停在路線預覽）
const mapsDir = (lat, lon, via) =>
  "https://www.google.com/maps/dir/?api=1&destination=" + lat + "," + lon +
  (via ? "&waypoints=" + via.lat + "," + via.lon : "") + "&travelmode=driving&dir_action=navigate";
// 方位角（不靠手機羅盤，純幾何）：出發前先知道下一站在哪個方向
const bearingTo = (a, b) => {
  const toR = (d) => (d * Math.PI) / 180;
  const dL = toR(b.lon - a.lon), la1 = toR(a.lat), la2 = toR(b.lat);
  const y = Math.sin(dL) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dL);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};
const bearingName = (deg) => ["北", "東北", "東", "東南", "南", "西南", "西", "西北"][Math.round(deg / 45) % 8];
// 出口左轉區：目的地 −10° 起、順時針到 +190°（半圈加兩端各 10° 模糊帶）；跨過 360 時中間印「360」提示是順時針繞過去。
// 指南針模式：腕錶指南針從上方刻度讀（S 的刻度是 0），讀數＝車頭方位＋180，原地右轉讀數增加。
// 所以目標讀數＝方位＋180，左轉區也整圈平移 180（側窗或車用羅盤是直讀，才不用加 180）。
const leftTurnText = (bearing) => {
  const b = Math.round(bearing);
  const a = (b - 10 + 360) % 360, z = (b + 190) % 360;
  return a > z ? `${a}→360→${z}` : `${a}→${z}`;
};
const compassLine = (bearing) => { const t = (Math.round(bearing) + 180) % 360; return `指南針轉到 ${t} 正對・讀數 ${leftTurnText(t)} 請左轉，其餘右轉`; };
const isDepartureTrap = (name) => isHotel(name) || /停車場|駐車場|[Pp]arking|租車|取車|機場/.test(name);
const mapsSearchNear = (q, lat, lon) =>
  "https://www.google.com/maps/search/" + encodeURIComponent(q) + "/@" + lat + "," + lon + ",14z";

// ---- 環狀路線幾何（逆時針圓角矩形，起點在右下＝神戶） ----
const RING = { W: 380, H: 470, x0: 46, x1: 334, y0: 50, y1: 424, r: 42 };
const ringGeom = (() => {
  const { x0, x1, y0, y1, r } = RING;
  const V = y1 - y0 - 2 * r, Hh = x1 - x0 - 2 * r, A = (Math.PI * r) / 2;
  const segs = [
    { t: "L", len: V, p: [x1, y1 - r], d: [0, -1] },
    { t: "A", len: A, c: [x1 - r, y0 + r], a0: 0, a1: -Math.PI / 2 },
    { t: "L", len: Hh, p: [x1 - r, y0], d: [-1, 0] },
    { t: "A", len: A, c: [x0 + r, y0 + r], a0: -Math.PI / 2, a1: -Math.PI },
    { t: "L", len: V, p: [x0, y0 + r], d: [0, 1] },
    { t: "A", len: A, c: [x0 + r, y1 - r], a0: Math.PI, a1: Math.PI / 2 },
    { t: "L", len: Hh, p: [x0 + r, y1], d: [1, 0] },
    { t: "A", len: A, c: [x1 - r, y1 - r], a0: Math.PI / 2, a1: 0 },
  ];
  const P = segs.reduce((s, g) => s + g.len, 0);
  const at = (s) => {
    s = ((s % P) + P) % P;
    for (const g of segs) {
      if (s <= g.len) {
        if (g.t === "L") {
          const x = g.p[0] + g.d[0] * s, y = g.p[1] + g.d[1] * s;
          return { x, y, tx: g.d[0], ty: g.d[1], nx: g.d[1], ny: -g.d[0] };
        }
        const th = g.a0 + (g.a1 - g.a0) * (s / g.len);
        const x = g.c[0] + r * Math.cos(th), y = g.c[1] + r * Math.sin(th);
        const tx = Math.sin(th), ty = -Math.cos(th); // 逆時針切線
        return { x, y, tx, ty, nx: ty, ny: -tx };
      }
      s -= g.len;
    }
    return at(0);
  };
  const d =
    `M ${x1} ${y1 - r} L ${x1} ${y0 + r} A ${r} ${r} 0 0 0 ${x1 - r} ${y0} L ${x0 + r} ${y0} ` +
    `A ${r} ${r} 0 0 0 ${x0} ${y0 + r} L ${x0} ${y1 - r} A ${r} ${r} 0 0 0 ${x0 + r} ${y1} ` +
    `L ${x1 - r} ${y1} A ${r} ${r} 0 0 0 ${x1} ${y1 - r}`;
  return { P, at, d };
})();

// ---- 現在時間（可模擬）與旅程狀態 ----
const useMetroClock = (sim) => {
  const [tick, setTick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 30000);
    const vis = () => document.visibilityState === "visible" && setTick(Date.now());
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, []);
  return useMemo(() => {
    const [Y, M, D] = METRO.tripStart;
    if (sim) {
      const d = new Date(Y, M, D + sim.dayIdx, 0, 0);
      d.setMinutes(sim.min);
      return d;
    }
    return new Date(tick);
  }, [tick, sim]);
};

// 時刻跨午夜時不歸零（避免 00:09 被當成清晨）
const metroTimeline = (spots) => {
  let prev = -1, add = 0;
  return spots.map((s) => {
    let a = timeToMinutes(s.time) + add;
    if (a < prev) { add += 1440; a += 1440; }
    prev = a;
    let dep = s.actualDepTime ? timeToMinutes(s.actualDepTime) + add : a + parseStayDuration(s.stay);
    if (dep < a) dep += 1440;
    return { a, dep };
  });
};
// 依實際進度順延今天剩下的行程：
//  ・GPS 到站時記下的「實際到達」比預計晚／早 → 後面全部跟著移
//  ・已到站、超過預計出發時間還沒按出發 → 以「現在」當出發，後面順延（每分鐘更新）
//  ・按「出發往下一站」的實際時間，本來就會在 tripData 裡往後串
//  ・只有「時間推估」的位置不順延（避免推估又推估）
const applyLiveTiming = (tripData, st, nowMin, arrivals) => {
  if (st.phase !== "trip" || st.source === "time" || st.source === "hotel") return { data: tripData, delay: 0 };
  const di = st.dayIdx, c = st.spotIdx;
  const spots = tripData[di].spots;
  const tl = metroTimeline(spots);
  const cur = spots[c];
  let delta = 0;
  const arr = arrivals[cur.id];
  if (arr) delta = timeToMinutes(arr) - tl[c].a;
  if (!cur.isDeparted) {
    const plannedDep = tl[c].dep + delta;
    if (nowMin > plannedDep) delta += nowMin - plannedDep;
  }
  if (Math.abs(delta) < 1) return { data: tripData, delay: 0 };
  const newSpots = spots.map((s, i) => {
    if (i < c) return s;
    const a = i === c ? (arr ? timeToMinutes(arr) : tl[i].a) : tl[i].a + delta;
    return { ...s, time: minutesToTimeStr(a), plannedTime: s.time, shifted: i > c };
  });
  const data = tripData.slice();
  data[di] = { ...tripData[di], spots: newSpots };
  return { data, delay: Math.round(delta) };
};

const computeMetroState = (tripData, now, gps, shoppingList) => {
  const [Y, M, D] = METRO.tripStart;
  const start = new Date(Y, M, D);
  const nDays = tripData.length;
  const dayIdxRaw = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 86400000);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const flat = [];
  tripData.forEach((d, di) => d.spots.forEach((s, si) => flat.push({ di, si, s })));
  const globalIndex = (di, si) => flat.findIndex((f) => f.di === di && f.si === si);

  if (dayIdxRaw < 0) {
    const days = Math.ceil((start - now) / 86400000);
    return { phase: "pre", days, dayIdx: 0, spotIdx: 0, source: "time", moving: false, flat, globalIndex, nowMin };
  }
  const lastDay = nDays - 1;
  if (dayIdxRaw > lastDay || (dayIdxRaw === lastDay && nowMin >= timeToMinutes(METRO.returnFlight))) {
    return { phase: "done", dayIdx: lastDay, spotIdx: tripData[lastDay].spots.length - 1, source: "time", moving: false, flat, globalIndex, nowMin };
  }
  const di = dayIdxRaw;
  const spots = tripData[di].spots;
  // 1) 手動：最後一個「已出發」的下一站
  let manual = -1;
  spots.forEach((s, i) => { if (s.isDeparted) manual = i; });
  // 2) GPS：300 m 內
  let gpsIdx = -1;
  if (gps && gps.acc < 1000) {
    let best = 0.3;
    spots.forEach((s, i) => {
      const km = parseFloat(getDistanceFromLatLonInKm(gps.lat, gps.lon, s.lat, s.lon));
      if (km <= best) { best = km; gpsIdx = i; }
    });
  }
  // 3) 時刻推估
  let timeIdx = 0, moving = false, beforeStart = false;
  const tl = metroTimeline(spots);
  if (nowMin < tl[0].a) beforeStart = true;
  else {
    for (let i = 0; i < spots.length; i++) {
      const a = tl[i].a;
      const dep = tl[i].dep;
      const nextA = i < spots.length - 1 ? tl[i + 1].a : Infinity;
      if (nowMin >= a) timeIdx = i;
      if (nowMin >= dep && nowMin < nextA && i < spots.length - 1) moving = true;
      else if (nowMin >= a && nowMin < dep) moving = false;
    }
  }
  let spotIdx, source;
  if (manual >= 0 && manual < spots.length - 1) {
    spotIdx = manual + 1; source = "manual"; moving = false;
    if (gpsIdx > spotIdx) { spotIdx = gpsIdx; source = "gps"; }
  } else if (manual === spots.length - 1) {
    spotIdx = manual; source = "manual"; moving = false;
  } else if (gpsIdx >= 0) {
    spotIdx = gpsIdx; source = "gps"; moving = false;
  } else {
    spotIdx = timeIdx; source = beforeStart ? "hotel" : "time";
  }
  return { phase: "trip", dayIdx: di, spotIdx, source, moving, beforeStart, flat, globalIndex, nowMin };
};

// 午餐補給：當天第一段落在 12:00–16:00 的移動
const findLunchLeg = (spots) => {
  const tl = metroTimeline(spots);
  for (let i = 0; i < spots.length - 1; i++) {
    const dep = tl[i].dep;
    const arr = tl[i + 1].a;
    if (arr >= 12 * 60 && dep <= 16 * 60 && !MINOR_RE.test(spots[i + 1].name)) return i;
  }
  return -1;
};
const nearestBackup = (a, b) => {
  const list = window.BACKUP_RESTAURANTS || [];
  const mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
  let best = null;
  list.forEach((r) => {
    const km = parseFloat(getDistanceFromLatLonInKm(mid.lat, mid.lon, r.lat, r.lon));
    if (km < 25 && (!best || km < best.km)) best = { ...r, km };
  });
  return { best, mid };
};
const hotelIndex = (spots) => {
  let h = -1;
  spots.forEach((s, i) => { if (isHotel(s.name) || /萬翠樓|旅館|ホテル/.test(s.name)) h = i; });
  return h;
};
const dinnerStops = (spots, from) => {
  const h = hotelIndex(spots);
  if (h < 0) return { h, list: [] };
  const list = [];
  // 飯店前順路的超市，以及 check-in 之後步行可到的超市（Day 1／Day 5 飯店不在最後一站）都算晚餐採買
  for (let i = Math.max(0, from); i < spots.length; i++) if (i !== h && SUPERMARKET_RE.test(spots[i].name)) list.push(i);
  return { h, list };
};

// ---- 小元件 ----
const MetroBadge = ({ i, size = 30, ring }) => (
  <span
    style={{
      width: size, height: size, borderRadius: size / 2, background: METRO.colors[i], color: METRO.onColor[i],
      fontFamily: MONO, fontSize: size * 0.38, fontWeight: 700, display: "inline-flex", alignItems: "center",
      justifyContent: "center", flexShrink: 0, boxShadow: ring ? `0 0 0 3px ${METRO.tints[i]}` : "none",
    }}
  >
    {String(i + 1).padStart(2, "0")}
  </span>
);
const Chevron = ({ color = "currentColor", size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
    <path d="M4 2 L9 6 L4 10" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const SectionCard = ({ color, title, right, children }) => (
  <div style={{ background: "#fff", border: `1px solid ${METRO.line}`, borderRadius: 18, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ width: 8, height: 22, borderRadius: 4, background: color }} />
      <div style={{ fontSize: 15, fontWeight: 900 }}>{title}</div>
      {right && <div style={{ marginLeft: "auto", fontSize: 11, color: METRO.sub }}>{right}</div>}
    </div>
    {children}
  </div>
);
const PillBtn = ({ href, onClick, dark, children, style }) => {
  const s = {
    flex: 1, minHeight: 48, borderRadius: 12, fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center",
    justifyContent: "center", gap: 6, padding: "0 10px", textAlign: "center", textDecoration: "none",
    background: dark ? METRO.ink : "#fff", color: dark ? "#fff" : METRO.ink, border: `2px solid ${METRO.ink}`, ...style,
  };
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" style={s} onClick={() => haptic()}>{children}</a>
  ) : (
    <button onClick={() => { haptic(); onClick && onClick(); }} style={{ ...s, fontFamily: "inherit" }}>{children}</button>
  );
};

// ============================================================================
// 主元件
// ============================================================================
const MetroTab = ({
  tripData, view, go, back, shoppingList, toggleBought, handleDepartureToggle, simDeps, setSimDeps,
  openExpenseModal, openChainFinder, scanSpotNearby, openSettings, openDetail, winterRoutes, simRequest, launchGemini: launchGeminiPrice, edit, openKeyModal, intelAllRequest, twdJpyRate, setTwdJpyRate, radarRequest, addCustomSpot, removeCustomSpot, addShoppingItem, organize, runIntelAll,
}) => {
  const [radarOpen, setRadarOpen] = useState(false);
  const [radarDay, setRadarDay] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => { if (radarRequest) { setRadarDay(null); setRadarOpen(true); } }, [radarRequest]);
  const openRadar = (dayIdx) => { setRadarDay(dayIdx); setRadarOpen(true); };
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => { window.__metroToast = (t) => showToast(t); return () => { if (window.__metroToast) window.__metroToast = null; }; });
  const showToast = (text, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ text, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 3000);
  };
  const [sim, setSim] = useState(() => {
    try { return JSON.parse(localStorage.getItem("metro_sim") || "null"); } catch (e) { return null; }
  });
  const [simOpen, setSimOpen] = useState(false);
  useEffect(() => { if (simRequest) setSimOpen(true); }, [simRequest]);
  const [gps, setGps] = useState(null);
  const [gpsOn, setGpsOn] = useState(() => localStorage.getItem("metro_gps") === "1");
  const now = useMetroClock(sim);
  const st = useMemo(() => computeMetroState(tripData, now, sim ? null : gps, shoppingList), [tripData, now, gps, sim, shoppingList]);
  // GPS 第一次靠站 → 記錄實際到達時間（試玩模式不記）
  const [arrivals, setArrivals] = useState(() => {
    try { return JSON.parse(localStorage.getItem("metro_arrivals") || "{}"); } catch (e) { return {}; }
  });
  const curSpot = st.phase === "trip" ? tripData[st.dayIdx].spots[st.spotIdx] : null;
  useEffect(() => {
    if (sim || st.source !== "gps" || !curSpot || arrivals[curSpot.id]) return;
    const next = { ...arrivals, [curSpot.id]: hhmm(new Date()) };
    setArrivals(next);
    try { localStorage.setItem("metro_arrivals", JSON.stringify(next)); } catch (e) {}
  }, [st.source, curSpot && curSpot.id, sim]);
  // 試玩開始／結束時，切換記憶體中的出發紀錄
  useEffect(() => { setSimDeps(sim ? (simDeps || {}) : null); }, [!!sim]);
  const toggleDep = (id) => {
    if (sim) setSimDeps((p) => { const n = { ...(p || {}) }; if (n[id]) delete n[id]; else n[id] = hhmm(now); return n; });
    else handleDepartureToggle(id);
  };
  // 出發／取消出發：只有旅途「當天」可按；取消要確認；出發後 6 秒內可復原
  const depart = (dayIdx, s) => {
    if (sim ? dayIdx !== sim.dayIdx : st.phase !== "trip" || dayIdx !== st.dayIdx) {
      haptic(30);
      showToast(sim ? "試玩只能操作試玩的那一天" : st.phase === "pre" ? "旅途當天（1/25 起）才會記錄出發" : "只能記錄「今天」的出發");
      return false;
    }
    if (s.actualDepTime) {
      if (!window.confirm(`取消 ${s.actualDepTime} 的出發紀錄？\n後面各站時間會改回預估。`)) return false;
      toggleDep(s.id);
      showToast("已取消出發紀錄");
      return false;
    }
    toggleDep(s.id);
    showToast(`已記錄 ${hhmm(now)} 從「${metroShort(s.name)}」出發`, () => toggleDep(s.id));
    return true;
  };
  const live = useMemo(() => applyLiveTiming(tripData, st, st.nowMin, sim ? {} : arrivals), [tripData, st, arrivals, sim]);
  const liveData = live.data;

  useEffect(() => {
    try { sim ? localStorage.setItem("metro_sim", JSON.stringify(sim)) : localStorage.removeItem("metro_sim"); } catch (e) {}
  }, [sim]);

  // GPS：只在 App 可見時追蹤（Pixel 9a 雙頻 GNSS，開高精度；背景自動停以省電）
  useEffect(() => {
    if (!gpsOn || !navigator.geolocation) return;
    let id = null;
    const startW = () => {
      if (id != null) return;
      id = navigator.geolocation.watchPosition(
        (p) => setGps({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }),
        () => {},
        { enableHighAccuracy: true, maximumAge: 20000, timeout: 30000 }
      );
    };
    const stopW = () => { if (id != null) { navigator.geolocation.clearWatch(id); id = null; } };
    const vis = () => (document.visibilityState === "visible" ? startW() : stopW());
    startW();
    document.addEventListener("visibilitychange", vis);
    return () => { stopW(); document.removeEventListener("visibilitychange", vis); };
  }, [gpsOn]);

  const enableGps = () => {
    haptic();
    if (!navigator.geolocation) return alert("此瀏覽器不支援定位");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGps({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() });
        setGpsOn(true);
        localStorage.setItem("metro_gps", "1");
      },
      (e) => alert("無法取得定位：" + (e.code === 1 ? "請在 Chrome 網站設定允許「位置」" : e.message)),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  // Android 狀態列顏色跟著頁面走
  const dayIdxView = view.level === "ring" ? null : view.day;
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const prev = meta.getAttribute("content");
    meta.setAttribute("content", dayIdxView == null ? METRO.bg : METRO.colors[dayIdxView]);
    return () => meta.setAttribute("content", prev);
  }, [dayIdxView]);

  const common = { tripData: liveData, st, now, go, back, sim, delay: live.delay, edit, runIntelAll, openRadar };
  return (
    <div style={{ background: METRO.bg, color: METRO.ink, minHeight: "100%", fontFamily: "'Noto Sans TC', system-ui, sans-serif" }}>
      {sim && (
        <div style={{ background: "#FFE08A", color: "#5A4300", fontSize: 12, fontWeight: 900, padding: "8px 16px", display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ flex: 1 }}>試玩模式：{`1/${25 + sim.dayIdx} ${minutesToTimeStr(sim.min)}`}（不是真實時間）</span>
          <button onClick={() => setSimOpen(true)} style={{ minHeight: 32, padding: "0 10px", borderRadius: 16, border: "2px solid #5A4300", background: "transparent", fontWeight: 900, color: "#5A4300", fontFamily: "inherit" }}>調整</button>
          <button onClick={() => { haptic(); setSim(null); }} style={{ minHeight: 32, padding: "0 10px", borderRadius: 16, border: 0, background: "#5A4300", color: "#fff", fontWeight: 900, fontFamily: "inherit" }}>結束</button>
        </div>
      )}
      {view.level === "ring" && (
        <RingHome {...common} openSearch={() => setSearchOpen(true)} planSync={organize && organize.planSync} openExpenseTable={organize && organize.openExpenseTable} gpsOn={gpsOn} gps={gps} enableGps={enableGps} openSettings={openSettings} openKeyModal={openKeyModal} twdJpyRate={twdJpyRate} setTwdJpyRate={setTwdJpyRate} showToast={showToast}
          openSim={() => setSimOpen(true)} shoppingList={shoppingList} />
      )}
      {view.level === "day" && <DayLine {...common} openSearch={() => setSearchOpen(true)} dayIdx={view.day} openDetail={openDetail} depart={depart} winterRoutes={winterRoutes} organize={organize} openKeyModal={openKeyModal} showToast={showToast} />}
      {view.level === "station" && (
        <StationPage {...common} dayIdx={view.day} spotIdx={view.spot} shoppingList={shoppingList} toggleBought={toggleBought}
          depart={depart} openExpenseModal={openExpenseModal} openChainFinder={openChainFinder}
          showToast={showToast} winterRoutes={winterRoutes} launchGemini={launchGeminiPrice} openKeyModal={openKeyModal} removeCustomSpot={removeCustomSpot} />
      )}
      {toast && (
        <div role="status" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(100px + env(safe-area-inset-bottom))", zIndex: 90, background: "#1C1B19", color: "#fff", borderRadius: 14, padding: "10px 12px 10px 16px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 6px 20px rgba(0,0,0,.3)", fontSize: 13, fontWeight: 700 }}>
          <span style={{ flex: 1 }}>{toast.text}</span>
          {toast.undo && (
            <button onClick={() => { haptic(); toast.undo(); setToast(null); }} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, border: 0, background: "#FFC24D", color: METRO.ink, fontWeight: 900, fontFamily: "inherit" }}>復原</button>
          )}
        </div>
      )}
      {radarOpen && <EventRadar tripData={liveData} initialDay={radarDay} close={() => setRadarOpen(false)} openKeyModal={openKeyModal} showToast={showToast} addCustomSpot={addCustomSpot} organize={organize} addShoppingItem={addShoppingItem} st={st} sim={sim} go={go} />}
      {simOpen && <SimSheet sim={sim} setSim={setSim} close={() => setSimOpen(false)} tripData={tripData} />}
      {searchOpen && <SpotSearchSheet tripData={liveData} organize={organize} go={go} close={() => setSearchOpen(false)} />}
    </div>
  );
};

// ---- 試玩模式（出發前就能看旅途中畫面） ----
// 🔎 查站名：處理「不同名稱／漢字／拼音」
// 1) 正規化：全形半形、大小寫、去重音（ō→o）、羅馬拼音長音（ou/oo→o）、片假名→平假名、去掉空白與符號
// 2) 字形對照：繁體／簡體／日文新字體視為同一字（戶戸户、姬姫、鐵鉄铁…）
// 3) 同義詞：品牌與地名的中、日、英、拼音寫法互通（ハードオフ＝HARD OFF＝硬體；星陵台＝Seiryodai…）
// 4) 位置：有 Google 金鑰時，查不到也能用 Google 找出那家店的座標，列出 150 m 內的站（同一棟樓、不同名字也找得到）
const SS_CHARS = "戶戸户 姬姫 鐵鉄铁 驛駅驿 縣県县 區区 國国 會会 學学 廣広广 濱浜滨 澤沢泽 圓円圆 寶宝 樂楽乐 號号 萬万 舊旧 賣売卖 讀読读 藝芸艺 櫻桜樱 龍竜龙 齋斎斋 島嶋岛 邊辺边 體体 臺台 灣湾 館馆 鳥鸟 岡冈 倉仓 陽阳 東东 門门 車车 長长 場场 書书 堂 專専专 屋 玩 具 劇剧 園园 遊游 戲戯戏 機机 電电 價価价 錢銭钱 蓮莲 雲云 雙双 買买 寺 溫温 湯汤 線线 時时 間间 條条 華华 業业 發発发 經経经 歷歴历 劍剣剑 圖図图 鄉郷乡 歲歳岁 處処处 豐豊丰 單単单 戰戦战 黃黄 惠恵 實実实 鹽塩盐 參参 對対对 從従从 壽寿 將将 歸帰归 氣気气 驗験验 觀観观 轉転转 濟済济 齒歯齿 圍囲围 爐炉 燈灯 雞鶏鸡 麵麺面 飯饭 魚鱼 蝦えび 蟹";
const SS_MAP = (() => { const m = {}; SS_CHARS.split(" ").forEach((g) => { const a = [...g]; a.forEach((c) => { if (/\p{Script=Han}/u.test(c)) m[c] = a[0]; }); }); return m; })();
const SS_SYN = [
  ["hardoff", "ハードオフ"], ["offhouse", "オフハウス"], ["hobbyoff", "ホビーオフ"], ["bookoff", "ブックオフ", "book off"],
  ["2ndstreet", "セカンドストリート", "セカスト", "secondstreet"], ["treasurefactory", "トレジャーファクトリー", "トレファク", "treasure"],
  ["aeon", "イオン", "永旺"], ["maxvalu", "マックスバリュ"], ["biccamera", "ビックカメラ", "bic"], ["yamada", "ヤマダデンキ", "ヤマダ電機", "山田電機"], ["edion", "エディオン"], ["joshin", "ジョーシン", "上新電機"], ["ksdenki", "ケーズデンキ"], ["yodobashi", "ヨドバシ"], ["denki", "家電", "電器行", "家電量販店"], ["drugstore", "ドラッグストア", "藥妝", "藥妝店", "薬局"], ["matsukiyo", "マツモトキヨシ", "マツキヨ", "松本清"], ["cocokara", "ココカラファイン", "ココカラ"], ["tsuruha", "ツルハ"], ["welcia", "ウエルシア"], ["sugi", "スギ薬局"], ["cosmos", "コスモス", "ディスカウントドラッグコスモス"], ["daikoku", "ダイコクドラッグ", "大國藥妝"], ["loft", "ロフト"], ["hands", "ハンズ", "手創館", "東急ハンズ"],
  ["daiso", "ダイソー", "大創"], ["otakara", "お宝市番館", "お宝", "御宝", "おたから"], ["mangasoko", "マンガ倉庫", "漫畫倉庫"], ["junkudo", "ジュンク堂", "淳久堂"],
  ["nagasawa", "ナガサワ", "長澤"], ["fujishokai", "富士商会", "富士商會"], ["richmond", "リッチモンド", "里士滿"], ["apa", "アパ"], ["dormyinn", "ドーミーイン", "多美迎"],
  ["royalart", "ロイヤルアート", "皇家藝術"], ["orix", "オリックス", "歐力士"], ["times", "タイムズ"], ["parking", "駐車場", "停車場", "パーキング", "パーク"],
  ["museum", "博物館", "ミュージアム", "記念館", "紀念館"], ["science", "科学館", "科學館", "科学センター", "科學中心"], ["station", "駅", "車站", "站"],
  ["kobe", "神戸", "こうべ"], ["sannomiya", "三宮", "三ノ宮", "さんのみや"], ["motomachi", "元町"], ["seiryodai", "星陵台", "せいりょうだい"], ["tarumi", "垂水"],
  ["himeji", "姫路", "ひめじ"], ["mitachi", "御立", "みたち"], ["okayama", "岡山"], ["kurashiki", "倉敷", "くらしき"], ["tottori", "鳥取", "とっとり"],
  ["kurayoshi", "倉吉"], ["misasa", "三朝"], ["sanda", "三田"], ["wadayama", "和田山"], ["tsuyama", "津山"], ["taishi", "太子"], ["kakogawa", "加古川"],
  ["suzurandai", "鈴蘭台", "すずらんだい"], ["rokko", "六甲"], ["arima", "有馬"], ["akashi", "明石"], ["nakasho", "中庄"], ["sasaoki", "笹沖"], ["koyama", "湖山"],
  ["minami", "南"], ["kita", "北"], ["ekimae", "駅前", "站前"], ["conan", "コナン", "柯南"], ["mentai", "明太子", "めんたい"], ["kani", "かに", "螃蟹", "蟹"],
  ["sakyu", "砂丘", "沙丘"], ["momotaro", "桃太郎"], ["kurakagaku", "倉敷科学センター"],
];
const ssNorm = (t) => {
  let x = String(t || "").normalize("NFKC").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  x = x.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)); // カ→か
  x = [...x].map((c) => SS_MAP[c] || c).join("");
  x = x.replace(/ou/g, "o").replace(/oo/g, "o").replace(/uu/g, "u").replace(/ー/g, "");
  return x.replace(/[\s　・·\-‐_.,，、。()（）［］\[\]「」『』#＃⭐☆★|｜/／!！?？:：'"’]/g, "");
};
const SS_SYN_N = SS_SYN.map((g) => g.map(ssNorm));
// 把一段文字變成「詞組代號」集合：命中同義詞組就記 #組號，剩下的字留作一般比對
const ssExpand = (norm) => { const keys = []; SS_SYN_N.forEach((g, i) => { if (g.some((w) => w && norm.includes(w))) keys.push("#" + i); }); return keys; };
const ssTokens = (q) => {
  let raw = String(q || "").normalize("NFKC").split(/[\s　,，、/／]+/).map(ssNorm).filter(Boolean);
  // 「Hard Off」「Book Off」「2nd Street」這種被空白拆開的品牌，先合回一個詞
  for (let i = 0; i < raw.length - 1; i++) { const j = raw[i] + raw[i + 1]; if (SS_SYN_N.some((g) => g.includes(j))) { raw.splice(i, 2, j); i--; } }
  return raw.map((t) => { const syn = SS_SYN_N.findIndex((g) => g.some((w) => w && (w === t || (t.length >= 3 && w.length >= 3 && (w.includes(t) || t.includes(w)))))); return { t, syn }; });
};
const ssHit = (tok, spot) => { const hay = ssNorm(spot.name + " " + (spot.desc || "")); return hay.includes(tok.t) || (tok.syn >= 0 && ssExpand(hay).includes("#" + tok.syn)); };
// 分數＝命中詞的權重和／全部權重；越少站有的詞（例如「星陵台」）權重越高，「神戸」「Off」這種常見詞權重低
const ssScore = (tokens, spot, w) => {
  const name = ssNorm(spot.name);
  let got = 0, tot = 0;
  tokens.forEach((tok, i) => {
    const wi = w ? w[i] : 1; tot += wi;
    if (ssHit(tok, spot)) got += wi * ((name.includes(tok.t) || (tok.syn >= 0 && ssExpand(name).includes("#" + tok.syn))) ? 1 : 0.85);
  });
  return tot ? got / tot : 0;
};
// 查站名找不到 → 直接加入行程：算出每天「繞路最少」的插入位置，列前 3 名
const AddFromSearch = ({ geo, all, organize, close, go }) => {
  const [stay, setStay] = useState("40 min");
  const km = (a, b) => parseFloat(getDistanceFromLatLonInKm(a.lat, a.lon, b.lat, b.lon)) * 1.3;
  const opts = [];
  window.RAW_KML_DATA.forEach((d, di) => {
    const act = all.filter((x) => x.di === di && !x.skipped && typeof x.lat === "number");
    let best = null;
    for (let i = 0; i < act.length - 1; i++) {
      const a = act[i], b = act[i + 1];
      if (isHotel(a.name) || /萬翠樓|還車|機場|接泊/.test(a.name) || /^接泊到/.test(b.name)) continue; // 不插在住宿／還車之後（入住後步行請用整理模式）
      const add = km(a, geo) + km(geo, b) - km(a, b);
      if (!best || add < best.add) best = { di, a, b, add };
    }
    if (best) opts.push({ ...best, min: Math.max(1, Math.round((best.add / 40) * 60)) });
  });
  opts.sort((x, y) => x.add - y.add);
  const add = (o) => {
    if (!organize || !organize.insertSpotAt) return;
    const sid = "c" + Date.now();
    organize.insertSpotAt(window.RAW_KML_DATA[o.di].dayId, { sid, name: "⭐ " + geo.name, lat: geo.lat, lon: geo.lon, desc: geo.addr || "", defaultStay: stay, mapCode: "", ticket: { adult: 0, child: 0 } }, o.a.sid);
    haptic(20);
    if (window.__metroToast) window.__metroToast(`已加入 Day ${o.di + 1}：插在「${metroShort(o.a.name)}」之後`);
    close(); setTimeout(() => go({ level: "day", day: o.di }), 30);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontSize: 13, color: METRO.sub }}>這家店 150 m 內沒有任何行程站：還沒排進行程。</div>
      <div style={{ fontSize: 12, fontWeight: 900, color: METRO.ink }}>➕ 加入行程：繞路最少的位置</div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: METRO.sub }}>停留
        {["20 min", "40 min", "1 hr"].map((o) => <button key={o} onClick={() => setStay(o)} style={{ minHeight: 32, padding: "0 10px", borderRadius: 16, border: `1.5px solid ${o === stay ? METRO.ink : METRO.line}`, background: o === stay ? METRO.ink : "#fff", color: o === stay ? "#fff" : METRO.ink, fontWeight: 800, fontSize: 12, fontFamily: "inherit" }}>{o.replace(" min", " 分").replace(" hr", " 小時")}</button>)}
      </div>
      {opts.slice(0, 3).map((o, k) => (
        <button key={o.di} onClick={() => add(o)} style={{ display: "flex", alignItems: "center", gap: 10, textAlign: "left", border: `1.5px solid ${k === 0 ? METRO.colors[o.di] : METRO.line}`, background: "#fff", borderRadius: 12, padding: "10px 12px", fontFamily: "inherit", cursor: "pointer" }}>
          <span style={{ flex: "0 0 auto", minWidth: 54, height: 26, borderRadius: 13, background: METRO.colors[o.di], color: METRO.onColor[o.di], fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>Day {o.di + 1}</span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: METRO.ink, lineHeight: "18px" }}>
            插在 {o.a.n} {metroShort(o.a.name)} → ★ → {o.b.n} {metroShort(o.b.name)}
            <span style={{ display: "block", color: METRO.sub }}>繞路約 +{o.min} 分（直線估算）{k === 0 ? "・最順路" : ""}</span>
          </span>
          <span style={{ fontWeight: 900, color: METRO.colors[o.di], whiteSpace: "nowrap" }}>加入 ›</span>
        </button>
      ))}
      <div style={{ fontSize: 11, color: METRO.sub }}>加入後會跳到那一天；要換位置可長按任一站進入整理模式調整。</div>
    </div>
  );
};
const SpotSearchSheet = ({ tripData, organize, go, close }) => {
  const [q, setQ] = useState("");
  const [geo, setGeo] = useState(null); // { name, lat, lon } 由 Google 找到的位置
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inputRef = useRef(null);
  useEffect(() => { setTimeout(() => inputRef.current && inputRef.current.focus(), 80); }, []);
  useEffect(() => { setGeo(null); setErr(""); }, [q]);
  // 全部站（含略過），附上「第幾天、第幾站」
  const all = useMemo(() => {
    const out = [];
    window.RAW_KML_DATA.forEach((d, di) => {
      const list = organize && organize.composeDay ? organize.composeDay(d) : d.spots;
      let n = 0;
      list.forEach((x) => { const act = !x.skipped; if (act) n++; out.push({ ...x, di, n: act ? n : null, activeIdx: act ? n - 1 : null }); });
    });
    return out;
  }, [tripData]);
  const tokens = ssTokens(q);
  const w = tokens.map((tok) => Math.log((all.length + 1) / (1 + all.filter((x) => ssHit(tok, x)).length)) + 0.2);
  const res = q.trim() ? all.map((x) => ({ x, sc: ssScore(tokens, x, w) })).filter((r) => r.sc >= (tokens.length > 1 ? 0.5 : 0.8)).sort((a, b) => b.sc - a.sc || (a.x.skipped ? 1 : 0) - (b.x.skipped ? 1 : 0) || a.x.di - b.x.di).slice(0, 30) : [];
  // 同一地點（80 m 內）的其他站：同一棟樓不同店名也一起列
  const near = (p, m) => all.filter((y) => typeof y.lat === "number" && parseFloat(getDistanceFromLatLonInKm(p.lat, p.lon, y.lat, y.lon)) * 1000 <= m);
  const geoHits = geo ? near(geo, 150).map((x) => ({ x, d: Math.round(parseFloat(getDistanceFromLatLonInKm(geo.lat, geo.lon, x.lat, x.lon)) * 1000) })).sort((a, b) => a.d - b.d) : [];
  const key = hotLS("gPlacesKey", "");
  const askGoogle = async () => {
    if (!key || !q.trim()) return;
    setBusy(true); setErr("");
    try {
      const r = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.displayName,places.location,places.formattedAddress" },
        body: JSON.stringify({ textQuery: q.trim(), pageSize: 1, languageCode: "ja", regionCode: "JP", locationBias: { rectangle: { low: { latitude: 34.3, longitude: 133.4 }, high: { latitude: 35.8, longitude: 135.6 } } } }) });
      hotAddUsage();
      const j = await r.json();
      const pl = j.places && j.places[0];
      if (!r.ok) setErr(((j.error && j.error.message) || "查詢失敗").slice(0, 100));
      else if (!pl) setErr("Google 也找不到這家店");
      else setGeo({ name: (pl.displayName && pl.displayName.text) || q, addr: pl.formattedAddress || "", lat: pl.location.latitude, lon: pl.location.longitude });
    } catch (e) { setErr("離線或查詢失敗"); }
    setBusy(false);
  };
  const open = (x) => { haptic(); close(); setTimeout(() => go(x.activeIdx != null ? { level: "station", day: x.di, spot: x.activeIdx } : { level: "day", day: x.di }), 30); };
  const Row = ({ x, extra }) => (
    <button onClick={() => open(x)} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", border: `1px solid ${METRO.line}`, background: x.skipped ? "#F6F4F0" : "#fff", borderRadius: 12, padding: "10px 12px", fontFamily: "inherit", cursor: "pointer" }}>
      <span style={{ flex: "0 0 auto", minWidth: 54, height: 26, borderRadius: 13, background: METRO.colors[x.di], color: METRO.onColor[x.di], fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>Day {x.di + 1}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: x.skipped ? "#8C8578" : METRO.ink, textDecoration: x.skipped ? "line-through" : "none" }}>{x.name}</span>
        <span style={{ display: "block", fontSize: 11, color: METRO.sub }}>{x.skipped ? "已略過（到那天最底下按「還原」可加回）" : `第 ${x.n} 站${x.time ? "・" + x.time : ""}`}{extra ? "・" + extra : ""}</span>
      </span>
      <span style={{ color: METRO.sub }}>›</span>
    </button>
  );
  const sameSpot = res.length ? near(res[0].x, 80).filter((y) => y.sid !== res[0].x.sid) : [];
  return (
    <Sheet title="🔎 查站名：這家店排進行程了嗎？" close={close}>
      <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="店名、地名或地址：Hard Off 星陵台／ハードオフ／Seiryodai" enterKeyHint="search"
        style={{ minHeight: 46, borderRadius: 23, border: `2px solid ${METRO.line}`, padding: "0 16px", fontSize: 15, fontFamily: "inherit" }} />
      <div style={{ fontSize: 11, color: METRO.sub, lineHeight: "17px" }}>中文、日文、英文、拼音都可以；繁簡、日文漢字（戶／戸、姬／姫）、全形半形、長音（ō／ou）視為相同。</div>
      {q.trim() && (res.length ? (
        <>
          <div style={{ fontSize: 12, fontWeight: 900, color: METRO.ink }}>找到 {res.length} 站</div>
          {res.map(({ x, sc }) => <Row key={x.di + ":" + x.sid} x={x} extra={sc < 0.9 ? "部分符合" : ""} />)}
          {sameSpot.length > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 900, color: METRO.ink, marginTop: 4 }}>📍 同一地點（80 m 內）的其他站</div>
              {sameSpot.map((x) => <Row key={"n" + x.di + ":" + x.sid} x={x} />)}
            </>
          )}
        </>
      ) : (
        <div style={{ fontSize: 13, color: METRO.sub }}>行程裡沒有名稱符合的站。</div>
      ))}
      {q.trim() && (key ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: `1px dashed ${METRO.line}`, paddingTop: 8 }}>
          <PillBtn onClick={askGoogle} style={{ minHeight: 42 }}>{busy ? "查詢中…" : "📍 用 Google 找這家店的位置，再比對行程（名字不同也找得到）"}</PillBtn>
          {err && <div style={{ fontSize: 12, color: "#C2410C" }}>{err}</div>}
          {geo && (
            <>
              <div style={{ fontSize: 12, color: METRO.ink }}>Google：<b>{geo.name}</b>{geo.addr ? "（" + geo.addr.replace(/^日本、?〒?\d{3}-?\d{4}\s*/, "") + "）" : ""}</div>
              {geoHits.length ? geoHits.map(({ x, d }) => <Row key={"g" + x.di + ":" + x.sid} x={x} extra={d <= 10 ? "同一地點" : `相距 ${d} m`} />)
                : <AddFromSearch geo={geo} all={all} organize={organize} close={close} go={go} />}
            </>
          )}
        </div>
      ) : (
        <div style={{ fontSize: 11, color: METRO.sub }}>在「⭐ 附近熱點」存 Google 金鑰後，可以用店的實際位置比對（同一棟樓、名字完全不同也找得到）。</div>
      ))}
    </Sheet>
  );
};
const SimSheet = ({ sim, setSim, close, tripData }) => {
  const [d, setD] = useState(sim ? sim.dayIdx : 2);
  const [m, setM] = useState(sim ? sim.min : 12 * 60 + 20);
  useBackClose(close);
  return (
    <div onClick={close} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 80, display: "flex", alignItems: "flex-end" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", background: "#fff", borderRadius: "24px 24px 0 0", padding: "18px 16px calc(18px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: METRO.past, alignSelf: "center" }} />
        <div style={{ fontSize: 17, fontWeight: 900 }}>試玩：假裝現在是…</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
          {tripData.map((day, i) => (
            <button key={i} onClick={() => { haptic(); setD(i); }}
              style={{ minHeight: 48, borderRadius: 12, border: d === i ? `3px solid ${METRO.colors[i]}` : `2px solid ${METRO.line}`, background: d === i ? METRO.tints[i] : "#fff", fontFamily: "inherit", fontWeight: 900, fontSize: 13, color: METRO.ink }}>
              1/{25 + i}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ fontFamily: MONO, fontSize: 28, fontWeight: 700, width: 92 }}>{minutesToTimeStr(m)}</div>
          <input type="range" min={6 * 60} max={22 * 60} step={10} value={m} onChange={(e) => setM(+e.target.value)}
            style={{ flex: 1, height: 40, accentColor: METRO.colors[d] }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <PillBtn onClick={() => { setSim(null); close(); }}>用真實時間</PillBtn>
          <PillBtn dark onClick={() => { setSim({ dayIdx: d, min: m }); close(); }}>開始試玩</PillBtn>
        </div>
      </div>
    </div>
  );
};

// ---- ① 首頁：環狀路線圖 ----
// ✨ 站點情報：Gemini + Google Search 查核營業／公休／停車／現場攻略（結果存手機）
const INTEL_KEY = "metro_intel";
const loadIntel = () => { try { return JSON.parse(localStorage.getItem(INTEL_KEY) || "{}"); } catch (e) { return {}; } };
const saveIntel = (obj) => { try { localStorage.setItem(INTEL_KEY, JSON.stringify(obj)); } catch (e) {} };
const spotKind = (s) => {
  if (isHotel(s.name)) return "hotel";
  if (/砂丘|沙丘|滑雪|城|馬場|海岸|公園|展望/.test(s.name) && !/美術館|博物館/.test(s.name)) return "outdoor";
  if (isFreeSpot(s.name) || MINOR_RE.test(s.name)) return "shop";
  return "museum";
};
const KIND_CHECKS = {
  shop: "這是商店／商場／二手店／交通節點。請查：1) 該日是否營業、開店與打烊時間，抵達時間是否已開店；2) 是否有免稅（Tax-Free）櫃台與免稅門檻；3) 停車場是否免費或需消費折抵、入口在哪；4) 這類店冬季常見的尋寶重點（例如二手雪具、滑雪盆、玩具區）。",
  museum: "這是博物館／科學館／展館。請查：1) 該日（含星期幾）是否公休、1 月底冬季開館時間與最後入場時間，是否與抵達／離開時段衝突；2) 停留時段內有沒有定時導覽、實驗秀、機關演示的場次；3) 小學生適合的互動展區或體驗活動；4) 停車場位置與費用。",
  outdoor: "這是戶外景點／古蹟／雪場。請查：1) 1 月底積雪、暴風雪、強風導致封閉或纜車停駛的風險與官方公告；2) 冬季開放時間與最後入場（如城郭 16:00 閉門）；3) 需脫鞋、地面結冰、裝備（防滑、厚襪、暖暖包）等實戰注意；4) 停車場與冬季路況。",
  hotel: "這是住宿。請查：1) 入住與退房時間、停車場費用與是否需預約；2) 晚餐／早餐時段與最後入場；3) 溫泉或設施的使用時間、小學生可否使用；4) 附近 1 公里內的超市或便利商店（買隔天早餐）。",
};
const INTEL_SYSTEM = "你是日本山陰山陽冬季自駕旅遊的「副駕情報官」。硬規則：嚴禁「注意保暖、穿好走的鞋、祝旅途愉快」等常識廢話；查不到就寫「未查到」，嚴禁編造；只輸出一個 JSON 物件，不加 markdown 標記、不加任何說明文字。";
const buildIntelPrompt = (s, day, arr, dep, mode, next) => {
  const fam = localStorage.getItem("travelers") || window.TRAVELERS || "2 大 2 小（兩個小學男生）";
  const date = "2027 年 " + day.date.replace(/\s*\(/, "（").replace(/\)/, "）");
  return `請用 Google 搜尋該地點的日文官方資訊，給出極簡、高價值的實戰提醒。

地點：${s.name}
座標：${s.lat},${s.lon}
日期：${date}
預計抵達 ${arr}、離開 ${dep}（停留 ${s.stay}）
移動方式：${mode === "walk" ? "步行" : "開車自駕（租車、雪胎）"}
${next ? `下一站：${next.name}（${next.lat},${next.lon}）` : "下一站：無（本日最後一站）"}
成員：${fam}

${KIND_CHECKS[spotKind(s)]}

規則：
- 嚴禁輸出「注意保暖、穿好走的鞋、祝旅途愉快」等常識廢話。
- 2027 年 1 月的臨時公告若尚未公布，請依「固定星期公休」與「歷年 1 月底冬季慣例」給預警，並在句尾加「（依歷年慣例）」。
- 查不到就寫「未查到」，不要編造。
- 票價：查官方 1 月的大人與小學生票價（日圓整數）；免費就填 0；查不到填 null，不要猜。飯店填 null。
- 只輸出以下 JSON，不要加任何說明或 markdown 標記：
{"status":"營業檢核：該日是否營業、時間、最後入館、與抵達時段是否衝突（30 字內）","status_level":"ok 或 warn 或 closed","ticket_adult":0,"ticket_child":0,"ticket_note":"票價來源或免費說明（15 字內）","event":"1 月底正在舉辦的企画展／工作坊／體驗／限定活動，沒有就寫「無」（40 字內）","parking":"停車：有無附設、車位數、免費與否、入口位置（30 字內）","road":"從本站到下一站的路段：距離、所需時間、1 月底路面與風雪風險（30 字內）","shop":"館內賣店／限定商品／蓋章，或順路採買建議（30 字內）","must_know":"現場攻略一句，例如廁所、動線、預約、最後入場（40 字內）"}`;
};
const parseIntel = (text) => {
  const t = (text || "").replace(/```json|```/g, "").trim();
  try {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) { const o = JSON.parse(m[0]); if (o && (o.status || o.must_know)) return o; }
  } catch (e) {}
  // JSON 被截斷或格式不全：逐欄位用正規式撈，撈得到就照卡片顯示
  const pick = (k) => { const m = t.match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)')); return m ? m[1].replace(/\\"/g, '"').replace(/\\n/g, " ") : ""; };
  const o = { status: pick("status"), status_level: pick("status_level"), must_know: pick("must_know"), parking: pick("parking"), extra: pick("extra"), event: pick("event"), road: pick("road"), shop: pick("shop"), ticket_note: pick("ticket_note") };
  if (o.status || o.must_know) return o;
  return { raw: t.replace(/^\{?\s*"[a-z_]+"\s*:\s*"/i, "").replace(/"\s*,\s*"[a-z_]+"\s*:\s*"/gi, "\n• ").replace(/"\s*\}?$/, "") };
};
// 🎫 查核結果有票價就自動填進「本站設定」：手動改過（manual）、config 鎖定（locked）、飯店、免費站不動
const applyIntelTicket = (spot, o, overrides, setOverrides) => {
  if (!o || !setOverrides || !spot) return false;
  if (isHotel(spot.name) || (spot.ticket && spot.ticket.locked) || isFreeSpot(spot.name)) return false;
  const a = Number(o.ticket_adult), c = Number(o.ticket_child);
  if (!Number.isFinite(a) || o.ticket_adult === null || o.ticket_adult === undefined) return false;
  if (a < 0 || a > 20000) return false;
  const cur = overrides && overrides[spot.id];
  if (isManualTicket(cur)) return false;
  setOverrides((p) => ({ ...p, [spot.id]: { adult: Math.round(a), child: Number.isFinite(c) && o.ticket_child !== null ? Math.round(c) : 0, est: true, ai: true, at: Date.now() } }));
  return true;
};
// 🌤️ 站點天氣帶：Open-Meteo 免金鑰（預報 16 天內才有）；快取 3 小時
const WX_KEY = "metro_wx";
const wxEmoji = (code) => (code == null ? "🌡️" : code <= 1 ? "☀️" : code <= 3 ? "⛅" : code <= 48 ? "🌫️" : code <= 67 ? "🌧️" : code <= 77 ? "🌨️" : code <= 82 ? "🌧️" : code <= 86 ? "🌨️" : "⛈️");
const tripDateISO = (dateStr) => {
  const m = (dateStr || "").match(/(\d{1,2})\/(\d{1,2})/); if (!m) return null;
  const y = (window.TRIP_YEAR || 2027);
  return `${y}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
};
const WeatherStrip = ({ lat, lon, date, arr, place }) => {
  const [wx, setWx] = useState(null);
  const iso = tripDateISO(date);
  useEffect(() => {
    if (!iso || !lat || !lon) return;
    const diff = Math.round((new Date(iso) - new Date(new Date().toDateString())) / 86400000);
    if (diff < -1 || diff > 15) { setWx({ far: true, diff }); return; }
    const key = `${iso}|${(+lat).toFixed(2)}|${(+lon).toFixed(2)}`;
    let cache = {}; try { cache = JSON.parse(localStorage.getItem(WX_KEY) || "{}"); } catch (e) {}
    if (cache[key] && Date.now() - cache[key].at < 3 * 3600 * 1000) { setWx(cache[key]); return; }
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum&hourly=temperature_2m,weather_code,apparent_temperature&start_date=${iso}&end_date=${iso}&timezone=Asia%2FTokyo`;
    fetch(url).then((r) => r.json()).then((j) => {
      const h = parseInt((arr || "12:00").split(":")[0], 10) || 12;
      const o = { at: Date.now(), tmin: j.daily.temperature_2m_min[0], tmax: j.daily.temperature_2m_max[0], pop: j.daily.precipitation_probability_max[0], snow: j.daily.snowfall_sum[0], code: j.hourly.weather_code[h], feel: j.hourly.apparent_temperature[h], t: j.hourly.temperature_2m[h] };
      setWx(o); cache[key] = o; try { localStorage.setItem(WX_KEY, JSON.stringify(cache)); } catch (e) {}
    }).catch(() => setWx({ err: true }));
  }, [iso, lat, lon]);
  if (!wx || wx.err) return null;
  if (wx.far) return <div style={{ fontSize: 11, color: METRO.sub }}>🌤️ 天氣預報會在出發前 16 天內自動出現在這裡（Open-Meteo，免金鑰）。</div>;
  return (
    <div style={{ background: "#EAF2FB", borderRadius: 12, padding: "8px 10px", display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "#0F3F70" }}>
      <span style={{ fontSize: 20 }}>{wxEmoji(wx.code)}</span>
      <div style={{ flex: 1, lineHeight: "17px" }}>
        <b>{date.replace(/\s*\(.*\)/, "")} {place || "本站"}</b> {Math.round(wx.tmin)}°C／{Math.round(wx.tmax)}°C・降水機率 {wx.pop ?? "–"}%・降雪 {wx.snow != null ? Math.round(wx.snow * 10) / 10 : "–"} cm
        <br /><span style={{ color: "#3D3830" }}>抵達時段 {arr} 約 {Math.round(wx.t)}°C，體感 {Math.round(wx.feel)}°C</span>
      </div>
      <span style={{ fontSize: 10, fontWeight: 900, border: "1px solid #1767B3", borderRadius: 999, padding: "2px 8px" }}>即時</span>
    </div>
  );
};
// ✨ AI 查核今天所有站：進度／結果面板（App 層，切分頁不會消失；可縮成小膠囊）
const IntelJobSheet = ({ job, onMin, onCancel, onClose, onOpen }) => {
  const n = job.items.length;
  const doneN = job.items.filter((x) => /ok|warn|closed|err/.test(x.state)).length;
  const warnN = job.items.filter((x) => x.state === "warn").length;
  const closedN = job.items.filter((x) => x.state === "closed").length;
  const errN = job.items.filter((x) => x.state === "err").length;
  const cur = job.items.find((x) => x.state === "run") || job.items.find((x) => x.state === "wait");
  const [tick, setTick] = useState(0);
  useEffect(() => { if (job.done) return; const t = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(t); }, [job.done]);
  const elapsed = Math.round((Date.now() - job.startedAt) / 1000);
  const ICON = { wait: "○", run: "⏳", ok: "✅", warn: "⚠️", closed: "⛔", err: "✗" };
  const COLOR = { wait: "#B8B2A6", run: "#1767B3", ok: "#13804A", warn: "#B45309", closed: "#C0392B", err: "#8C8578" };
  if (job.min) {
    return (
      <button onClick={() => onMin(false)} style={{ position: "fixed", left: 16, right: 16, bottom: "calc(96px + env(safe-area-inset-bottom))", zIndex: 95, background: job.done ? "#13804A" : "#1767B3", color: "#fff", borderRadius: 999, padding: "10px 16px", fontSize: 13, fontWeight: 800, border: 0, fontFamily: "inherit", boxShadow: "0 6px 20px rgba(0,0,0,.3)", display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ flex: 1, textAlign: "left" }}>{job.done ? `✅ AI 查核完成 ${doneN - errN}／${n} 站` : `✨ AI 查核中 ${doneN}／${n}：${cur ? cur.name : "…"}`}</span>
        <span style={{ opacity: .8 }}>展開 ▴</span>
      </button>
    );
  }
  const summary = job.done
    ? (job.stopReason === "quota" ? "Gemini 配額用完，之後再查剩下的站" : job.stopReason === "key" ? "金鑰無效，請到設定重新貼上" : job.stopReason === "cancel" ? `已取消，完成 ${doneN - errN}／${n} 站` : `完成 ${doneN - errN}／${n} 站${closedN ? `・${closedN} 站當天可能休館` : ""}${warnN ? `・${warnN} 站有提醒` : ""}${errN ? `・${errN} 站失敗` : ""}`)
    : `每站約 3–8 秒，全部約 ${Math.max(1, Math.round(n * 6 / 60))} 分鐘・已用 ${elapsed} 秒`;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 95, background: "rgba(0,0,0,.35)", display: "flex", alignItems: "flex-end" }} onClick={() => onMin(true)}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", background: "#fff", borderRadius: "22px 22px 0 0", maxHeight: "78vh", display: "flex", flexDirection: "column", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div style={{ padding: "14px 16px 10px", borderBottom: `1px solid ${METRO.line}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 900 }}>{job.done ? "✅ AI 查核結果" : "✨ AI 查核中"}・{job.date}</div>
              <div style={{ fontSize: 12, color: METRO.sub, marginTop: 2 }}>{summary}</div>
            </div>
            <button onClick={() => onMin(true)} style={{ border: `1px solid ${METRO.line}`, background: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 12, fontWeight: 800, fontFamily: "inherit" }}>縮小</button>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: "#EEEAE0", marginTop: 10, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.round((doneN / Math.max(1, n)) * 100)}%`, background: job.done ? "#13804A" : "#1767B3", transition: "width .4s" }} />
          </div>
        </div>
        <div style={{ overflowY: "auto", padding: "6px 8px" }}>
          {job.items.map((x, i) => (
            <button key={x.id || i} onClick={() => /ok|warn|closed/.test(x.state) && onOpen(i)} style={{ width: "100%", display: "flex", gap: 10, alignItems: "flex-start", textAlign: "left", background: x.state === "run" ? "#EAF2FB" : "transparent", border: 0, borderRadius: 12, padding: "9px 8px", fontFamily: "inherit" }}>
              <span style={{ width: 22, textAlign: "center", fontSize: 15, color: COLOR[x.state], flexShrink: 0 }}>{ICON[x.state]}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: x.state === "wait" ? METRO.sub : METRO.ink }}>{i + 1}. {x.name}</span>
                {x.status && <span style={{ display: "block", fontSize: 12, color: x.state === "closed" ? "#C0392B" : x.state === "warn" ? "#B45309" : METRO.sub, marginTop: 2, lineHeight: 1.35 }}>{x.status}</span>}
                {x.state === "run" && <span style={{ display: "block", fontSize: 12, color: "#1767B3", marginTop: 2 }}>查詢中…（聯網搜尋官網）</span>}
              </span>
              {/ok|warn|closed/.test(x.state) && <span style={{ fontSize: 12, color: METRO.sub, flexShrink: 0, alignSelf: "center" }}>看站 ›</span>}
            </button>
          ))}
        </div>
        <div style={{ padding: "10px 16px 12px", borderTop: `1px solid ${METRO.line}`, display: "flex", gap: 10 }}>
          {job.done
            ? <button onClick={onClose} style={{ flex: 1, background: METRO.ink, color: "#fff", border: 0, borderRadius: 12, padding: "12px", fontSize: 14, fontWeight: 900, fontFamily: "inherit" }}>完成（結果已存到各站）</button>
            : <>
                <button onClick={onCancel} style={{ flex: 1, background: "#fff", color: "#C0392B", border: "1px solid #C0392B", borderRadius: 12, padding: "12px", fontSize: 14, fontWeight: 900, fontFamily: "inherit" }}>停止</button>
                <button onClick={() => onMin(true)} style={{ flex: 1, background: "#1767B3", color: "#fff", border: 0, borderRadius: 12, padding: "12px", fontSize: 14, fontWeight: 900, fontFamily: "inherit" }}>背景執行，先去用 App</button>
              </>}
        </div>
      </div>
    </div>
  );
};
// 🛍️ 這站附近哪裡買：通路類型即開地圖（做法一）＋ AI 聯網找具體店家（做法二）
const STORE_KEY = "metro_stores";
const loadStores = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY) || "{}"); } catch (e) { return {}; } };
const itemChannels = (it) => (it.channels && it.channels.length ? it.channels : [it.name]);
const buildStorePrompt = (s, it) => `使用者目前在日本「${s.name}」（座標 ${s.lat},${s.lon}），時間是 2027 年 1 月底冬季。
想買：「${it.name}」${it.note ? "（" + it.note + "）" : ""}。
可能有賣的通路類型：${itemChannels(it).join("、")}。

請用 Google 搜尋，找出距離此地點車程 10 分鐘內（或步行可達）、實際有在賣這項商品的 3 家具體實體店鋪。
注意：小型 BOOKOFF 只賣書和軟體，雪具、玩具類要找 SUPER BAZAAR 或 Hard Off / Hobby Off；百元店只在冬季擺雪球夾等季節品。
找不到就回傳空陣列，不要編造店名。
只輸出 JSON 陣列，不加 markdown：
[{"store":"店名＋分店名（日文，供地圖搜尋）","why":"推薦理由與距離（30 字內）","q":"地圖搜尋用的店名＋分店名"}]`;
const parseStores = (text) => {
  const t = (text || "").replace(/```json|```/g, "").trim();
  try { const m = t.match(/\[[\s\S]*\]/); if (m) { const a = JSON.parse(m[0]); if (Array.isArray(a)) return a.filter((x) => x && x.store); } } catch (e) {}
  const out = []; const re = /"store"\s*:\s*"([^"]*)"[\s\S]*?"why"\s*:\s*"([^"]*)"(?:[\s\S]*?"q"\s*:\s*"([^"]*)")?/g; let m;
  while ((m = re.exec(t))) out.push({ store: m[1], why: m[2], q: m[3] || m[1] });
  return out;
};
const StoreFinder = ({ s, it, openKeyModal, showToast, close }) => {
  const key = s.id + "|" + it.id;
  const [res, setRes] = useState(() => loadStores()[key] || null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!localStorage.getItem("gemini_api_key")) { openKeyModal && openKeyModal(true); return; }
    if (!navigator.onLine) { showToast && showToast("沒有網路，請先用上面的通路按鈕開地圖"); return; }
    haptic(); setBusy(true);
    try {
      const text = await generateGeminiContent(buildStorePrompt(s, it), null, true, { maxTokens: 4096, timeoutMs: 60000 });
      const list = parseStores(text);
      const o = { list, at: Date.now(), raw: list.length ? null : text.slice(0, 300) };
      const all = loadStores(); all[key] = o; try { localStorage.setItem(STORE_KEY, JSON.stringify(all)); } catch (e) {}
      setRes(o);
    } catch (e) {
      if (/NO_API_KEY|BAD_API_KEY/.test(e.message)) openKeyModal && openKeyModal(true);
      else showToast && showToast(e.message.startsWith("QUOTA") ? "Gemini 配額用完，請稍後再試" : "搜尋失敗：" + e.message);
    }
    setBusy(false);
  };
  return (
    <div style={{ background: "#F7F4EE", borderRadius: 14, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, color: METRO.sub }}>{it.icon} {it.name}・這站附近哪裡買</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {itemChannels(it).map((c) => (
          <a key={c} href={mapsSearchNear(c, s.lat, s.lon)} target="_blank" rel="noreferrer" onClick={() => haptic()}
            style={{ minHeight: 36, padding: "0 12px", borderRadius: 18, border: `2px solid ${METRO.line}`, background: "#fff", fontSize: 12, fontWeight: 900, color: METRO.ink, display: "flex", alignItems: "center", textDecoration: "none" }}>🗺️ {c}</a>
        ))}
      </div>
      {res && res.list && res.list.length > 0 && res.list.map((st, i) => (
        <div key={i} style={{ background: "#fff", borderRadius: 12, padding: "8px 10px", display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 900 }}>📍 {st.store}</div>
            <div style={{ fontSize: 11, color: METRO.sub }}>{st.why}</div>
          </div>
          <a href={"https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(st.q || st.store) + "&travelmode=driving&dir_action=navigate"} target="_blank" rel="noreferrer" onClick={() => haptic()}
            style={{ minHeight: 40, padding: "0 10px", borderRadius: 10, background: METRO.ink, color: "#fff", fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", textDecoration: "none", flexShrink: 0 }}>導航</a>
        </div>
      ))}
      {res && res.list && !res.list.length && <div style={{ fontSize: 12, color: METRO.sub }}>AI 沒找到確定有賣的店{res.raw ? "：" + res.raw : ""}。請用上面的通路按鈕看地圖。</div>}
      <div style={{ display: "flex", gap: 6 }}>
        <PillBtn dark onClick={run} style={{ opacity: busy ? 0.6 : 1, minHeight: 40, fontSize: 12 }}>{busy ? "AI 搜尋中…" : res ? "🔄 AI 再找附近賣家" : "🔍 AI 找附近賣家（聯網）"}</PillBtn>
        <PillBtn onClick={close} style={{ flex: 0, minHeight: 40, fontSize: 12, borderColor: METRO.line }}>收起</PillBtn>
      </div>
    </div>
  );
};
const IntelCard = ({ s, day, arr, dep, mode, next, edit, dayIdx, nSpots, runAll, openKeyModal, showToast }) => {
  const [intel, setIntel] = useState(() => loadIntel()[s.id] || null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setIntel(loadIntel()[s.id] || null); }, [s.id]);
  const run = async () => {
    if (!localStorage.getItem("gemini_api_key")) { openKeyModal && openKeyModal(true); return; }
    if (!navigator.onLine) { showToast && showToast("沒有網路，無法查核"); return; }
    haptic();
    setBusy(true);
    try {
      const text = await generateGeminiContent(buildIntelPrompt(s, day, arr, dep, mode, next), null, true, { maxTokens: 4096, timeoutMs: 40000, systemInstruction: INTEL_SYSTEM });
      const o = parseIntel(text);
      o.at = Date.now();
      const all = loadIntel(); all[s.id] = o; saveIntel(all);
      setIntel(o);
      if (edit && applyIntelTicket(s, o, edit.ticketOverrides, edit.setTicketOverrides)) showToast && showToast(`票價已填入：大人 ¥${o.ticket_adult}・小孩 ¥${o.ticket_child || 0}`);
    } catch (e) {
      if (/NO_API_KEY|BAD_API_KEY/.test(e.message)) openKeyModal && openKeyModal(true);
      else showToast && showToast(e.message.startsWith("QUOTA") ? "Gemini 配額用完，請稍後再試" : /TIMEOUT/.test(e.message) ? "逾時，請再按一次" : "查核失敗：" + e.message);
    }
    setBusy(false);
  };
  const lvl = intel && (intel.status_level || "ok");
  const statusColor = lvl === "closed" ? ["#FFD2CC", "#8A1C12", "🔴"] : lvl === "warn" ? ["#FFE08A", "#5A4300", "🟡"] : ["#CDEBD8", "#0B5E36", "🟢"];
  const Row = ({ bg, fg, icon, label, text, tag }) => text ? (
    <div style={{ display: "flex", gap: 8, background: bg || "transparent", borderRadius: 12, padding: bg ? "8px 10px" : "2px 4px" }}>
      <span style={{ flexShrink: 0, width: 20, textAlign: "center" }}>{icon}</span>
      <span style={{ fontSize: 13, lineHeight: "19px", color: fg || METRO.ink, flex: 1 }}><b>{label}：</b>{text}{tag ? <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 900, background: "#CDEBD8", color: "#0B5E36", borderRadius: 999, padding: "2px 7px", whiteSpace: "nowrap" }}>{tag}</span> : null}</span>
    </div>
  ) : null;
  const when = intel && intel.at ? new Date(intel.at) : null;
  const hotel = isHotel(s.name);
  const ticketText = intel && !hotel ? (intel.ticket_adult === 0 ? `免費${intel.ticket_note ? "・" + intel.ticket_note : ""}` : Number.isFinite(Number(intel.ticket_adult)) && intel.ticket_adult !== null && intel.ticket_adult !== undefined ? `大人 ¥${intel.ticket_adult}・小孩 ¥${intel.ticket_child ?? 0}${intel.ticket_note ? "・" + intel.ticket_note : ""}` : (intel.ticket_note || "")) : "";
  const ticketApplied = intel && edit && edit.ticketOverrides && edit.ticketOverrides[s.id] && edit.ticketOverrides[s.id].ai;
  return (
    <SectionCard color="#1767B3" title="⚡ 本站情報" right={when ? `查核於 ${when.getMonth() + 1}/${when.getDate()}` : "營業・票價・特展・停車・路況・購物"}>
      <WeatherStrip lat={s.lat} lon={s.lon} date={day.date} arr={arr} place={metroShort(s.name)} />
      {intel && !intel.raw && (
        <>
          <Row bg={statusColor[0]} fg={statusColor[1]} icon={statusColor[2]} label="營業" text={intel.status} />
          <Row icon="🎫" label="票價" text={ticketText} tag={ticketApplied ? "已填入上方" : null} />
          <Row icon="🎨" label="特展／體驗" text={intel.event} />
          <Row icon="🅿️" label="停車" text={intel.parking} />
          <Row icon="🛣️" label="往下一站" text={intel.road} />
          <Row icon="🛍️" label="購物" text={intel.shop} />
          <Row bg="#FFF6E3" fg="#5A4300" icon="💡" label="攻略" text={intel.must_know} />
          <Row bg="#F4EFFA" fg="#5B3A8A" icon="📌" label="其他" text={intel.extra} />
        </>
      )}
      {intel && intel.raw && <div style={{ fontSize: 13, whiteSpace: "pre-wrap", lineHeight: "20px" }}>{intel.raw}</div>}
      {!intel && <div style={{ fontSize: 12, color: METRO.sub }}>一次聯網（約 6 秒）查這站當天的營業與最後入館、票價（會自動填進上方）、特展、停車、往下一站路況、購物建議。現在查抓固定規則，出發前一週再按一次更新。</div>}
      <div style={{ display: "flex", gap: 6 }}>
        <PillBtn dark={!intel} onClick={run} style={{ opacity: busy ? 0.6 : 1, flex: 1 }}>
          {busy ? "查核中…（約 6 秒）" : intel ? "🔄 重新查核本站" : "⚡ 查核本站"}
        </PillBtn>
        {runAll && <PillBtn onClick={() => runAll(dayIdx)} style={{ flex: 1 }}>✨ 查核今天 {nSpots} 站</PillBtn>}
      </div>
      {intel && <div style={{ fontSize: 11, color: METRO.sub }}>AI 聯網查核仍可能有誤，出發前請以官網為準。</div>}
    </SectionCard>
  );
};

// 雷達回傳的場地名常常是「A、B、C (English…)」一長串：插站只取第一個名稱、去掉括號英文，完整原名留在說明
const shortVenue = (v) => {
  let t = String(v || "").replace(/[（(][^）)]*[）)]/g, "").split(/[、,，／/]/)[0].trim();
  if (t.length > 18) t = t.slice(0, 17) + "…";
  return t || String(v || "").slice(0, 18);
};
const CLIP_KEY = "metro_clip";
// 📡 期間限定活動雷達：走廊搜尋（當天全部站點座標＋飯店）→ 一鍵插站或存清單
const EVENTS_KEY = "metro_events";
const loadEvents = () => { try { return JSON.parse(localStorage.getItem(EVENTS_KEY) || "{}"); } catch (e) { return {}; } };
const buildEventPrompt = (day, dayIdx, tripData) => {
  const hotels = window.HOTEL_INFO || [];
  const wr = (window.WINTER_ROUTES || []).find((w) => w.dayId === day.dayId);
  const keys = (window.RADAR_KEYS || {})[day.dayId] || { cities: [], venues: [], malls: [] };
  // 只給 5 個代表站（頭尾＋中間），座標供 15 公里判斷；搜尋詞另外指定，避免 AI 只搜前兩站
  const major = day.spots.filter((s) => !MINOR_RE.test(s.name));
  const pick = major.length <= 5 ? major : [0, 0.25, 0.5, 0.75, 1].map((f) => major[Math.round(f * (major.length - 1))]);
  const pts = pick.map((s) => `${metroShort(s.name)}(${s.lat.toFixed(3)},${s.lon.toFixed(3)})`);
  const stayNames = [hotels[dayIdx - 1], hotels[dayIdx]].filter(Boolean).map((h) => h.location).join("、");
  const weekend = /六|日/.test(day.date);
  const fam = localStorage.getItem("travelers") || window.TRAVELERS || "2 大 2 小（小學男生）";
  const ym = "2027年1月";
  return `你是日本在地活動情報員。我們（${fam}，喜歡科學實驗、鐵道、樂高、動漫二手玩具、市集尋寶）將於 2027 年 ${day.date} 自駕走：${wr ? wr.route : day.title}；住宿地：${stayNames || "無"}。
當天代表站點與座標：${pts.join("、")}

請務必用 Google 搜尋「分別」執行以下 ${weekend ? 3 : 3} 組日文檢索（每組至少查一次，不要只查第一組）：
1) ${keys.cities.map((c) => `"${c} イベント ${ym}"`).join(" / ")}${weekend ? "，以及同地名 + 「蚤の市 OR フリーマーケット OR マルシェ OR 骨董市」" : "，以及同地名 + 「ワークショップ OR 体験 平日」"}
2) ${keys.venues.map((v) => `"${v} 企画展 OR 特別展 OR ワークショップ 2027"`).join(" / ")}
3) ${keys.malls.map((m) => `"${m} ポップアップ OR 催事 OR イベント ${ym}"`).join(" / ")}
優先來源：いこーよ、Walkerplus、神戸ジャーナル、岡山観光WEB、とっとり旅、フリマガイド、こくちーずプロ、各館與商場官網。

規則：
- 只列「目前已公開、日期確認包含 2027 年 ${day.date} 當天」且地點在上述任一站點 15 公里內的活動；查不到就回傳空陣列 []，嚴禁編造、嚴禁拿 2025／2026 的活動冒充。
- 每個活動給大約座標（lat,lon，查官網或地圖）。
- 只輸出 JSON 陣列，不加 markdown、不加任何中英文說明：
[{"title":"活動名（附日文原名）","venue":"場地名（供地圖定位）","lat":34.7,"lon":135.2,"date_time":"期間與時間","type":"特展／蚤之市／市集／快閃店／工作坊","highlight":"為什麼適合小學生或尋寶（30 字內）","source":"來源網站或官網關鍵字"}]`;
};
const parseEvents = (text) => {
  const t = (text || "").replace(/```json|```/g, "").trim();
  try { const m = t.match(/\[[\s\S]*\]/); if (m) { const a = JSON.parse(m[0]); if (Array.isArray(a)) return a.filter((x) => x && x.title); } } catch (e) {}
  return [];
};
const EventRadar = ({ tripData, close, openKeyModal, showToast, addCustomSpot, addShoppingItem, st, sim, go, organize, initialDay }) => {
  const [di, setDi] = useState(initialDay != null ? initialDay : sim ? sim.dayIdx : st.phase === "trip" ? st.dayIdx : 0);
  const [all, setAll] = useState(() => loadEvents());
  const [busy, setBusy] = useState(false);
  const day = tripData[di];
  const res = all[day.dayId];
  const run = async () => {
    if (!localStorage.getItem("gemini_api_key")) { openKeyModal(true); return; }
    if (!navigator.onLine) { showToast("沒有網路"); return; }
    haptic(); setBusy(true);
    try {
      const text = await generateGeminiContent(buildEventPrompt(day, di, tripData), null, true, { maxTokens: 8192, timeoutMs: 75000, thinking: true, thinkingBudget: 1024 });
      const list = parseEvents(text);
      const rawNote = list.length ? null : text.replace(/```json|```/g, "").trim();
      const next = { ...all, [day.dayId]: { list, at: Date.now(), raw: rawNote && !/^\[\s*\]$/.test(rawNote) ? rawNote.slice(0, 200) : null } };
      setAll(next); try { localStorage.setItem(EVENTS_KEY, JSON.stringify(next)); } catch (e) {}
    } catch (e) {
      if (/NO_API_KEY|BAD_API_KEY/.test(e.message)) openKeyModal(true);
      else showToast(e.message.startsWith("QUOTA") ? "Gemini 配額用完，請稍後再試" : "掃描失敗：" + e.message);
    }
    setBusy(false);
  };
  const nearestSid = (ev) => {
    if (!(ev.lat && ev.lon)) return null;
    let best = null, bd = 1e9;
    day.spots.forEach((sp) => { if (MINOR_RE.test(sp.name) || isHotel(sp.name)) return; const d = parseFloat(getDistanceFromLatLonInKm(ev.lat, ev.lon, sp.lat, sp.lon)); if (d < bd) { bd = d; best = sp; } });
    return best ? { sid: best.sid || best.id, name: best.name, km: bd } : null;
  };
  const insert = (ev) => {
    const near = nearestSid(ev);
    const sid = "c" + Date.now();
    const addFn = (dayId, spot) => (organize && organize.insertSpotAt ? organize.insertSpotAt(dayId, spot, spot.afterSid) : addCustomSpot(dayId, spot));
    addFn(day.dayId, {
      sid, name: "⭐ " + shortVenue(ev.venue || ev.title), lat: ev.lat || (near ? day.spots.find((x) => (x.sid || x.id) === near.sid).lat : day.spots[0].lat), lon: ev.lon || (near ? day.spots.find((x) => (x.sid || x.id) === near.sid).lon : day.spots[0].lon),
      desc: `${ev.venue && shortVenue(ev.venue) !== ev.venue ? ev.venue + "｜" : ""}${ev.title}｜${ev.date_time || ""}｜${ev.highlight || ""}｜來源：${ev.source || ""}`, defaultStay: "1 hr", afterSid: near ? near.sid : null, mapCode: "", ticket: { adult: 0, child: 0 }, custom: true, event: ev,
    });
    haptic(20);
    showToast(`已插進 Day ${di + 1}${near ? "・" + metroShort(near.name) + " 之後" : ""}`);
  };
  // 📋 複製地點：寫進剪貼簿（店名 @緯度,經度）並記在本機，之後按「＋ 加一站」會自動帶入
  const copyPlace = async (ev) => {
    const name = shortVenue(ev.venue || ev.title);
    const text = `${name}${ev.lat && ev.lon ? ` @${ev.lat},${ev.lon}` : ""}`;
    try { localStorage.setItem(CLIP_KEY, JSON.stringify({ name, lat: ev.lat || null, lon: ev.lon || null, full: ev.venue || ev.title, title: ev.title, at: Date.now(), dayId: day.dayId })); } catch (e) {}
    try { await navigator.clipboard.writeText(text); } catch (e) {}
    haptic(20); showToast("已複製地點：按當日路線頁右下角 ＋ 會自動帶入");
  };
  const toList = (ev) => {
    addShoppingItem(ev.title, "event", [ev.venue, ev.title].filter(Boolean).join(","), "📡", `${ev.date_time || ""} ${ev.highlight || ""}`.trim());
    haptic(20); showToast("已加進清單，到該站會提醒");
  };
  const card = { background: "#fff", borderRadius: 14, padding: 12, display: "flex", flexDirection: "column", gap: 6, border: `1px solid ${METRO.line}` };
  return (
    <Sheet title="📡 期間限定活動雷達" close={close}>
      <div style={{ fontSize: 12, color: METRO.sub, marginTop: -6 }}>用當天全部站點的座標當走廊，找 15 公里內或繞路 20 分內的特展、蚤之市、市集、快閃店。日本活動多在 1 月初才公布，建議 1/5 後再掃。</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
        {tripData.map((d, i) => (
          <button key={i} onClick={() => { haptic(); setDi(i); }}
            style={{ minHeight: 48, borderRadius: 12, border: di === i ? `3px solid ${METRO.colors[i]}` : `2px solid ${METRO.line}`, background: di === i ? METRO.tints[i] : "#fff", fontFamily: "inherit", fontWeight: 900, fontSize: 12, color: METRO.ink, padding: 0 }}>
            {d.date.replace(/\s*\(.*\)/, "")}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 13, fontWeight: 900 }}>{day.date}・{day.title}{res ? <span style={{ fontSize: 11, color: METRO.sub, fontWeight: 700 }}>・掃描於 {new Date(res.at).getMonth() + 1}/{new Date(res.at).getDate()}</span> : null}</div>
      <PillBtn dark onClick={run} style={{ opacity: busy ? 0.6 : 1 }}>{busy ? "掃描中…（約 20–40 秒）" : res ? "🔄 重新掃描這一天" : "📡 掃描這一天的活動"}</PillBtn>
      {res && res.list.length === 0 && <div style={{ fontSize: 13, color: METRO.sub }}>這天沒找到已公開的活動{res.raw && !/^\[\s*\]$/.test(res.raw) ? "：" + res.raw : ""}</div>}
      {res && res.list.map((ev, i) => {
        const near = nearestSid(ev);
        return (
          <div key={i} style={card}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ height: 20, padding: "0 7px", borderRadius: 10, background: METRO.tints[di], fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center" }}>{ev.type || "活動"}</span>
              <span style={{ fontSize: 14, fontWeight: 900, flex: 1 }}>{ev.title}</span>
            </div>
            <div style={{ fontSize: 12 }}>📍 {ev.venue}{near ? <span style={{ color: METRO.sub }}>・離 {metroShort(near.name)} {near.km.toFixed(1)} km</span> : null}</div>
            <div style={{ fontSize: 12, color: METRO.sub }}>🕘 {ev.date_time}</div>
            {ev.highlight && <div style={{ fontSize: 12, color: "#5A4300", background: "#FFF6E3", borderRadius: 8, padding: "6px 8px" }}>💡 {ev.highlight}</div>}
            {ev.source && <div style={{ fontSize: 11, color: METRO.sub }}>來源：{ev.source}</div>}
            <div style={{ display: "flex", gap: 6 }}>
              <PillBtn dark onClick={() => insert(ev)} style={{ minHeight: 44, fontSize: 12 }}>➕ 插進行程</PillBtn>
              <PillBtn onClick={() => copyPlace(ev)} style={{ minHeight: 44, fontSize: 12 }}>📋 複製地點</PillBtn>
              <PillBtn onClick={() => toList(ev)} style={{ minHeight: 44, fontSize: 12 }}>🛍️ 存清單</PillBtn>
              <a href={mapsSearchHere(ev.venue || ev.title)} target="_blank" rel="noreferrer" onClick={() => haptic()} style={{ minHeight: 44, padding: "0 12px", borderRadius: 12, border: `2px solid ${METRO.line}`, display: "flex", alignItems: "center", fontSize: 12, fontWeight: 900, color: METRO.ink, textDecoration: "none" }}>地圖</a>
            </div>
          </div>
        );
      })}
      <div style={{ fontSize: 11, color: METRO.sub }}>插進去的站在環狀圖和直線圖以 ⭐ 顯示，預設停留 1 小時，可在站點頁改或移除。AI 結果請以官網為準。</div>
    </Sheet>
  );
};

// ⚙️ 設定：金鑰、匯率、旅伴、資料備份（不常動的底層設定）
const BACKUP_KEYS = ["stays", "departures", "modes", "expenses", "trip_spot_tickets", "ticket_overrides", "shopping_list", "start_times", "checklist_state", "metro_intel", "metro_stores", "metro_arrivals", "metro_checkout", "metro_fuel", "metro_custom", "metro_order", "metro_skip", "metro_events", "twd_jpy_rate", "travelers"];
const SettingsSheet = ({ close, openKeyModal, twdJpyRate, setTwdJpyRate, showToast }) => {
  const [trav, setTrav] = useState(() => localStorage.getItem("travelers") || window.TRAVELERS || "");
  const [rate, setRate] = useState(String(twdJpyRate || ""));
  const hasKey = !!localStorage.getItem("gemini_api_key");
  const saveTrav = (v) => { setTrav(v); try { localStorage.setItem("travelers", v); } catch (e) {} };
  const saveRate = () => {
    const r = parseFloat(rate);
    if (r > 1 && r < 20) { setTwdJpyRate(r); localStorage.setItem("twd_jpy_rate", String(r)); localStorage.setItem("twd_jpy_rate_date", new Date().toDateString()); showToast("匯率已更新"); }
    else showToast("請輸入 1 台幣兌多少日圓，例如 4.6");
  };
  const exportData = () => {
    const obj = {}; BACKUP_KEYS.forEach((k) => { const v = localStorage.getItem(k); if (v != null) obj[k] = v; });
    const blob = new Blob([JSON.stringify({ v: 1, at: new Date().toISOString(), data: obj })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "sanin-trip-backup-" + new Date().toISOString().slice(0, 10) + ".json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importData = (file) => {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const o = JSON.parse(rd.result); const d = o.data || o;
        let n = 0; Object.keys(d).forEach((k) => { if (BACKUP_KEYS.includes(k)) { localStorage.setItem(k, d[k]); n++; } });
        showToast(`已還原 ${n} 項，重新載入中…`); setTimeout(() => location.reload(), 800);
      } catch (e) { showToast("檔案格式不對"); }
    };
    rd.readAsText(file);
  };
  // 🧾 合併家人的消費記錄：只加入對方 expenses 裡沒有的 id，不動其他資料（兩種備份格式都吃）
  const mergeExpenses = (file) => {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const o = JSON.parse(rd.result); const d = o.data || o;
        if (!d.expenses) { showToast("這個檔案裡沒有消費記錄"); return; }
        const theirs = JSON.parse(d.expenses); const mine = JSON.parse(localStorage.getItem("expenses") || "{}");
        let added = 0;
        Object.entries(theirs).forEach(([sid, recs]) => {
          if (!Array.isArray(recs)) return;
          const list = mine[sid] || []; const ids = new Set(list.map((r) => r.id));
          recs.forEach((r) => { if (r && !ids.has(r.id)) { list.push(r); added++; } });
          mine[sid] = list;
        });
        if (!added) { showToast("沒有新記錄可合併"); return; }
        localStorage.setItem("expenses", JSON.stringify(mine));
        showToast(`已合併 ${added} 筆，重新載入中…`); setTimeout(() => location.reload(), 800);
      } catch (e) { showToast("檔案格式不對"); }
    };
    rd.readAsText(file);
  };
  const resetTrip = () => {
    if (!window.confirm("清除所有行程紀錄（出發紀錄、停留時間、記帳、清單打勾、AI 查核）？金鑰會保留。")) return;
    BACKUP_KEYS.forEach((k) => localStorage.removeItem(k)); location.reload();
  };
  const row = { display: "flex", flexDirection: "column", gap: 6, padding: "10px 0", borderTop: `1px solid ${METRO.line}` };
  const input = { minHeight: 44, borderRadius: 12, border: `2px solid ${METRO.line}`, padding: "0 12px", fontSize: 14, fontFamily: "inherit", color: METRO.ink, background: "#fff", width: "100%", boxSizing: "border-box" };
  return (
    <Sheet title="設定" close={close}>
      <div style={{ fontSize: 12, color: METRO.sub, marginTop: -6 }}>不常改的底層設定。旅途工具在底部「更多」。</div>
      <div style={{ ...row, borderTop: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 900 }}>🔑 Gemini API 金鑰 <span style={{ fontSize: 11, color: hasKey ? "#0B5E36" : "#8A1C12", fontWeight: 700 }}>{hasKey ? "已設定" : "未設定（AI 查核、找賣家、估票價都需要）"}</span></div>
        <PillBtn onClick={() => { close(); openKeyModal(true); }}>{hasKey ? "更換金鑰" : "設定金鑰"}</PillBtn>
      </div>
      <div style={row}>
        <div style={{ fontSize: 13, fontWeight: 900 }}>💱 匯率（1 台幣 ＝ ? 日圓）<span style={{ fontSize: 11, color: METRO.sub, fontWeight: 700 }}>記帳換算用，每天自動更新（免金鑰公開匯率）</span></div>
        <div style={{ display: "flex", gap: 6 }}>
          <input type="number" inputMode="decimal" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} style={{ ...input, fontFamily: MONO }} />
          <PillBtn dark onClick={saveRate} style={{ flex: 0, padding: "0 16px" }}>儲存</PillBtn>
        </div>
      </div>
      <div style={row}>
        <div style={{ fontSize: 13, fontWeight: 900 }}>👥 旅伴 <span style={{ fontSize: 11, color: METRO.sub, fontWeight: 700 }}>AI 查核會依此給建議</span></div>
        <input value={trav} onChange={(e) => saveTrav(e.target.value)} placeholder="例：2 大 2 小（9 歲、10 歲男生）" style={input} />
      </div>
      <div style={row}>
        <div style={{ fontSize: 13, fontWeight: 900 }}>💾 資料備份 <span style={{ fontSize: 11, color: METRO.sub, fontWeight: 700 }}>換手機或清快取前先匯出</span></div>
        <div style={{ display: "flex", gap: 6 }}>
          <PillBtn onClick={exportData}>匯出 JSON</PillBtn>
          <label style={{ flex: 1, minHeight: 48, borderRadius: 12, border: `2px solid ${METRO.ink}`, background: "#fff", fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", color: METRO.ink }}>
            匯入還原<input type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => e.target.files[0] && importData(e.target.files[0])} />
          </label>
        </div>
        <label style={{ minHeight: 48, borderRadius: 12, border: `2px solid ${METRO.line}`, background: "#fff", fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
          🧾 合併家人的消費記錄<input type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => e.target.files[0] && mergeExpenses(e.target.files[0])} />
        </label>
        <div style={{ fontSize: 11, color: METRO.sub }}>「匯入還原」會覆蓋全部資料；「合併」只加入家人備份裡的消費記錄（依 ID 去重）。</div>
        <PillBtn onClick={resetTrip} style={{ borderColor: "#E2342F", color: "#E2342F" }}>重置行程紀錄</PillBtn>
      </div>
    </Sheet>
  );
};

// 🩹 順路補給：以「目前位置」在 Google 地圖搜尋（地圖自己定位，不需要本 App 的 GPS 權限）
const SOS_GROUPS = [
  { title: "🎮 小學生＆爸爸尋寶", items: [
    ["🧱", "玩具／樂高", "おもちゃ屋"], ["♻️", "二手店", "ホビーオフ"], ["🕵️", "駿河屋", "駿河屋"],
    ["✏️", "文具", "文房具店"], ["🎰", "扭蛋", "ガチャガチャ"], ["🛒", "唐吉訶德", "ドン・キホーテ"],
    ["🏬", "大型超市", "イオン"], ["🔧", "居家量販", "ホームセンター"],
  ] },
  { title: "🚗 自駕救急", items: [
    ["💊", "藥妝店", "ドラッグストア"], ["🏪", "超商・廁所", "コンビニ"], ["⛽", "加油站", "ガソリンスタンド"], ["🅿️", "停車場", "駐車場"],
  ] },
];
const mapsSearchHere = (q) => "https://www.google.com/maps/search/" + encodeURIComponent(q);
// ↩️ 返回鍵／手勢一律可逆：每個抽屜、整理模式、彈窗開啟時壓一層 history，返回時先關它，不會直接跳出 App
const NAV = { pending: 0, queue: [] };
window.addEventListener("popstate", () => {
  if (NAV.pending) { NAV.pending--; if (!NAV.pending) { const q = NAV.queue.splice(0); setTimeout(() => q.forEach((f) => f()), 0); } }
}, true);
const navBack = () => { NAV.pending++; history.back(); };
const navRun = (fn) => (NAV.pending ? NAV.queue.push(fn) : fn());
const useBackClose = (close) => {
  const ref = useRef(close); ref.current = close;
  useEffect(() => {
    const id = "s" + Math.random().toString(36).slice(2, 8);
    navRun(() => history.pushState({ ...(history.state || {}), sheet: id }, ""));
    const onPop = () => { if (!(history.state && history.state.sheet === id) && ref.current) { const f = ref.current; ref.current = null; f(); } };
    window.addEventListener("popstate", onPop);
    return () => { window.removeEventListener("popstate", onPop); if (history.state && history.state.sheet === id) navBack(); };
  }, []);
};
const BackCloser = ({ onClose }) => { useBackClose(onClose); return null; };
const Sheet = ({ title, close, children }) => { useBackClose(close); return (
  <div onClick={close} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 80, display: "flex", alignItems: "flex-end" }}>
    <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxHeight: "85dvh", overflowY: "auto", background: "#fff", borderRadius: "24px 24px 0 0", padding: "14px 16px calc(18px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 12, color: METRO.ink, fontFamily: "'Noto Sans TC', system-ui, sans-serif" }}>
      <div style={{ width: 40, height: 4, borderRadius: 2, background: METRO.past, alignSelf: "center" }} />
      <div style={{ fontSize: 17, fontWeight: 900 }}>{title}</div>
      {children}
    </div>
  </div>
); };
// ---- ⭐ 附近熱點：Google Places API (New) Nearby Search（按需查詢，只留在記憶體）----
const HOT_TYPES = ["museum", "aquarium", "zoo", "amusement_park", "amusement_center", "tourist_attraction", "park", "art_gallery", "bowling_alley", "shopping_mall", "playground", "water_park", "wildlife_park", "historical_landmark"];
const HOT_TYPES_SAFE = ["museum", "aquarium", "zoo", "amusement_park", "tourist_attraction", "park"];
const hotCache = new Map();
const hotLS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const hotSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
const hotMonth = () => new Date().toISOString().slice(0, 7);
const hotUsage = () => { try { const u = JSON.parse(hotLS("gPlacesUsage", "{}")); return u.m === hotMonth() ? u.n : 0; } catch (e) { return 0; } };
const hotAddUsage = () => hotSet("gPlacesUsage", JSON.stringify({ m: hotMonth(), n: hotUsage() + 1 }));
const hotKm = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r; return 6371 * Math.hypot(x, y); };
// 挖寶店用 Text Search（關鍵字比 Places 類型更準，例如「古着」「リサイクルショップ」）；每點一個分類查一次
// Google 偶爾把關鍵字當成地址，回傳「2-chōme-15-5 Achi」「2620-1 Senoo」這種門牌：名稱像地址的一律拿掉
const SS_ADDR = /^[\d０-９]+[-−‐－][\d０-９]|chōme|丁目[\d０-９]/i;
const TREASURE = [
  { k: "stationery", icon: "✏️", label: "文具", q: "文房具店" },
  // 在地文具：排除連鎖大店，留下像富士商会這種地方文具店、事務用品店、折扣文具店
  { k: "localstat", icon: "🏪", label: "在地文具", q: "文房具店 事務用品 文具 安い", ex: /ロフト|LOFT|ハンズ|HANDS|ダイソー|DAISO|無印|MUJI|セリア|Seria|キャンドゥ|イオン|AEON|ツタヤ|TSUTAYA|蔦屋|ジュンク|紀伊國屋|丸善|ブックオフ|BOOKOFF|ドン・?キホーテ|書店|ブックセンター|ホームセンター|ナフコ|コーナン|カインズ|DCM|ハウジングランド|モール|百貨店|天満屋|ガシャポン/i },
  { k: "craft", icon: "🧶", label: "手工藝品", q: "手作り 雑貨 工芸品 店" },
  { k: "market", icon: "🧺", label: "市集", q: "マルシェ 朝市 市場" },
  { k: "souvenir", icon: "🎁", label: "紀念品", q: "お土産 店" },
  { k: "outlet", icon: "🏷️", label: "即期出清", q: "訳あり 激安 アウトレット 店" },
  { k: "vintage", icon: "👕", label: "古著", q: "古着屋" },
  { k: "reuse", icon: "♻️", label: "二手", q: "リサイクルショップ 中古" },
  { k: "toy", icon: "🧸", label: "玩具・卡牌", q: "おもちゃ トレカ ホビー 店" },
  { k: "electronics", icon: "🔌", label: "電器行", q: "家電量販店" },
  { k: "drug", icon: "💊", label: "藥妝店", q: "薬局 ドラッグストア", qs: ["薬局 ドラッグストア", "ドラッグストアコスモス"] }, // 單查「ドラッグストア」Google 會當成地址；分兩次（一般＋コスモス）再合併 // マツキヨ、ココカラ、ツルハ、ウエルシア、スギ、コスモス、ダイコク…
  // Hard Off 集團＋BOOKOFF 系列：分兩次查再合併，只留這幾個品牌
  { k: "offbook", icon: "🔁", label: "Hard Off・Book Off", q: "ハードオフ オフハウス ホビーオフ", qs: ["ハードオフ オフハウス ホビーオフ", "ブックオフ BOOKOFF PLUS BOOKOFF SUPER BAZAAR"],
    inc: /ハードオフ|HARD ?OFF|オフハウス|OFF ?HOUSE|ホビーオフ|HOBBY ?OFF|ガレージオフ|GARAGE ?OFF|モードオフ|MODE ?OFF|ブックオフ|BOOK ?OFF|BOOKOFF/i }, // Bic Camera、Yamada、EDION、Joshin、K's、Yodobashi…
];
// 沿路找：給小學生的景點分類（Places Text Search）
const KIDS_CATS = [
  { k: "kids", icon: "👧", label: "小學生最愛", q: "子供 人気 遊び スポット", qs: ["子供 人気 遊び スポット", "観光スポット 家族 子供"] },
  { k: "museum", icon: "🔬", label: "博物館・科學館", q: "博物館 記念館 ミュージアム", qs: ["博物館 記念館 ミュージアム", "科学館 子供"] }, // 「科学館 博物館 子供」太窄，Day 3 只查得到 1 筆
  { k: "play", icon: "🛝", label: "公園・遊樂", q: "公園 大型遊具 アスレチック" },
  { k: "animal", icon: "🐧", label: "動物・水族館", q: "動物園 水族館 ふれあい" },
  { k: "craft", icon: "🎨", label: "體驗工房", q: "体験 工房 子供 手作り" },
  { k: "train", icon: "🚂", label: "鐵道・交通", q: "鉄道 展示 車両 博物館" },
  { k: "snow", icon: "⛄", label: "玩雪", q: "雪遊び ソリ 子供" },
];
// 🚗 Google 實際車程（Routes API）：每段路查一次存在這台裝置；有資料時時間軸、地圖都用 Google，沒有才用估算
const GR_KEY = "g_routes_v2";
let GR = null;
const grLoad = () => { if (!GR) { try { localStorage.removeItem("g_routes_v1"); GR = JSON.parse(localStorage.getItem(GR_KEY) || "{}"); } catch (e) { GR = {}; } } return GR; };
const grSave = () => { try { localStorage.setItem(GR_KEY, JSON.stringify(GR)); } catch (e) { /* 空間不足：只留記憶體 */ } };
const grKey = (a, b, mode) => mode + ":" + (+a.lat).toFixed(5) + "," + (+a.lon).toFixed(5) + ">" + (+b.lat).toFixed(5) + "," + (+b.lon).toFixed(5);
const gLegGet = (a, b, mode) => (a && b && typeof a.lat === "number" && typeof b.lat === "number") ? grLoad()[grKey(a, b, mode)] || null : null;
const gMin = (g) => Math.max(1, Math.ceil(g.s / 60));
const decodePolyline = (str) => { const out = []; let i = 0, lat = 0, lng = 0; while (i < str.length) { let b, sh = 0, r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); lat += r & 1 ? ~(r >> 1) : r >> 1; sh = 0; r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); lng += r & 1 ? ~(r >> 1) : r >> 1; out.push([lat / 1e5, lng / 1e5]); } return out; };
const GR_Q = { p: Promise.resolve(), inflight: {} };
const gLegFetch = (a, b, mode, depISO) => {
  const key = hotLS("gPlacesKey", "");
  if (!key || !a || !b || typeof a.lat !== "number" || typeof b.lat !== "number") return Promise.resolve(null);
  const k = grKey(a, b, mode);
  if (grLoad()[k]) return Promise.resolve(grLoad()[k]);
  if (GR_Q.inflight[k]) return GR_Q.inflight[k];
  const run = GR_Q.p.then(async () => {
    const body = { origin: { location: { latLng: { latitude: a.lat, longitude: a.lon } } }, destination: { location: { latLng: { latitude: b.lat, longitude: b.lon } } },
      travelMode: mode === "walk" ? "WALK" : "DRIVE", languageCode: "ja", units: "METRIC" };
    if (mode !== "walk") { body.routingPreference = "TRAFFIC_AWARE"; if (depISO && new Date(depISO) > new Date()) body.departureTime = depISO; }
    const go = (bd) => fetch("https://routes.googleapis.com/directions/v2:computeRoutes", { method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline" }, body: JSON.stringify(bd) });
    try {
      let r = await go(body), j = await r.json();
      if ((!r.ok || !(j.routes && j.routes[0])) && body.departureTime) { delete body.departureTime; r = await go(body); j = await r.json(); }
      let rt = r.ok && j.routes && j.routes[0];
      if (!rt || !rt.duration) return null;
      let pre = null, post = null;
      // 站點座標剛好落在高速公路上（例：星陵台的店緊貼神戸淡路鳴門道）→ Google 也會從高速公路出發、繞到淡路島。
      // 繞太遠時，在兩端 60／120 m 周圍各取 8 點，用 Route Matrix 一次比出最近的一般道路上下車點，再重查一次
      const straight = parseFloat(getDistanceFromLatLonInKm(a.lat, a.lon, b.lat, b.lon)) * 1000;
      if (mode !== "walk" && (rt.distanceMeters || 0) > straight * 1.8 + 1000) {
        const ring = (p0) => { const o = [p0]; [60, 120].forEach((rr) => { for (let q = 0; q < 8; q++) { const g = (q * Math.PI) / 4;
          o.push({ lat: p0.lat + (rr * Math.cos(g)) / 110540, lon: p0.lon + (rr * Math.sin(g)) / (111320 * Math.cos((p0.lat * Math.PI) / 180)) }); } }); return o; };
        const pa = ring(a), pb = ring(b), wp = (q) => ({ waypoint: { location: { latLng: { latitude: q.lat, longitude: q.lon } } } });
        try {
          const mr = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", { method: "POST",
            headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "originIndex,destinationIndex,distanceMeters,condition" },
            body: JSON.stringify({ origins: pa.map(wp), destinations: pb.map(wp), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" }) });
          const mj = await mr.json();
          let best = null;
          (Array.isArray(mj) ? mj : []).forEach((e) => { if (e.distanceMeters && (!best || e.distanceMeters < best.distanceMeters)) best = e; });
          if (best && best.distanceMeters < (rt.distanceMeters || 0) * 0.8) {
            const oa = pa[best.originIndex || 0], ob = pb[best.destinationIndex || 0];
            const b2 = { ...body, origin: wp(oa).waypoint, destination: wp(ob).waypoint };
            let r2 = await go(b2), j2 = await r2.json();
            if ((!r2.ok || !(j2.routes && j2.routes[0])) && b2.departureTime) { delete b2.departureTime; r2 = await go(b2); j2 = await r2.json(); }
            const rt2 = r2.ok && j2.routes && j2.routes[0];
            if (rt2 && rt2.duration && (rt2.distanceMeters || 0) < (rt.distanceMeters || 0) * 0.8) { rt = rt2; pre = [a.lat, a.lon]; post = [b.lat, b.lon]; }
          }
        } catch (e) { /* 比對失敗就用原本的路線 */ }
      }
      const v = { s: parseInt(rt.duration, 10) || 0, m: rt.distanceMeters || 0, p: (rt.polyline && rt.polyline.encodedPolyline) || "", t: Date.now(), pre, post };
      grLoad()[k] = v; grSave();
      try { window.dispatchEvent(new Event("groutes")); } catch (e) {}
      return v;
    } catch (e) { return null; }
  });
  GR_Q.p = run.then(() => new Promise((ok) => setTimeout(ok, 120)), () => null);
  GR_Q.inflight[k] = run.finally(() => { delete GR_Q.inflight[k]; });
  return GR_Q.inflight[k];
};
// 一天要查的路段（含 🅿️ 走回取車、⛽ 加油、🏨 飯店→第一站）
const dayLegsForGoogle = (day) => {
  const legs = []; const ok = (p) => p && typeof p.lat === "number";
  const dateISO = (() => { const m = (day.date || "").match(/(\d{1,2})\/(\d{1,2})/); return m ? `${window.TRIP_YEAR || 2027}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}` : null; })();
  const at = (hhmm) => (dateISO && hhmm ? `${dateISO}T${hhmm}:00+09:00` : null);
  if (day.startLeg && ok(day.spots[0])) legs.push({ a: day.startLeg, b: day.spots[0], mode: day.startLeg.mode, dep: at(day.startLeg.dep) });
  day.spots.forEach((x, i) => {
    const ns = x.nextStop, nx = day.spots[i + 1]; if (!ns || !nx || !ok(x)) return;
    const dep = x.time ? at(minutesToTimeStr(timeToMinutes(x.time) + parseStayDuration(x.stay || "0 min"))) : null;
    if (ns.backToCar) { legs.push({ a: x, b: ns.backToCar, mode: "walk", dep }); legs.push({ a: ns.backToCar, b: nx, mode: "car", dep }); }
    else if (ns.refuel) { legs.push({ a: x, b: ns.refuel, mode: "car", dep }); legs.push({ a: ns.refuel, b: nx, mode: "car", dep }); }
    else legs.push({ a: x, b: nx, mode: ns.mode === "walk" ? "walk" : "car", dep });
  });
  return legs.filter((l) => ok(l.a) && ok(l.b) && Math.abs(l.a.lat - l.b.lat) + Math.abs(l.a.lon - l.b.lon) > 0.0002);
};
const encodePolyline = (pts) => {
  let out = "", pLat = 0, pLon = 0;
  const enc = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  pts.forEach(([la, lo]) => { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); out += enc(a - pLat) + enc(b - pLon); pLat = a; pLon = b; });
  return out;
};
const alongCache = new Map();
// 加一站 › 沿今天路線找（熱門景點／挖寶店家）：一次查詢＝1 次 Places 額度
// ✅ 搜尋結果是否已在行程：80 m 內有行程站（同一棟樓也算），或 1.5 km 內有同名的站
const findInPlan = (p) => {
  if (!p || typeof p.lat !== "number" || !window.__planAll) return null;
  let best = null;
  const tok = ssTokens(p.name || "");
  window.__planAll().forEach((x) => {
    if (typeof x.lat !== "number") return;
    const d = parseFloat(getDistanceFromLatLonInKm(p.lat, p.lon, x.lat, x.lon)) * 1000;
    const nameOk = tok.length && d <= 1500 && ssScore(tok, x) >= 0.99;
    if (d <= 80 || nameOk) { const r = (x.skipped ? 1e6 : 0) + d; if (!best || r < best.r) best = { ...x, d: Math.round(d), r }; }
  });
  return best;
};
const planTag = (h) => h ? (h.skipped ? `↩︎ 已略過：Day ${h.di + 1} ${metroShort(h.name)}（可到那天最底下還原）` : `✅ 已在行程：Day ${h.di + 1} 第 ${h.n} 站 ${metroShort(h.name)}${h.d > 80 ? "" : h.d > 15 ? `（同一地點，相距 ${h.d} m）` : ""}`) : "";
const RouteFinder = ({ spots, cur, color, onPick }) => {
  const key = hotLS("gPlacesKey", "");
  const [mode, setMode] = useState(() => hotLS("alongMode", "sight"));
  const [cat, setCat] = useState(() => hotLS("alongCat", ""));
  const [maxMin, setMaxMin] = useState(() => +hotLS("alongMax", "20"));
  const [minR, setMinR] = useState(() => +hotLS("alongMinR", "4"));
  const [minN, setMinN] = useState(() => +hotLS("alongMinN", "50"));
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState(hotUsage());
  const [active, setActive] = useState(null);
  useEffect(() => { hotSet("alongMode", mode); hotSet("alongCat", cat); hotSet("alongMax", String(maxMin)); hotSet("alongMinR", String(minR)); hotSet("alongMinN", String(minN)); }, [mode, cat, maxMin, minR, minN]);
  const rest = spots.slice(Math.max(0, cur)).filter((x) => typeof x.lat === "number");
  const cats = mode === "sight" ? KIDS_CATS : TREASURE;
  const c = cats.find((x) => x.k === cat);
  const ck = mode + ":" + cat + ":" + rest.map((x) => x.lat.toFixed(3) + "," + x.lon.toFixed(3)).join(";");
  useEffect(() => {
    setList(null); setErr("");
    if (!key || !c || rest.length < 1) return;
    if (alongCache.has(ck)) { setList(alongCache.get(ck)); return; }
    let dead = false;
    (async () => {
      if (hotUsage() >= 1000 && !window.confirm("本月已查 " + hotUsage() + " 次，超過 Google 免費額度（1,000 次）後會開始計費。還要查嗎？")) return;
      setBusy(true);
      const FIELDS = "places.id,places.displayName,places.rating,places.userRatingCount,places.location,places.primaryTypeDisplayName,places.googleMapsUri";
      const lats = rest.map((x) => x.lat), lons = rest.map((x) => x.lon);
      const bias = rest.length === 1
        ? { circle: { center: { latitude: rest[0].lat, longitude: rest[0].lon }, radius: 15000 } }
        : { rectangle: { low: { latitude: Math.min(...lats) - 0.05, longitude: Math.min(...lons) - 0.05 }, high: { latitude: Math.max(...lats) + 0.05, longitude: Math.max(...lons) + 0.05 } } };
      const call = (body) => fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS }, body: JSON.stringify(body) });
      try {
        let r, j = { places: [] };
        const seenIds = new Set();
        for (const tq of (c.qs || [c.q])) {
          const base = { textQuery: tq, pageSize: 20, languageCode: "zh-TW", regionCode: "JP" };
          let r1 = rest.length > 1 ? await call({ ...base, searchAlongRouteParameters: { polyline: { encodedPolyline: encodePolyline(rest.map((x) => [x.lat, x.lon])) } } }) : await call({ ...base, locationBias: bias });
          hotAddUsage();
          let j1 = await r1.json();
          if (!r1.ok && rest.length > 1) { r1 = await call({ ...base, locationBias: bias }); hotAddUsage(); j1 = await r1.json(); } // 沿路參數不收就改用整段路線的範圍
          r = r1; if (!r1.ok) { j = j1; break; }
          (j1.places || []).forEach((pl) => { if (!seenIds.has(pl.id)) { seenIds.add(pl.id); j.places.push(pl); } });
        }
        if (c.inc) j.places = (j.places || []).filter((pl) => c.inc.test((pl.displayName && pl.displayName.text) || ""));
        if (!dead) setUsed(hotUsage());
        if (!r.ok) { if (!dead) setErr(((j.error && j.error.message) || "HTTP " + r.status).slice(0, 120)); }
        else {
          const kmF = (a, b) => parseFloat(getDistanceFromLatLonInKm(a.lat, a.lon, b.lat, b.lon));
          const out = (j.places || []).map((pl) => {
            const g = { lat: pl.location.latitude, lon: pl.location.longitude };
            let best = null;
            for (let i = 0; i < rest.length; i++) {
              const a = rest[i], b = rest[i + 1];
              const extra = b ? kmF(a, g) + kmF(g, b) - kmF(a, b) : kmF(a, g) * 2;
              if (isHotel(a.name) && b) continue;
              if (!best || extra < best.extra) best = { extra, after: a, before: b };
            }
            return { id: pl.id, name: (pl.displayName && pl.displayName.text) || "", rating: pl.rating || 0, n: pl.userRatingCount || 0,
              type: (pl.primaryTypeDisplayName && pl.primaryTypeDisplayName.text) || "", url: pl.googleMapsUri || "", ...g,
              min: best ? Math.round((best.extra / 40) * 60) : 999, after: best && best.after, before: best && best.before };
          });
          alongCache.set(ck, out); if (!dead) setList(out);
        }
      } catch (e) { if (!dead) setErr("連線失敗"); }
      if (!dead) setBusy(false);
    })();
    return () => { dead = true; };
  }, [key, ck]);
  const exRe = (TREASURE.find((t) => t.k === cat) || {}).ex;
  const shown = (list || []).filter((x) => x.min <= maxMin && x.rating >= minR && x.n >= minN && !(exRe && exRe.test(x.name)) && !SS_ADDR.test(x.name)).sort((a, b) => a.min - b.min || b.n - a.n).map((x) => ({ ...x, inPlan: findInPlan(x) }));
  const sel = { minHeight: 36, borderRadius: 10, border: `1px solid ${METRO.line}`, fontFamily: "inherit", fontSize: 13, padding: "0 4px", background: "#fff", color: METRO.ink };
  const tab = (on) => ({ flex: 1, minHeight: 40, borderRadius: 12, border: `2px solid ${on ? METRO.ink : METRO.line}`, background: on ? METRO.ink : "#fff", color: on ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 900 });
  const chip = (on) => ({ minHeight: 36, padding: "0 10px", borderRadius: 18, border: `2px solid ${on ? METRO.ink : METRO.line}`, background: on ? METRO.ink : "#fff", color: on ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 12, fontWeight: 700 });
  const cardRefs = useRef({});
  useEffect(() => { if (active && cardRefs.current[active]) cardRefs.current[active].scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [active]);
  if (!key) return <div style={{ fontSize: 12, color: METRO.sub, background: "#F7F4EE", borderRadius: 10, padding: "8px 10px" }}>要先存 Google Places 金鑰：到任一站點頁按「⭐ 附近熱點」貼上金鑰，回來就能沿路找。</div>;
  const numOf = (x) => (x ? spots.indexOf(x) + 1 : 0);
  const circ = (n) => <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 18, height: 18, padding: "0 3px", boxSizing: "border-box", borderRadius: 9, background: color, color: "#fff", fontFamily: MONO, fontSize: 11, fontWeight: 900, margin: "0 2px" }}>{n}</span>;
  const letter = (i) => String.fromCharCode(65 + (i % 26));
  return (
    <div className="rf-wrap" style={{ background: "#FBF9F5", border: `1px solid ${METRO.line}`, borderRadius: 14, padding: 10 }}>
      <style>{`.rf-wrap{display:flex;flex-direction:column;gap:8px}.rf-map{height:42vh;min-height:260px}
@media (min-width:820px){.rf-wrap{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:12px;align-items:start}.rf-mapcol{position:sticky;top:0}.rf-map{height:min(70vh,640px)}}`}</style>
      <div className="rf-mapcol" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <RouteFindMap spots={spots} cur={cur} color={color} items={shown} active={active} setActive={setActive} />
        <div style={{ fontSize: 11, color: METRO.sub }}>{circ("1")} 是今天的站序；橘色 A、B、C… 是搜尋結果。點字母看它插在哪兩站之間（黑色點線＝繞路路線）。</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 6 }}>
        <button onClick={() => { haptic(); setMode("sight"); setCat(""); setMinR(4); setMinN(50); }} style={tab(mode === "sight")} aria-pressed={mode === "sight"}>⭐ 熱門景點（小學生）</button>
        <button onClick={() => { haptic(); setMode("treasure"); setCat(""); setMinR(3.5); setMinN(20); }} style={tab(mode === "treasure")} aria-pressed={mode === "treasure"}>🛍️ 挖寶店家</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {cats.map((t) => <button key={t.k} onClick={() => { haptic(); setCat(t.k); }} style={chip(cat === t.k)} aria-pressed={cat === t.k}>{t.icon} {t.label}</button>)}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
        <label>繞路 ≤ <select value={maxMin} onChange={(e) => setMaxMin(+e.target.value)} style={sel}>{[5, 10, 20, 30, 60].map((v) => <option key={v} value={v}>{v} 分</option>)}</select></label>
        <label>評分 ≥ <select value={minR} onChange={(e) => setMinR(+e.target.value)} style={sel}>{[0, 3, 3.5, 4, 4.3].map((v) => <option key={v} value={v}>{v ? v.toFixed(1) : "不限"}</option>)}</select></label>
        <label>評論 ≥ <select value={minN} onChange={(e) => setMinN(+e.target.value)} style={sel}>{[0, 5, 20, 50, 100, 300, 1000].map((v) => <option key={v} value={v}>{v ? v.toLocaleString() : "不限"}</option>)}</select></label>
      </div>
      <div style={{ fontSize: 11, color: METRO.sub }}>{cur > 0 ? "從目前這站之後的路線找" : "沿今天整條路線找"}・依繞路時間排序・本月已查 {used}／1,000 次・資料來源：Google</div>
      {!c && <div style={{ fontSize: 13, color: METRO.sub }}>選一個分類開始找（每點一個分類查一次）。</div>}
      {err && <div style={{ fontSize: 12, color: "#B3261E", fontWeight: 700 }}>⚠️ {err}</div>}
      {busy && <div style={{ fontSize: 13, color: METRO.sub }}>沿路查詢中…</div>}
      {list && !busy && shown.length === 0 && <div style={{ fontSize: 13, color: METRO.sub }}>沒有符合條件的地點，可以放寬繞路時間、評分或評論數。</div>}
      {shown.map((x, i) => (
        <div key={x.id} ref={(el) => { cardRefs.current[x.id] = el; }} onClick={() => setActive(x.id)} style={{ display: "flex", gap: 8, alignItems: "center", background: active === x.id ? "#FFF3E6" : "#fff", border: `2px solid ${active === x.id ? "#E8710A" : METRO.line}`, borderRadius: 12, padding: "8px 10px", cursor: "pointer" }}>
          <span style={{ width: 26, height: 26, borderRadius: 13, background: "#E8710A", color: "#fff", fontWeight: 900, fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{letter(i)}</span>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            <a onClick={(e) => e.stopPropagation()} href={x.url || ("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(x.name))} target="_blank" rel="noreferrer" style={{ fontSize: 14, fontWeight: 900, color: METRO.ink, textDecoration: "none" }}>{x.name} ↗</a>
            <span style={{ fontSize: 12 }}>{x.n ? "⭐ " + x.rating.toFixed(1) + "（" + x.n.toLocaleString() + "）" : "尚無評分"}・{x.type || "地點"}</span>
            {x.inPlan && <span style={{ fontSize: 11, fontWeight: 900, color: x.inPlan.skipped ? "#8A5A00" : "#13804A", background: x.inPlan.skipped ? "#FFF6E3" : "#E6F4EA", borderRadius: 8, padding: "2px 6px", alignSelf: "flex-start" }}>{planTag(x.inPlan)}</span>}
            <span style={{ fontSize: 11, color: x.min <= 10 ? "#0B5E36" : "#8A5A00", fontWeight: 700 }}>繞路約 +{x.min} 分・插在{circ(numOf(x.after))}{x.after ? metroShort(x.after.name) : ""}之後{x.before ? <>，{circ(numOf(x.before))}{metroShort(x.before.name)} 之前</> : ""}</span>
          </div>
          <button onClick={(e) => { e.stopPropagation(); haptic(); if (x.inPlan && !x.inPlan.skipped && !window.confirm(planTag(x.inPlan) + "\n還要再加一次嗎？")) return; onPick(x); }} style={{ minHeight: 40, padding: "0 12px", borderRadius: 20, border: 0, opacity: x.inPlan && !x.inPlan.skipped ? 0.45 : 1, background: color, color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 900, flexShrink: 0 }}>{x.inPlan && !x.inPlan.skipped ? "已排入" : "＋ 選這個"}</button>
        </div>
      ))}
      </div>
    </div>
  );
};
// 加一站 › 沿路找的地圖：今天路線（號碼）＋搜尋結果（字母），選中的結果畫出繞路線
const RouteFindMap = ({ spots, cur, color, items, active, setActive }) => {
  const el = useRef(null);
  const mapRef = useRef(null);
  const layers = useRef({});
  const setActiveRef = useRef(setActive); setActiveRef.current = setActive;
  useEffect(() => {
    if (!el.current || typeof L === "undefined") return;
    const map = L.map(el.current, { scrollWheelZoom: true, wheelPxPerZoomLevel: 90 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    mapRef.current = map;
    layers.current = { route: L.layerGroup().addTo(map), res: L.layerGroup().addTo(map), hi: L.layerGroup().addTo(map), markers: {} };
    setTimeout(() => map.invalidateSize(), 60);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { map.invalidateSize(); if (layers.current.bounds) map.fitBounds(layers.current.bounds); }) : null;
    if (ro) ro.observe(el.current);
    return () => { if (ro) ro.disconnect(); map.remove(); mapRef.current = null; };
  }, []);
  const pin = (bg, txt, sz) => L.divIcon({ className: "", html: '<div style="width:' + sz + 'px;height:' + sz + 'px;border-radius:' + sz / 2 + 'px;background:' + bg + ';color:#fff;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.45);font:900 12px/' + (sz - 4) + 'px sans-serif;text-align:center">' + txt + "</div>", iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] });
  // 路線＋站號
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const g = layers.current.route; g.clearLayers();
    const pts = [];
    spots.forEach((x, i) => {
      if (typeof x.lat !== "number") return;
      const done = i < cur;
      pts.push([x.lat, x.lon]);
      L.marker([x.lat, x.lon], { icon: pin(done ? "#B8B2A7" : color, String(i + 1), 24), zIndexOffset: 500 }).addTo(g).bindTooltip((i + 1) + ". " + hotEsc(x.name), { direction: "top" });
    });
    const gen = (layers.current.gen = (layers.current.gen || 0) + 1);
    drawRoadLegs(g, buildRoadLegs(spots, null), color, () => mapRef.current === map && layers.current.gen === gen);
  }, [spots.map((x) => x.id).join(","), cur, color]);
  // 搜尋結果（字母）
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const g = layers.current.res; g.clearLayers(); layers.current.markers = {};
    const pts = spots.filter((x) => typeof x.lat === "number").map((x) => [x.lat, x.lon]);
    items.forEach((x, i) => {
      const m = L.marker([x.lat, x.lon], { icon: pin(x.inPlan && !x.inPlan.skipped ? "#8C8578" : "#E8710A", (x.inPlan && !x.inPlan.skipped ? "✓" : "") + String.fromCharCode(65 + (i % 26)), 26), zIndexOffset: x.inPlan ? 600 : 800 }).addTo(g);
      m.bindTooltip(String.fromCharCode(65 + (i % 26)) + ". " + hotEsc(x.name) + "（+" + x.min + " 分）", { direction: "top" });
      m.on("click", () => setActiveRef.current(x.id));
      layers.current.markers[x.id] = m;
      pts.push([x.lat, x.lon]);
    });
    layers.current.bounds = pts.length > 1 ? L.latLngBounds(pts).pad(0.08) : null;
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.08)); else if (pts.length) map.setView(pts[0], 12); else map.setView([35.0, 134.4], 8);
  }, [items.map((x) => x.id).join(","), spots.length]);
  // 選中的結果：畫「前一站 → 結果 → 下一站」繞路線
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const g = layers.current.hi; g.clearLayers();
    const x = items.find((y) => y.id === active); if (!x) return;
    const line = [x.after, x, x.before].filter((y) => y && typeof y.lat === "number").map((y) => [y.lat, y.lon]);
    if (line.length > 1) L.polyline(line, { color: "#1C1B19", weight: 5, opacity: 0.9, dashArray: "1 9", lineCap: "round" }).addTo(g);
    L.circleMarker([x.lat, x.lon], { radius: 20, color: "#1C1B19", weight: 3, fill: false }).addTo(g);
    const m = layers.current.markers[x.id]; if (m) m.openTooltip();
    if (!map.getBounds().contains([x.lat, x.lon])) map.panTo([x.lat, x.lon]);
  }, [active, items.map((y) => y.id).join(",")]);
  return <div ref={el} className="rf-map" style={{ width: "100%", borderRadius: 12, border: `2px solid ${METRO.line}`, overflow: "hidden" }} />;
};
const hotEsc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const HotMap = ({ spot, items, radius }) => {
  const el = useRef(null);
  useEffect(() => {
    if (!el.current || typeof L === "undefined") return;
    const map = L.map(el.current, { scrollWheelZoom: true, wheelPxPerZoomLevel: 90 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    const c = L.circle([spot.lat, spot.lon], { radius: radius * 1000, color: METRO.ink, weight: 1, fillOpacity: 0.04 }).addTo(map);
    L.marker([spot.lat, spot.lon], { icon: L.divIcon({ className: "", html: '<div style="font-size:26px;line-height:26px">📍</div>', iconSize: [26, 26], iconAnchor: [13, 24] }) })
      .addTo(map).bindPopup("<b>" + hotEsc(spot.name) + "</b><br>（目前這站）");
    const pts = [[spot.lat, spot.lon]];
    items.forEach((x, i) => {
      if (typeof x.lat !== "number") return;
      pts.push([x.lat, x.lon]);
      const html = '<div style="width:26px;height:26px;border-radius:13px;background:#E8710A;color:#fff;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);font:900 13px/22px sans-serif;text-align:center">' + (i + 1) + "</div>";
      const url = x.url || ("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(x.name));
      L.marker([x.lat, x.lon], { icon: L.divIcon({ className: "", html, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(map)
        .bindPopup("<b>" + (i + 1) + ". " + hotEsc(x.name) + "</b><br>" + (x.n ? "⭐ " + x.rating.toFixed(1) + "（" + x.n.toLocaleString() + " 則）" : "尚無評分") + "・" + x.km.toFixed(1) + " km<br><a href=\"" + hotEsc(url) + "\" target=\"_blank\" rel=\"noreferrer\">用 Google 地圖打開 ↗</a>");
    });
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.15)); else map.fitBounds(c.getBounds());
    setTimeout(() => map.invalidateSize(), 50);
    return () => map.remove();
  }, [spot.lat, spot.lon, radius, items.map((x) => x.id).join(",")]);
  return <div ref={el} style={{ height: "55vh", minHeight: 300, borderRadius: 14, border: `2px solid ${METRO.line}`, overflow: "hidden" }} />;
};
const HotspotSheet = ({ spot, close }) => {
  const [key, setKey] = useState(() => hotLS("gPlacesKey", ""));
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState(() => hotLS("hotMode", "sight"));
  const [cat, setCat] = useState(() => hotLS("hotCat", ""));
  const [radius, setRadius] = useState(() => +hotLS("hotRadius", "5"));
  const [minR, setMinR] = useState(() => +hotLS(mode === "sight" ? "hotMinR" : "hotMinR2", mode === "sight" ? "4" : "3.5"));
  const [minN, setMinN] = useState(() => +hotLS(mode === "sight" ? "hotMinN" : "hotMinN2", mode === "sight" ? "300" : "20"));
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState(hotUsage());
  const [view, setView] = useState(() => hotLS("hotView", "list"));
  useEffect(() => { hotSet("hotView", view); }, [view]);
  const ck = mode + ":" + (mode === "sight" ? "" : cat) + ":" + spot.lat.toFixed(4) + "," + spot.lon.toFixed(4) + "," + radius;
  useEffect(() => { // 兩種模式各自記住門檻（挖寶店評論通常少很多）
    setMinR(+hotLS(mode === "sight" ? "hotMinR" : "hotMinR2", mode === "sight" ? "4" : "3.5"));
    setMinN(+hotLS(mode === "sight" ? "hotMinN" : "hotMinN2", mode === "sight" ? "300" : "20"));
    hotSet("hotMode", mode);
  }, [mode]);
  useEffect(() => { hotSet("hotRadius", String(radius)); hotSet(mode === "sight" ? "hotMinR" : "hotMinR2", String(minR)); hotSet(mode === "sight" ? "hotMinN" : "hotMinN2", String(minN)); hotSet("hotCat", cat); }, [radius, minR, minN, cat]);
  useEffect(() => {
    setList(null); setErr("");
    if (!key || (mode === "treasure" && !cat)) return;
    if (hotCache.has(ck)) { setList(hotCache.get(ck)); return; }
    let dead = false;
    const FIELDS = "places.id,places.displayName,places.rating,places.userRatingCount,places.location,places.primaryTypeDisplayName,places.googleMapsUri";
    const run = async (types) => {
      setBusy(true); setErr("");
      if (hotUsage() >= 1000 && !window.confirm("本月已查 " + hotUsage() + " 次，超過 Google 免費額度（1,000 次）後會開始計費。還要查嗎？")) { setBusy(false); return; }
      try {
        const center = { latitude: spot.lat, longitude: spot.lon };
        const t = TREASURE.find((x) => x.k === cat);
        const r = mode === "sight"
          ? await fetch("https://places.googleapis.com/v1/places:searchNearby", { method: "POST",
              headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
              body: JSON.stringify({ includedTypes: types, maxResultCount: 20, rankPreference: "POPULARITY", languageCode: "zh-TW",
                locationRestriction: { circle: { center, radius: radius * 1000 } } }) })
          : null;
        let j, rr = r;
        if (mode === "sight") { hotAddUsage(); j = await r.json(); }
        else {
          j = { places: [] }; const seenIds = new Set();
          for (const tq of (t.qs || [t.q])) {
            rr = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST",
              headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
              body: JSON.stringify({ textQuery: tq, pageSize: 20, languageCode: "zh-TW", regionCode: "JP",
                locationBias: { circle: { center, radius: Math.min(radius, 50) * 1000 } } }) });
            hotAddUsage();
            const j1 = await rr.json();
            if (!rr.ok) { j = j1; break; }
            (j1.places || []).forEach((pl) => { if (!seenIds.has(pl.id)) { seenIds.add(pl.id); j.places.push(pl); } });
          }
          if (rr.ok && t.inc) j.places = j.places.filter((pl) => t.inc.test((pl.displayName && pl.displayName.text) || ""));
        }
        if (!dead) setUsed(hotUsage());
        const r2 = rr;
        if (!r2.ok) {
          const msg = (j.error && j.error.message) || "HTTP " + r2.status;
          if (mode === "sight" && /type/i.test(msg) && types !== HOT_TYPES_SAFE) return run(HOT_TYPES_SAFE);
          if (!dead) setErr(msg.slice(0, 120));
        } else {
          const out = (j.places || []).map((pl) => ({ id: pl.id, name: (pl.displayName && pl.displayName.text) || "", rating: pl.rating || 0, n: pl.userRatingCount || 0,
            type: (pl.primaryTypeDisplayName && pl.primaryTypeDisplayName.text) || "", url: pl.googleMapsUri || "",
            lat: pl.location.latitude, lon: pl.location.longitude,
            km: hotKm(spot.lat, spot.lon, pl.location.latitude, pl.location.longitude) })).filter((x) => x.km <= radius + 0.5);
          hotCache.set(ck, out); if (!dead) setList(out);
        }
      } catch (e) { if (!dead) setErr("連線失敗"); }
      if (!dead) setBusy(false);
    };
    run(HOT_TYPES);
    return () => { dead = true; };
  }, [key, ck]);
  const exRe = mode === "treasure" ? (TREASURE.find((t) => t.k === cat) || {}).ex : null;
  const shown = (list || []).filter((x) => x.rating >= minR && x.n >= minN && !(exRe && exRe.test(x.name)) && !SS_ADDR.test(x.name)).sort((a, b) => (mode === "sight" ? b.n - a.n : a.km - b.km)).map((x) => ({ ...x, inPlan: findInPlan(x) }));
  const sel = { minHeight: 40, borderRadius: 10, border: `1px solid ${METRO.line}`, fontFamily: "inherit", fontSize: 14, padding: "0 6px", background: "#fff", color: METRO.ink };
  const tab = (on) => ({ flex: 1, minHeight: 44, borderRadius: 12, border: `2px solid ${on ? METRO.ink : METRO.line}`, background: on ? METRO.ink : "#fff", color: on ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 14, fontWeight: 900 });
  const chip = (on) => ({ minHeight: 40, padding: "0 12px", borderRadius: 20, border: `2px solid ${on ? METRO.ink : METRO.line}`, background: on ? METRO.ink : "#fff", color: on ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 700 });
  return (
    <Sheet title={"⭐ 附近熱點・" + metroShort(spot.name)} close={close}>
      {!key ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 13, color: METRO.sub }}>貼上 Google Places API 金鑰（網站專用那組）。金鑰只存在這支手機的瀏覽器，不會上傳。</div>
          <input type="password" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Places API 金鑰" aria-label="Places API 金鑰" style={{ ...sel, padding: "0 10px" }} />
          <button onClick={() => { const k = draft.trim(); if (!k) return; hotSet("gPlacesKey", k); setKey(k); setDraft(""); }} style={{ minHeight: 44, borderRadius: 12, border: 0, background: METRO.ink, color: "#fff", fontFamily: "inherit", fontWeight: 900 }}>儲存金鑰</button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => { haptic(); setMode("sight"); }} style={tab(mode === "sight")} aria-pressed={mode === "sight"}>⭐ 熱門景點</button>
            <button onClick={() => { haptic(); setMode("treasure"); }} style={tab(mode === "treasure")} aria-pressed={mode === "treasure"}>🛍️ 挖寶店家</button>
          </div>
          {mode === "treasure" && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {TREASURE.map((t) => <button key={t.k} onClick={() => { haptic(); setCat(t.k); }} style={chip(cat === t.k)} aria-pressed={cat === t.k}>{t.icon} {t.label}</button>)}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
            <label>範圍 <select value={radius} onChange={(e) => setRadius(+e.target.value)} style={sel}>{[1, 3, 5, 10, 20].map((v) => <option key={v} value={v}>{v} km</option>)}</select></label>
            <label>評分 ≥ <select value={minR} onChange={(e) => setMinR(+e.target.value)} style={sel}>{[0, 3, 3.5, 4, 4.3, 4.5].map((v) => <option key={v} value={v}>{v ? v.toFixed(1) : "不限"}</option>)}</select></label>
            <label>評論 ≥ <select value={minN} onChange={(e) => setMinN(+e.target.value)} style={sel}>{[0, 5, 20, 50, 100, 300, 1000, 3000].map((v) => <option key={v} value={v}>{v ? v.toLocaleString() : "不限"}</option>)}</select></label>
          </div>
          <div style={{ fontSize: 12, color: METRO.sub }}>本月已查 {used}／1,000 次（免費額度）・評分與評論數資料來源：Google{mode === "treasure" ? "・依距離排序" : "・依評論數排序"}</div>
          {mode === "treasure" && !cat && <div style={{ fontSize: 14, color: METRO.sub }}>選一個分類開始找（每點一個分類查一次）。</div>}
          {err && <div style={{ fontSize: 13, color: "#B3261E", fontWeight: 700 }}>⚠️ {err}</div>}
          {busy && <div style={{ fontSize: 14, color: METRO.sub }}>查詢中…</div>}
          {list && !busy && shown.length === 0 && <div style={{ fontSize: 14, color: METRO.sub }}>這個範圍內沒有符合門檻的地點，可以調低評分、評論數或放大範圍。</div>}
          {shown.length > 0 && (
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { haptic(); setView("list"); }} style={chip(view === "list")} aria-pressed={view === "list"}>☰ 清單</button>
              <button onClick={() => { haptic(); setView("map"); }} style={chip(view === "map")} aria-pressed={view === "map"}>🗺️ 地圖</button>
            </div>
          )}
          {view === "map" && shown.length > 0 && <HotMap spot={spot} items={shown} radius={radius} />}
          {view === "map" && shown.length > 0 && <div style={{ fontSize: 12, color: METRO.sub }}>點橘色號碼看店名，再點連結用 Google 地圖打開。號碼對應下方清單。</div>}
          {shown.map((x, i) => {
            const url = x.url || ("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(x.name));
            const ip = x.inPlan, inAct = ip && !ip.skipped;
            return (
            <div key={x.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 14px", borderRadius: 14, border: `2px solid ${METRO.line}`, color: METRO.ink, background: inAct ? "#F6F4F0" : "#fff" }}>
              <a href={url} target="_blank" rel="noreferrer" onClick={() => haptic()} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4, textDecoration: "none", color: METRO.ink }}>
                <span style={{ fontSize: 16, fontWeight: 900 }}>{i + 1}. {x.name} ↗</span>
                {ip && <span style={{ fontSize: 12, fontWeight: 900, color: ip.skipped ? "#8A5A00" : "#13804A", background: ip.skipped ? "#FFF6E3" : "#E6F4EA", borderRadius: 8, padding: "2px 6px", alignSelf: "flex-start" }}>{planTag(ip)}</span>}
                <span style={{ fontSize: 13 }}>{x.n ? "⭐ " + x.rating.toFixed(1) + "（" + x.n.toLocaleString() + " 則評論）" : "尚無評分"}・{x.type || "店家"}・{x.km.toFixed(1)} km</span>
              </a>
              {ip && ip.skipped ? (
                <button onClick={() => { haptic(); if (window.__planToggleSkip) { window.__planToggleSkip(ip.sid); setList((l) => [...(l || [])]); window.__metroToast && window.__metroToast(`已還原到 Day ${ip.di + 1}`); } }}
                  style={{ flexShrink: 0, minHeight: 42, padding: "0 14px", borderRadius: 21, border: "2px solid #E89B00", background: "#fff", color: "#8A5A00", fontWeight: 900, fontFamily: "inherit", fontSize: 13 }}>↩︎ 還原</button>
              ) : (
                <button onClick={() => {
                    haptic();
                    if (inAct && !window.confirm(planTag(ip) + "\n還要再加一次嗎？")) return;
                    const here = window.__planAll && window.__planAll().find((y) => y.sid === spot.sid && !y.skipped);
                    if (!here || !window.__planInsert) { window.__metroToast && window.__metroToast("找不到這一站，請從「➕ 加一站」加入"); return; }
                    const dayId = window.RAW_KML_DATA[here.di].dayId;
                    window.__planInsert(dayId, { sid: "c" + Date.now(), name: "⭐ " + x.name, lat: x.lat, lon: x.lon, desc: (x.type || "") + "（從附近熱點加入）", defaultStay: "40 min", mapCode: "", ticket: { adult: 0, child: 0 } }, spot.sid);
                    setList((l) => [...(l || [])]);
                    window.__metroToast && window.__metroToast(`已加入 Day ${here.di + 1}：插在「${metroShort(spot.name)}」之後，停留 40 分`);
                  }}
                  style={{ flexShrink: 0, minHeight: 42, padding: "0 14px", borderRadius: 21, border: 0, background: inAct ? "#B8B2A7" : METRO.ink, color: "#fff", fontWeight: 900, fontFamily: "inherit", fontSize: 13 }}>{inAct ? "已排入" : "＋ 加入"}</button>
              )}
            </div>
            );
          })}
          <button onClick={() => { if (window.confirm("要刪除這支手機上儲存的金鑰嗎？")) { hotSet("gPlacesKey", null); setKey(""); setList(null); } }} style={{ minHeight: 40, borderRadius: 12, border: `1px solid ${METRO.line}`, background: "#fff", color: METRO.sub, fontFamily: "inherit", fontSize: 13 }}>⚙️ 更換／刪除金鑰</button>
        </>
      )}
    </Sheet>
  );
};
const SosSheet = ({ close }) => (
  <Sheet title="周邊搜・順路找" close={close}>
    <div style={{ fontSize: 12, color: METRO.sub }}>用目前位置在 Google 地圖搜最近的店，開車時請讓副駕操作</div>
    {SOS_GROUPS.map((g) => (
      <div key={g.title} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 900 }}>{g.title}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
          {g.items.map(([ic, name, q]) => (
            <a key={q} href={mapsSearchHere(q)} target="_blank" rel="noreferrer" onClick={() => haptic()}
              style={{ minHeight: 52, borderRadius: 14, border: `2px solid ${METRO.line}`, background: "#fff", display: "flex", alignItems: "center", gap: 10, padding: "0 12px", textDecoration: "none", color: METRO.ink }}>
              <span style={{ fontSize: 22 }}>{ic}</span>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><span style={{ fontSize: 14, fontWeight: 900 }}>{name}</span><span style={{ fontSize: 11, color: METRO.sub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{q}</span></span>
            </a>
          ))}
        </div>
      </div>
    ))}
    <div style={{ fontSize: 11, color: METRO.sub }}>日本緊急電話：警察 110・救護車／消防 119。租車故障請打 ORIX 078-261-0543（免付費 0120-29-1543）。</div>
  </Sheet>
);
const CHECKOUT_ITEMS = ["護照・錢包", "車鑰匙・ETC 卡", "充電線・行動電源", "小孩外套・手套", "冰箱裡的食物", "浴室・榻榻米上的東西", "停車場付費／取車"];
const HotelSheet = ({ dayIdx, close, tripData }) => {
  const hotels = window.HOTEL_INFO || [];
  const tonight = hotels[dayIdx] || null;
  const last = dayIdx > 0 ? hotels[dayIdx - 1] : null;
  const [checked, setChecked] = useState(() => { try { return JSON.parse(localStorage.getItem("metro_checkout") || "{}"); } catch (e) { return {}; } });
  const key = (i) => dayIdx + "-" + i;
  const toggle = (i) => setChecked((p) => { const n = { ...p, [key(i)]: !p[key(i)] }; try { localStorage.setItem("metro_checkout", JSON.stringify(n)); } catch (e) {} return n; });
  const HotelCard = ({ h, label, color }) => h ? (
    <div style={{ background: "#F7F4EE", borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ height: 22, padding: "0 8px", borderRadius: 11, background: color, color: "#fff", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center" }}>{label}</span>
        <span style={{ fontSize: 12, color: METRO.sub }}>{h.day}</span>
      </div>
      <div style={{ fontSize: 16, fontWeight: 900 }}>{h.name}</div>
      <div style={{ fontSize: 12, color: METRO.sub, userSelect: "all" }}>{h.jpName}<br />{h.jpAddress}</div>
      {h.booking ? (
        <div style={{ fontSize: 12, lineHeight: "19px", background: "#fff", borderRadius: 10, padding: "6px 10px" }}>
          ✅ 已訂（{h.booking.via}）・{h.booking.room}<br />入住 {h.booking.checkIn} 起・退房 {h.booking.checkOut} 前{h.booking.price ? "・¥" + h.booking.price.toLocaleString() : ""}<br />{h.booking.pay}・{h.booking.cancelBy}
        </div>
      ) : (
        <div style={{ fontSize: 12, fontWeight: 900, color: "#8A1C12", background: "#FFD2CC", borderRadius: 10, padding: "6px 10px" }}>❗ 尚未訂房</div>
      )}
      {h.note && <div style={{ fontSize: 12, color: "#5A4300", background: "#FFF6E3", borderRadius: 10, padding: "6px 10px" }}>{h.note}</div>}
      <div style={{ display: "flex", gap: 6 }}>
        {h.tel && <PillBtn dark href={"tel:" + h.tel.replace(/-/g, "")}>📞 {h.tel}</PillBtn>}
        <PillBtn href={mapsDir(h.lat, h.lon)}>導航過去</PillBtn>
      </div>
    </div>
  ) : null;
  return (
    <Sheet title="飯店快捷" close={close}>
      <HotelCard h={tonight} label="今晚" color="#7B52AE" />
      <HotelCard h={last} label="昨晚（折返拿東西）" color="#5E584E" />
      {!tonight && !last && <div style={{ fontSize: 13 }}>今天沒有住宿（回程日）</div>}
      {last && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ fontSize: 13, fontWeight: 900, marginBottom: 4 }}>退房檢查</div>
          {CHECKOUT_ITEMS.map((t, i) => (
            <button key={i} onClick={() => { haptic(); toggle(i); }} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, border: 0, background: "transparent", padding: 0, fontFamily: "inherit", textAlign: "left", color: METRO.ink }}>
              <span style={{ width: 22, height: 22, boxSizing: "border-box", borderRadius: 6, border: `2px solid ${checked[key(i)] ? "#13804A" : "#C9C3B8"}`, background: checked[key(i)] ? "#13804A" : "#fff", color: "#fff", fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center" }}>{checked[key(i)] ? "✓" : ""}</span>
              <span style={{ fontSize: 14, textDecoration: checked[key(i)] ? "line-through" : "none", color: checked[key(i)] ? "#8C8578" : METRO.ink }}>{t}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
};
// Day 6 還車倒數：進入最後一天且剩下 ≤3 站（或已過 12:00）時啟用
const returnMode = (st, tripData) => {
  if (st.phase !== "trip") return null;
  const last = tripData.length - 1;
  if (st.dayIdx !== last) return null;
  const spots = tripData[last].spots;
  const ret = spots.findIndex((s) => /還車/.test(s.name));
  if (ret < 0) return null;
  if (!(ret - st.spotIdx <= 3 || st.nowMin >= 12 * 60)) return null;
  const retTime = (window.CAR_RENTAL_INFO && window.CAR_RENTAL_INFO.returnTime) || "17:00";
  const left = timeToMinutes(retTime) - st.nowMin;
  return { retIdx: ret, retTime, left, spot: spots[ret] };
};
// ☁️ 行程同步狀態列＋設定
const PlanSyncChip = ({ ps, showToast }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [name, setName] = useState(() => hotLS("sync_name", ""));
  const st = ps.status;
  const lastApplied = useRef(st.applied || 0);
  useEffect(() => { if (st.applied && st.applied !== lastApplied.current) { lastApplied.current = st.applied; showToast && showToast("☁️ 已同步其他裝置的行程修改"); } }, [st.applied]);
  const color = st.state === "err" ? "#B3261E" : st.state === "warn" ? "#8A5A00" : st.state === "ok" ? "#0B5E36" : METRO.sub;
  return (
    <>
      <button onClick={() => { haptic(); if (ps.code) ps.syncNow(); else setOpen(true); }}
        style={{ margin: "0 16px 8px", minHeight: 40, borderRadius: 20, border: `1px solid ${METRO.line}`, background: "#fff", color, fontFamily: "inherit", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, padding: "0 12px", textAlign: "left" }}>
        <span style={{ flex: 1 }}>{ps.code ? "☁️ 行程同步：" + (st.text || "準備中") : "☁️ 開啟行程同步（手機、電腦共用同一份行程）"}</span>
        {ps.code && <span onClick={(e) => { e.stopPropagation(); haptic(); setOpen(true); }} style={{ fontSize: 16, padding: "4px 2px", color: METRO.sub }} aria-label="同步設定" role="button">⚙️</span>}
      </button>
      {open && (
        <Sheet title="☁️ 行程同步" close={() => setOpen(false)}>
          <div style={{ fontSize: 13, color: METRO.ink, lineHeight: "20px" }}>同步的內容：站點順序、加的站、略過、停留時間、每天出發時間。每台裝置輸入<b>同一組家庭密碼</b>就會自動互通（開 App、切回來、改行程後都會同步）。</div>
          <div style={{ fontSize: 12, color: "#8A5A00", background: "#FFF6E3", borderRadius: 10, padding: "8px 10px", lineHeight: "18px" }}>⚠️ 請先在「行程是對的那台」開啟（雲端還沒有資料時，這台的行程會成為雲端版本）；之後加入的裝置會整份改成雲端版本，原本在那台的修改不會上傳。<br />密碼至少 6 個字，第一次用的密碼會被記住，之後只接受同一組。</div>
          {!ps.code ? (
            <>
              <input type="password" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="家庭密碼（至少 6 個字）" aria-label="家庭密碼" style={{ minHeight: 44, borderRadius: 12, border: `2px solid ${METRO.ink}`, padding: "0 12px", fontSize: 15, fontFamily: "inherit" }} />
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="這台裝置的名字（例：爸爸手機）" aria-label="裝置名字" style={{ minHeight: 44, borderRadius: 12, border: `1px solid ${METRO.line}`, padding: "0 12px", fontSize: 14, fontFamily: "inherit" }} />
              <button onClick={() => { const c = draft.trim(); if (c.length < 6) { showToast && showToast("密碼至少 6 個字"); return; } hotSet("sync_name", name.trim() || null); ps.setCode(c); setDraft(""); setOpen(false); }}
                style={{ minHeight: 48, borderRadius: 14, border: 0, background: METRO.ink, color: "#fff", fontFamily: "inherit", fontSize: 15, fontWeight: 900 }}>開啟同步</button>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13 }}>狀態：<span style={{ color, fontWeight: 700 }}>{st.text || "準備中"}</span></div>
              <button onClick={() => { haptic(); ps.syncNow(); }} style={{ minHeight: 48, borderRadius: 14, border: 0, background: METRO.ink, color: "#fff", fontFamily: "inherit", fontSize: 15, fontWeight: 900 }}>立即同步</button>
              <button onClick={() => { if (window.confirm("這台裝置要停止同步嗎？（行程會留在這台，不會刪除）")) { ps.setCode(""); setOpen(false); } }} style={{ minHeight: 44, borderRadius: 14, border: `1px solid ${METRO.line}`, background: "#fff", color: METRO.sub, fontFamily: "inherit", fontSize: 13 }}>這台停止同步／更換密碼</button>
            </>
          )}
        </Sheet>
      )}
    </>
  );
};
const RingHome = ({ openSearch, planSync, openExpenseTable, tripData, st, now, go, gpsOn, gps, enableGps, openSettings, openSim, shoppingList, sim, delay, openKeyModal, twdJpyRate, setTwdJpyRate, showToast }) => {
  const [sheet, setSheet] = useState(null); // "sos" | "hotel"
  const rm = returnMode(st, tripData);
  const [fuelDone, setFuelDone] = useState(() => localStorage.getItem("metro_fuel") === "1");
  const { flat } = st;
  const N = flat.length;
  const P = ringGeom.P;
  const step = P / N;
  const sAt = (g) => step * (g + 0.5);
  const curG = st.globalIndex(st.dayIdx, st.spotIdx);
  const dayRanges = tripData.map((d, di) => {
    const a = st.globalIndex(di, 0), b = st.globalIndex(di, d.spots.length - 1);
    return { s0: step * a, s1: step * (b + 1) };
  });
  const today = tripData[st.dayIdx];
  const spots = today.spots;
  const cur = spots[st.spotIdx];
  const next = spots[st.spotIdx + 1];
  const curPt = ringGeom.at(sAt(curG) + (st.moving ? step / 2 : 0));
  const pct = (v, tot) => (v / tot) * 100 + "%";
  const lunchLeg = findLunchLeg(spots);
  const dinner = dinnerStops(spots, st.spotIdx);
  const shopCount = shoppingList.filter((x) => !x.bought).length;
  const matchHere = shoppingList.filter((x) => !x.bought && x.keywords?.some((k) => (cur?.name || "").toLowerCase().includes(k.toLowerCase())));
  const isPre = st.phase === "pre", isDone = st.phase === "done";
  const color = METRO.colors[st.dayIdx];
  const dateLabel = `${now.getMonth() + 1}/${now.getDate()} ${hhmm(now)}`;
  const doneCount = isPre ? 0 : st.spotIdx;

  // 標籤：住宿（轉乘站）＋起點
  const labels = [];
  tripData.forEach((d, di) => {
    const h = hotelIndex(d.spots);
    if (h >= 0) {
      const info = (window.HOTEL_INFO || [])[di];
      labels.push({ g: st.globalIndex(di, h), text: info ? info.location : metroShort(d.spots[h].name), hotel: true });
    }
  });
  labels.push({ g: 0, text: "神戶機場", start: true });

  const segColor = (di) => {
    if (isDone) return METRO.colors[di];
    if (isPre) return METRO.colors[di];
    if (di < st.dayIdx) return METRO.past;
    return METRO.colors[di];
  };

  const ringLabelEl = (lb, i) => {
    const p = ringGeom.at(sAt(lb.g));
    const ox = p.x + p.nx * 14, oy = p.y + p.ny * 14;
    const anchor = Math.abs(p.nx) > 0.5 ? (p.nx < 0 ? "end" : "start") : "middle";
    const dy = Math.abs(p.ny) > 0.5 ? (p.ny > 0 ? 12 : -4) : 4;
    return (
      <text key={"lb" + i} x={ox} y={oy + dy} textAnchor={anchor} fontSize="11" fontWeight="700" fill={METRO.ink}
        style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 3, strokeLinejoin: "round" }}>
        {lb.text}
      </text>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "calc(100dvh - 88px)", paddingBottom: 8 }}>
      {/* 頂部列 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "calc(10px + env(safe-area-inset-top)) 16px 8px" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 900 }}>{window.APP_TITLE || "旅程"}</div>
          <div style={{ fontSize: 12, color: METRO.sub }}>
            {isPre ? `今天 ${now.getMonth() + 1}/${now.getDate()}・還有 ${st.days} 天出發`
              : isDone ? "旅程完成・全線 6 條到站"
              : `${dateLabel}・Day ${st.dayIdx + 1} / ${tripData.length}・全程第 ${curG + 1} / ${N} 站`}
          </div>
        </div>
        <button aria-label="重新定位" onClick={enableGps}
          style={{ width: 48, height: 48, borderRadius: 24, border: `2px solid ${gpsOn ? "#1767B3" : METRO.ink}`, background: gpsOn ? "#EAF2FB" : "#fff", color: gpsOn ? "#1767B3" : METRO.ink, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.5" fill="currentColor" /><path d="M12 1v3M12 20v3M1 12h3M20 12h3" /></svg>
        </button>
        <button aria-label="設定" onClick={() => { haptic(); setSheet("settings"); }}
          style={{ width: 48, height: 48, borderRadius: 24, border: `2px solid ${METRO.line}`, background: "#fff", color: METRO.sub, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        </button>
      </div>

      {planSync && <PlanSyncChip ps={planSync} showToast={showToast} />}
      {openSearch && <button onClick={() => { haptic(); openSearch(); }} style={{ margin: "0 16px 8px", minHeight: 40, borderRadius: 20, border: `1px solid ${METRO.line}`, background: "#fff", color: METRO.ink, fontFamily: "inherit", fontSize: 12, fontWeight: 700, textAlign: "left", padding: "0 12px" }}>🔎 查站名：這家店排進行程了嗎？（中日英拼音都可）</button>}
      {openExpenseTable && <button onClick={() => { haptic(); openExpenseTable(); }} style={{ margin: "0 16px 8px", minHeight: 40, borderRadius: 20, border: `1px solid ${METRO.line}`, background: "#fff", color: METRO.ink, fontFamily: "inherit", fontSize: 12, fontWeight: 700, textAlign: "left", padding: "0 12px" }}>📊 記帳明細（每個品項一列・可匯出 CSV／Excel）</button>}
      {/* 路線圖 */}
      <div style={{ margin: "0 16px", background: "#fff", borderRadius: 24, border: `1px solid ${METRO.line}`, padding: "10px 0 4px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 16px" }}>
          <div style={{ fontSize: 14, fontWeight: 900 }}>旅程路線圖</div>
          <div style={{ fontSize: 11, color: METRO.sub }}>逆時針一圈・點路線看當日站點</div>
        </div>
        <div style={{ position: "relative", aspectRatio: `${RING.W} / ${RING.H}`, width: `min(100%, calc((100dvh - ${isPre || isDone ? 340 : 430}px) * ${RING.W} / ${RING.H}))`, minWidth: `calc(300px * ${RING.W} / ${RING.H})`, margin: "0 auto" }}>
          <svg viewBox={`0 0 ${RING.W} ${RING.H}`} preserveAspectRatio="xMidYMid meet" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            {/* 各日路線 */}
            {dayRanges.map((r, di) => (
              <path key={"seg" + di} d={ringGeom.d} fill="none" stroke={segColor(di)} strokeWidth={di === st.dayIdx && !isPre && !isDone ? 10 : 8}
                strokeDasharray={`${r.s1 - r.s0 - 1.5} ${P}`} strokeDashoffset={-r.s0} />
            ))}
            {/* 今天已走過的部分 */}
            {st.phase === "trip" && (
              <path d={ringGeom.d} fill="none" stroke={METRO.tints[st.dayIdx]} strokeWidth={10}
                strokeDasharray={`${Math.max(0, sAt(curG) - dayRanges[st.dayIdx].s0)} ${P}`} strokeDashoffset={-dayRanges[st.dayIdx].s0} />
            )}
            {/* 方向箭頭 */}
            {dayRanges.map((r, di) => {
              const p = ringGeom.at((r.s0 + r.s1) / 2 + step * 0.5);
              const ang = (Math.atan2(p.ty, p.tx) * 180) / Math.PI;
              return (
                <path key={"ar" + di} d="M-3 -4 L2 0 L-3 4" transform={`translate(${p.x} ${p.y}) rotate(${ang})`}
                  fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              );
            })}
            {/* 站點 */}
            {flat.map((f, g) => {
              if (g === curG) return null;
              const p = ringGeom.at(sAt(g));
              const minor = MINOR_RE.test(f.s.name);
              const hotel = isHotel(f.s.name) || /萬翠樓/.test(f.s.name);
              const passed = !isPre && (isDone || g < curG);
              if (hotel)
                return <rect key={g} x={p.x - 8} y={p.y - 8} width="16" height="16" rx="8" fill="#fff" stroke={passed ? "#8C8578" : METRO.ink} strokeWidth="3" />;
              if (g === 0)
                return (
                  <g key={g} transform={`translate(${p.x} ${p.y})`}>
                    <circle r="11" fill={METRO.ink} stroke="#fff" strokeWidth="3" />
                    <path d="M-6 3 L6 -1 L-6 -5 L-3.5 -1 Z" fill="#fff" transform="translate(0 1)" />
                  </g>
                );
              if (f.s.custom)
                return <text key={g} x={p.x} y={p.y + 5} textAnchor="middle" fontSize="14" style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 3 }}>⭐</text>;
              return minor ? (
                <circle key={g} cx={p.x} cy={p.y} r="1.8" fill="#fff" />
              ) : (
                <circle key={g} cx={p.x} cy={p.y} r={passed ? 3.5 : 4.5} fill={passed ? "#fff" : "#fff"} stroke={passed ? "rgba(0,0,0,.18)" : segColor(f.di)} strokeWidth={passed ? 0 : 2.5} />
              );
            })}
            {labels.map(ringLabelEl)}
            {/* 我在這 */}
            <circle cx={curPt.x} cy={curPt.y} r="18" fill={METRO.here} opacity=".3" className="metro-pulse" style={{ transformOrigin: `${curPt.x}px ${curPt.y}px` }} />
            <circle cx={curPt.x} cy={curPt.y} r="9" fill="#fff" stroke={METRO.here} strokeWidth="5"
              strokeDasharray={st.source === "time" ? "4 3" : "none"} />
          </svg>

          {/* 路線編號：點了進該日直線圖 */}
          {dayRanges.map((r, di) => {
            const p = ringGeom.at((r.s0 + r.s1) / 2);
            const bx = p.x - p.nx * 26, by = p.y - p.ny * 26;
            return (
              <button key={"b" + di} aria-label={`${tripData[di].title} 站點圖`} onClick={() => { haptic(); go({ level: "day", day: di }); }}
                style={{ position: "absolute", left: pct(bx, RING.W), top: pct(by, RING.H), transform: "translate(-50%,-50%)", width: 48, height: 48, border: 0, background: "transparent", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ opacity: !isPre && !isDone && di < st.dayIdx ? 0.55 : 1, display: "flex" }}>
                  <MetroBadge i={di} size={30} ring={di === st.dayIdx && st.phase === "trip"} />
                </span>
              </button>
            );
          })}

          {/* 我在這 泡泡 → 站點提醒 */}
          {(() => {
            const bx = curPt.x - curPt.nx * 0 + curPt.nx * 30, by = curPt.y + curPt.ny * 30;
            return (
              <button onClick={() => { haptic(); go({ level: "station", day: st.dayIdx, spot: st.spotIdx }); }}
                style={{ position: "absolute", left: pct(bx, RING.W), top: pct(by, RING.H), transform: "translate(-50%,-50%)", minHeight: 36, maxWidth: 170, padding: "0 12px", borderRadius: 18, border: 0, background: METRO.here, color: "#fff", fontSize: 12, fontWeight: 900, fontFamily: "inherit", display: "flex", alignItems: "center", gap: 4, boxShadow: "0 2px 8px rgba(0,0,0,.25)", whiteSpace: "nowrap", zIndex: 2 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {isPre ? "起點・" : isDone ? "終點・" : st.source === "time" ? "推估・" : st.moving ? "移動中・" : "我在這・"}{metroShort(cur?.name)}
                </span>
                <Chevron color="#fff" size={10} />
              </button>
            );
          })()}

          {/* 環內：今天 */}
          <button onClick={() => { haptic(); go({ level: "day", day: st.dayIdx }); }}
            style={{ position: "absolute", left: "31.5%", top: "30%", width: "37%", height: "42%", borderRadius: 18, background: "rgba(255,255,255,.96)", border: `2px solid ${METRO.tints[st.dayIdx]}`, zIndex: 1, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 5, textAlign: "left", fontFamily: "inherit", color: METRO.ink }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
              <span style={{ height: 22, padding: "0 7px", borderRadius: 11, background: color, color: METRO.onColor[st.dayIdx], fontFamily: MONO, fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center" }}>
                DAY {st.dayIdx + 1}/{tripData.length}
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#3D3830" }}>{today.date.replace(/\s*\(.*\)/, "")}</span>
            </span>
            {isPre ? (
              <>
                <span style={{ display: "flex", alignItems: "baseline", gap: 4, whiteSpace: "nowrap" }}>
                  <span style={{ fontFamily: MONO, fontSize: 30, fontWeight: 700, lineHeight: "34px" }}>{st.days}</span>
                  <span style={{ fontSize: 12, fontWeight: 900 }}>天後發車</span>
                </span>
                <span style={{ fontSize: 11, color: "#3D3830" }}>首日：{today.title}</span>
              </>
            ) : rm ? (
              <>
                <span style={{ fontSize: 11, fontWeight: 900, color: "#8A1C12" }}>距 {rm.retTime} 還車</span>
                <span style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
                  <span style={{ fontFamily: MONO, fontSize: 30, fontWeight: 700, lineHeight: "34px", color: rm.left < 60 ? "#E2342F" : METRO.ink }}>{rm.left >= 0 ? `${Math.floor(rm.left / 60)}:${String(rm.left % 60).padStart(2, "0")}` : "已過"}</span>
                  {rm.left >= 0 && <span style={{ fontSize: 12, fontWeight: 900 }}>小時</span>}
                </span>
                <span style={{ fontSize: 11, color: "#3D3830" }}>{fuelDone ? "⛽ 已加滿油" : "⛽ 還車前在三宮加滿油"}・第 {st.spotIdx + 1}/{spots.length} 站</span>
              </>
            ) : (
              <>
                <span style={{ fontSize: 19, fontWeight: 900, lineHeight: "24px" }}>{today.title}</span>
                <span style={{ height: 6, borderRadius: 3, background: METRO.tints[st.dayIdx] + "88", overflow: "hidden", display: "block" }}>
                  <span style={{ width: `${Math.round(((isDone ? spots.length : doneCount + 1) / spots.length) * 100)}%`, height: 6, borderRadius: 3, background: color, display: "block" }} />
                </span>
                <span style={{ fontSize: 11, color: "#3D3830" }}>第 {st.spotIdx + 1} / {spots.length} 站</span>
              </>
            )}
            <span style={{ marginTop: "auto", minHeight: 36, borderRadius: 10, background: color, color: METRO.onColor[st.dayIdx], fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
              看{isPre ? "第一天" : "今天"} {spots.length} 站 <Chevron size={10} />
            </span>
          </button>
        </div>
      </div>

      {/* 飯店快捷 ＋ 還車加油 */}
      {!isPre && !isDone && (
        <div style={{ display: "flex", gap: 8, padding: "8px 16px 0" }}>
          <button onClick={() => { haptic(); setSheet("hotel"); }} style={{ flex: 1, minHeight: 40, borderRadius: 20, border: `2px solid ${METRO.line}`, background: "#fff", fontFamily: "inherit", fontSize: 12, fontWeight: 900, color: METRO.ink, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 10px", overflow: "hidden" }}>
            <span>🏨</span><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(window.HOTEL_INFO || [])[st.dayIdx] ? `今晚 ${(window.HOTEL_INFO || [])[st.dayIdx].location}${(window.HOTEL_INFO || [])[st.dayIdx].booking ? "" : "・❗未訂房"}` : "昨晚飯店・退房檢查"}</span>
          </button>
          {rm && (
            <>
              <a href={mapsSearchHere("ガソリンスタンド")} target="_blank" rel="noreferrer" onClick={() => haptic()} style={{ minHeight: 40, borderRadius: 20, border: "2px solid #E2342F", background: fuelDone ? "#fff" : "#FFD2CC", color: "#8A1C12", fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", padding: "0 12px", textDecoration: "none" }}>⛽ 找加油站</a>
              <button onClick={() => { haptic(); const v = !fuelDone; setFuelDone(v); localStorage.setItem("metro_fuel", v ? "1" : "0"); }} style={{ minHeight: 40, borderRadius: 20, border: `2px solid ${fuelDone ? "#13804A" : METRO.line}`, background: fuelDone ? "#13804A" : "#fff", color: fuelDone ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 12, fontWeight: 900, padding: "0 12px" }}>{fuelDone ? "✓ 收據" : "📸 收據"}</button>
            </>
          )}
        </div>
      )}

      {/* 現在 → 下一站 ＋ 周邊搜：左半看本站，右半直接導航下一站 */}
      <div style={{ display: "flex", gap: 8, margin: "8px 16px 0" }}>
      <div style={{ flex: 1, minWidth: 0, minHeight: 68, background: "#1C1B19", borderRadius: 18, color: "#fff", display: "flex", alignItems: "stretch", overflow: "hidden" }}>
        <button onClick={() => { haptic(); go({ level: "station", day: st.dayIdx, spot: st.spotIdx }); }}
          style={{ flex: 1, minWidth: 0, padding: "8px 12px", border: 0, background: "transparent", color: "#fff", fontFamily: "inherit", textAlign: "left", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <span style={{ fontSize: 11, color: "#FF8A80", fontWeight: 900 }}>
            {isPre ? "起點" : st.source === "hotel" ? "出發前・在飯店" : st.moving ? "移動中・剛離開" : st.source === "time" ? "推估位置" : st.source === "gps" ? "GPS・我在這" : "我在這"}
          </span>
          <span style={{ fontSize: 15, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{metroShort(cur?.name)}</span>
          <span style={{ fontSize: 10, color: "#C9C3B8" }}>點看本站提醒 ›</span>
        </button>
        {next ? (
          <a href={mapsDir(next.lat, next.lon)} target="_blank" rel="noreferrer" onClick={() => haptic()}
            style={{ flex: 1, minWidth: 0, padding: "8px 12px 8px 10px", borderLeft: "1px solid rgba(255,255,255,.15)", color: "#fff", textDecoration: "none", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <span style={{ fontSize: 11, color: delay > 0 ? "#FFC24D" : "#C9C3B8" }}>下一站・{next.time}{delay > 0 ? `（晚 ${delay} 分）` : delay < 0 ? `（早 ${-delay} 分）` : ""}</span>
            <span style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{metroShort(next.name)}</span>
            <span style={{ fontSize: 10, color: "#FFC24D", fontWeight: 900 }}>📍 點我導航</span>
          </a>
        ) : (
          <div style={{ flex: 1, padding: "8px 12px", borderLeft: "1px solid rgba(255,255,255,.15)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <span style={{ fontSize: 11, color: "#C9C3B8" }}>今日終點</span><span style={{ fontSize: 15, fontWeight: 700 }}>休息</span>
          </div>
        )}
      </div>
      <button aria-label="周邊搜" onClick={() => { haptic(); setSheet("sos"); }}
        style={{ width: 64, minHeight: 68, borderRadius: 18, border: 0, background: "#E2342F", color: "#fff", fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, flexShrink: 0 }}>
        <span style={{ fontSize: 22, lineHeight: "24px" }}>🔍</span><span style={{ fontSize: 11, fontWeight: 900 }}>周邊搜</span>
      </button>
      </div>
      {sheet === "sos" && <SosSheet close={() => setSheet(null)} />}
      {sheet === "hotel" && <HotelSheet dayIdx={st.dayIdx} tripData={tripData} close={() => setSheet(null)} />}
      {sheet === "settings" && <SettingsSheet close={() => setSheet(null)} openKeyModal={openKeyModal} twdJpyRate={twdJpyRate} setTwdJpyRate={setTwdJpyRate} showToast={showToast} />}

      {/* 提醒膠囊（旅途中才有） */}
      {!isPre && !isDone && <div style={{ display: "flex", gap: 8, padding: "8px 16px 0" }}>
        {isPre || isDone ? null : (
          <>
            {lunchLeg >= st.spotIdx - 1 && lunchLeg >= 0 && st.nowMin < 16 * 60 && (
              <button onClick={() => { haptic(); go({ level: "station", day: st.dayIdx, spot: lunchLeg }); }} style={chipStyle("#FFF6E3", "#E89B00", "#5A4300")}>午餐順路</button>
            )}
            {matchHere.length > 0 && (
              <button onClick={() => { haptic(); go({ level: "station", day: st.dayIdx, spot: st.spotIdx }); }} style={chipStyle("#FFF1E8", "#D9822B", "#6B3A00")}>
                這站可買 {matchHere.length} 項
              </button>
            )}
            {dinner.h >= 0 && st.spotIdx <= dinner.h && (
              <button onClick={() => { haptic(); go({ level: "station", day: st.dayIdx, spot: dinner.list.length ? dinner.list[dinner.list.length - 1] : Math.max(0, dinner.h - 1) }); }} style={chipStyle("#F4EFFA", "#7B52AE", "#5B3A8A")}>
                晚餐採買
              </button>
            )}
          </>
        )}
      </div>}
    </div>
  );
};
const chipStyle = (bg, bd, fg) => ({
  flex: 1, minHeight: 48, borderRadius: 24, background: bg, border: `2px solid ${bd}`, color: fg, fontSize: 12,
  fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "inherit", padding: "0 6px",
});

// ---- ② 當日直線路線 ----
// 日期列：6 天各一格，色條＝首頁環狀圖的路線色；捲動時固定在頂部（當日路線頁與站點頁共用）
const DayTabs = ({ tripData, st, dayIdx, onPick, compact }) => (
  <div style={{ position: "sticky", top: 0, zIndex: 30, background: "#fff", borderBottom: `1px solid ${METRO.line}`, display: "flex", height: compact ? 50 : 60, boxSizing: "border-box" }}>
    {tripData.map((d, i) => {
      const sel = i === dayIdx;
      const past = st.phase === "done" || (st.phase === "trip" && i < st.dayIdx);
      const todayI = st.phase === "trip" && i === st.dayIdx;
      return (
        <button key={i} onClick={() => { haptic(); if (i !== dayIdx) onPick(i); }}
          style={{ flex: 1, border: 0, borderBottom: `3px solid ${sel ? METRO.colors[i] : "transparent"}`, background: sel ? METRO.tints[i] + "66" : "transparent", fontFamily: "inherit", padding: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, color: sel ? METRO.colors[i] : past ? "#8C8578" : METRO.ink }}>
          <span style={{ fontFamily: MONO, fontSize: compact ? 12 : 13, fontWeight: 700 }}>{d.date.replace(/\s*\(.*\)/, "")}</span>
          {!compact && <span style={{ fontSize: 11, fontWeight: sel || todayI ? 900 : 400 }}>{todayI ? "今天" : `第 ${i + 1} 天`}</span>}
          <span style={{ width: 18, height: 3, borderRadius: 2, background: past && !sel ? METRO.past : METRO.colors[i] }} />
        </button>
      );
    })}
  </div>
);
// 左側站點軌道：固定在螢幕左緣，圓點帶編號；點或拖到任一站；最底＝今晚飯店／機場
const StationRail = ({ spots, spotIdx, cur, color, tint, onPick }) => {
  const n = spots.length;
  const ref = useRef(null);
  const [drag, setDrag] = useState(null); // 拖動中顯示的站名
  const pickFromY = (y) => {
    const r = ref.current.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (y - r.top - 14) / (r.height - 28)));
    return Math.round(t * (n - 1));
  };
  const onMove = (e) => {
    if (e.buttons === 0 && e.pointerType === "mouse") return;
    const i = pickFromY(e.clientY);
    setDrag(i);
  };
  const onUp = (e) => { if (drag != null) { if (drag !== spotIdx) { haptic(); onPick(drag); } setDrag(null); } };
  const rowH = Math.max(26, Math.min(44, Math.floor(400 / Math.max(1, n - 1))));
  return (
    <div ref={ref} onPointerDown={onMove} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}
      style={{ position: "sticky", top: 62, width: 40, height: rowH * (n - 1) + 28, zIndex: 20, touchAction: "none", marginTop: 14 }}>
      <div style={{ position: "absolute", left: 18, top: 14, width: 4, height: rowH * (n - 1), borderRadius: 2, background: tint }} />
      {spots.map((sp, i) => {
        const y = 14 + rowH * i;
        const here = i === spotIdx;
        const isCur = i === cur;
        const done = cur >= 0 && i < cur;
        const last = i === n - 1;
        const hotel = isHotel(sp.name) || /機場|還車/.test(sp.name);
        const size = here ? 26 : 20;
        return (
          <div key={sp.id} style={{ position: "absolute", left: 20 - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center",
            background: here ? METRO.here : isCur ? "#fff" : done ? tint : "#fff", border: here ? "2px solid #fff" : isCur ? `3px solid ${METRO.here}` : done ? "0" : `2px solid ${color}`,
            color: here ? "#fff" : isCur ? METRO.here : done ? "#fff" : color, fontFamily: MONO, fontSize: here ? 12 : 10, fontWeight: 700, boxShadow: here ? "0 2px 6px rgba(0,0,0,.3)" : "none" }}>
            {hotel && last ? (/機場/.test(sp.name) ? "✈" : "🏨") : i + 1}
          </div>
        );
      })}
      {drag != null && (
        <div style={{ position: "absolute", left: 44, top: 14 + rowH * drag - 14, height: 28, padding: "0 10px", borderRadius: 14, background: METRO.ink, color: "#fff", fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", whiteSpace: "nowrap", pointerEvents: "none" }}>
          {drag + 1}／{n} {metroShort(spots[drag].name)}
        </div>
      )}
    </div>
  );
};

// ➕ 加一站抽屜：預設插在「下一站之前」；可展開程式建議（繞路最少）或手動選位置
const InsertSheet = ({ day, dayIdx, spots, st, organize, close, openKeyModal, showToast }) => {
  const clip = useMemo(() => { try { const c = JSON.parse(localStorage.getItem(CLIP_KEY) || "null"); return c && Date.now() - c.at < 10 * 60 * 1000 ? c : null; } catch (e) { return null; } }, []);
  const [name, setName] = useState(clip ? clip.name : "");
  const [stay, setStay] = useState(clip ? "1 hr" : "40 min");
  const [geo, setGeo] = useState(clip && clip.lat && clip.lon ? { lat: +clip.lat, lon: +clip.lon, label: clip.full || clip.name } : null); // {lat,lon,label}
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("next"); // next | suggest | manual
  const [findOpen, setFindOpen] = useState(() => hotLS("alongOpen", "0") === "1");
  useEffect(() => { hotSet("alongOpen", findOpen ? "1" : "0"); }, [findOpen]);
  const [afterSid, setAfterSid] = useState(null);
  const isToday = st.phase === "trip" && st.dayIdx === dayIdx;
  const cur = isToday ? st.spotIdx : -1;
  const hotelI = hotelIndex(spots);
  const lastInsertable = hotelI > 0 ? hotelI - 1 : spots.length - 1;
  const defaultAfter = cur >= 0 ? spots[Math.min(cur, lastInsertable)] : spots[Math.max(0, Math.min(cur, lastInsertable))];
  const km = (a, b) => parseFloat(getDistanceFromLatLonInKm(a.lat, a.lon, b.lat, b.lon));
  const suggestions = useMemo(() => {
    if (!geo) return [];
    const out = [];
    for (let i = Math.max(0, cur); i < spots.length - 1; i++) {
      const a = spots[i], b = spots[i + 1];
      if (isHotel(a.name)) continue;
      const extra = km(a, geo) + km(geo, b) - km(a, b);
      out.push({ i, after: a, before: b, extra, min: Math.round((extra / 40) * 60) });
    }
    return out.sort((x, y) => x.extra - y.extra).slice(0, 3);
  }, [geo, spots, cur]);
  // 貼上「34.8339, 134.5863」這種座標就直接定位，不用 AI
  useEffect(() => {
    const m = name.match(/(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/);
    if (m) setGeo({ lat: +m[1], lon: +m[2], label: "貼上的座標" });
  }, [name]);
  const locate = async () => {
    if (!name.trim()) return;
    if (!localStorage.getItem("gemini_api_key")) { showToast("沒有 Gemini 金鑰：可直接貼座標，或先到 ⚙️ 設定"); openKeyModal(true); return; }
    setBusy(true);
    try {
      const anchor = defaultAfter || spots[0];
      const text = await generateGeminiContent(`請用 Google 搜尋找出日本店家／景點「${name.trim()}」的座標，優先找離 ${anchor.name}（${anchor.lat},${anchor.lon}）最近的那一間。⚠️ 本行程只在日本「兵庫県・鳥取県・岡山県」範圍內，請確認找到的分店地址位於這三縣境內（同名他縣分店不算），並回傳精確到小數點後 4 位的 Google Maps 座標。只輸出 JSON：{"lat":34.6123,"lon":133.7123,"label":"店名＋地址"}，找不到輸出 {"lat":null}`, null, true, { maxTokens: 1024, timeoutMs: 40000 });
      const m = text.replace(/```json|```/g, "").match(/\{[\s\S]*\}/);
      const o = m ? JSON.parse(m[0]) : null;
      if (o && o.lat && o.lon) { setGeo({ lat: +o.lat, lon: +o.lon, label: o.label || "" }); showToast("已定位：" + (o.label || "")); }
      else { setGeo(null); showToast("查不到座標，會以「位置未定」插入"); }
    } catch (e) { showToast("定位失敗：" + e.message); }
    setBusy(false);
  };
  const paste = async () => {
    try {
      const t = (await navigator.clipboard.readText() || "").split("\n")[0];
      const m = t.match(/^(.*?)\s*@\s*(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/);
      if (m) { setName(m[1].trim().slice(0, 60)); setGeo({ lat: +m[2], lon: +m[3], label: m[1].trim() }); }
      else if (t) setName(t.slice(0, 60));
    } catch (e) { showToast("請長按輸入框貼上"); }
  };
  const confirm = () => {
    if (!name.trim()) { showToast("請先輸入店名"); return; }
    const afterHotel = mode === "manual" && afterSid === "__afterHotel";
    let after = afterHotel ? spots[spots.length - 1] : mode === "next" ? defaultAfter : mode === "suggest" ? (suggestions[0] && suggestions[0].after) : spots.find((x) => x.sid === afterSid || x.id === afterSid);
    if (!after) after = defaultAfter || spots[0];
    const anchor = geo || after;
    const sid = "c" + Date.now();
    organize.insertSpotAt(day.dayId, { sid, name: "⭐ " + name.trim(), lat: anchor.lat, lon: anchor.lon, desc: geo ? geo.label : "位置未定（用前一站座標暫代，車程會不準）", defaultStay: stay, mapCode: "", ticket: { adult: 0, child: 0 }, custom: true, noCoord: !geo }, after.sid || after.id);
    try { localStorage.removeItem(CLIP_KEY); } catch (e) {}
    if (afterHotel && organize.setWalkFrom) organize.setWalkFrom(after.sid || after.id);
    haptic(20); showToast(afterHotel ? `🏨 已排在飯店之後：入住後從「${metroShort(after.name)}」走過去` : `已插在「${metroShort(after.name)}」之後`); close();
  };
  const stays = ["20 min", "40 min", "1 hr", "1.5 hr"];
  const opt = (sel) => ({ border: `2px solid ${sel ? METRO.ink : METRO.line}`, background: sel ? "#F7F4EE" : "#fff", borderRadius: 14, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, fontFamily: "inherit", textAlign: "left", color: METRO.ink, width: "100%" });
  return (
    <Sheet title={`➕ 加一站到 ${day.date}`} close={close}>
      <button onClick={() => { haptic(); setFindOpen((v) => !v); }} style={{ minHeight: 44, borderRadius: 12, border: `2px solid ${METRO.colors[dayIdx]}`, background: findOpen ? METRO.colors[dayIdx] : "#fff", color: findOpen ? METRO.onColor[dayIdx] : METRO.ink, fontFamily: "inherit", fontSize: 14, fontWeight: 900, textAlign: "left", padding: "0 12px" }}>🔎 沿今天路線找景點／挖寶店 {findOpen ? "▲" : "▼"}</button>
      {findOpen && <RouteFinder spots={spots} cur={cur} color={METRO.colors[dayIdx]} onPick={(x) => {
        setName(x.name); setGeo({ lat: x.lat, lon: x.lon, label: x.name + "（Google 地點）" });
        if (x.after && spots.indexOf(x.after) >= 0 && spots.indexOf(x.after) <= lastInsertable) { setMode("manual"); setAfterSid(x.after.sid || x.after.id); } else setMode("suggest");
        setFindOpen(false);
        showToast("已選「" + x.name + "」，插在第 " + (spots.indexOf(x.after) + 1) + " 站之後，確認後按插入");
      }} />}
      <div style={{ fontSize: 12, fontWeight: 900, color: METRO.sub }}>1　店名（或貼上 Google 地圖分享的文字）</div>
      <div style={{ display: "flex", gap: 6 }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：コーナン 倉敷店" style={{ flex: 1, minHeight: 48, borderRadius: 12, border: `2px solid ${METRO.ink}`, padding: "0 12px", fontSize: 15, fontFamily: "inherit" }} />
        <button onClick={paste} style={{ width: 48, minHeight: 48, borderRadius: 12, border: 0, background: "#F7F4EE", fontSize: 18 }}>📋</button>
      </div>
      {clip && name === clip.name && <div style={{ fontSize: 12, color: "#5A4300", background: "#FFF6E3", borderRadius: 10, padding: "6px 10px" }}>📡 已帶入剛複製的活動地點{clip.lat ? "（含座標）" : ""}：{clip.full || clip.name}</div>}
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <PillBtn onClick={locate} style={{ minHeight: 40, fontSize: 12, opacity: busy ? 0.6 : 1 }}>{busy ? "定位中…" : "🔍 AI 查座標（可略過）"}</PillBtn>
        <span style={{ fontSize: 11, color: geo ? "#0B5E36" : METRO.sub, flex: 1 }}>{geo ? "✅ " + geo.label : "沒座標也能插，標示「位置未定」"}</span>
      </div>
      <div style={{ fontSize: 12, fontWeight: 900, color: METRO.sub }}>2　插在哪裡</div>
      <button onClick={() => setMode("next")} style={opt(mode === "next")}>
        <span style={{ width: 22, height: 22, borderRadius: 11, background: mode === "next" ? METRO.ink : "#fff", border: `2px solid ${mode === "next" ? METRO.ink : "#C9C3B8"}`, color: "#fff", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{mode === "next" ? "✓" : ""}</span>
        <span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 13, fontWeight: 900 }}>現在就去（預設）</span><span style={{ fontSize: 11, color: METRO.sub }}>插在「{metroShort(defaultAfter ? defaultAfter.name : "")}」之後、下一站之前</span></span>
      </button>
      <button onClick={() => { if (!geo) { showToast("要先 AI 查座標才能算建議"); return; } setMode("suggest"); }} style={opt(mode === "suggest")}>
        <span style={{ width: 22, height: 22, borderRadius: 11, background: mode === "suggest" ? METRO.ink : "#fff", border: `2px solid ${mode === "suggest" ? METRO.ink : "#C9C3B8"}`, color: "#fff", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{mode === "suggest" ? "✓" : ""}</span>
        <span style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <span style={{ fontSize: 13, fontWeight: 900 }}>程式建議：繞路最少</span>
          {suggestions.length ? suggestions.map((g, k) => (
            <span key={k} style={{ fontSize: 11, color: k === 0 ? METRO.ink : METRO.sub }}>{k + 1}. {metroShort(g.after.name)} → ★ → {metroShort(g.before.name)}　+{g.min} 分</span>
          )) : <span style={{ fontSize: 11, color: METRO.sub }}>需要座標</span>}
        </span>
      </button>
      <button onClick={() => { setMode("manual"); if (!afterSid && defaultAfter) setAfterSid(defaultAfter.sid || defaultAfter.id); }} style={opt(mode === "manual")}>
        <span style={{ width: 22, height: 22, borderRadius: 11, background: mode === "manual" ? METRO.ink : "#fff", border: `2px solid ${mode === "manual" ? METRO.ink : "#C9C3B8"}`, color: "#fff", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{mode === "manual" ? "✓" : ""}</span>
        <span style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <span style={{ fontSize: 13, fontWeight: 900 }}>自己選位置</span>
          {mode === "manual" && (
            <select value={afterSid || ""} onChange={(e) => setAfterSid(e.target.value)} style={{ marginTop: 6, minHeight: 40, borderRadius: 10, border: `1px solid ${METRO.line}`, fontFamily: "inherit", fontSize: 13 }}>
              <option value="">— 插在哪一站之後 —</option>
              {spots.map((x, i) => i <= lastInsertable && i >= Math.max(0, cur) ? <option key={x.id} value={x.sid || x.id}>{i + 1}. {metroShort(x.name)}</option> : null)}
              {hotelI >= 0 && spots[spots.length - 1] && <option value={"__afterHotel"}>🏨 飯店之後（入住後步行逛街）</option>}
            </select>
          )}
        </span>
      </button>
      <div style={{ fontSize: 12, fontWeight: 900, color: METRO.sub }}>3　停留時間</div>
      <div style={{ display: "flex", gap: 6 }}>
        {stays.map((o) => (
          <button key={o} onClick={() => setStay(o)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 20, border: `2px solid ${o === stay ? METRO.colors[dayIdx] : METRO.line}`, background: o === stay ? METRO.colors[dayIdx] : "#fff", color: o === stay ? METRO.onColor[dayIdx] : METRO.ink, fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>{o.replace(" min", "分").replace(" hr", "小時")}</button>
        ))}
      </div>
      <PillBtn dark onClick={confirm} style={{ minHeight: 52, fontSize: 15, background: METRO.colors[dayIdx], borderColor: METRO.colors[dayIdx], color: METRO.onColor[dayIdx] }}>插入</PillBtn>
    </Sheet>
  );
};

// 整理模式清單：卡片化 ＋ ▲▼ ＋ 略過 ＋ 拖曳把手（⠿）
const OrganizeList = ({ day, dayIdx, spots, cur, isToday, isPastDay, organize, showToast, color }) => {
  const [drag, setDrag] = useState(null); // { sid, fromIdx, y, overIdx }
  const [flash, setFlash] = useState(null); // { sid, msg }
  const refs = useRef({});
  const listRef = useRef(null);
  const sidOf = (x) => x.sid || x.id;
  const lockedOf = (x, i) => (isToday && i <= cur) || isPastDay || isHotel(x.name) || /還車|機場/.test(x.name);
  const firstMovable = spots.findIndex((x, i) => !lockedOf(x, i));
  const lastMovable = (() => { let k = -1; spots.forEach((x, i) => { if (!lockedOf(x, i)) k = i; }); return k; })();
  const announce = (x, newIdx) => { setFlash({ sid: sidOf(x), msg: `${metroShort(x.name)} 已移到第 ${newIdx + 1} 站` }); setTimeout(() => setFlash(null), 1600); };
  const moveBy = (x, i, dir) => {
    const j = i + dir;
    if (dir > 0 && j > lastMovable && spots[j] && (isHotel(spots[j].name) || /萬翠樓/.test(spots[j].name)) && organize.moveAfterHotel) {
      haptic(); organize.moveAfterHotel(day.dayId, sidOf(x)); setFlash({ sid: sidOf(x), msg: `${metroShort(x.name)} 改成入住後步行去` }); setTimeout(() => setFlash(null), 1800);
      showToast("🏨 已排到飯店之後：入住後走路去，時間從入住後開始算"); return;
    }
    if (j < firstMovable || j > lastMovable) { haptic(30); showToast(dir < 0 ? "已經是最前面可移動的位置" : "已經在最後"); return; }
    // 用「插到某站之前」實作，飯店等固定站不會被交換位置；跨過飯店＝改成入住後步行去
    const before = dir < 0 ? spots[j] : spots[j + 1];
    haptic(); organize.moveSpotTo(day.dayId, sidOf(x), before ? sidOf(before) : null); announce(x, j);
  };
  // 拖曳
  const overIndexFromY = (y) => {
    let best = -1;
    for (let i = firstMovable; i <= lastMovable; i++) {
      const el = refs.current[sidOf(spots[i])]; if (!el) continue;
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) { best = i; break; }
      best = i + 1;
    }
    return Math.max(firstMovable, Math.min(lastMovable + 1, best));
  };
  const onHandleDown = (e, x, i) => {
    if (lockedOf(x, i)) return;
    e.preventDefault(); e.stopPropagation();
    haptic(20);
    setDrag({ sid: sidOf(x), fromIdx: i, y: e.clientY, overIdx: i });
  };
  const onHandleMove = (e) => {
    if (!dragRef.current) return;
    const y = e.clientY;
    // 靠近上下緣自動捲動
    const vh = window.innerHeight;
    if (y < 110) window.scrollBy(0, -12); else if (y > vh - 110) window.scrollBy(0, 12);
    setDrag((d) => d && { ...d, y, overIdx: overIndexFromY(y) });
  };
  const onHandleUp = (e) => {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    let target = d.overIdx;
    if (target === d.fromIdx || target === d.fromIdx + 1) return; // 沒動
    const before = target <= lastMovable ? spots[target] : null;
    organize.moveSpotTo(day.dayId, d.sid, before ? sidOf(before) : null);
    const newIdx = target > d.fromIdx ? target - 1 : target;
    haptic(20); announce(spots[d.fromIdx], newIdx);
  };
  // 拖曳中改聽 window 的事件（不靠 pointer capture，手機與滑鼠都穩）
  const dragRef = useRef(null); dragRef.current = drag;
  useEffect(() => {
    if (!drag) return;
    const mv = (e) => { e.preventDefault(); onHandleMove(e); };
    const up = (e) => { onHandleUp(e); };
    const cancel = () => setDrag(null);
    window.addEventListener("pointermove", mv, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    document.body.style.userSelect = "none";
    return () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); document.body.style.userSelect = ""; };
  }, [drag]);
  const btn = { width: 44, height: 30, borderRadius: 8, border: `1px solid ${METRO.line}`, background: "#fff", fontFamily: "inherit", fontSize: 14, padding: 0, color: METRO.ink };
  return (
    <div ref={listRef} style={{ display: "flex", flexDirection: "column", gap: 8, touchAction: drag ? "none" : "auto" }}>
      {spots.map((x, i) => {
        const locked = lockedOf(x, i);
        const sid = sidOf(x);
        const isDragging = drag && drag.sid === sid;
        const showLineBefore = drag && !isDragging && drag.overIdx === i && i >= firstMovable;
        const isFlash = flash && flash.sid === sid;
        return (
          <React.Fragment key={sid}>
            {showLineBefore && <div style={{ height: 4, borderRadius: 2, background: color, margin: "-4px 0" }} />}
            {isFlash && <div style={{ fontSize: 11, color: "#5A4300", background: "#FFE08A", borderRadius: 8, padding: "4px 10px", alignSelf: "flex-start" }}>↕ {flash.msg}</div>}
            <div ref={(el) => { refs.current[sid] = el; }}
              style={{ background: locked ? "#F7F4EE" : isFlash ? "#FFF6E3" : "#fff", border: locked ? `2px dashed ${METRO.past}` : `2px solid ${isFlash ? "#E89B00" : isDragging ? color : METRO.line}`, borderRadius: 14, padding: "10px 10px 10px 12px", display: "flex", alignItems: "center", gap: 10, opacity: isDragging ? 0.45 : locked ? 0.8 : 1, transform: isDragging ? "scale(1.02)" : "none", boxShadow: isDragging ? "0 6px 16px rgba(0,0,0,.2)" : "none", transition: "background .3s, border-color .3s" }}>
              {isHotel(x.name) ? <span style={capsule(METRO.ink)} /> : (
                <span style={{ width: 26, height: 26, borderRadius: 13, background: locked ? METRO.past : color, color: "#fff", fontFamily: MONO, fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
              )}
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.name}</div>
                <div style={{ fontSize: 11, color: METRO.sub }}>{locked ? ("🔒 " + (isHotel(x.name) ? (i < spots.length - 1 ? "住宿（之後是步行行程，固定）" : "住宿固定在最後") : /還車|機場/.test(x.name) ? "固定" : "已到達，不能移動")) : `停留 ${x.stay}`}</div>
              </div>
              {!locked && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 }}>
                    <button onClick={() => moveBy(x, i, -1)} style={{ ...btn, opacity: i <= firstMovable ? 0.35 : 1 }}>▲</button>
                    <button onClick={() => moveBy(x, i, 1)} title={i >= lastMovable && spots[i + 1] && isHotel(spots[i + 1].name) ? "移到飯店之後（入住後步行）" : ""} style={{ ...btn, opacity: i >= lastMovable && !(spots[i + 1] && (isHotel(spots[i + 1].name) || /萬翠樓/.test(spots[i + 1].name))) ? 0.35 : 1 }}>▼</button>
                  </div>
                  <button onClick={() => { haptic(); organize.toggleSkip(sid); showToast("已略過，底部可還原"); }} style={{ width: 44, height: 64, borderRadius: 8, border: "1px solid #E2342F", background: "#fff", color: "#E2342F", fontSize: 12, fontWeight: 900, fontFamily: "inherit", padding: 0, flexShrink: 0 }}>略過</button>
                  <div onPointerDown={(e) => onHandleDown(e, x, i)}
                    style={{ width: 28, height: 64, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, color: "#8C8578", touchAction: "none", cursor: "grab", flexShrink: 0, userSelect: "none" }}>⠿</div>
                </>
              )}
            </div>
          </React.Fragment>
        );
      })}
      {drag && drag.overIdx === lastMovable + 1 && <div style={{ height: 4, borderRadius: 2, background: color, margin: "-4px 0" }} />}
    </div>
  );
};

const numBadge = (i, bg, fg) => (
  <span aria-label={"第 " + (i + 1) + " 站"} style={{ minWidth: 22, height: 22, padding: "0 4px", boxSizing: "border-box", borderRadius: 11, background: bg, color: fg, fontFamily: MONO, fontSize: 12, fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
);
// 🔗 站名旁的 Google 連結：有 Places 金鑰時先查出 place ID（只存 ID，可長期保存），打開就是那個地點的資訊卡（含評分／評論數）
const gPlaceMem = new Map(); // 本次開啟期間顯示的評分（不長期保存）
const gCleanName = (n) => String(n).replace(/^(⭐\s*|步行到\s*|接泊到\s*)/, "").replace(/[（(][^）)]*[一-鿿][^）)]*[）)]/g, "").replace(/\s*[#＃].*$/, "").replace(/\s*\+.*$/, "").replace(/\s*[｜|].*$/, "").trim();
const gIdsLoad = () => { try { return JSON.parse(hotLS("gPlaceIds", "{}")); } catch (e) { return {}; } };
const gMapsUrl = (q, id) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) + (id ? "&query_place_id=" + id : "");
const GLink = ({ s, done }) => {
  const sid = s.sid || s.id;
  const q = gCleanName(s.name);
  const [info, setInfo] = useState(() => gPlaceMem.get(sid) || null);
  const open = async (e) => {
    e.stopPropagation(); e.preventDefault(); haptic();
    const ids = gIdsLoad();
    const key = hotLS("gPlacesKey", "");
    if (ids[sid] || !key || typeof s.lat !== "number") { window.open(gMapsUrl(q, ids[sid]), "_blank", "noopener"); return; }
    const w = window.open("about:blank", "_blank"); // 先開視窗，避免查完才開被擋
    let url = gMapsUrl(q);
    try {
      if (hotUsage() < 1000 || window.confirm("本月 Google 查詢已超過免費額度，還要查嗎？")) {
        const r = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.id,places.displayName,places.rating,places.userRatingCount,places.googleMapsUri" },
          body: JSON.stringify({ textQuery: q, pageSize: 1, languageCode: "zh-TW", regionCode: "JP", locationBias: { circle: { center: { latitude: s.lat, longitude: s.lon }, radius: 1500 } } }) });
        hotAddUsage();
        const j = await r.json();
        const pl = j.places && j.places[0];
        if (pl) {
          ids[sid] = pl.id; hotSet("gPlaceIds", JSON.stringify(ids));
          url = pl.googleMapsUri || gMapsUrl(q, pl.id);
          const inf = { r: pl.rating || 0, n: pl.userRatingCount || 0 }; gPlaceMem.set(sid, inf); setInfo(inf);
        }
      }
    } catch (err) {}
    if (w) w.location.href = url; else window.open(url, "_blank");
  };
  return (
    <a href={gMapsUrl(q, gIdsLoad()[sid])} onClick={open} target="_blank" rel="noreferrer" title="用 Google 地圖查看評分與評論"
      style={{ display: "inline-flex", alignItems: "center", gap: 3, height: 22, padding: "0 8px", borderRadius: 11, border: `1px solid ${METRO.line}`, background: "#fff", color: done ? "#8C8578" : "#1767B3", fontSize: 11, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>
      {info && info.n ? "⭐ " + info.r.toFixed(1) + "（" + info.n.toLocaleString() + "）" : "Google"} ↗
    </a>
  );
};
// 🧾 免稅標記
const taxOf = (x) => {
  const L = window.TAX_FREE || []; const sid = x.sid || x.id;
  for (const r of L) { if ((r.sid && r.sid === sid) || (r.re && new RegExp(r.re, "i").test(x.name))) return r; }
  return null;
};
const TaxBadge = ({ s, showToast }) => {
  const t = taxOf(s); if (!t) return null;
  const st = { yes: ["免稅 ✓", "#0B5E36", "#CDEBD8"], no: ["不免稅", "#6F695F", "#EEEAE3"], ask: ["免稅？", "#8A5A00", "#FFF0CC"] }[t.s] || null;
  if (!st) return null;
  return <span role="button" title={t.note} onClick={(e) => { e.stopPropagation(); haptic(); showToast && showToast("🧾 " + t.note + "。退稅制：店內先付含稅價，出境當天在神戶機場海關確認後退稅，商品要帶在身上（不能託運）。"); }}
    style={{ height: 20, padding: "0 7px", borderRadius: 10, background: st[2], color: st[1], fontSize: 11, fontWeight: 900, display: "inline-flex", alignItems: "center", cursor: "pointer", whiteSpace: "nowrap" }}>{st[0]}</span>;
};
// 🛣️ 實際道路路徑：OSRM（routing.openstreetmap.de，免金鑰）逐段查，結果永久快取在這台裝置；查不到就保留直線虛線
const ROUTE_MEM = {};
let ROUTE_LS = null;
const routeLS = () => { if (!ROUTE_LS) { try { localStorage.removeItem("road_routes_v1"); ROUTE_LS = JSON.parse(localStorage.getItem("road_routes_v2") || "{}"); } catch (e) { ROUTE_LS = {}; } } return ROUTE_LS; };
const routeSave = () => { try { localStorage.setItem("road_routes_v2", JSON.stringify(ROUTE_LS)); } catch (e) { /* 空間不足就只留記憶體 */ } };
const ROUTE_Q = { p: Promise.resolve() };
const roadStraightM = (a, b) => { const t = Math.PI / 180, dLa = (b.lat - a.lat) * t, dLo = (b.lon - a.lon) * t;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); };
const roadGet = async (u) => {
  try {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), 12000) : null;
    const r = await fetch(u, ctl ? { signal: ctl.signal } : undefined);
    if (tm) clearTimeout(tm);
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.code === "Ok" ? j : null;
  } catch (e) { return null; }
};
const roadRoute = async (base, a, b) => {
  const j = await roadGet(base + "/route/v1/driving/" + a.lon.toFixed(6) + "," + a.lat.toFixed(6) + ";" + b.lon.toFixed(6) + "," + b.lat.toFixed(6) + "?overview=full&geometries=geojson");
  const rt = j && j.routes && j.routes[0];
  return rt ? { c: rt.geometry.coordinates.map((p) => [Math.round(p[1] * 1e5) / 1e5, Math.round(p[0] * 1e5) / 1e5]), d: Math.round(rt.distance), t: Math.round(rt.duration) } : null;
};
// 站點座標剛好落在高速公路上（例：星陵台的店緊貼神戸淡路鳴門道）時，路線會被吸到高速公路、繞到淡路島再迴轉。
// 偵測到繞太遠，就在兩端周圍 70／150 m 各取 8 個點，用 table 一次比出最短的上下車點，再重畫
const roadUnsnap = async (base, a, b, first) => {
  const ring = (p) => { const o = [p]; [70, 150].forEach((r) => { for (let k = 0; k < 8; k++) { const g = (k * Math.PI) / 4;
    o.push({ lat: p.lat + (r * Math.cos(g)) / 110540, lon: p.lon + (r * Math.sin(g)) / (111320 * Math.cos((p.lat * Math.PI) / 180)) }); } }); return o; };
  const pa = ring(a), pb = ring(b), all = pa.concat(pb);
  const j = await roadGet(base + "/table/v1/driving/" + all.map((p) => p.lon.toFixed(6) + "," + p.lat.toFixed(6)).join(";") +
    "?sources=" + pa.map((_, i) => i).join(";") + "&destinations=" + pb.map((_, i) => i + pa.length).join(";") + "&annotations=distance");
  if (!j || !j.distances) return first;
  let best = null;
  j.distances.forEach((row, i) => row.forEach((d, k) => { if (d != null && (!best || d < best.d)) best = { d, i, k }; }));
  if (!best || best.d > first.d * 0.8) return first;
  const r = await roadRoute(base, pa[best.i], pb[best.k]);
  if (!r || r.d > first.d * 0.8) return first;
  r.c = [[a.lat, a.lon]].concat(r.c, [[b.lat, b.lon]]);
  return r;
};
const fetchRoadLeg = (a, b, mode) => {
  // 有 Google 金鑰：用 Google 的路線（和導航、時間軸一致）；沒有才用 OpenStreetMap
  const g0 = gLegGet(a, b, mode);
  const gc = (g) => [].concat(g.pre ? [g.pre] : [], decodePolyline(g.p), g.post ? [g.post] : []);
  if (g0 && g0.p) return Promise.resolve({ c: gc(g0), d: g0.m, t: g0.s, g: true });
  if (hotLS("gPlacesKey", "")) return gLegFetch(a, b, mode).then((g) => (g && g.p ? { c: gc(g), d: g.m, t: g.s, g: true } : fetchRoadLegOSM(a, b, mode)));
  return fetchRoadLegOSM(a, b, mode);
};
const fetchRoadLegOSM = (a, b, mode) => {
  const k = mode + ":" + a.lat.toFixed(5) + "," + a.lon.toFixed(5) + ">" + b.lat.toFixed(5) + "," + b.lon.toFixed(5);
  if (ROUTE_MEM[k]) return ROUTE_MEM[k];
  const c = routeLS()[k];
  if (c) return (ROUTE_MEM[k] = Promise.resolve(c));
  const bases = mode === "walk" ? ["https://routing.openstreetmap.de/routed-foot"] : ["https://routing.openstreetmap.de/routed-car", "https://router.project-osrm.org"];
  // 排隊一段一段查（約 0.25 秒一段），避免對免費伺服器同時送太多請求
  const run = ROUTE_Q.p.then(async () => {
    for (const base of bases) {
      let out = await roadRoute(base, a, b);
      if (!out) continue;
      if (mode === "car" && out.d > roadStraightM(a, b) * 1.8 + 1000) out = await roadUnsnap(base, a, b, out);
      routeLS()[k] = out; routeSave();
      return out;
    }
    return null;
  });
  ROUTE_Q.p = run.then(() => new Promise((ok) => setTimeout(ok, 250)), () => null);
  ROUTE_MEM[k] = run.then((v) => { if (!v) delete ROUTE_MEM[k]; return v; });
  return ROUTE_MEM[k];
};
// 把一天的站排成「一段一段」：含 🚶 步行段、🅿️ 走回停車場、⛽ 加油
const buildRoadLegs = (spots, start) => {
  const ok = (p) => p && typeof p.lat === "number" && typeof p.lon === "number";
  const legs = []; let prev = ok(start) ? start : null; let mode = "car";
  spots.forEach((x) => {
    if (!ok(x)) return;
    if (prev) legs.push({ a: prev, b: x, mode });
    prev = x; const ns = x.nextStop;
    mode = ns && ns.mode === "walk" ? "walk" : "car";
    if (ns && ok(ns.backToCar)) { legs.push({ a: x, b: ns.backToCar, mode: "walk" }); prev = ns.backToCar; mode = "car"; }
    if (ns && ok(ns.refuel)) { legs.push({ a: prev, b: ns.refuel, mode: "car", gas: true }); prev = ns.refuel; mode = "car"; }
  });
  return legs.filter((l) => Math.abs(l.a.lat - l.b.lat) + Math.abs(l.a.lon - l.b.lon) > 0.0002);
};
// 先畫淡淡的直線，實際路徑查到一段就換一段；開車＝實線、步行＝點線
const drawRoadLegs = (group, legs, color, alive) => {
  legs.forEach((leg) => {
    const walk = leg.mode === "walk";
    const ph = L.polyline([[leg.a.lat, leg.a.lon], [leg.b.lat, leg.b.lon]], { color, weight: 3, opacity: 0.35, dashArray: "4 8" }).addTo(group);
    fetchRoadLeg(leg.a, leg.b, leg.mode).then((r) => {
      if (!r || !alive()) return;
      group.removeLayer(ph);
      const tip = (walk ? "🚶 步行" : "🚗 開車") + " 約 " + Math.max(1, Math.round(r.t / 60)) + " 分・" + (r.d >= 1000 ? (r.d / 1000).toFixed(1) + " km" : r.d + " m") + (r.g ? "（Google，含預測路況）" : "（OpenStreetMap 估算，不含塞車）");
      if (!walk) L.polyline(r.c, { color: "#fff", weight: 8, opacity: 0.7 }).addTo(group);
      L.polyline(r.c, walk ? { color, weight: 4, opacity: 0.95, dashArray: "1 7", lineCap: "round" } : { color, weight: 5, opacity: 0.85 }).addTo(group).bindTooltip(tip, { sticky: true });
    });
  });
};
// 🗺️ 點地圖任一處（例如底圖上的店家圖示）→ 查附近店家，彈出 Google 評分與連結
// 底圖是 OpenStreetMap 的圖片，圖上的店家圖示只是圖案、點不到；改成用點的位置去問 Google Places（有金鑰時）
const POI_MEM = {};
const mapPoiClick = (map, e) => {
  const { lat, lng } = e.latlng;
  const gm = "https://www.google.com/maps/search/?api=1&query=" + lat.toFixed(6) + "," + lng.toFixed(6);
  const foot = '<a href="' + gm + '" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;font-weight:700;color:#1767B3">在 Google 地圖看這個位置 ↗</a>';
  const pop = L.popup({ maxWidth: 280 }).setLatLng(e.latlng).setContent('<div style="font-size:12px;color:#6F695F">查詢附近店家…</div>').openOn(map);
  const key = hotLS("gPlacesKey", "");
  if (!key) { pop.setContent('<div style="font-size:12px;line-height:18px">底圖上的店家圖示點不到資料。<br>在「⭐ 附近熱點」存 Google 金鑰後，點這裡就會列出店名和評分。</div>' + foot); return; }
  const ck = lat.toFixed(4) + "," + lng.toFixed(4);
  const show = (list) => {
    if (!list.length) { pop.setContent('<div style="font-size:12px">這附近 60 m 內沒有找到店家。</div>' + foot); return; }
    pop.setContent(list.map((x) => '<div style="padding:5px 0;border-bottom:1px solid #eee"><a href="' + hotEsc(x.url) + '" target="_blank" rel="noreferrer" style="font-weight:900;color:#1767B3;text-decoration:none">' + hotEsc(x.name) + ' ↗</a>' +
      '<div style="font-size:11px;color:#6F695F">' + (x.rating ? "⭐ " + x.rating.toFixed(1) + "（" + x.n.toLocaleString() + "）・" : "") + hotEsc(x.type || "") + (x.d != null ? "・" + x.d + " m" : "") + "</div></div>").join("") + foot);
  };
  if (POI_MEM[ck]) { show(POI_MEM[ck]); return; }
  if (hotUsage() >= 1000 && !window.confirm("本月已查 " + hotUsage() + " 次，超過 Google 免費額度（1,000 次）後會開始計費。還要查嗎？")) { pop.remove(); return; }
  fetch("https://places.googleapis.com/v1/places:searchNearby", { method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.displayName,places.rating,places.userRatingCount,places.location,places.primaryTypeDisplayName,places.googleMapsUri" },
    body: JSON.stringify({ maxResultCount: 6, rankPreference: "DISTANCE", languageCode: "zh-TW", locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 60 } } }) })
    .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
    .then(({ ok, j }) => {
      hotAddUsage();
      if (!ok) { pop.setContent('<div style="font-size:12px">查詢失敗：' + hotEsc(((j.error && j.error.message) || "").slice(0, 90)) + "</div>" + foot); return; }
      const list = (j.places || []).map((pl) => ({ name: (pl.displayName && pl.displayName.text) || "", rating: pl.rating || 0, n: pl.userRatingCount || 0,
        type: pl.primaryTypeDisplayName && pl.primaryTypeDisplayName.text, url: pl.googleMapsUri || gm,
        d: pl.location ? Math.round(parseFloat(getDistanceFromLatLonInKm(lat, lng, pl.location.latitude, pl.location.longitude)) * 1000) : null })).filter((x) => x.name);
      POI_MEM[ck] = list; show(list);
    })
    .catch(() => pop.setContent('<div style="font-size:12px">離線或查詢失敗。</div>' + foot));
};
const DayMap = ({ spots, start, color, cur, doneUpTo, onOpen, height, focus, onMarker }) => {
  const el = useRef(null);
  const openRef = useRef(onOpen); openRef.current = onOpen;
  const markerCb = useRef(onMarker); markerCb.current = onMarker;
  const mk = useRef({});
  const mapR = useRef(null);
  const sig = spots.map((x) => x.id + (x.time || "")).join(",") + "|" + cur + "|" + doneUpTo;
  useEffect(() => {
    if (!el.current || typeof L === "undefined") return;
    const map = L.map(el.current, { scrollWheelZoom: true, wheelPxPerZoomLevel: 90 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    const pts = [];
    if (start && typeof start.lat === "number") {
      pts.push([start.lat, start.lon]);
      L.marker([start.lat, start.lon], { icon: L.divIcon({ className: "", html: '<div style="width:22px;height:22px;border-radius:11px;background:#8C8578;color:#fff;border:2px solid #fff;font:900 11px/18px sans-serif;text-align:center">起</div>', iconSize: [22, 22], iconAnchor: [11, 11] }) })
        .addTo(map).bindPopup("<b>" + hotEsc(start.name) + "</b><br>起點");
    }
    spots.forEach((x, i) => {
      if (typeof x.lat !== "number") return;
      pts.push([x.lat, x.lon]);
      if (x.nextStop && x.nextStop.backToCar && typeof x.nextStop.backToCar.lat === "number") pts.push([x.nextStop.backToCar.lat, x.nextStop.backToCar.lon]); // 走回停車場
      const done = i < doneUpTo, here = i === cur;
      const bg = here ? "#D93025" : done ? "#B8B2A7" : color;
      const sz = here ? 30 : 26;
      const html = '<div style="width:' + sz + 'px;height:' + sz + 'px;border-radius:' + sz / 2 + 'px;background:' + bg + ';color:#fff;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);font:900 13px/' + (sz - 4) + 'px sans-serif;text-align:center">' + (i + 1) + "</div>";
      const nav = "https://www.google.com/maps/dir/?api=1&destination=" + x.lat + "," + x.lon;
      const m = L.marker([x.lat, x.lon], { icon: L.divIcon({ className: "", html, iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] }), zIndexOffset: here ? 1000 : 0 }).addTo(map);
      mk.current[i] = m;
      m.bindTooltip((i + 1) + ". " + hotEsc(x.name), { direction: "top", offset: [0, -sz / 2] });
      m.on("click", () => markerCb.current && markerCb.current(i));
      m.bindPopup("<b>" + (i + 1) + ". " + hotEsc(x.name) + "</b><br>" + (x.time ? hotEsc(x.time) + " 抵達・" : "") + "停留 " + hotEsc(x.stay || "") +
          '<div style="display:flex;gap:6px;margin-top:6px"><button data-open="' + i + '" style="min-height:34px;padding:0 10px;border-radius:17px;border:0;background:' + color + ';color:#fff;font-weight:900;font-family:inherit">看站點 ›</button>' +
          '<a href="' + nav + '" target="_blank" rel="noreferrer" style="display:flex;align-items:center;min-height:34px;padding:0 10px;border-radius:17px;border:1px solid #ccc;text-decoration:none;color:#1767B3;font-weight:700">導航 ↗</a></div>');
    });
    let alive = true;
    const legs = buildRoadLegs(spots, start);
    legs.forEach((l) => { if (l.gas) { pts.push([l.b.lat, l.b.lon]); L.marker([l.b.lat, l.b.lon], { icon: L.divIcon({ className: "", html: '<div style="width:22px;height:22px;border-radius:11px;background:#fff;border:2px solid #D93025;font:13px/18px sans-serif;text-align:center">⛽</div>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(map).bindTooltip("⛽ " + hotEsc(l.b.name || "加油站")); } });
    drawRoadLegs(map, legs, color, () => alive);
    map.on("click", (e) => mapPoiClick(map, e));
    map.on("popupopen", (e) => {
      const b = e.popup.getElement() && e.popup.getElement().querySelector("button[data-open]");
      if (b) b.onclick = () => openRef.current(+b.dataset.open);
    });
    const fit = () => { if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.1)); else if (pts.length) map.setView(pts[0], 13); else map.setView([35.3, 134.2], 8); };
    fit();
    mapR.current = map;
    setTimeout(() => map.invalidateSize(), 50);
    let lastW = el.current.clientWidth, lastH = el.current.clientHeight;
    // 使用者自己縮放／拖過地圖後，改變寬度（拖中線）時只重算大小、不跳回全覽
    let touched = false; const mark = () => { touched = true; };
    ["wheel", "mousedown", "touchstart"].forEach((ev) => el.current.addEventListener(ev, mark, { passive: true }));
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { const w = el.current && el.current.clientWidth, h = el.current && el.current.clientHeight; if (!w || (w === lastW && h === lastH)) return; lastW = w; lastH = h; map.invalidateSize(); if (!touched) fit(); }) : null;
    if (ro) ro.observe(el.current);
    return () => { alive = false; if (ro) ro.disconnect(); mk.current = {}; mapR.current = null; map.remove(); };
  }, [sig, color]);
  // 清單滑過／點選某站 → 地圖上那一站顯示名稱
  useEffect(() => {
    Object.values(mk.current).forEach((m) => m.closeTooltip());
    const m = focus != null && mk.current[focus];
    if (m && mapR.current) { m.openTooltip(); if (!mapR.current.getBounds().contains(m.getLatLng())) mapR.current.panTo(m.getLatLng()); }
  }, [focus, sig]);
  return <div ref={el} style={{ height: height || "60vh", minHeight: 320, borderRadius: 14, border: `2px solid ${METRO.line}`, overflow: "hidden", marginBottom: 8 }} />;
};
// 🔀 最短順序：每天固定點（飯店／取還車／機場／滑雪場／溫泉／晚餐超市）之間的站，用 DP 找最短開車順序
// 距離＝直線 ×1.3 估算；「步行到…」與停車場後的站綁在前一站一起移動
const routeKm = (a, b) => { const R = 6371, t = Math.PI / 180; const dLa = (b.lat - a.lat) * t, dLo = (b.lon - a.lon) * t;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) * 1.3; };
const OPT_FIXED = (x) => !!x.mapAnchor || isHotel(x.name) || /萬翠樓|還車|機場|取車|溫泉|浪漫湯|滑雪|永旺|イオン|MaxValu|マックスバリュ|LAMU|スーパー|超市/.test(x.name);
const optPathKm = (start, list) => { let d = 0, p = start; list.forEach((x) => { if (typeof x.lat === "number") { if (p) d += routeKm(p, x); p = x; } }); return d; };
const optimizeDay = (spots, start, keepUpTo = -1) => {
  const blocks = [];
  spots.forEach((x, i) => {
    const walk = i > 0 && (/^步行到|^接泊到/.test(x.name) || /停車場|駐車場|[Pp]arking/.test(spots[i - 1].name) || (spots[i - 1].nextStop && spots[i - 1].nextStop.mode === "walk"));
    if (walk && blocks.length) { const b = blocks[blocks.length - 1]; b.items.push(x); if (i <= keepUpTo) b.fixed = true; }
    else blocks.push({ items: [x], fixed: i <= keepUpTo || OPT_FIXED(x) || typeof x.lat !== "number" });
  });
  const head = (b) => b.items.find((x) => typeof x.lat === "number"), tail = (b) => [...b.items].reverse().find((x) => typeof x.lat === "number");
  const out = []; let prev = start; let seg = [];
  const flush = (end) => {
    const n = seg.length;
    if (n > 1 && n <= 14) {
      const D = (i, j) => routeKm(tail(seg[i]), head(seg[j]));
      const N = 1 << n, dp = new Float64Array(N * n).fill(Infinity), par = new Int8Array(N * n).fill(-1);
      for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = prev ? routeKm(prev, head(seg[j])) : 0;
      for (let m = 1; m < N; m++) for (let j = 0; j < n; j++) { const v = dp[m * n + j]; if (!(v < Infinity)) continue;
        for (let k = 0; k < n; k++) if (!(m & (1 << k))) { const m2 = m | (1 << k), w = v + D(j, k); if (w < dp[m2 * n + k]) { dp[m2 * n + k] = w; par[m2 * n + k] = j; } } }
      let best = -1, bv = Infinity; for (let j = 0; j < n; j++) { const w = dp[(N - 1) * n + j] + (end ? routeKm(tail(seg[j]), end) : 0); if (w < bv) { bv = w; best = j; } }
      const ord = []; let m = N - 1, j = best; while (j >= 0) { ord.push(j); const pj = par[m * n + j]; m &= ~(1 << j); j = pj; }
      ord.reverse().forEach((k) => out.push(...seg[k].items));
    } else seg.forEach((b) => out.push(...b.items));
    seg = [];
  };
  blocks.forEach((b) => { if (b.fixed) { flush(head(b)); out.push(...b.items); prev = tail(b) || prev; } else seg.push(b); });
  flush(null);
  return { order: out, before: optPathKm(start, spots), after: optPathKm(start, out) };
};
const OptimizeSheet = ({ day, dayIdx, spots, res, color, organize, close, showToast }) => {
  const undoKey = "metro_order_undo_" + day.dayId;
  const [undo] = useState(() => hotLS(undoKey, ""));
  const save = res.before - res.after;
  const pos = {}; spots.forEach((x, i) => { pos[x.sid || x.id] = i + 1; });
  const skippedSids = () => organize.composeDay(window.RAW_KML_DATA[dayIdx]).filter((x) => x.skipped).map((x) => x.sid);
  const apply = () => {
    hotSet(undoKey, JSON.stringify(spots.map((x) => x.sid || x.id).concat(skippedSids())));
    organize.setDayOrder(day.dayId, res.order.map((x) => x.sid || x.id).concat(skippedSids()));
    showToast && showToast("已改成最短順序，時間已重算");
    close();
  };
  const restore = () => { try { organize.setDayOrder(day.dayId, JSON.parse(undo)); } catch (e) {} hotSet(undoKey, null); showToast && showToast("已還原成上一次的順序"); close(); };
  const btn = (bg, fg) => ({ minHeight: 48, borderRadius: 14, border: bg === "#fff" ? `2px solid ${METRO.line}` : 0, background: bg, color: fg, fontFamily: "inherit", fontSize: 15, fontWeight: 900 });
  return (
    <Sheet title={"🔀 最短順序・" + day.title} close={close}>
      <div style={{ fontSize: 15, fontWeight: 900 }}>目前約 {Math.round(res.before)} km → 建議約 {Math.round(res.after)} km{save >= 1 ? `（省 ${Math.round(save)} km，約 ${Math.round(save / 45 * 60)} 分）` : "（已經是最短）"}</div>
      <div style={{ fontSize: 12, color: METRO.sub, lineHeight: "18px" }}>📌 不動：飯店、取／還車、機場、滑雪場、溫泉、晚餐超市{dayIdx > 0 ? "；起點是前一晚飯店" : ""}。「步行到…」跟著前一站一起移。距離是直線 ×1.3 估算，沒算營業時間，套用後請看各站抵達時間。</div>
      {save >= 1 && <DayMap spots={res.order.map((x) => ({ ...x, time: "" }))} start={res.start} color={color} cur={-1} doneUpTo={0} onOpen={() => {}} />}
      {save >= 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {res.order.map((x, i) => {
            const was = pos[x.sid || x.id];
            return (
              <div key={x.sid || x.id} style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 14, padding: "4px 0", borderBottom: `1px solid ${METRO.line}` }}>
                <span style={{ fontFamily: MONO, fontWeight: 900, color, minWidth: 22 }}>{i + 1}</span>
                <span style={{ flex: 1 }}>{x.name}</span>
                {was !== i + 1 && <span style={{ fontSize: 11, color: "#C2410C", fontWeight: 700, whiteSpace: "nowrap" }}>原第 {was} 站</span>}
              </div>
            );
          })}
        </div>
      )}
      {save >= 1 && <button onClick={() => { haptic(); apply(); }} style={btn(color, "#fff")}>套用這個順序</button>}
      {undo && <button onClick={() => { haptic(); restore(); }} style={btn("#fff", METRO.ink)}>↩️ 還原成套用前的順序</button>}
    </Sheet>
  );
};
const DayLine = ({ openSearch, tripData, st, dayIdx, go, back, openDetail, depart, winterRoutes, delay, edit, organize, openKeyModal, showToast, runIntelAll, openRadar }) => {
  const [organizing, setOrganizing] = useState(false);
  const exitOrganizing = () => setOrganizing(false);
  const [insertOpen, setInsertOpen] = useState(false);
  const [view, setView] = useState(() => hotLS("dayView", "list"));
  const [optOpen, setOptOpen] = useState(false);
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(min-width: 900px)").matches);
  useEffect(() => { if (!window.matchMedia) return; const mq = window.matchMedia("(min-width: 900px)"); const f = () => setWide(mq.matches); f(); mq.addEventListener ? mq.addEventListener("change", f) : mq.addListener(f); return () => { mq.removeEventListener ? mq.removeEventListener("change", f) : mq.removeListener(f); }; }, []);
  const [focus, setFocus] = useState(null);
  // 筆電：拖曳中線調整「清單｜地圖」寬度（清單 22%～70%），記在這台裝置
  const splitRef = useRef(null);
  const [splitPct, setSplitPct] = useState(() => { const v = parseFloat(hotLS("daySplit", 46.5)); return v >= 22 && v <= 70 ? v : 46.5; });
  const setSplit = (v) => { const c = Math.min(70, Math.max(22, v)); setSplitPct(c); try { localStorage.setItem("daySplit", JSON.stringify(c)); } catch (e) {} };
  const [dragging, setDragging] = useState(false);
  const splitDown = (e) => {
    const box = splitRef.current && splitRef.current.getBoundingClientRect(); if (!box) return;
    e.preventDefault(); setDragging(true);
    const inner = box.width - 32 - 20; // 扣掉左右 padding 與中線寬度
    const move = (ev) => setSplit(((ev.clientX - box.left - 16 - 10) / inner) * 100);
    const up = () => { setDragging(false); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); document.body.style.cursor = ""; document.body.style.userSelect = ""; };
    document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const dayMapEl = (h) => {
    const prevDay = dayIdx > 0 ? tripData[dayIdx - 1].spots : null;
    const start = prevDay && prevDay.length ? ([...prevDay].reverse().find((x) => isHotel(x.name) || /萬翠樓/.test(x.name)) || prevDay[prevDay.length - 1]) : null;
    return (
      <>
        <DayMap spots={spots} start={start} color={color} cur={cur} doneUpTo={isPastDay ? spots.length : isToday ? cur : 0} height={h} focus={focus} onMarker={(i) => onMarkerRef.current(i)}
          onOpen={(i) => { haptic(); go({ level: "station", day: dayIdx, spot: i }); }} />
        <div style={{ fontSize: 11, color: METRO.sub, marginBottom: 12 }}>號碼＝當天順序，和{wide ? "左邊" : "下方"}清單的號碼相同；虛線是直線連接，不是實際開車路線。點號碼可看站點或導航{wide ? "，滑過清單會在地圖標出那一站" : ""}。{isToday ? "紅色是目前這站。" : ""}</div>
      </>
    );
  };
  const onMarkerRef = useRef(null);
  const onMarker = (i) => { setFocus(i); const r = document.querySelector('[data-stop="' + i + '"]'); if (r) r.scrollIntoView({ block: "center", behavior: "smooth" }); };
  onMarkerRef.current = onMarker;
  useEffect(() => { hotSet("dayView", view); }, [view]);
  const pressTimer = useRef(null);
  const pressStart = () => { clearTimeout(pressTimer.current); pressTimer.current = setTimeout(() => { haptic(30); setOrganizing(true); }, 300); };
  const pressEnd = () => clearTimeout(pressTimer.current);
  const day = tripData[dayIdx];
  const spots = day.spots;
  const color = METRO.colors[dayIdx], tint = METRO.tints[dayIdx], on = METRO.onColor[dayIdx];
  const isToday = st.phase === "trip" && st.dayIdx === dayIdx;
  const isPastDay = st.phase === "done" || (st.phase === "trip" && dayIdx < st.dayIdx);
  const cur = isToday ? st.spotIdx : -1;
  const lunchLeg = findLunchLeg(spots);
  const dinner = dinnerStops(spots, 0);
  const wr = (winterRoutes || []).find((w) => w.dayId === day.dayId);
  const risk = wr ? { high: ["高風險", "#FFD2CC", "#8A1C12"], medium: ["中風險", "#FFE08A", "#5A4300"], low: ["低風險", "#CDEBD8", "#0B5E36"] }[wr.risk] : null;
  const prevHotel = dayIdx > 0 ? (window.HOTEL_INFO || [])[dayIdx - 1] : null;
  const optRes = useMemo(() => {
    if (isPastDay || !organize) return null;
    const pd = dayIdx > 0 ? tripData[dayIdx - 1].spots : null;
    const start = pd ? ([...pd].reverse().find((x) => isHotel(x.name) || /萬翠樓/.test(x.name)) || pd[pd.length - 1]) : null;
    const r = optimizeDay(spots, start, isToday ? cur : -1);
    r.start = start; return r;
  }, [spots, dayIdx, isToday, cur, isPastDay]);
  const optSave = optRes ? optRes.before - optRes.after : 0;
  const optWorth = optSave >= 10 && optSave >= optRes.before * 0.1;
  const curRef = useRef(null);
  useEffect(() => {
    if (curRef.current) curRef.current.scrollIntoView({ block: "center", behavior: "instant" in document.documentElement.style ? "instant" : "auto" });
    else window.scrollTo(0, 0);
  }, [dayIdx]);

  return (
    <div style={{ paddingBottom: 24 }}>
      <div style={{ background: color, color: on, padding: "calc(12px + env(safe-area-inset-top)) 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button aria-label="返回路線圖" onClick={() => { haptic(); back(); }}
            style={{ width: 48, height: 48, borderRadius: 24, background: "rgba(255,255,255,.2)", color: on, border: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <span style={{ width: 36, height: 36, borderRadius: 18, background: "#fff", color: METRO.colors[dayIdx], fontFamily: MONO, fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {String(dayIdx + 1).padStart(2, "0")}
          </span>
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 900 }}>{day.title}</div>
            <div style={{ fontSize: 12, opacity: 0.9 }}>{day.date}・Day {dayIdx + 1} / {tripData.length}{isToday ? "・今天" : ""}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {isToday && <span style={hdrChip("#fff", color)}>已完成 {st.spotIdx} 站</span>}
          <label style={{ ...hdrChip("rgba(255,255,255,.2)", on), gap: 4, cursor: "pointer" }}>
            {spots.length} 站・出發
            <input type="time" value={(edit && edit.dayStartTimes[day.dayId]) || day.defaultStart} onChange={(e) => edit && e.target.value && edit.handleDayStartTimeChange(day.dayId, e.target.value)}
              style={{ background: "transparent", border: 0, color: on, fontFamily: MONO, fontSize: 12, fontWeight: 700, width: 78, padding: 0, colorScheme: "dark" }} />
            ✎
          </label>
          {risk && <span style={hdrChip(risk[1], risk[2])}>雪況 {risk[0]}</span>}
          {openRadar && <button onClick={() => { haptic(); openRadar(dayIdx); }} style={{ ...hdrChip("#FFE08A", "#5A4300"), border: 0, fontFamily: "inherit", cursor: "pointer" }}>📡 掃這一天</button>}
          {runIntelAll && !isPastDay && <button onClick={() => { haptic(); runIntelAll(dayIdx); }} style={{ ...hdrChip("rgba(255,255,255,.92)", "#1767B3"), border: 0, fontFamily: "inherit", cursor: "pointer" }}>✨ 查核今天 {spots.length} 站</button>}
          {isToday && delay !== 0 && <span style={hdrChip(delay > 0 ? "#FFD2CC" : "#CDEBD8", delay > 0 ? "#8A1C12" : "#0B5E36")}>{delay > 0 ? `進度晚 ${delay} 分・後面已順延` : `進度早 ${-delay} 分`}</span>}
        </div>
        {!isToday && !isPastDay && (() => {
          const ret = spots.findIndex((x) => /還車/.test(x.name));
          if (ret < 0) return null;
          const tl = metroTimeline(spots);
          const eta = tl[ret].a;
          const deadline = timeToMinutes((window.CAR_RENTAL_INFO && window.CAR_RENTAL_INFO.returnTime) || "16:30");
          const fl = window.FLIGHT_INFO && window.FLIGHT_INFO.inbound;
          const ap = spots.findIndex((x, k) => k > ret && /機場/.test(x.name));
          const apEta = ap >= 0 ? tl[ap].a : null;
          const flMin = fl ? timeToMinutes(fl.dep) : null;
          const fuel = ret > 0 && spots[ret - 1].nextStop && spots[ret - 1].nextStop.refuel;
          const ok = eta <= deadline && (apEta == null || flMin == null || flMin - apEta >= 90);
          return (
            <div style={{ background: ok ? "#CDEBD8" : "#FFD2CC", color: ok ? "#0B5E36" : "#8A1C12", borderRadius: 12, padding: "8px 10px", fontSize: 12, fontWeight: 900, lineHeight: "18px" }}>
              {ok ? "✅ " : "⚠️ "}{fuel ? `${fuel.at} 加油 → ` : ""}{minutesToTimeStr(eta)} 到還車點（期限 {minutesToTimeStr(deadline)}{eta <= deadline ? `，還有 ${deadline - eta} 分` : `，超過 ${eta - deadline} 分`}）
              {apEta != null && flMin != null ? `・${minutesToTimeStr(apEta)} 到機場，${fl.flight} ${fl.dep} 起飛前 ${Math.floor((flMin - apEta) / 60)} 小時 ${(flMin - apEta) % 60} 分` : ""}
              {!ok && <span style={{ fontWeight: 700 }}><br />請縮短前面幾站的停留或略過一站。</span>}
            </div>
          );
        })()}
        {isToday && (() => {
          const ret = spots.findIndex((x) => /還車/.test(x.name));
          if (ret >= 0 && ret > cur) {
            const eta = metroTimeline(spots)[ret].a;
            const deadline = timeToMinutes((window.CAR_RENTAL_INFO && window.CAR_RENTAL_INFO.returnTime) || "16:30");
            if (eta > deadline) return (
              <div style={{ background: "#FFD2CC", color: "#8A1C12", borderRadius: 12, padding: "8px 10px", fontSize: 12, fontWeight: 900 }}>
                ⚠️ 照目前進度 {minutesToTimeStr(eta)} 才到還車點，已超過 {minutesToTimeStr(deadline)}。請跳過一站或縮短停留，不然趕不上飛機。
              </div>
            );
            return null;
          }
          const h = hotelIndex(spots);
          if (h < 0 || h <= cur) return null;
          const eta = metroTimeline(spots)[h].a;
          if (eta < 21 * 60) return null;
          return (
            <div style={{ background: "rgba(0,0,0,.18)", borderRadius: 12, padding: "8px 10px", fontSize: 12, fontWeight: 700 }}>
              照目前進度 {minutesToTimeStr(eta)} 才到飯店，建議跳過一站或縮短停留（到「詳細卡片」改停留時間）
            </div>
          );
        })()}
      </div>

      <DayTabs tripData={tripData} st={st} dayIdx={dayIdx} onPick={(i) => go({ level: "day", day: i }, true)} />

      {organizing && <BackCloser onClose={exitOrganizing} />}
      {organizing && (
        <div style={{ position: "sticky", top: 60, zIndex: 31, background: "#FFE08A", color: "#5A4300", padding: "8px 16px", display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 900 }}>
          <span style={{ flex: 1 }}>整理模式：按住 ⠿ 拖曳、▲▼、略過</span>
          <button onClick={() => { haptic(); setOrganizing(false); }} style={{ minHeight: 36, padding: "0 14px", borderRadius: 18, border: 0, background: "#5A4300", color: "#fff", fontFamily: "inherit", fontWeight: 900 }}>完成</button>
        </div>
      )}
      <div ref={splitRef} style={wide ? { display: "grid", gridTemplateColumns: `minmax(0,${splitPct}fr) 20px minmax(0,${100 - splitPct}fr)`, padding: "14px 16px 0", alignItems: "start" } : { padding: "14px 16px 0" }}>
      <div style={{ minWidth: 0 }}>
        {!organizing && (
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            {!wide && [["list", "☰ 清單"], ["map", "🗺️ 地圖"]].map(([k, t]) => (
              <button key={k} onClick={() => { haptic(); setView(k); }} aria-pressed={view === k}
                style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, border: `2px solid ${view === k ? color : METRO.line}`, background: view === k ? color : "#fff", color: view === k ? on : METRO.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 900 }}>{t}</button>
            ))}
            {optRes && <button onClick={() => { haptic(); setOptOpen(true); }} style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, border: `2px solid ${METRO.line}`, background: "#fff", color: METRO.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 900, marginLeft: "auto" }}>🔀 最短順序</button>}
            {(() => { const legs = dayLegsForGoogle(day); if (!legs.length || !hotLS("gPlacesKey", "")) return null; const got = legs.filter((l) => gLegGet(l.a, l.b, l.mode)).length;
              return <button onClick={() => { haptic(); if (!window.confirm("用目前的出發時間重新向 Google 查這天的車程（含預測路況）？\n約 " + legs.length + " 次查詢，免費額度內。")) return; const c = grLoad(); legs.forEach((l) => { delete c[grKey(l.a, l.b, l.mode)]; }); grSave(); window.dispatchEvent(new Event("groutes")); showToast && showToast("重新查詢 Google 車程中…"); }}
                title="時間軸的車程來源" style={{ minHeight: 40, padding: "0 12px", borderRadius: 20, border: `2px solid ${got === legs.length ? "#13804A" : METRO.line}`, background: "#fff", color: got === legs.length ? "#13804A" : METRO.sub, fontFamily: "inherit", fontSize: 12, fontWeight: 900 }}>🚗 Google 車程 {got}/{legs.length}{got === legs.length ? " ✓" : "…"}</button>; })()}
            {openSearch && <button onClick={() => { haptic(); openSearch(); }} aria-label="查站名" title="查站名：這家店排進行程了嗎？" style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, border: `2px solid ${METRO.line}`, background: "#fff", color: METRO.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 900, marginLeft: optRes ? 0 : "auto" }}>🔎 查站名</button>}
          </div>
        )}
        {!organizing && optWorth && (
          <button onClick={() => { haptic(); setOptOpen(true); }} style={{ width: "100%", textAlign: "left", marginBottom: 12, background: "#FFF6E3", border: "2px solid #E89B00", borderRadius: 14, padding: "10px 12px", fontFamily: "inherit", color: "#5A4300" }}>
            <div style={{ fontSize: 14, fontWeight: 900 }}>⚠️ 這天有折返：約 {Math.round(optRes.before)} km，最短約 {Math.round(optRes.after)} km</div>
            <div style={{ fontSize: 12 }}>可省 {Math.round(optSave)} km（約 {Math.round(optSave / 45 * 60)} 分車程），點這裡看建議順序 ›</div>
          </button>
        )}
        {optOpen && optRes && <OptimizeSheet day={day} dayIdx={dayIdx} spots={spots} res={optRes} color={color} organize={organize} close={() => setOptOpen(false)} showToast={showToast} />}
        {!wide && !organizing && view === "map" && (
          <div style={{ position: "sticky", top: 60, zIndex: 20, background: METRO.bg, paddingTop: 6, marginTop: -6 }}>{dayMapEl("40vh")}</div>
        )}
        {prevHotel && !organizing && (
          <StopRow time={day.startLeg ? day.startLeg.dep : ""} timeColor="#6F695F" lineTop={null} lineBottom={METRO.past} dot={<span style={capsule("#8C8578")} />}>
            <div style={{ fontSize: 14, color: "#6F695F" }}>{day.startLeg ? day.startLeg.name : prevHotel.name}</div>
            <div style={{ fontSize: 11, color: "#6F695F" }}>起點・由 {String(dayIdx).padStart(2, "0")} 轉乘{day.startLeg ? `・${day.startLeg.dep} 出發，${day.startLeg.mode === "walk" ? "步行" : "開車"}往第一站約 ${day.startLeg.min} 分（${day.startLeg.km} km${day.startLeg.gsrc ? "・Google" : "・估算"}）` : ""}</div>
            {day.startLeg && (
              <a href={day.startLeg.nav} target="_blank" rel="noreferrer" onClick={(e) => { e.stopPropagation(); haptic(); }}
                style={{ alignSelf: "flex-start", marginTop: 4, display: "inline-flex", alignItems: "center", minHeight: 34, padding: "0 12px", borderRadius: 17, background: color, color: METRO.onColor[dayIdx], fontSize: 12, fontWeight: 900, textDecoration: "none" }}>
                🧭 導航到第一站{spots[0] ? "：" + metroShort(spots[0].name) : ""}
              </a>
            )}
          </StopRow>
        )}
        {organizing && <OrganizeList day={day} dayIdx={dayIdx} spots={spots} cur={cur} isToday={isToday} isPastDay={isPastDay} organize={organize} showToast={showToast} color={color} />}
        {!organizing && spots.map((s, i) => {
          const done = isPastDay || (isToday && i < cur);
          const here = i === cur;
          const minor = MINOR_RE.test(s.name);
          const hotel = isHotel(s.name) || /萬翠樓/.test(s.name);
          const lineC = done ? tint : color;
          const lineAfter = i < spots.length - 1 ? (isPastDay || (isToday && i < cur) ? tint : color) : null;
          const isNext = isToday && i === cur + 1;
          const isDinner = dinner.list.includes(i);
          const items = [];
          items.push(
            <StopRow key={s.id} data-stop={i} hl={focus === i} onMouseEnter={() => wide && setFocus(i)} refEl={here ? curRef : null} time={s.time} timeColor={here ? METRO.here : s.shifted && delay > 0 ? "#C2410C" : isNext ? color : done ? "#6F695F" : "#3D3830"}
              lineTop={i === 0 && !prevHotel ? null : lineC} lineBottom={lineAfter}
              dot={here ? <span style={{ width: 26, height: 26, boxSizing: "border-box", borderRadius: 13, background: "#fff", border: `7px solid ${METRO.here}` }} />
                : hotel ? <span style={capsule(METRO.ink)} />
                : s.custom ? <span style={{ fontSize: 16, lineHeight: "18px" }}>⭐</span>
                : minor ? <span style={{ width: 8, height: 8, borderRadius: 4, background: done ? tint : "#fff", border: done ? 0 : `2px solid ${color}` }} />
                : <span style={{ width: 18, height: 18, boxSizing: "border-box", borderRadius: 9, background: done ? tint : "#fff", border: done ? 0 : `4px solid ${color}` }} />}
              onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: i }); }}
              onPointerDown={pressStart} onPointerUp={pressEnd} onPointerLeave={pressEnd} onPointerCancel={pressEnd} onPointerMove={(e) => { if (e.movementY && Math.abs(e.movementY) > 2) pressEnd(); }}>
              {here ? (
                <div style={{ background: "#fff", border: `2px solid ${METRO.here}`, borderRadius: 16, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {numBadge(i, "#D93025", "#fff")}
                    <div style={{ fontSize: 15, fontWeight: 900, flex: 1 }}>{s.name} {!s.noCoord && <GLink s={s} />}</div>
                    <span style={{ height: 22, padding: "0 8px", borderRadius: 11, background: METRO.here, color: "#fff", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", flexShrink: 0 }}>
                      {st.source === "time" ? "推估" : "我在這"}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#3D3830" }}>停留 {s.stay}・{s.actualDepTime ? `已於 ${s.actualDepTime} 出發` : delay > 0 ? `原定 ${minutesToTimeStr(timeToMinutes(s.time) + parseStayDuration(s.stay))} 出發・已超過，出發時按下方按鈕` : `預計 ${minutesToTimeStr(timeToMinutes(s.time) + parseStayDuration(s.stay))} 出發`}</div>
                  {s.desc && <div style={{ fontSize: 12, color: "#0B5E36", fontWeight: 700, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>觀光：{s.desc}</div>}
                  <div style={{ display: "flex", gap: 6, marginTop: 4 }} onClick={(e) => e.stopPropagation()}>
                    {i < spots.length - 1 && (
                      <PillBtn dark onClick={() => depart(dayIdx, s)} style={{ background: color, borderColor: color, color: on, flex: 2 }}>
                        {s.actualDepTime ? "取消出發" : "出發往下一站"}
                      </PillBtn>
                    )}
                    <PillBtn onClick={() => go({ level: "station", day: dayIdx, spot: i })} style={{ color: METRO.here, borderColor: METRO.here }}>看提醒 ›</PillBtn>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingTop: 2, paddingBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {numBadge(i, done ? "#B8B2A7" : color, done ? "#fff" : on)}
                    <span style={{ fontSize: minor ? 13 : 14, fontWeight: isNext || hotel ? 900 : 400, color: done ? "#6F695F" : METRO.ink }}>{s.name}</span>
                    {!s.noCoord && <GLink s={s} done={done} />}
                    <TaxBadge s={s} showToast={showToast} />
                    {isNext && <span style={{ height: 20, padding: "0 7px", borderRadius: 10, border: `2px solid ${color}`, color: dayIdx === 3 ? "#8A5A00" : color, fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center" }}>下一站</span>}
                    {isDinner && <span style={{ height: 20, padding: "0 7px", borderRadius: 10, background: "#7B52AE", color: "#fff", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center" }}>晚餐採買</span>}
                    {done && <span style={{ fontSize: 11, color: "#6F695F" }}>✓</span>}
                  </div>
                  {!s.nextStop && !hotel && (() => { const h = spots.map((y) => isHotel(y.name) || /萬翠樓/.test(y.name)).lastIndexOf(true); if (h < 0 || h >= i || typeof s.lat !== "number") return null;
                    const km = parseFloat(getDistanceFromLatLonInKm(s.lat, s.lon, spots[h].lat, spots[h].lon)) * 1.3; const wm = Math.max(1, Math.round((km / 4) * 60));
                    return <div style={{ fontSize: 11, color: "#6F695F" }}>停留 {s.stay}・🏨 最後走回飯店約 {wm} 分</div>; })()}
                  {s.nextStop && !hotel && <div style={{ fontSize: 11, color: "#6F695F" }}>停留 {s.stay}・{s.nextStop.refuel ? `往加油站 ${s.nextStop.refuel.toGas} 分` : s.nextStop.backToCar ? `走回停車場 ${s.nextStop.backToCar.walkMin} 分` : s.nextStop.mode === "walk" ? `步行往下站 ${s.nextStop.travelMin} 分` : `往下站 ${s.nextStop.driveTime.replace("m", " 分")}${s.nextStop.gsrc ? "（Google）" : "（估）"}`}</div>}
                  {hotel && dayIdx < tripData.length - 1 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                      <span style={{ fontSize: 11, color: "#3D3830" }}>明天轉乘</span>
                      <span style={{ height: 24, padding: "0 8px", borderRadius: 12, background: METRO.colors[dayIdx + 1], color: METRO.onColor[dayIdx + 1], fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", gap: 4 }}>
                        <span style={{ fontFamily: MONO }}>{String(dayIdx + 2).padStart(2, "0")}</span>{tripData[dayIdx + 1].title}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </StopRow>
          );
          if (s.nextStop && s.nextStop.refuel) {
            const rf = s.nextStop.refuel; const RF = window.REFUEL_INFO || {};
            items.push(
              <StopRow key={s.id + "-fuel"} time={rf.at} timeColor={done ? "#6F695F" : "#B3261E"} lineTop={lineAfter} lineBottom={lineAfter}
                dot={<span style={{ width: 22, height: 22, borderRadius: 6, background: done ? "#B8B2A7" : "#B3261E", color: "#fff", fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center" }}>⛽</span>}>
                <div style={{ background: done ? "#F7F4EE" : "#FDECEA", border: `2px dashed ${done ? METRO.past : "#B3261E"}`, borderRadius: 14, padding: "8px 12px", marginBottom: 8, display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ fontSize: 13, fontWeight: 900, color: done ? "#6F695F" : "#8A1C12" }}>⛽ 還車前加滿油：{rf.name}（{RF.hours || ""}）</div>
                  <div style={{ fontSize: 12, color: done ? "#6F695F" : "#8A1C12" }}>加油約 {rf.min} 分・再開 {rf.toRet} 分到還車點・{RF.tip || "收據留著"}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => { haptic(); try { navigator.clipboard.writeText(rf.mapCode.replace(/\s/g, "")); showToast && showToast("加油站 MapCode " + rf.mapCode + " 已複製"); } catch (e) {} }} style={{ minHeight: 32, padding: "0 10px", borderRadius: 16, border: "1px solid #B3261E", background: "#fff", color: "#8A1C12", fontFamily: "inherit", fontSize: 12, fontWeight: 700 }}>MapCode {rf.mapCode} ⧉</button>
                    <a href={`https://www.google.com/maps/dir/?api=1&destination=${rf.lat},${rf.lon}&travelmode=driving&dir_action=navigate`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", minHeight: 32, padding: "0 10px", borderRadius: 16, border: "1px solid #B3261E", background: "#fff", color: "#8A1C12", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>導航到加油站 ↗</a>
                  </div>
                  {RF.alt && <div style={{ fontSize: 11, color: METRO.sub }}>備案：{RF.alt.name}（{RF.alt.hours}）MapCode {RF.alt.mapCode}</div>}
                </div>
              </StopRow>
            );
          }
          if (s.nextStop && s.nextStop.backToCar) {
            const bc = s.nextStop.backToCar;
            items.push(
              <StopRow key={s.id + "-car"} time={bc.at} timeColor={done ? "#6F695F" : "#1767B3"} lineTop={lineAfter} lineBottom={lineAfter}
                dot={<span style={{ width: 22, height: 22, borderRadius: 6, background: done ? "#B8B2A7" : "#1767B3", color: "#fff", fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>P</span>}
                onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: bc.idx }); }}>
                <div style={{ background: done ? "#F7F4EE" : "#EAF2FB", border: `2px dashed ${done ? METRO.past : "#1767B3"}`, borderRadius: 14, padding: "8px 12px", marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 900, color: done ? "#6F695F" : "#0B3D73", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>🚶 走回 {numBadge(bc.idx, done ? "#B8B2A7" : color, done ? "#fff" : on)} {metroShort(bc.name)} 取車</div>
                  <div style={{ fontSize: 12, color: done ? "#6F695F" : "#0B3D73" }}>步行約 {bc.walkMin} 分・{bc.at} 開車出發，往下站約 {bc.driveMin} 分</div>
                </div>
              </StopRow>
            );
          }
          if (i === lunchLeg) {
            items.push(
              <StopRow key={s.id + "-lunch"} time="午餐" timeColor="#8A5A00" lineTop={lineAfter} lineBottom={lineAfter} dot={null}
                onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: i }); }}>
                <div style={{ background: "#FFF6E3", border: "2px dashed #E89B00", borderRadius: 14, padding: "8px 12px", marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 900, color: "#5A4300" }}>午餐順路（12–16 點移動）</div>
                  <div style={{ fontSize: 12, color: "#5A4300" }}>內用丼飯／外帶飯糰，點這裡看順路店家</div>
                </div>
              </StopRow>
            );
          }
          if (dinner.h >= 0 && !dinner.list.length && i === dinner.h - 1) {
            items.push(
              <StopRow key={s.id + "-dinner"} time="採買" timeColor="#5B3A8A" lineTop={lineAfter} lineBottom={lineAfter} dot={null}
                onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: i }); }}>
                <div style={{ background: "#F4EFFA", border: "2px dashed #7B52AE", borderRadius: 14, padding: "8px 12px", marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 900, color: "#5B3A8A" }}>進飯店前採買折扣便當</div>
                  <div style={{ fontSize: 12, color: "#5B3A8A" }}>沿路找超市／便利商店</div>
                </div>
              </StopRow>
            );
          }
          return items;
        })}
        {(() => {
          const skipped = organize ? organize.composeDay(window.RAW_KML_DATA[dayIdx]).filter((x) => x.skipped) : [];
          if (!skipped.length) return null;
          return (
            <div style={{ marginTop: 12, background: "#fff", border: `1px dashed ${METRO.past}`, borderRadius: 14, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 900, color: METRO.sub }}>已略過 {skipped.length} 站（記帳保留）</div>
              {skipped.map((x) => (
                <div key={x.sid} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, color: "#8C8578", textDecoration: "line-through", flex: 1 }}>{x.name}</span>
                  <button onClick={() => { haptic(); organize.toggleSkip(x.sid); }} style={orgBtn(false)}>還原</button>
                </div>
              ))}
            </div>
          );
        })()}
        <div style={{ marginTop: 10, fontSize: 11, color: METRO.sub, lineHeight: "18px" }}>
          {organizing ? "整理模式：按住 ⠿ 上下拖、或用 ▲▼ 一格一格移；略過會保留記帳。🔒 的站不能動。按「完成」後重算時間。" : "長按任一站 0.3 秒進入整理模式（拖曳、上下移、略過）；右下角 ＋ 加一站。"}
          時間依「出發時間＋各站停留＋車程」推算；點標題的出發時間可改。按「出發往下一站」或 GPS 進入站點 300 m 內，我的位置就前進一站。各站停留、門票在站點頁可改。
        </div>
      </div>
      {wide && (
        <div role="separator" aria-orientation="vertical" aria-label="拖曳調整清單與地圖寬度" title="拖曳調整寬度・雙擊還原" onPointerDown={splitDown} onDoubleClick={() => setSplit(46.5)}
          style={{ position: "sticky", top: 72, height: "calc(100dvh - 160px)", cursor: "col-resize", display: "flex", alignItems: "center", justifyContent: "center", touchAction: "none", userSelect: "none" }}>
          <div style={{ width: 6, height: 56, borderRadius: 3, background: dragging ? color : "#C9C2B6", boxShadow: "0 0 0 3px rgba(255,255,255,.7)" }} />
        </div>
      )}
      {wide && <aside style={{ position: "sticky", top: 72, minWidth: 0 }}>{dayMapEl("calc(100dvh - 160px)")}</aside>}
      </div>
      {organize && !(st.phase === "done" || (st.phase === "trip" && dayIdx < st.dayIdx)) && (
        <button aria-label="加一站" onClick={() => { haptic(); setInsertOpen(true); }}
          style={{ position: "fixed", right: 16, bottom: "calc(88px + env(safe-area-inset-bottom))", width: 56, height: 56, borderRadius: 28, border: 0, background: METRO.ink, color: "#fff", fontSize: 28, fontWeight: 700, boxShadow: "0 4px 12px rgba(0,0,0,.3)", zIndex: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>＋</button>
      )}
      {insertOpen && <InsertSheet day={day} dayIdx={dayIdx} spots={spots} st={st} organize={organize} close={() => setInsertOpen(false)} openKeyModal={openKeyModal} showToast={showToast} />}
    </div>
  );
};
const orgBtn = (dis) => ({ minHeight: 32, padding: "0 10px", borderRadius: 8, border: `1px solid ${METRO.line}`, background: "#fff", fontFamily: "inherit", fontSize: 12, fontWeight: 700, color: METRO.ink, opacity: dis ? 0.35 : 1 });
const hdrChip = (bg, fg) => ({ height: 28, padding: "0 10px", borderRadius: 14, background: bg, color: fg, fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center" });
const hdrNav = (on) => ({ minHeight: 40, padding: "0 12px", borderRadius: 20, border: 0, background: "rgba(255,255,255,.2)", color: on, fontFamily: "inherit", fontSize: 12, fontWeight: 900 });
const capsule = (c) => ({ width: 26, height: 18, boxSizing: "border-box", borderRadius: 9, background: "#fff", border: `3px solid ${c}` });
const StopRow = ({ time, timeColor, lineTop, lineBottom, dot, children, onClick, refEl, hl, ...rest }) => (
  <div ref={refEl} onClick={onClick} {...rest} style={{ display: "flex", gap: 10, minHeight: 52, cursor: onClick ? "pointer" : "default", WebkitTapHighlightColor: "transparent", background: hl ? "rgba(255,194,77,.28)" : "transparent", borderRadius: 12, transition: "background .2s" }}>
    <div style={{ width: 44, paddingTop: 4, fontFamily: MONO, fontSize: 12, fontWeight: 700, color: timeColor || "#3D3830", textAlign: "right", flexShrink: 0 }}>{time}</div>
    <div style={{ width: 26, display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
      <div style={{ width: 6, height: 6, background: lineTop || "transparent" }} />
      {dot}
      <div style={{ width: 6, flexGrow: 1, background: lineBottom || "transparent" }} />
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
  </div>
);

// ---- ③ 站點提醒 ----
// 🧭 車頭方向助手：輸入儀表板羅盤讀數 → 算出目標在左／右／前／後幾度
// 出發方位提示：配合儀表板實體羅盤，不用輸入。日本靠左行駛，左轉最順，所以只寫左轉口訣。
// 顯示時機：還沒按「出發」，或按出發後 5 分鐘內（之後 GPS 已接手，提示收起）
// 🗣️ 給店員看：config 的 window.STAFF_PHRASES 依站名比對，點一句就全螢幕放大日文
const StaffPhrases = ({ s }) => {
  const [big, setBig] = useState(null);
  const sets = (window.STAFF_PHRASES || []).filter((p) => { try { return new RegExp(p.match).test(s.name); } catch (e) { return false; } });
  if (!sets.length) return null;
  return (
    <>
      {sets.map((set, si) => (
        <SectionCard key={si} color="#1767B3" title={"🗣️ " + (set.title || "給店員看")} right="點一句放大">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {set.items.map((it, i) => (
              <button key={i} onClick={() => { haptic(); setBig(it); }} style={{ textAlign: "left", border: "1.5px solid #CFE0F3", background: "#F4F8FD", borderRadius: 12, padding: "10px 12px", fontFamily: "inherit", cursor: "pointer" }}>
                {it.label && <div style={{ fontSize: 11, fontWeight: 900, color: "#1767B3", marginBottom: 3 }}>{it.label}</div>}
                <div lang="ja" style={{ fontSize: 15, fontWeight: 800, color: "#1C1B19", lineHeight: "23px" }}>{it.ja}</div>
                <div style={{ fontSize: 12, color: "#6F695F", marginTop: 3, lineHeight: "18px" }}>{it.zh}</div>
              </button>
            ))}
          </div>
        </SectionCard>
      ))}
      {big && (
        <div role="dialog" aria-label="給店員看" onClick={() => setBig(null)} style={{ position: "fixed", inset: 0, zIndex: 9999, background: "#fff", display: "flex", flexDirection: "column", padding: "max(20px, env(safe-area-inset-top)) 22px 22px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <span style={{ fontSize: 13, fontWeight: 900, color: "#1767B3" }}>すみません、こちらをご覧ください 🙏</span>
            <button onClick={() => setBig(null)} style={{ minHeight: 40, padding: "0 16px", borderRadius: 20, border: "1.5px solid #ccc", background: "#fff", fontWeight: 900, fontFamily: "inherit" }}>關閉 ✕</button>
          </div>
          <div lang="ja" style={{ flex: 1, display: "flex", alignItems: "center", fontSize: "clamp(26px, 7.2vw, 48px)", fontWeight: 900, lineHeight: 1.5, color: "#1C1B19", wordBreak: "break-word" }}>{big.ja}</div>
          <div style={{ fontSize: 14, color: "#6F695F", lineHeight: "21px", borderTop: "1px solid #eee", paddingTop: 10 }}>中文：{big.zh}</div>
        </div>
      )}
    </>
  );
};
// 🗺️ 站點周邊 Google 地圖：Maps Embed API（官方免費、不限次數），地圖上的店家圖示可以直接點；路線地圖仍用 OpenStreetMap
const EMBED_CHIPS = [["文具店", "文房具店"], ["便利商店", "コンビニ"], ["拉麵", "ラーメン"], ["餐廳", "レストラン"], ["咖啡", "カフェ"], ["藥妝店", "ドラッグストア"], ["二手店", "リサイクルショップ"], ["玩具店", "おもちゃ屋"], ["超市", "スーパー"], ["停車場", "駐車場"]];
// Google 嵌入地圖的搜尋不吃「中心點」，要在關鍵字後面加上地名才會找這附近；地名用 OpenStreetMap 反查（免費），每站只查一次
const embedArea = async (lat, lon) => {
  const k = lat.toFixed(3) + "," + lon.toFixed(3);
  let c = {}; try { c = JSON.parse(localStorage.getItem("embedArea") || "{}"); } catch (e) {}
  if (c[k]) return c[k];
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=ja&lat=" + lat + "&lon=" + lon);
    const a = ((await r.json()) || {}).address || {};
    const v = [a.province || a.state || "", a.city || a.town || a.village || a.county || ""].join("");
    if (v) { c[k] = v; try { localStorage.setItem("embedArea", JSON.stringify(c)); } catch (e) {} }
    return v;
  } catch (e) { return ""; }
};
const GoogleEmbed = ({ s }) => {
  const [on, setOn] = useState(() => hotLS("gEmbedOn", "1") !== "0");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState("");
  const [area, setArea] = useState("");
  useEffect(() => { setQ(""); setDraft(""); setArea(""); }, [s.lat, s.lon]);
  useEffect(() => { if (q && !area && typeof s.lat === "number") { let dead = false; embedArea(s.lat, s.lon).then((v) => { if (!dead) setArea(v || " "); }); return () => { dead = true; }; } }, [q]);
  const key = hotLS("gPlacesKey", "");
  if (typeof s.lat !== "number" || s.noCoord) return null;
  const ll = s.lat + "," + s.lon;
  // 有關鍵字＝搜尋模式（以這站為中心找附近）；沒有＝只看這站周邊
  const src = !key ? "" : q
    ? (area ? "https://www.google.com/maps/embed/v1/search?key=" + encodeURIComponent(key) + "&q=" + encodeURIComponent((EMBED_CHIPS.find((c) => c[0] === q) || [q, q])[1] + " " + area.trim()) + "&center=" + ll + "&zoom=15&language=zh-TW&region=JP" : "about:blank")
    : "https://www.google.com/maps/embed/v1/view?key=" + encodeURIComponent(key) + "&center=" + ll + "&zoom=18&language=zh-TW&region=JP";
  const qText = q ? (EMBED_CHIPS.find((c) => c[0] === q) || [q, q])[1] + (area.trim() ? " " + area.trim() : "") : "";
  const fullUrl = q ? "https://www.google.com/maps/search/" + encodeURIComponent(qText) + "/@" + ll + ",16z" : "https://www.google.com/maps/@" + ll + ",18z";
  const go = (t) => { const v = (t || "").trim(); setQ(v); setDraft(v); };
  return (
    <SectionCard color="#1A73E8" title="🗺️ Google 地圖（這站周邊）" right={key ? <button onClick={() => { const v = !on; setOn(v); hotSet("gEmbedOn", v ? "1" : "0"); }} style={{ border: 0, background: "none", color: "#1A73E8", fontWeight: 900, fontFamily: "inherit", fontSize: 12 }}>{on ? "收起" : "顯示"}</button> : null}>
      {!key ? (
        <div style={{ fontSize: 12, color: "#6F695F", lineHeight: "19px" }}>在「⭐ 附近熱點」存 Google 金鑰，並在 Google Cloud 為這把金鑰開啟「Maps Embed API」（免費），這裡就會出現可以點店家的 Google 地圖。</div>
      ) : on ? (
        <>
          <form onSubmit={(e) => { e.preventDefault(); go(draft); }} style={{ display: "flex", gap: 6 }}>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="搜尋這站附近，例如：文具店" enterKeyHint="search" aria-label="搜尋這站附近"
              style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 21, border: `1.5px solid ${METRO.line}`, padding: "0 14px", fontSize: 15, fontFamily: "inherit" }} />
            <button type="submit" style={{ minHeight: 42, padding: "0 16px", borderRadius: 21, border: 0, background: "#1A73E8", color: "#fff", fontWeight: 900, fontFamily: "inherit" }}>搜尋</button>
            {q && <button type="button" onClick={() => go("")} style={{ minHeight: 42, padding: "0 12px", borderRadius: 21, border: `1.5px solid ${METRO.line}`, background: "#fff", fontWeight: 900, fontFamily: "inherit" }}>✕</button>}
          </form>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
            {EMBED_CHIPS.map(([c]) => (
              <button key={c} onClick={() => go(c)} style={{ flex: "0 0 auto", minHeight: 32, padding: "0 12px", borderRadius: 16, border: `1.5px solid ${q === c ? "#1A73E8" : METRO.line}`, background: q === c ? "#E8F0FE" : "#fff", color: q === c ? "#1A73E8" : "#3D3830", fontWeight: 800, fontSize: 12, fontFamily: "inherit" }}>{c}</button>
            ))}
          </div>
          <iframe key={src} title="Google 地圖" src={src} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen style={{ width: "100%", height: 340, border: 0, borderRadius: 12 }} />
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, color: "#6F695F" }}>
            <span>{q ? (area ? `在${area.trim() || "這站附近"}搜尋「${q}」，地圖以這站為中心；紅色圖釘＝搜尋結果` : "找這站所在的城市…") : "點地圖上的店家圖示看評分"}</span>
            <a href={fullUrl} target="_blank" rel="noreferrer" style={{ color: "#1A73E8", fontWeight: 800, whiteSpace: "nowrap" }}>{q ? "在 Google 地圖搜尋這附近 ↗" : "開大地圖 ↗"}</a>
          </div>
        </>
      ) : null}
    </SectionCard>
  );
};
const StationPage = ({
  tripData, st, dayIdx, spotIdx, go, back, shoppingList, toggleBought, depart,
  openExpenseModal, openChainFinder, showToast, winterRoutes, sim, launchGemini: launchGeminiPrice, edit, openKeyModal, removeCustomSpot, runIntelAll, openRadar,
}) => {
  const isActiveDay = sim ? sim.dayIdx === dayIdx : st.phase === "trip" && st.dayIdx === dayIdx;
  const [ticketOpen, setTicketOpen] = useState(false);
  const [hotOpen, setHotOpen] = useState(false);
  const [finderId, setFinderId] = useState(null);
  useEffect(() => { setTicketOpen(false); setFinderId(null); setHotOpen(false); }, [dayIdx, spotIdx]);
  const copyMapCode = () => {
    haptic();
    try { navigator.clipboard.writeText(s.mapCode.replace(/\s/g, "")); showToast(`MapCode ${s.mapCode} 已複製，可貼到租車導航`); }
    catch (e) { showToast(`MapCode：${s.mapCode}`); }
  };
  const day = tripData[dayIdx];
  const spots = day.spots;
  const s = spots[spotIdx];
  const next = spots[spotIdx + 1];
  const color = METRO.colors[dayIdx], on = METRO.onColor[dayIdx];
  const isHere = st.phase === "trip" && st.dayIdx === dayIdx && st.spotIdx === spotIdx;
  const lunchLeg = findLunchLeg(spots);
  const showLunch = next && lunchLeg === spotIdx;
  const dinner = dinnerStops(spots, spotIdx);
  const hotelI = dinner.h;
  const hotel = hotelI >= 0 ? spots[hotelI] : null;
  const wr = (winterRoutes || []).find((w) => w.dayId === day.dayId);
  const matches = shoppingList.filter((x) => x.keywords?.some((k) => s.name.toLowerCase().includes(k.toLowerCase()) || (s.desc || "").toLowerCase().includes(k.toLowerCase())));
  const unbought = shoppingList.filter((x) => !x.bought);
  const lunch = next ? nearestBackup(s, next) : null;
  const depMin = s.actualDepTime ? timeToMinutes(s.actualDepTime) : timeToMinutes(s.time) + parseStayDuration(s.stay);
  useEffect(() => { window.scrollTo(0, 0); }, [dayIdx, spotIdx]);

  return (
    <div style={{ paddingBottom: "calc(96px + env(safe-area-inset-bottom))" }}>
      {hotOpen && <HotspotSheet spot={s} close={() => setHotOpen(false)} />}
      <div style={{ background: color, color: on, padding: "calc(12px + env(safe-area-inset-top)) 16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, flexWrap: "wrap" }}>
          <button onClick={() => { haptic(); go({ level: "ring" }, "root"); }} style={crumb(on)}>路線圖</button>
          <span style={{ opacity: 0.7 }}>›</span>
          <button onClick={() => { haptic(); go({ level: "day", day: dayIdx }, "replaceParent"); }} style={crumb(on)}>{String(dayIdx + 1).padStart(2, "0")} {day.title}</button>
          <span style={{ opacity: 0.7 }}>›</span>
          <span>第 {spotIdx + 1}／{spots.length} 站</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {isHere && <span style={{ height: 24, padding: "0 9px", borderRadius: 12, background: METRO.here, color: "#fff", fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center" }}>{st.source === "time" ? "推估在這" : "我在這"}</span>}
          <span style={{ fontSize: 12, opacity: 0.85 }}>第 {spotIdx + 1} 站／共 {spots.length} 站・{day.date} {s.time} 會抵達</span>
        </div>
        <div style={{ fontSize: 22, fontWeight: 900, lineHeight: "28px" }}>{s.name}</div>
        <div style={{ fontSize: 13, opacity: 0.9 }}>停留 {s.stay}・{s.actualDepTime ? `已於 ${s.actualDepTime} 出發${next ? "前往 " + metroShort(next.name) : ""}` : next ? `建議 ${minutesToTimeStr(depMin)} 前往 ${metroShort(next.name)}` : `建議 ${minutesToTimeStr(depMin)} 出發`}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <a href={s.gmapLink} target="_blank" rel="noreferrer" style={hdrLink(on)}>地圖</a>
          {typeof s.lat === "number" && <button onClick={() => { haptic(); setHotOpen(true); }} style={hdrLink(on)}>⭐ 附近熱點</button>}
          {s.mapCode && <button onClick={copyMapCode} style={hdrLink(on)}>MapCode {s.mapCode} ⧉</button>}
          {spotIdx > 0 && <button onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: spotIdx - 1 }, true); }} style={{ ...hdrLink(on), marginLeft: "auto" }}>‹ 上站</button>}
          {next && <button onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: spotIdx + 1 }, true); }} style={{ ...hdrLink(on), marginLeft: spotIdx > 0 ? 0 : "auto" }}>下站 ›</button>}
        </div>
      </div>

      <DayTabs tripData={tripData} st={st} dayIdx={dayIdx} compact onPick={(i) => go({ level: "station", day: i, spot: 0 }, "replaceBoth")} />
      <div style={{ display: "flex", alignItems: "flex-start" }}>
      <div style={{ width: 40, flexShrink: 0, alignSelf: "stretch" }}>
        <StationRail spots={spots} spotIdx={spotIdx} cur={st.phase === "trip" && st.dayIdx === dayIdx ? st.spotIdx : -1} color={color} tint={METRO.tints[dayIdx]} onPick={(i) => go({ level: "station", day: dayIdx, spot: i }, true)} />
      </div>
      <div style={{ flex: 1, minWidth: 0, padding: "14px 16px 14px 4px", display: "flex", flexDirection: "column", gap: 12 }}>
        {spotIdx === 0 && dayIdx > 0 && (window.HOTEL_INFO || [])[dayIdx - 1] && (() => {
          const h = (window.HOTEL_INFO || [])[dayIdx - 1];
          const b = bearingTo(h, s);
          return (
            <SectionCard color="#7B52AE" title="從飯店出發" right={`${h.location} → 本站`}>
              <div style={{ fontSize: 12, color: "#0F3F70", fontWeight: 700, lineHeight: "18px" }}>🧭 本站在飯店的{bearingName(b)}方（{Math.round(b)}°）・{compassLine(b)}・預計 {s.time} 到</div>
              <div style={{ fontSize: 11, color: METRO.sub }}>還在飯店車道裡就先按導航、滑行 5–10 公尺讓箭頭轉正；出口方向以上面為準。</div>
            </SectionCard>
          );
        })()}
        {edit && (() => {
          const stayOpts = ["0 min", "20 min", "30 min", "40 min", "1 hr", "1.5 hr", "2 hr", "3 hr"];
          const curStay = s.stay;
          const mode = edit.transportModes[s.id] || "car";
          const tk = getTicket(s, edit.ticketOverrides) || { adult: 0, child: 0 };
          const cnt = edit.getTicketCounts(s.id);
          const hotel = isHotel(s.name);
          const locked = !!(s.ticket && s.ticket.locked);
          const setPrice = (k, v) => edit.setTicketOverrides((p) => ({ ...p, [s.id]: { ...(p[s.id] || { adult: 0, child: 0 }), [k]: Math.max(0, parseInt(v) || 0), manual: true } }));
          const freeKind = !hotel && isFreeSpot(s.name);
          const showTicket = hotel || !freeKind || isManualTicket(edit.ticketOverrides[s.id]) || ticketOpen;
          const spent = (edit.expenses[s.id] || []).reduce((a, e) => a + (e.amount || 0), 0);
          const inputSt = { width: 84, minHeight: 40, borderRadius: 10, border: `2px solid ${METRO.line}`, fontFamily: MONO, fontSize: 15, fontWeight: 700, textAlign: "right", padding: "0 8px", color: METRO.ink, background: locked ? "#F7F4EE" : "#fff" };
          const stepBtn = { width: 40, height: 40, borderRadius: 10, border: `2px solid ${METRO.line}`, background: "#fff", fontFamily: "inherit", fontSize: 18, fontWeight: 900, color: METRO.ink };
          return (
            <SectionCard color="#5E584E" title="本站設定" right={spent ? `已記帳 ¥${spent.toLocaleString()}` : null}>
              <div style={{ fontSize: 12, color: METRO.sub }}>停留時間（改了後面各站時間會重算）</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(stayOpts.includes(curStay) ? stayOpts : [...stayOpts, curStay]).map((o) => (
                  <button key={o} onClick={() => { haptic(); edit.handleStayChangeNew(s.id, o); }}
                    style={{ minHeight: 40, padding: "0 12px", borderRadius: 20, border: `2px solid ${o === curStay ? color : METRO.line}`, background: o === curStay ? color : "#fff", color: o === curStay ? on : METRO.ink, fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>
                    {o.replace(" min", "分").replace(" hr", "小時")}
                  </button>
                ))}
              </div>
              {next && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ fontSize: 12, color: METRO.sub, flex: 1 }}>往下一站的方式<br /><span style={{ fontSize: 11 }}>停好車後走路逛的站設成 🚶，走完會自動排「走回停車場取車」</span></div>
                  <button onClick={() => { haptic(); edit.handleTransportToggle(s.id); }}
                    style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, border: `2px solid ${METRO.ink}`, background: mode === "car" ? METRO.ink : "#fff", color: mode === "car" ? "#fff" : METRO.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 900 }}>
                    {mode === "car" ? "🚗 開車" : "🚶 步行"}・點擊切換
                  </button>
                </div>
              )}
              {!hotel && !/還車|取車|機場|接泊/.test(s.name) && window.__planMoveDay && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 12, color: METRO.sub, flex: "1 0 100%" }}>移到其他天<span style={{ fontSize: 11 }}>（自動插在那天繞路最少的位置）</span></div>
                  {window.RAW_KML_DATA.map((d, k) => k === dayIdx ? null : (
                    <button key={d.dayId} onClick={() => {
                        haptic();
                        if (!window.confirm(`把「${metroShort(s.name)}」移到 Day ${k + 1}（${d.date}）？`)) return;
                        const r = window.__planMoveDay(day.dayId, s.sid, d.dayId);
                        if (r) { showToast && showToast(`已移到 Day ${k + 1}：插在「${metroShort(r.after)}」之後`); go({ level: "day", day: k }, "replaceParent"); }
                      }}
                      style={{ minHeight: 36, padding: "0 12px", borderRadius: 18, border: `2px solid ${METRO.colors[k]}`, background: "#fff", color: METRO.ink, fontWeight: 900, fontSize: 12, fontFamily: "inherit" }}>Day {k + 1}</button>
                  ))}
                </div>
              )}
              {!showTicket && (
                <button onClick={() => { haptic(); setTicketOpen(true); }} style={{ alignSelf: "flex-start", minHeight: 32, padding: "0 10px", borderRadius: 16, border: `1px dashed ${METRO.past}`, background: "transparent", color: METRO.sub, fontFamily: "inherit", fontSize: 11, fontWeight: 700 }}>
                  商店／交通不收門票・➕ 有特展或入場費才加
                </button>
              )}
              {showTicket && <div style={{ borderTop: `1px solid ${METRO.line}`, paddingTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 12, color: METRO.sub }}>{hotel ? "房價（每晚）與房數" : "門票（日圓）與人數"}{locked ? (hotel ? "・已訂房價，不可改" : "・已確認免費") : freeKind ? "・手動輸入的入場費" : ""}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, width: 36 }}>{hotel ? "房價" : "成人"}</span>
                  <input type="number" inputMode="numeric" value={tk.adult || ""} placeholder="0" disabled={locked} onChange={(e) => setPrice("adult", e.target.value)} style={inputSt} />
                  <span style={{ flex: 1 }} />
                  <button style={stepBtn} onClick={() => { haptic(); edit.updateSpotTicketCount(s.id, "adult", -1); }}>−</button>
                  <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 700, width: 44, textAlign: "center" }}>{cnt.adult} {hotel ? "房" : "人"}</span>
                  <button style={stepBtn} onClick={() => { haptic(); edit.updateSpotTicketCount(s.id, "adult", 1); }}>＋</button>
                </div>
                {!hotel && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, width: 36 }}>兒童</span>
                    <input type="number" inputMode="numeric" value={tk.child || ""} placeholder="0" disabled={locked} onChange={(e) => setPrice("child", e.target.value)} style={inputSt} />
                    <span style={{ flex: 1 }} />
                    <button style={stepBtn} onClick={() => { haptic(); edit.updateSpotTicketCount(s.id, "child", -1); }}>−</button>
                    <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 700, width: 44, textAlign: "center" }}>{cnt.child} 人</span>
                    <button style={stepBtn} onClick={() => { haptic(); edit.updateSpotTicketCount(s.id, "child", 1); }}>＋</button>
                  </div>
                )}
                <div style={{ fontSize: 12, color: METRO.sub }}>小計 ¥{(hotel ? tk.adult * cnt.adult : tk.adult * cnt.adult + tk.child * cnt.child).toLocaleString()}{freeKind ? "" : "・按下方「⚡ 查核本站」會自動填票價"}</div>
              </div>}
            </SectionCard>
          );
        })()}
        {s.custom && (
          <div style={{ background: "#FFF6E3", border: "2px solid #E89B00", borderRadius: 14, padding: "10px 12px", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12, color: "#5A4300", flex: 1 }}>⭐ 這是你臨時加的站（活動雷達／手動）</span>
            <PillBtn onClick={() => { if (window.confirm("移除這一站？")) { removeCustomSpot(day.dayId, s.sid); go({ level: "day", day: dayIdx }, "replaceParent"); } }} style={{ flex: 0, minHeight: 40, fontSize: 12, borderColor: "#E2342F", color: "#E2342F" }}>移除</PillBtn>
          </div>
        )}
        <SectionCard color="#13804A" title="觀光提醒">
          <div style={{ fontSize: 13, lineHeight: "21px", whiteSpace: "pre-wrap" }}>{s.desc ? s.desc.replace(/\s*｜\s*/g, "\n") : "這站沒有備註。"}</div>
        </SectionCard>
        <StaffPhrases s={s} />
        <IntelCard s={s} day={day} arr={s.time} dep={minutesToTimeStr(depMin)} mode={(edit && edit.transportModes[s.id]) || "car"} next={next} edit={edit} dayIdx={dayIdx} nSpots={spots.length} runAll={runIntelAll} openKeyModal={openKeyModal} showToast={showToast} />

        <SectionCard color="#E89B00" title="購物提醒" right={matches.length ? "這站可能買得到" : `清單還有 ${unbought.length} 項`}>
          {(matches.length ? [...matches].sort((a, b) => a.bought - b.bought) : unbought.slice(0, 4)).map((it) => (
            <React.Fragment key={it.id}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button onClick={() => { haptic(); toggleBought(it.id); }}
              style={{ flex: 1, display: "flex", alignItems: "center", gap: 10, minHeight: 48, border: 0, background: "transparent", padding: 0, fontFamily: "inherit", textAlign: "left", color: METRO.ink }}>
              <span style={{ width: 24, height: 24, boxSizing: "border-box", borderRadius: 6, border: `2px solid ${it.bought ? "#13804A" : "#C9C3B8"}`, background: it.bought ? "#13804A" : "#fff", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>{it.bought ? "✓" : ""}</span>
              <span style={{ fontSize: 14, flex: 1, textDecoration: it.bought ? "line-through" : "none", color: it.bought ? "#8C8578" : METRO.ink }}>{it.icon} {it.name}</span>
              <span style={{ fontSize: 11, color: METRO.sub, maxWidth: 110, textAlign: "right" }}>{it.note}</span>
            </button>
            {!it.bought && (
              <button onClick={() => { haptic(); setFinderId(finderId === it.id ? null : it.id); }}
                style={{ minWidth: 64, minHeight: 40, borderRadius: 10, border: `2px solid ${finderId === it.id ? METRO.ink : METRO.line}`, background: finderId === it.id ? METRO.ink : "#fff", fontSize: 12, fontWeight: 900, color: finderId === it.id ? "#fff" : METRO.ink, fontFamily: "inherit", flexShrink: 0 }}>哪裡買</button>
            )}
            </div>
            {finderId === it.id && <StoreFinder key={"f" + it.id} s={s} it={it} openKeyModal={openKeyModal} showToast={showToast} close={() => setFinderId(null)} />}
            </React.Fragment>
          ))}
          {!matches.length && !unbought.length && <div style={{ fontSize: 13, color: METRO.sub }}>清單都買齊了</div>}
          <div style={{ display: "flex", gap: 6 }}>
            <PillBtn dark onClick={() => launchGeminiPrice()}>📸 現場比價・抓地雷（App 內拍照）</PillBtn>
          </div>
          <div style={{ fontSize: 11, color: METRO.sub }}>「哪裡買」會列出這項商品在日本買得到的通路類型，點了在 Google 地圖搜這站附近；也可用 AI 聯網找具體店家。打勾會存在手機，離線也記得。</div>
        </SectionCard>

        {next && (
          <SectionCard color={METRO.ink} title="下一站">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 20, height: 20, boxSizing: "border-box", borderRadius: 10, border: `5px solid ${color}`, flexShrink: 0 }} />
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 900 }}>{next.name}</div>
                <div style={{ fontSize: 12, color: "#3D3830" }}>車程約 {s.nextStop?.driveTime.replace("m", " 分")}・{s.nextStop?.distance}・預計 {next.time} 到</div>
                <div style={{ fontSize: 12, color: "#0F3F70", fontWeight: 700, lineHeight: "18px" }}>🧭 下一站在本站的{bearingName(bearingTo(s, next))}方（{Math.round(bearingTo(s, next))}°）・{compassLine(bearingTo(s, next))}</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <PillBtn dark href={mapsDir(next.lat, next.lon)}>導航到下一站</PillBtn>
            </div>
            {isDepartureTrap(s.name) && (
              <div style={{ background: "#EAF2FB", borderRadius: 12, padding: "8px 10px", fontSize: 12, color: "#0F3F70", lineHeight: "18px" }}>
                🚗 <b>出停車場口訣：</b>還在車道裡就先按導航，直線滑行 5–10 公尺等藍色箭頭轉正，再開上大馬路。靜止時 Google 地圖只能靠車內失準的羅盤，起步後才改用 GPS 軌跡判斷車頭。上面的方位可先對照出口該往哪邊轉。
              </div>
            )}
            {showLunch && (
              <div style={{ background: "#FFF6E3", border: "2px dashed #E89B00", borderRadius: 14, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 900, color: "#5A4300" }}>午餐順路（這段移動在 12:00–16:00）</div>
                {lunch.best && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ height: 22, padding: "0 8px", borderRadius: 11, background: "#E89B00", color: METRO.ink, fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", flexShrink: 0 }}>內用丼飯</span>
                    <span style={{ fontSize: 13, flex: 1 }}>{lunch.best.name}</span>
                  </div>
                )}
                <div style={{ display: "flex", gap: 6 }}>
                  {lunch.best ? (
                    <PillBtn dark href={mapsDir(next.lat, next.lon, lunch.best)}>經すき家再到下一站</PillBtn>
                  ) : (
                    <PillBtn dark href={mapsSearchNear("牛丼", lunch.mid.lat, lunch.mid.lon)}>找沿路丼飯</PillBtn>
                  )}
                  <PillBtn href={mapsSearchNear("コンビニ", lunch.mid.lat, lunch.mid.lon)}>外帶飯糰（超商）</PillBtn>
                </div>
                <PillBtn onClick={() => openChainFinder(s, next)} style={{ borderStyle: "dashed" }}>更多連鎖店（吉野家・松屋…）</PillBtn>
              </div>
            )}
          </SectionCard>
        )}

        {hotel && spotIdx < hotelI && (
          <SectionCard color="#7B52AE" title="進飯店前採買" right={`今晚：${metroShort(hotel.name)}`}>
            {dinner.list.map((i) => (
              <button key={i} onClick={() => { haptic(); go({ level: "station", day: dayIdx, spot: i }, true); }}
                style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, border: 0, background: "transparent", padding: 0, fontFamily: "inherit", textAlign: "left", color: METRO.ink }}>
                <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: "#7B52AE" }}>{spots[i].time}</span>
                <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>{metroShort(spots[i].name)}</span>
                <span style={{ fontSize: 11, color: METRO.sub }}>熟食 18:30 後貼折扣</span>
              </button>
            ))}
            {!dinner.list.length && <div style={{ fontSize: 13 }}>今天行程沒排超市，可在最後一段順路找。</div>}
            <div style={{ display: "flex", gap: 6 }}>
              <PillBtn href={mapsSearchNear("スーパー", hotel.lat, hotel.lon)}>飯店附近超市</PillBtn>
              <PillBtn href={mapsSearchNear("コンビニ", hotel.lat, hotel.lon)}>飯店附近超商</PillBtn>
            </div>
          </SectionCard>
        )}

        {wr && (
          <div style={{ background: "#EAF2FB", borderRadius: 18, padding: "12px 14px", display: "flex", gap: 10 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1767B3" strokeWidth="2.4" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 2 }}><path d="M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9" /></svg>
            <div style={{ fontSize: 12, color: "#0F3F70", lineHeight: "18px" }}>
              <b>今天路況（{{ high: "高風險", medium: "中風險", low: "低風險" }[wr.risk]}）：</b>{wr.notes}
            </div>
          </div>
        )}
      </div>

      </div>
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 45, padding: "12px 16px calc(12px + env(safe-area-inset-bottom))", background: `linear-gradient(rgba(247,244,238,0), ${METRO.bg} 30%)`, display: "flex", gap: 8 }}>
        {next ? (
          isActiveDay ? (
            <PillBtn dark onClick={() => { if (depart(dayIdx, s)) go({ level: "day", day: dayIdx }, "replaceParent"); }}
              style={{ flex: 3, minHeight: 56, borderRadius: 16, fontSize: 15, background: s.actualDepTime ? "#fff" : color, color: s.actualDepTime ? METRO.ink : on, borderColor: s.actualDepTime ? METRO.line : color }}>
              {s.actualDepTime ? `已於 ${s.actualDepTime} 出發・取消` : "出發往下一站"}
            </PillBtn>
          ) : (
            <PillBtn dark href={mapsDir(next.lat, next.lon)} style={{ flex: 3, minHeight: 56, borderRadius: 16, fontSize: 15 }}>導航到下一站</PillBtn>
          )
        ) : (
          <PillBtn dark onClick={() => go({ level: "day", day: dayIdx }, "replaceParent")} style={{ flex: 3, minHeight: 56, borderRadius: 16 }}>回今日路線</PillBtn>
        )}
        <PillBtn onClick={() => openExpenseModal(s)} style={{ minHeight: 56, borderRadius: 16, borderColor: METRO.line }}>記帳</PillBtn>
      </div>
    </div>
  );
};
const crumb = (on) => ({ minHeight: 32, padding: "0 10px", borderRadius: 16, border: 0, background: "rgba(255,255,255,.2)", color: on, fontFamily: "inherit", fontSize: 12, fontWeight: 700 });
const hdrLink = (on) => ({ minHeight: 36, padding: "0 12px", borderRadius: 18, border: 0, background: "rgba(255,255,255,.2)", color: on, fontFamily: "inherit", fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", textDecoration: "none" });


function App() {
  const Icons = window.Icons;

  // --- States (UI Control) ---
  const [activeTab, setActiveTabRaw] = useState("metro");
  // --- 🚇 路線圖導覽堆疊（與瀏覽器歷史同步，Android 手勢返回可用） ---
  const [metroStack, setMetroStack] = useState([{ level: "ring" }]);
  const metroStackRef = useRef(metroStack);
  metroStackRef.current = metroStack;
  useEffect(() => {
    try { history.replaceState({ metroDepth: 1 }, ""); } catch (e) {}
    const onPop = (e) => {
      const depth = (e.state && e.state.metroDepth) || 1;
      setMetroStack((st) => st.slice(0, Math.max(1, Math.min(depth, st.length))));
      // 資訊／清單／統計等分頁也在 history 裡：返回時回到進分頁前的路線圖畫面
      setActiveTabRaw((e.state && e.state.tab) || "metro");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const metroGo = (v, mode) => navRun(() => metroGoNow(v, mode));
  const metroGoNow = (v, mode) => {
    const st = metroStackRef.current;
    if (mode === "root") {
      if (st.length > 1) { NAV.pending++; history.go(-(st.length - 1)); }
      return;
    }
    if (mode === "replaceBoth") {
      // 站點頁切日期：父層（當日路線）跟著換成同一天，返回時回到那一天的路線
      setMetroStack((x) => { const y = x.slice(); if (y.length >= 3 && y[y.length - 2].level === "day") y[y.length - 2] = { level: "day", day: v.day }; y[y.length - 1] = v; return y; });
      return;
    }
    if (mode === "replaceParent") {
      // 父層是首頁環狀圖（從首頁卡片直接進站點）：不能把首頁蓋掉，改成原地換成當日路線
      if (st.length === 2 && st[0].level === "ring") {
        setMetroStack([st[0], v]);
        return;
      }
      if (st.length >= 3) {
        setMetroStack((x) => { const y = x.slice(); y[y.length - 2] = v; return y; });
        navBack();
      } else {
        setMetroStack([st[0], v]);
        history.pushState({ metroDepth: 2 }, "");
      }
      return;
    }
    if (mode === true) {
      setMetroStack((x) => { const y = x.slice(); y[y.length - 1] = v; return y; });
      return;
    }
    const nx = [...st, v];
    setMetroStack(nx);
    history.pushState({ metroDepth: nx.length }, "");
  };
  const metroBack = () => {
    if (metroStackRef.current.length > 1) navBack();
  };
  const setActiveTab = (t) => navRun(() => {
    const st = metroStackRef.current;
    const onTab = !!(history.state && history.state.tab);
    if (t === "metro") {
      // 回路線圖＝回首頁環狀圖：把分頁那一層和路線圖堆疊一起退掉
      const k = (onTab ? 1 : 0) + (st.length - 1);
      if (k > 0) { NAV.pending++; history.go(-k); } else setActiveTabRaw("metro");
    } else if (onTab) {
      history.replaceState({ ...history.state, tab: t }, "");
      setActiveTabRaw(t);
    } else {
      history.pushState({ metroDepth: st.length, tab: t }, "");
      setActiveTabRaw(t);
    }
    window.scrollTo(0, 0);
  });
  const metroView = metroStack[metroStack.length - 1];
  const [selectedDay, setSelectedDay] = useState("all");
  const [currentThemeIndex, setCurrentThemeIndex] = useState(() =>
    parseInt(localStorage.getItem("themeIndex") || "0", 10)
  );

  // --- States (Data) ---
  const [dayStartTimes, setDayStartTimes] = useState(() =>
    JSON.parse(localStorage.getItem("start_times") || "{}")
  );
  // 試玩模式的出發紀錄只放記憶體，不寫入真實行程
  const [simDeps, setSimDeps] = useState(null);
  const [actualDepartures, setActualDepartures] = useState(() =>
    JSON.parse(localStorage.getItem("departures") || "{}")
  );
  const [stays, setStays] = useState(() =>
    JSON.parse(localStorage.getItem("stays") || "{}")
  );
  const [transportModes, setTransportModes] = useState(() =>
    JSON.parse(localStorage.getItem("modes") || "{}")
  );
  const [expenses, setExpenses] = useState(() =>
    JSON.parse(localStorage.getItem("expenses") || "{}")
  );
  const [spotTicketCounts, setSpotTicketCounts] = useState(() => {
    const saved = localStorage.getItem("trip_spot_tickets");
    return saved ? JSON.parse(saved) : {};
  });
  // NEW: Ticket Overrides
  const [ticketOverrides, setTicketOverrides] = useState(() =>
    JSON.parse(localStorage.getItem("ticket_overrides") || "{}")
  );

  // --- Shopping List ---
  const [shoppingList, setShoppingList] = useState(() => {
    const saved = localStorage.getItem("shopping_list");
    return saved ? JSON.parse(saved) : (window.SHOPPING_LIST || []);
  });
  const [showShoppingPanel, setShowShoppingPanel] = useState(false);
  const [nearbyResults, setNearbyResults] = useState(null);
  const [scanningNearby, setScanningNearby] = useState(false);

  // --- Chain Store Finder ---
  const [showChainPanel, setShowChainPanel] = useState(false);
  const [chainMidpoint, setChainMidpoint] = useState(null);
  const chains = window.CHAIN_STORES || [];

  // v6：不再預計算繞路距離。點品牌 → 複製關鍵字 → 開 Maps 導航（目前位置→下一景點），
  //     使用者在 Maps 按「新增停靠站」貼上關鍵字，用 Google 即時沿路線搜尋自選分店。
  const openChainFinder = (spotA, spotB) => {
    const d1km = parseFloat(getDistanceFromLatLonInKm(spotA.lat, spotA.lon, spotB.lat, spotB.lon));
    // 估算通過時刻（實際出發時間優先，否則抵達＋停留）
    let passMinutes = null;
    if (spotA.actualDepTime) {
      passMinutes = timeToMinutes(spotA.actualDepTime);
    } else if (spotA.time) {
      passMinutes = timeToMinutes(spotA.time) + parseStayDuration(spotA.stay || "40 min");
    }
    setChainMidpoint({ fromName: spotA.name, toName: spotB.name, toLat: spotB.lat, toLon: spotB.lon, d1km, passMinutes });
    setCopiedChain(null);
    setShowChainPanel(true);
  };

  // 起點省略 = Google Maps 自動用目前位置
  const chainNavUrl = (mp) =>
    "https://www.google.com/maps/dir/?api=1&destination=" + mp.toLat + "," + mp.toLon + "&travelmode=driving";

  const [copiedChain, setCopiedChain] = useState(null);
  const launchChain = (c, mp) => {
    const kw = c.query || c.name;
    try {
      navigator.clipboard.writeText(kw);
    } catch (e) {}
    setCopiedChain(c.name);
    setTimeout(() => window.open(chainNavUrl(mp), "_blank"), 350);
  };

  useEffect(() => {
    localStorage.setItem("shopping_list", JSON.stringify(shoppingList));
  }, [shoppingList]);

  // 購物清單同步：勾選狀態可變 → 用 updatedAt「後寫贏」(last-write-wins)
  const pushShopItem = (item) => {
    enqueueSync({ type: "shop", itemId: item.id, item });
    flushSyncQueue();
  };

  const toggleBought = (id) => {
    setShoppingList(prev => prev.map(item => {
      if (item.id !== id) return item;
      const next = { ...item, bought: !item.bought, updatedAt: Date.now() };
      pushShopItem(next);
      return next;
    }));
  };

  const addShoppingItem = (name, category, keywords, icon, note) => {
    const newItem = {
      id: "s" + Date.now(),
      name, category,
      keywords: keywords.split(",").map(k => k.trim()),
      icon: icon || "🛒",
      note: note || "",
      bought: false,
      updatedAt: Date.now(),
    };
    setShoppingList(prev => [...prev, newItem]);
    pushShopItem(newItem);
  };

  const removeShoppingItem = (id) => {
    setShoppingList(prev => {
      const target = prev.find((i) => i.id === id);
      if (target) pushShopItem({ ...target, deleted: true, updatedAt: Date.now() });
      return prev.filter(item => item.id !== id);
    });
  };

  // Match shopping items to a spot name
  const getMatchingItems = (spotName) => {
    if (!spotName || !shoppingList) return [];
    const name = spotName.toLowerCase();
    return shoppingList.filter(item =>
      !item.bought && item.keywords?.some(kw => name.toLowerCase().includes(kw.toLowerCase()))
    );
  };

  // AI Nearby Shopping Scanner
  const scanNearbyShops = async (lat, lon, spotName) => {
    const apiKey = localStorage.getItem("gemini_api_key");
    if (!apiKey) { alert("請先設定 Gemini API Key"); return; }

    const unbought = shoppingList.filter(i => !i.bought);
    if (unbought.length === 0) { alert("購物清單已全部買完！"); return; }

    const mapsFallback = "https://www.google.com/maps/search/" + encodeURIComponent(unbought[0].keywords?.[0] || unbought[0].name) + "/@" + lat + "," + lon + ",14z";
    if (!navigator.onLine) {
      setShowShoppingPanel(true);
      setNearbyResults({ stores: [], notes: [], raw: "目前沒有網路，AI 搜尋暫停。可先用 Google 地圖（有離線地圖時也能搜）。", fallbackUrl: mapsFallback });
      return;
    }
    setScanningNearby(true);
    setNearbyResults(null);

    const itemList = unbought.map(i => i.icon + " " + i.name + "（找：" + i.keywords?.slice(0,3).join("/") + "）").join("\n");

    const prompt = "我目前的 GPS 座標是 " + lat + "," + lon + "（" + spotName + "）。\n" +
      "請先依座標判斷我所在的城市/區域（不要假設國家），再用 Google Search 搜尋我步行範圍（約 1 公里內）可能買到清單物品的實體商店。\n\n" +
      "我的購物清單（還沒買的）：\n" + itemList + "\n\n" +
      "⚠️ 回覆格式要求（嚴格遵守）：\n" +
      "每間商店一行，格式：\n" +
      "STORE|商店名稱|完整地址|緯度,經度|可買物品（用逗號分隔）\n" +
      "緯度經度請從搜尋結果取得；若真的查不到，該欄填 ?\n" +
      "❌ 不要自行估計或輸出距離——距離會由我方程式用座標計算。\n" +
      "最多列 6 間，只列你有把握真實存在的商店，不確定的不要列。\n\n" +
      "範例：\nSTORE|ブックオフ鳥取安長店|鳥取県鳥取市安長1-2-3|35.5128,134.2053|滑雪盆,雪球夾\n" +
      "STORE|HARD OFF 倉敷中庄店|岡山県倉敷市中庄1-1|?|倉敷帆布包\n\n" +
      "最後如果有找不到的物品，加一行：\nNOTE|找不到的說明\n\n" +
      "只輸出 STORE| 和 NOTE| 開頭的行，不要其他文字。";

    try {
      // 走共用的 generateGeminiContent：關思考、45 秒逾時、429 重試、模型降級都一起享有
      const text = await generateGeminiContent(prompt, null, true, { noThinking: true, timeoutMs: 45000, maxTokens: 2048 });

      // Parse structured response
      const lines = text.split("\n").filter(l => l.trim());
      const stores = [];
      const notes = [];
      lines.forEach(line => {
        const sm = line.match(/STORE\|(.+?)\|(.+?)\|(.+?)\|(.+)/);
        if (sm) {
          const name = sm[1].trim();
          const addr = sm[2].trim();
          const cm = sm[3].match(/(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
          // 距離一律由 App 用座標自己算（haversine），不信任 AI 的數字
          let dist = null;
          if (cm) {
            const km = parseFloat(getDistanceFromLatLonInKm(lat, lon, parseFloat(cm[1]), parseFloat(cm[2])));
            if (isFinite(km)) dist = Math.round(km * 1000);
          }
          // 導航目的地優先用「店名+地址」（最不易導錯），沒地址才用座標/店名
          const dest = addr && addr !== "?" ? name + " " + addr : (cm ? cm[1] + "," + cm[2] : name);
          stores.push({ name, addr, dist, items: sm[4].split(",").map(s=>s.trim()), navUrl: "https://www.google.com/maps/dir/?api=1&origin=" + lat + "," + lon + "&destination=" + encodeURIComponent(dest) + "&travelmode=walking" });
        }
        const nm = line.match(/NOTE\|(.+)/);
        if (nm) notes.push(nm[1]);
      });
      // 依實算距離排序（不明距離排最後）
      stores.sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity));

      if (stores.length > 0) {
        setNearbyResults({ stores, notes, raw: null });
      } else {
        // Fallback: show raw text + generic map search link
        setNearbyResults({ stores: [], notes: [], raw: text, fallbackUrl: "https://www.google.com/maps/search/藥妝+ドラッグストア/@" + lat + "," + lon + ",16z" });
      }
    } catch (e) {
      setNearbyResults({ stores: [], notes: [], raw: /TIMEOUT/.test(e.message || "") ? "網路太慢，AI 搜尋逾時。" : /QUOTA/.test(e.message || "") ? "Gemini 配額用完，先用地圖找。" : "搜尋失敗：" + e.message, fallbackUrl: mapsFallback });
    }
    setScanningNearby(false);
  };

  // 「附近買」= 用景點座標偵察（不需 GPS）
  const scanSpotNearby = (spotLat, spotLon, spotName) => {
    setShowShoppingPanel(true);
    scanNearbyShops(spotLat, spotLon, spotName);
  };

  // 「AI 購物雷達」= 用 GPS 即時定位掃描
  const triggerGPSRadar = () => {
    setShowShoppingPanel(true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => scanNearbyShops(pos.coords.latitude, pos.coords.longitude, "📍 GPS 即時定位"),
        () => { alert("GPS 定位失敗，請確認已授權位置權限"); setScanningNearby(false); },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      alert("此裝置不支援 GPS 定位");
    }
  };

  // --- States (AI & Feature) ---
  const [selectedCurrency, setSelectedCurrency] = useState(() => {
    const saved = localStorage.getItem("2026_currency") || window.DEFAULT_CURRENCY || "TWD";
    return (
      window.CURRENCY_OPTIONS.find((c) => c.code === saved) ||
      window.CURRENCY_OPTIONS[1]
    );
  });
  const [exchangeRate, setExchangeRate] = useState(1);
  const [isRateLoading, setIsRateLoading] = useState(false);
  // TWD→JPY 換匯率（台幣消費入帳時轉日圓；每日自動更新一次，失敗用快取/預設）
  const [twdJpyRate, setTwdJpyRate] = useState(
    () => parseFloat(localStorage.getItem("twd_jpy_rate")) || 4.6
  );
  useEffect(() => {
    const today = new Date().toDateString();
    if (localStorage.getItem("twd_jpy_rate_date") === today) return;
    // 匯率改用免金鑰的公開 API（0.1 秒回、不吃 Gemini 聯網配額）；失敗就沿用快取值
    (async () => {
      try {
        const r = await fetchPublicRate("TWD", "JPY");
        if (r && r > 1 && r < 20) {
          setTwdJpyRate(r);
          localStorage.setItem("twd_jpy_rate", String(r));
          localStorage.setItem("twd_jpy_rate_date", today);
        }
      } catch (e) {}
    })();
  }, []);

  const [aiLoading, setAiLoading] = useState(false);
  const [isAnalyzingReceipt, setIsAnalyzingReceipt] = useState(false);
  const [pendingReceipts, setPendingReceipts] = useState([]);
  const [pendingTargets, setPendingTargets] = useState({}); // 使用者手動改的分站
  const [expTableOpen, setExpTableOpen] = useState(false);
  const [quotaStatus, setQuotaStatus] = useState({
    type: "normal",
    text: "AI Ready",
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentEditingSpot, setCurrentEditingSpot] = useState(null);
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [emailInput, setEmailInput] = useState(
    localStorage.getItem("user_email") || "yofarn@gmail.com"
  );
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isDailyDetailOpen, setIsDailyDetailOpen] = useState(false);
  const [selectedDailyStats, setSelectedDailyStats] = useState(null);
  const [expenseForm, setExpenseForm] = useState({
    category: "food",
    currency: "JPY",
    amount: "",
    note: "",
  });

  // --- Persistence Effects ---
  useEffect(() => {
    localStorage.setItem("start_times", JSON.stringify(dayStartTimes));
  }, [dayStartTimes]);
  useEffect(() => {
    localStorage.setItem("departures", JSON.stringify(actualDepartures));
  }, [actualDepartures]);
  // 出發前按到的「出發」都是測試，旅程開始前自動清掉，避免 1/25 當天時間錯亂
  useEffect(() => {
    const [Y, M, D] = METRO.tripStart;
    if (Date.now() < new Date(Y, M, D).getTime()) {
      if (Object.keys(actualDepartures).length) setActualDepartures({});
      try { localStorage.removeItem("metro_arrivals"); } catch (e) {}
    }
  }, []);
  useEffect(() => {
    localStorage.setItem("stays", JSON.stringify(stays));
  }, [stays]);
  useEffect(() => {
    localStorage.setItem("modes", JSON.stringify(transportModes));
  }, [transportModes]);
  useEffect(() => {
    localStorage.setItem("expenses", JSON.stringify(expenses));
  }, [expenses]);
  useEffect(() => {
    localStorage.setItem("trip_spot_tickets", JSON.stringify(spotTicketCounts));
  }, [spotTicketCounts]);
  useEffect(() => {
    localStorage.setItem("ticket_overrides", JSON.stringify(ticketOverrides));
  }, [ticketOverrides]);
  useEffect(() => {
    localStorage.setItem("themeIndex", currentThemeIndex);
    if (window.THEMES && window.THEMES[currentThemeIndex])
      document.body.className = `theme-${window.THEMES[currentThemeIndex].name}`;
  }, [currentThemeIndex]);
  useEffect(() => {
    if (window.emailjs) window.emailjs.init("mYOFMMnqLdDxR0wjj");
  }, []);

  // --- 行程切換偵測：config 換了就提示清除舊資料 ---
  useEffect(() => {
    const currentTripId = window.TRIP_ID;
    if (!currentTripId) return;
    const savedTripId = localStorage.getItem("active_trip_id");
    if (savedTripId && savedTripId !== currentTripId) {
      const oldName = savedTripId;
      const newName = currentTripId;
      if (
        confirm(
          `偵測到行程已更換！\n\n舊行程：${oldName}\n新行程：${newName}\n\n是否清除舊行程的記帳與設定資料？\n（API Key 會保留）`
        )
      ) {
        const apiKey = localStorage.getItem("gemini_api_key");
        const email = localStorage.getItem("user_email");
        // 清除所有 trip-related localStorage
        const keysToKeep = ["gemini_api_key", "user_email", "active_trip_id"];
        Object.keys(localStorage).forEach((key) => {
          if (!keysToKeep.includes(key)) localStorage.removeItem(key);
        });
        if (apiKey) localStorage.setItem("gemini_api_key", apiKey);
        if (email) localStorage.setItem("user_email", email);
        localStorage.setItem("active_trip_id", currentTripId);
        window.location.reload();
        return;
      }
    }
    localStorage.setItem("active_trip_id", currentTripId);
  }, []);

  // --- Currency Fetch ---
  useEffect(() => {
    const fetchRate = async () => {
      // 基準幣別 = JPY（日本行程：消費/門票/住宿皆以日圓入帳）
      if (selectedCurrency.code === "JPY") {
        setExchangeRate(1);
        return;
      }
      setIsRateLoading(true);
      try {
        const rate = await fetchPublicRate("JPY", selectedCurrency.code);
        setExchangeRate(rate || 1);
      } catch (e) {
        setExchangeRate(1);
      }
      setIsRateLoading(false);
    };
    fetchRate();
  }, [selectedCurrency]);

  // --- 核心運算：行程瀑布流 ---
  // ⭐ 旅途中臨時加的站（活動雷達／手動插站），存手機；依 afterSid 插在指定站之後
  const [customSpots, setCustomSpots] = useState(() => { try { return JSON.parse(localStorage.getItem("metro_custom") || "{}"); } catch (e) { return {}; } });
  useEffect(() => { try { localStorage.setItem("metro_custom", JSON.stringify(customSpots)); } catch (e) {} }, [customSpots]);
  const addCustomSpot = (dayId, spot) => setCustomSpots((p) => ({ ...p, [dayId]: [...(p[dayId] || []), spot] }));
  const removeCustomSpot = (dayId, sid) => { setCustomSpots((p) => ({ ...p, [dayId]: (p[dayId] || []).filter((x) => x.sid !== sid) })); setOrderMap((p) => p[dayId] ? { ...p, [dayId]: p[dayId].filter((x) => x !== sid) } : p); };
  // 順序覆寫（便利貼）：每天一份 sid 陣列；略過用 skipMap 標記，不刪資料
  const [orderMap, setOrderMap] = useState(() => { try { return JSON.parse(localStorage.getItem("metro_order") || "{}"); } catch (e) { return {}; } });
  const [skipMap, setSkipMap] = useState(() => { try { return JSON.parse(localStorage.getItem("metro_skip") || "{}"); } catch (e) { return {}; } });
  useEffect(() => { try { localStorage.setItem("metro_order", JSON.stringify(orderMap)); } catch (e) {} }, [orderMap]);
  useEffect(() => { try { localStorage.setItem("metro_skip", JSON.stringify(skipMap)); } catch (e) {} }, [skipMap]);
  // ═══ ☁️ 行程同步（Cloudflare Pages Function /api/plan + KV）═══
  // 單位：order:dayX、custom:dayX、skip、stays、start；每個單位記修改時間，新的贏
  const [planCode, setPlanCodeState] = useState(() => hotLS("planCode", ""));
  const [planStatus, setPlanStatus] = useState(() => ({ state: hotLS("planCode", "") ? "idle" : "off", text: hotLS("planLast", "") ? "上次同步 " + hotLS("planLast", "") : "" }));
  const planTs = useRef((() => { try { return JSON.parse(hotLS("planTs", "{}")); } catch (e) { return {}; } })());
  const planUnits = () => {
    const u = { skip: skipMap, stays, start: dayStartTimes, modes: transportModes };
    window.RAW_KML_DATA.forEach((d) => { u["order:" + d.dayId] = orderMap[d.dayId] || null; u["custom:" + d.dayId] = customSpots[d.dayId] || null; });
    return u;
  };
  const planSer = (v) => JSON.stringify(v === undefined ? null : v);
  const planLastSer = useRef(null);
  const planBusy = useRef(false);
  const planJoin = useRef(hotLS("planJoin", "") === "1");
  const expensesRef = useRef(expenses); expensesRef.current = expenses;
  const expLastSer = useRef(null);
  useEffect(() => {
    const ser = JSON.stringify(expenses);
    if (expLastSer.current === null) { expLastSer.current = ser; return; }
    if (ser === expLastSer.current) return;
    expLastSer.current = ser;
    clearTimeout(planPushTimer.current); planPushTimer.current = setTimeout(() => planSync(true), 1500);
  }, [expenses]);
  const planPushTimer = useRef(null);
  const planUnitsRef = useRef(planUnits); planUnitsRef.current = planUnits;
  const planCodeRef = useRef(planCode); planCodeRef.current = planCode;
  const planSaveTs = () => hotSet("planTs", JSON.stringify(planTs.current));
  const planSync = async (quiet) => {
    const code = planCodeRef.current;
    if (!code || planBusy.current) return;
    planBusy.current = true;
    if (!quiet) setPlanStatus((p) => ({ ...p, state: "syncing", text: "同步中…" }));
    try {
      const hdr = { "x-family-code": code, "content-type": "application/json" };
      const r = await fetch("/api/plan", { headers: hdr, cache: "no-store" });
      if (r.status === 401) { setPlanStatus({ state: "err", text: "家庭密碼不對，請重新輸入" }); planBusy.current = false; return; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      const remote = (await r.json()).units || {};
      const local = planUnitsRef.current();
      const ts = planTs.current;
      const push = {}; const apply = {};
      if (planJoin.current && Object.keys(remote).length) {
        // 這台是後加入的裝置：整份行程改成雲端版本（這台原本的修改不上傳）
        Object.keys(local).forEach((k) => { if (!remote[k]) { const empty = /^(order|custom):/.test(k) ? null : {}; if (planSer(local[k]) !== planSer(empty) && !(local[k] && planSer(local[k]) === "{}")) apply[k] = empty; ts[k] = 0; } });
        Object.keys(remote).filter((k) => k !== "exp").forEach((k) => { apply[k] = remote[k].v; ts[k] = remote[k].t; });
      } else
      new Set([...Object.keys(local), ...Object.keys(remote)].filter((k) => k !== "exp")).forEach((k) => {
        const lt = ts[k] || 0, rt = (remote[k] && remote[k].t) || 0;
        if (rt > lt) { apply[k] = remote[k].v; ts[k] = rt; }
        else if (lt > rt) push[k] = { t: lt, v: local[k] === undefined ? null : local[k], by: hotLS("sync_name", "") };
        else if (!lt && !rt && local[k] && planSer(local[k]) !== "{}" ) { ts[k] = Date.now(); push[k] = { t: ts[k], v: local[k], by: hotLS("sync_name", "") }; } // 第一台裝置：把現有修改傳上去
      });
      const keys = Object.keys(apply);
      if (keys.length) {
        keys.forEach((k) => { planLastSer.current[k] = planSer(apply[k]); });
        const perDay = (prefix, setter) => {
          const ks = keys.filter((k) => k.startsWith(prefix)); if (!ks.length) return;
          setter((prev) => { const n = { ...prev }; ks.forEach((k) => { const d = k.slice(prefix.length); if (apply[k] == null) delete n[d]; else n[d] = apply[k]; }); return n; });
        };
        perDay("order:", setOrderMap); perDay("custom:", setCustomSpots);
        if ("skip" in apply) setSkipMap(apply.skip || {});
        if ("stays" in apply) setStays(apply.stays || {});
        if ("start" in apply) setDayStartTimes(apply.start || {});
        if ("modes" in apply) setTransportModes(apply.modes || {});
      }
      // 💴 記帳：聯集合併（各裝置新增都保留；刪除用墓碑），伺服器端也做聯集
      let expChanged = 0;
      try {
        const rv = (remote.exp && remote.exp.v) || { records: {}, deleted: {} };
        const ldel = JSON.parse(localStorage.getItem("exp_deleted") || "{}");
        const del = { ...(rv.deleted || {}), ...ldel };
        const local = {}; Object.entries(expensesRef.current || {}).forEach(([sid, recs]) => (recs || []).forEach((r) => { local[sid + "|" + r.id] = { ...r, spotId: sid }; }));
        const merged = {};
        Object.entries(rv.records || {}).forEach(([k, r]) => { if (!del[k]) merged[k] = r; });
        let needPush = Object.keys(ldel).some((k) => !(rv.deleted || {})[k]);
        Object.entries(local).forEach(([k, r]) => { if (del[k]) return; if (!merged[k]) { merged[k] = r; needPush = true; } });
        const localKeys = Object.keys(local).filter((k) => !del[k]).sort().join(",");
        const mergedKeys = Object.keys(merged).sort().join(",");
        if (localKeys !== mergedKeys || Object.keys(local).some((k) => del[k])) {
          const next = {}; Object.entries(merged).forEach(([k, r]) => { const { spotId, ...rec } = r; const sid = spotId || k.split("|")[0]; (next[sid] = next[sid] || []).push(rec); });
          Object.values(next).forEach((list) => list.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)));
          expLastSer.current = JSON.stringify(next);
          expChanged = Object.keys(merged).length - Object.keys(local).filter((k) => !del[k]).length;
          setExpenses(next);
        }
        if (needPush) push.exp = { t: Date.now(), v: { records: merged, deleted: del }, by: hotLS("sync_name", "") };
        localStorage.setItem("exp_deleted", JSON.stringify(del));
      } catch (e) {}
      if (Object.keys(push).length) {
        const w = await fetch("/api/plan", { method: "PUT", headers: hdr, body: JSON.stringify({ units: push }) });
        if (w.status === 401) { setPlanStatus({ state: "err", text: "家庭密碼不對，請重新輸入" }); planBusy.current = false; return; }
        if (!w.ok) throw new Error("HTTP " + w.status);
      }
      planJoin.current = false; hotSet("planJoin", null);
      planSaveTs();
      const now = new Date(); const t = (now.getMonth() + 1) + "/" + now.getDate() + " " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      hotSet("planLast", t);
      setPlanStatus({ state: "ok", text: (expChanged > 0 ? `💴 收到 ${expChanged} 筆記帳・` : "") + (keys.length ? "⬇ 已套用其他裝置的修改・" : Object.keys(push).length ? "⬆ 已上傳修改・" : "已是最新・") + t, applied: keys.length ? Date.now() : 0 });
    } catch (e) {
      setPlanStatus({ state: "warn", text: "離線或伺服器沒回應，連網後會自動再同步" });
    }
    planBusy.current = false;
  };
  // 本機修改 → 記時間、1.5 秒後上傳（套用雲端資料造成的變化不算本機修改）
  useEffect(() => {
    const cur = planUnits();
    if (!planLastSer.current) { planLastSer.current = {}; Object.keys(cur).forEach((k) => { planLastSer.current[k] = planSer(cur[k]); }); return; }
    let dirty = false;
    Object.keys(cur).forEach((k) => {
      const v = planSer(cur[k]);
      if (planLastSer.current[k] !== v) { planLastSer.current[k] = v; planTs.current[k] = Date.now(); dirty = true; }
    });
    if (dirty) { planSaveTs(); clearTimeout(planPushTimer.current); planPushTimer.current = setTimeout(() => planSync(true), 1500); }
  }, [orderMap, customSpots, skipMap, stays, dayStartTimes, transportModes]);
  // 開 App、切回前景、連上網路、每 45 秒（前景時）自動同步
  useEffect(() => {
    if (!planCode) return;
    planSync();
    const vis = () => { if (document.visibilityState === "visible") planSync(true); };
    const on = () => planSync(true);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", on);
    const iv = setInterval(() => { if (document.visibilityState === "visible") planSync(true); }, 45000);
    return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", on); clearInterval(iv); };
  }, [planCode]);
  const setPlanCode = (c) => { if (c) { planJoin.current = true; hotSet("planJoin", "1"); } hotSet("planCode", c || null); setPlanCodeState(c || ""); if (!c) setPlanStatus({ state: "off", text: "" }); };
  const planSyncApi = { code: planCode, status: planStatus, setCode: setPlanCode, syncNow: () => planSync() };
  // 這一天「全部站」（原始＋自訂，含略過），照便利貼排序
  const composeDay = (day) => {
    const list = customSpots[day.dayId] || [];
    const base = day.spots.slice();
    list.forEach((c) => {
      let i = base.findIndex((x) => x.sid === c.afterSid);
      if (i < 0) { const h = base.findIndex((x) => isHotel(x.name)); i = h > 0 ? h - 1 : base.length - 1; }
      base.splice(i + 1, 0, { ...c, custom: true });
    });
    const order = orderMap[day.dayId];
    let out = base;
    if (order && order.length) {
      const by = {}; base.forEach((x) => { by[x.sid] = x; });
      const seen = new Set();
      out = order.filter((sid) => by[sid]).map((sid) => { seen.add(sid); return by[sid]; });
      base.forEach((x, i) => { if (!seen.has(x.sid)) { // 便利貼沒記到的（新資料）：插回原本的相對位置
        const prev = base[i - 1]; const k = prev ? out.findIndex((y) => y.sid === prev.sid) : -1; out.splice(k + 1, 0, x); } });
    }
    return out.map((x) => (skipMap[x.sid] ? { ...x, skipped: true } : x));
  };
  const mergeCustom = (day) => composeDay(day).filter((x) => !x.skipped);
  window.__planAll = () => window.RAW_KML_DATA.flatMap((d, di) => { let n = 0; return composeDay(d).map((x) => ({ ...x, di, n: x.skipped ? null : ++n })); });
  window.__planInsert = (dayId, spot, afterSid) => insertSpotAt(dayId, spot, afterSid);
  window.__planToggleSkip = (sid) => toggleSkip(sid);
  // 📅 移到其他天：自訂站整個搬過去；設定檔裡的站則在原本那天「略過」、在新的那天加一個副本
  window.__planMoveDay = (fromDayId, sid, toDayId) => {
    const from = window.RAW_KML_DATA.find((d) => d.dayId === fromDayId), to = window.RAW_KML_DATA.find((d) => d.dayId === toDayId);
    if (!from || !to) return null;
    const x = composeDay(from).find((y) => y.sid === sid); if (!x) return null;
    const act = composeDay(to).filter((y) => !y.skipped);
    const km = (a, b) => parseFloat(getDistanceFromLatLonInKm(a.lat, a.lon, b.lat, b.lon));
    let best = null;
    for (let i = 0; i < act.length - 1; i++) {
      const a = act[i], b = act[i + 1];
      if (typeof a.lat !== "number" || typeof b.lat !== "number" || typeof x.lat !== "number") continue;
      if (isHotel(a.name) || /萬翠樓|還車|機場|接泊/.test(a.name) || /^接泊到/.test(b.name)) continue;
      const add = km(a, x) + km(x, b) - km(a, b);
      if (!best || add < best.add) best = { a, add };
    }
    if (!best) { const h = act.findIndex((y) => isHotel(y.name) || /萬翠樓/.test(y.name)); best = { a: act[h > 0 ? h - 1 : act.length - 1] }; }
    if (!best.a) return null;
    const { skipped, custom, afterSid, id, time, stay, nextStop, ...rest } = x;
    const copy = { ...rest, sid: "c" + Date.now(), name: /^⭐/.test(x.name) ? x.name : "⭐ " + x.name, defaultStay: (stays[x.id] || stays[x.sid] || x.defaultStay || "40 min") };
    if (x.custom) removeCustomSpot(fromDayId, sid); else setSkipMap((p) => ({ ...p, [sid]: true }));
    insertSpotAt(toDayId, copy, best.a.sid);
    return { after: best.a.name };
  };
  const setDayOrder = (dayId, sids) => setOrderMap((p) => ({ ...p, [dayId]: sids }));
  const toggleSkip = (sid) => setSkipMap((p) => { const n = { ...p }; if (n[sid]) delete n[sid]; else n[sid] = true; return n; });
  // 拖曳：把 sid 移到 beforeSid 之前（beforeSid 為 null＝移到最後一個可移動位置，即飯店之前）
  const moveSpotTo = (dayId, sid, beforeSid) => {
    const day = window.RAW_KML_DATA.find((d) => d.dayId === dayId);
    const sids = composeDay(day).map((x) => x.sid).filter((x) => x !== sid);
    let j = beforeSid ? sids.indexOf(beforeSid) : -1;
    if (j < 0) {
      // 拖到最底：只有當天最後一站是固定點（飯店／還車／機場）時才擋在它前面；
      // Day 1／Day 5 飯店在中間、後面還有步行站的情況，就放到真正的最後
      const all = composeDay(day).filter((x) => x.sid !== sid);
      const last = all[all.length - 1];
      const endLocked = last && (isHotel(last.name) || /還車|機場/.test(last.name));
      j = endLocked ? sids.indexOf(last.sid) : sids.length;
    }
    sids.splice(j, 0, sid);
    setDayOrder(dayId, sids);
  };
  // 🏨 入住後步行逛街：把一站移到飯店之後（排在已有的入住後行程最後），前一站往下一站改成 🚶
  const setWalkFrom = (sid) => setTransportModes((p) => ({ ...p, [sid]: "walk" }));
  const moveAfterHotel = (dayId, sid) => {
    const day = window.RAW_KML_DATA.find((d) => d.dayId === dayId);
    const all = composeDay(day);
    const vis = all.filter((x) => !x.skipped && x.sid !== sid);
    const h = vis.map((x) => isHotel(x.name) || /萬翠樓/.test(x.name)).lastIndexOf(true);
    if (h < 0) return null;
    const prev = vis[vis.length - 1];
    const sids = all.map((x) => x.sid).filter((x) => x !== sid);
    sids.splice(sids.indexOf(prev.sid) + 1, 0, sid);
    setDayOrder(dayId, sids);
    setWalkFrom(prev.sid);
    return prev;
  };
  const insertSpotAt = (dayId, spot, afterSid) => {
    const day = window.RAW_KML_DATA.find((d) => d.dayId === dayId);
    const sids = composeDay(day).map((x) => x.sid);
    const i = afterSid ? sids.indexOf(afterSid) : -1;
    sids.splice(i + 1, 0, spot.sid);
    setCustomSpots((p) => ({ ...p, [dayId]: [...(p[dayId] || []), { ...spot, afterSid }] }));
    setDayOrder(dayId, sids);
  };
  const [gTick, setGTick] = useState(0);
  const gTickTimer = useRef(null);
  useEffect(() => { const f = () => { clearTimeout(gTickTimer.current); gTickTimer.current = setTimeout(() => setGTick((t) => t + 1), 500); }; window.addEventListener("groutes", f); return () => window.removeEventListener("groutes", f); }, []);
  const tripData = useMemo(() => {
    return window.RAW_KML_DATA.map((rawDay, dayIdx) => {
      const day = { ...rawDay, spots: mergeCustom(rawDay) };
      // 出發時間優先序：使用者手動設定 > config 的 day.defaultStart >
      // 第一天自動採用去程班機抵達時間（FLIGHT_INFO.outbound.arr，未來行程通用）> 09:00
      const resolvedStart =
        day.defaultStart ||
        (dayIdx === 0 && window.FLIGHT_INFO?.outbound?.arr) ||
        "09:00";
      let currentMinutes = timeToMinutes(dayStartTimes[day.dayId] || resolvedStart);
      // 🏨 前一晚住宿 → 第一站：出發時間是「離開飯店」，第一站抵達時間要加上這段車程
      let startLeg = null;
      if (dayIdx > 0) {
        const prev = mergeCustom(window.RAW_KML_DATA[dayIdx - 1]);
        const hotel = [...prev].reverse().find((x) => isHotel(x.name) || /萬翠樓/.test(x.name));
        const first = day.spots[0];
        if (hotel && first && typeof hotel.lat === "number" && typeof first.lat === "number" && hotel.sid !== first.sid) {
          const d = parseFloat(getDistanceFromLatLonInKm(hotel.lat, hotel.lon, first.lat, first.lon));
          if (d > 0.05) {
            const walk = /^步行到/.test(first.name) || d < 0.6;
            const dt = window.DRIVE_TIMES ? window.DRIVE_TIMES[`${hotel.name}→${first.name}`] : null;
            const buf = window.DRIVE_BUFFER_MIN != null ? window.DRIVE_BUFFER_MIN : 5;
            const gs = gLegGet(hotel, first, walk ? "walk" : "car");
            const min = gs ? gMin(gs) + (walk ? 0 : buf) : walk ? Math.max(1, Math.round((d / 4) * 60)) : dt && dt.min != null ? dt.min + buf : Math.round((d / 40) * 60) + 10;
            startLeg = { name: hotel.name, lat: hotel.lat, lon: hotel.lon, dep: minutesToTimeStr(currentMinutes), min, km: gs ? (gs.m / 1000).toFixed(1) : d.toFixed(1), mode: walk ? "walk" : "car", gsrc: !!gs,
              nav: `https://www.google.com/maps/dir/?api=1&origin=${hotel.lat},${hotel.lon}&destination=${first.lat},${first.lon}&travelmode=${walk ? "walking" : "driving"}` };
            currentMinutes += min;
          }
        }
      }
      const newSpots = day.spots.map((spot, idx) => {
        const spotId = spot.sid || `${day.dayId}-s${idx}`;
        // 停車場類景點預設停留 0 分鐘（僅停車/取車，不佔行程時間）
        const isParkingSpot = /停車場|駐車場|[Pp]arking/.test(spot.name);
        const stayStr = stays[spotId] || spot.defaultStay || (isParkingSpot ? "0 min" : "40 min"); // 預設每站 40 分，config 可用 defaultStay 覆寫
        const stayMinutes = parseStayDuration(stayStr);
        const arrivalTimeStr = minutesToTimeStr(currentMinutes);
        let departureMinutes;
        let isDeparted = false;
        let actualDepTime = null;
        const depSrc = simDeps || actualDepartures;
        if (depSrc[spotId]) {
          actualDepTime = depSrc[spotId];
          departureMinutes = timeToMinutes(actualDepTime);
          isDeparted = true;
        } else {
          departureMinutes = currentMinutes + stayMinutes;
        }
        let nextStopInfo = null;
        let nextArrivalTimeStr = "";
        if (idx < day.spots.length - 1) {
          const nextSpot = day.spots[idx + 1];
          const dist = getDistanceFromLatLonInKm(
            spot.lat,
            spot.lon,
            nextSpot.lat,
            nextSpot.lon
          );
          // 「步行到 …」的站預設用步行（不加停車緩衝）
          const mode = transportModes[spotId] || (/^步行到/.test(nextSpot.name) ? "walk" : "car");
          // 🅿️ 步行行程走完、下一站要開車：先走回停車的那一站取車，再開車
          // 「走路抵達」＝名稱開頭是「步行到」，或上一站在「本站設定」把往下一站改成 🚶 步行
          const sidAt = (k) => day.spots[k].sid || `${day.dayId}-s${k}`;
          const walkIn = (k) => /^步行到/.test(day.spots[k].name) || (k > 0 && transportModes[sidAt(k - 1)] === "walk");
          let anchorIdx = -1;
          if (mode === "car" && walkIn(idx) && !/^步行到|^接泊到/.test(nextSpot.name)) {
            for (let k = idx - 1; k >= 0; k--) { if (!walkIn(k)) { anchorIdx = k; break; } }
            if (anchorIdx >= 0 && isHotel(day.spots[anchorIdx].name)) anchorIdx = -1;
          }
          const RF = window.REFUEL_INFO;
          if (anchorIdx < 0 && RF && mode === "car" && /還車/.test(nextSpot.name) && typeof spot.lat === "number") {
            // ⛽ 還車前加滿油：開到加油站 → 加油 → 開到還車點
            const d1 = parseFloat(getDistanceFromLatLonInKm(spot.lat, spot.lon, RF.lat, RF.lon));
            const d2 = parseFloat(getDistanceFromLatLonInKm(RF.lat, RF.lon, nextSpot.lat, nextSpot.lon));
            const g1 = gLegGet(spot, RF, "car"), g2 = gLegGet(RF, nextSpot, "car");
            const toGas = g1 ? gMin(g1) + 2 : Math.max(3, Math.round(d1 < 2 ? (d1 / 20) * 60 + 3 : (d1 / 40) * 60 + 5));
            const toRet = g2 ? gMin(g2) + 3 : Math.max(3, Math.round((d2 / 20) * 60 + 5));
            const gasAt = departureMinutes + toGas;
            currentMinutes = gasAt + (RF.minutes || 8) + toRet;
            nextArrivalTimeStr = minutesToTimeStr(currentMinutes);
            nextStopInfo = {
              name: nextSpot.name, lat: nextSpot.lat, lon: nextSpot.lon, distance: `${(d1 + d2).toFixed(1)} km`, isRealDrive: false,
              driveTime: (toGas + (RF.minutes || 8) + toRet) + "m", walkTime: "", mode: "car", travelMin: toGas + (RF.minutes || 8) + toRet,
              refuel: { at: minutesToTimeStr(gasAt), toGas, toRet, min: RF.minutes || 8, name: RF.name, lat: RF.lat, lon: RF.lon, mapCode: RF.mapCode },
              navLink: `https://www.google.com/maps/dir/?api=1&destination=${RF.lat},${RF.lon}&travelmode=driving&dir_action=navigate`,
            };
          } else if (anchorIdx >= 0) {
            const park = day.spots[anchorIdx];
            const walkKm = parseFloat(getDistanceFromLatLonInKm(spot.lat, spot.lon, park.lat, park.lon));
            const gw = gLegGet(spot, park, "walk"), gd = gLegGet(park, nextSpot, "car");
            const walkMin = gw ? gMin(gw) : Math.max(3, Math.round((walkKm * 1.3 / 4) * 60));
            const dt2 = window.DRIVE_TIMES ? window.DRIVE_TIMES[`${park.name}→${nextSpot.name}`] : null;
            const buf = window.DRIVE_BUFFER_MIN != null ? window.DRIVE_BUFFER_MIN : 5;
            const d2 = getDistanceFromLatLonInKm(park.lat, park.lon, nextSpot.lat, nextSpot.lon);
            const driveMin = gd ? gMin(gd) + buf : dt2 && dt2.min != null ? dt2.min + buf : Math.round((d2 / 40) * 60 + 10);
            const backAt = departureMinutes + walkMin;
            currentMinutes = backAt + driveMin;
            nextArrivalTimeStr = minutesToTimeStr(currentMinutes);
            nextStopInfo = {
              name: nextSpot.name, lat: nextSpot.lat, lon: nextSpot.lon,
              distance: gd ? `${(gd.m / 1000).toFixed(1)} km` : `${d2} km`, isRealDrive: !!gd || !!(dt2 && dt2.min != null), gsrc: !!gd,
              driveTime: driveMin + "m", walkTime: walkMin + "m", mode: "car", travelMin: walkMin + driveMin,
              backToCar: { idx: anchorIdx, name: park.name, lat: park.lat, lon: park.lon, walkMin, at: minutesToTimeStr(backAt), driveMin },
              navLink: `https://www.google.com/maps/dir/?api=1&destination=${park.lat},${park.lon}&travelmode=walking`,
            };
          } else {
          // v5：優先用預計算真實車程（calculator v5 / Routes API 交通感知），無資料才退回直線估算
          const dtKey = `${spot.name}→${nextSpot.name}`;
          const dt = window.DRIVE_TIMES ? window.DRIVE_TIMES[dtKey] : null;
          const driveBuffer = window.DRIVE_BUFFER_MIN != null ? window.DRIVE_BUFFER_MIN : 5;
          const hasRealDrive = !!(dt && dt.min != null);
          const speed = mode === "car" ? 40 : 4;
          let travelMinutes;
          const gl = gLegGet(spot, nextSpot, mode === "car" ? "car" : "walk");
          if (gl) {
            travelMinutes = gMin(gl) + (mode === "car" ? driveBuffer : 0); // Google 實際車程＋停車緩衝
          } else if (mode === "car" && hasRealDrive) {
            travelMinutes = dt.min + driveBuffer; // 真實車程＋停車緩衝
          } else {
            travelMinutes = Math.round((dist / speed) * 60);
            if (mode === "car") travelMinutes += 10;
          }
          currentMinutes = departureMinutes + travelMinutes;
          nextArrivalTimeStr = minutesToTimeStr(currentMinutes);
          nextStopInfo = {
            name: nextSpot.name,
            lat: nextSpot.lat,
            lon: nextSpot.lon,
            distance: gl ? `${(gl.m / 1000).toFixed(1)} km` : hasRealDrive && dt.km != null ? `${dt.km} km` : `${dist} km`,
            isRealDrive: !!gl || hasRealDrive, gsrc: !!gl,
            driveTime:
              (gl && mode === "car" ? travelMinutes : hasRealDrive ? dt.min + driveBuffer : Math.round((dist / 40) * 60 + 10)) + "m",
            walkTime: Math.round((dist / 4) * 60) + "m",
            navLink: `https://www.google.com/maps/dir/?api=1&destination=${nextSpot.lat},${nextSpot.lon}&travelmode=${mode === "car" ? "driving" : "walking"}&dir_action=navigate`,
            mode, travelMin: travelMinutes,
          };
          }
        }
        return {
          ...spot,
          id: spotId,
          time: arrivalTimeStr,
          stay: stayStr,
          isDeparted,
          actualDepTime,
          nextStop: nextStopInfo,
          nextArrivalTime: nextArrivalTimeStr,
          mapcodeDisplay: spot.mapCode || "GPS",
          gmapLink: `https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lon}`,
          weather: "sunny",
          temp: "10°C",
          ticket: spot.ticket || null,
        };
      });
      return { ...day, defaultStart: resolvedStart, startLeg, spots: newSpots };
    });
  }, [dayStartTimes, actualDepartures, simDeps, stays, transportModes, customSpots, orderMap, skipMap, gTick]);
  // 🚗 背景補查 Google 車程：缺哪段查哪段，查到就重算時間（每段只查一次，存在這台裝置）
  useEffect(() => {
    if (!hotLS("gPlacesKey", "")) return;
    const legs = tripData.flatMap((d) => dayLegsForGoogle(d)).filter((l) => !gLegGet(l.a, l.b, l.mode));
    legs.slice(0, 40).forEach((l) => gLegFetch(l.a, l.b, l.mode, l.dep));
  }, [tripData]);

  // --- 統計數據計算 ---
  const dailyStats = useMemo(() => {
    return tripData.map((d, di) => {
      let dayTotal = 0;
      const skippedExtra = composeDay(window.RAW_KML_DATA[di]).filter((x) => x.skipped).map((x) => ({ ...x, id: x.sid }));
      [...d.spots, ...skippedExtra].forEach((spot) => {
        const spotExpenses = expenses[spot.id] || [];
        spotExpenses.forEach((e) => (dayTotal += e.amount || 0));
        const currentTicket = getTicket(spot, ticketOverrides);
        if (currentTicket && (currentTicket.adult > 0 || currentTicket.child > 0)) {
          const counts = spotTicketCounts[spot.id] || (isHotel(spot.name) ? { adult: 1, child: 0 } : { adult: 2, child: 2 });
          if (isHotel(spot.name)) {
            dayTotal += currentTicket.adult * counts.adult; // 住宿：房價×房數
          } else {
            dayTotal += currentTicket.adult * counts.adult + currentTicket.child * counts.child;
          }
        }
      });
      // skippedSpots 一併帶給每日明細彈窗，讓明細加總＝卡片總額
      return { ...d, totalTwd: dayTotal, skippedSpots: skippedExtra.map((x) => ({ ...x, name: x.name + "（已略過）" })) };
    });
  }, [tripData, expenses, spotTicketCounts, ticketOverrides, skipMap, orderMap, customSpots]);
  const stats = {
    totalJpy: dailyStats.reduce((sum, d) => sum + d.totalTwd, 0),
  };

  // --- Handlers ---
  const handleDayStartTimeChange = (id, val) =>
    setDayStartTimes((p) => ({ ...p, [id]: val }));
  const handleStayChangeNew = (id, val) =>
    setStays((p) => ({ ...p, [id]: val }));
  const handleTransportToggle = (id) =>
    setTransportModes((p) => ({
      ...p,
      [id]: p[id] === "walk" ? "car" : "walk",
    }));
  const handleDepartureToggle = (id) =>
    setActualDepartures((p) => {
      const newState = { ...p };
      if (newState[id]) delete newState[id];
      else {
        const now = new Date();
        newState[id] = `${now.getHours().toString().padStart(2, "0")}:${now
          .getMinutes()
          .toString()
          .padStart(2, "0")}`;
      }
      return newState;
    });
  // 飯店預設 1 間房；景點預設 2 大 2 小
  const defaultCounts = (id) => {
    const sp = (window.RAW_KML_DATA || []).flatMap((d) => d.spots).find((x) => x.sid === id);
    return sp && isHotel(sp.name) ? { adult: 1, child: 0 } : { adult: 2, child: 2 };
  };
  const getTicketCounts = (id) => spotTicketCounts[id] || defaultCounts(id);
  const updateSpotTicketCount = (spotId, type, delta) => {
    setSpotTicketCounts((prev) => {
      const current = prev[spotId] || { adult: 2, child: 2 };
      const newValue = Math.max(0, current[type] + delta);
      return { ...prev, [spotId]: { ...current, [type]: newValue } };
    });
  };


  const openExpenseModal = (spot) => {
    setCurrentEditingSpot(spot);
    setExpenseForm({ category: "food", currency: "JPY", amount: "", note: "" });
    setPendingReceipts([]);
    setIsModalOpen(true);
  };
  // ═══ 消費記錄雲端同步（Firebase RTDB REST；多裝置全家帳）═══
  const SYNC_ROOT = window.FIREBASE_DB_URL
    ? window.FIREBASE_DB_URL + "/trips/" + (window.TRIP_ID || "trip")
    : null;
  const SYNC_BASE = SYNC_ROOT ? SYNC_ROOT + "/expenses" : null;
  const TOMB_BASE = SYNC_ROOT ? SYNC_ROOT + "/deleted" : null; // 刪除墓碑：一機刪、全家消
  const SHOP_BASE = SYNC_ROOT ? SYNC_ROOT + "/shopping" : null; // 購物清單（含勾選狀態）
  const [syncStatus, setSyncStatus] = useState({
    state: "idle",
    text: localStorage.getItem("sync_last") ? "上次同步 " + localStorage.getItem("sync_last") : "尚未同步",
  });
  const getSyncName = () => {
    let n = localStorage.getItem("sync_name");
    if (!n) {
      n = (window.prompt("第一次同步：輸入你的暱稱（會顯示在全家帳目上）", "") || "").trim() || "匿名";
      localStorage.setItem("sync_name", n);
    }
    return n;
  };
  const enqueueSync = (op) => {
    if (!SYNC_BASE) return;
    const q = JSON.parse(localStorage.getItem("sync_queue") || "[]");
    q.push(op);
    localStorage.setItem("sync_queue", JSON.stringify(q));
  };
  const flushSyncQueue = async () => {
    if (!SYNC_BASE) return 0;
    const q = JSON.parse(localStorage.getItem("sync_queue") || "[]");
    if (q.length === 0) return 0;
    const remain = [];
    for (const op of q) {
      try {
        if (op.type === "shop") {
          const r2 = await fetch(SHOP_BASE + "/" + op.itemId + ".json", {
            method: "PUT",
            body: JSON.stringify(op.item),
          });
          if (!r2.ok) throw new Error("HTTP " + r2.status);
          continue;
        }
        const res = await fetch(SYNC_BASE + "/" + op.spotId + "/r" + op.recId + ".json", {
          method: op.type === "del" ? "DELETE" : "PUT",
          body: op.type === "del" ? undefined : JSON.stringify(op.rec),
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        // 刪除時同步寫入墓碑，讓其他裝置下次同步自動移除本機那筆
        if (op.type === "del") {
          const tomb = await fetch(TOMB_BASE + "/r" + op.recId + ".json", {
            method: "PUT",
            body: JSON.stringify({ t: Date.now() }),
          });
          if (!tomb.ok) throw new Error("HTTP " + tomb.status);
        }
      } catch (e) {
        remain.push(op);
      }
    }
    localStorage.setItem("sync_queue", JSON.stringify(remain));
    return remain.length;
  };
  const syncNow = async () => {
    if (!SYNC_BASE) return;
    setSyncStatus({ state: "syncing", text: "同步中..." });
    try {
      const pending = await flushSyncQueue();
      const remote = await fetch(SYNC_BASE + ".json").then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      });
      // 墓碑：任一裝置刪除的記錄 id 清單
      const tombs = (await fetch(TOMB_BASE + ".json").then((r) => (r.ok ? r.json() : null))) || {};
      const isDead = (id) => !!tombs["r" + id];
      let added = 0;
      let removed = 0;
      {
        const next = { ...expenses };
        // 1) 合併雲端新記錄（跳過已刪除的）
        if (remote) {
          Object.entries(remote).forEach(([spotId, recs]) => {
            const list = [...(next[spotId] || [])];
            const ids = new Set(list.map((r) => r.id));
            Object.values(recs || {}).forEach((r) => {
              if (r && r.id != null && !ids.has(r.id) && !isDead(r.id)) {
                list.push(r);
                ids.add(r.id);
                added++;
              }
            });
            next[spotId] = list;
          });
        }
        // 2) 依墓碑清除本機殘留（一機刪、全家消）
        Object.keys(next).forEach((spotId) => {
          const before = next[spotId].length;
          next[spotId] = next[spotId].filter((r) => !isDead(r.id));
          removed += before - next[spotId].length;
        });
        if (added > 0 || removed > 0) setExpenses(next);
      }
      // 3) 購物清單：以 updatedAt 後寫贏合併（勾選/新增/刪除都會同步）
      let shopChanged = 0;
      try {
        const rShop = (await fetch(SHOP_BASE + ".json").then((r) => (r.ok ? r.json() : null))) || {};
        const localMap = new Map(shoppingList.map((i) => [i.id, i]));
        Object.values(rShop).forEach((ri) => {
          if (!ri || !ri.id) return;
          const li = localMap.get(ri.id);
          if (!li) {
            if (!ri.deleted) { localMap.set(ri.id, ri); shopChanged++; }
            return;
          }
          if ((ri.updatedAt || 0) > (li.updatedAt || 0)) {
            if (ri.deleted) localMap.delete(ri.id);
            else localMap.set(ri.id, ri);
            shopChanged++;
          }
        });
        // 本機有、雲端沒有的（含預設清單）→ 補上傳
        shoppingList.forEach((li) => {
          if (!rShop[li.id]) enqueueSync({ type: "shop", itemId: li.id, item: { ...li, updatedAt: li.updatedAt || 1 } });
        });
        if (shopChanged > 0) setShoppingList(Array.from(localMap.values()));
        await flushSyncQueue();
      } catch (e) {}

      const now = new Date();
      const timeStr =
        now.getMonth() + 1 + "/" + now.getDate() + " " +
        String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      localStorage.setItem("sync_last", timeStr);
      setSyncStatus({
        state: pending > 0 ? "warn" : "ok",
        text:
          (added > 0 || removed > 0
            ? (added > 0 ? "⬇ 新增 " + added + " 筆" : "") +
              (removed > 0 ? (added > 0 ? "、" : "") + "🗑 移除 " + removed + " 筆" : "") + "・"
            : "已是最新・") +
          timeStr +
          (shopChanged > 0 ? "・🛒 清單更新 " + shopChanged : "") +
          (pending > 0 ? "・" + pending + " 筆待上傳" : ""),
      });
    } catch (e) {
      setSyncStatus({ state: "err", text: "離線或同步失敗，記錄已排入佇列，連網後自動補傳" });
    }
  };
  useEffect(() => {
    if (!SYNC_BASE) return;
    syncNow();
    const onOnline = () => flushSyncQueue();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // 收據分站：手動選的 > 自動比對（日期＋店名＋時間）> 目前這站
  const spotIndex = useMemo(() => { const m = {}; tripData.forEach((d, di) => d.spots.forEach((sp, i) => { m[sp.id] = { di, i, label: `Day ${di + 1} #${i + 1} ${metroShort(sp.name)}` }; })); return m; }, [tripData]);
  const spotOptions = useMemo(() => tripData.map((d, di) => ({ label: `Day ${di + 1} ${d.date}`, spots: d.spots.map((sp, i) => ({ id: sp.id, label: `#${i + 1} ${metroShort(sp.name)}` })) })), [tripData]);
  const receiptTarget = (p) => {
    if (pendingTargets[p.id]) return { spotId: pendingTargets[p.id], auto: true };
    const m = p.store || p.timestamp ? matchReceiptSpot(tripData, p.store || p.note, p.timestamp, p.hasTime) : null;
    if (m) return { spotId: m.spot.id, auto: true };
    return { spotId: currentEditingSpot ? currentEditingSpot.id : "", auto: false };
  };
  const saveExpense = () => {
    const newRecs = [];
    const timestamp = Date.now();
    // 非日圓 → 以 twdJpyRate 轉為日圓入帳，保留原幣金額顯示
    const toJpyRec = (amt, cur) => {
      if (cur === "TWD") {
        return { amount: Math.round(amt * twdJpyRate), origAmount: amt, currency: "TWD" };
      }
      return { amount: amt, currency: "JPY" };
    };
    if (expenseForm.amount) {
      const conv = toJpyRec(parseInt(expenseForm.amount), expenseForm.currency || "JPY");
      newRecs.push({
        id: timestamp,
        timestamp: timestamp,
        note: expenseForm.note || "手動記帳",
        category: expenseForm.category || "food",
        ...conv,
      });
    }
    pendingReceipts.forEach((p, idx) => {
      if (p.isChecked && !p.isAnalyzing) {
        let recordTime = timestamp + idx + 1;
        if (p.note && p.note.match(/^\d{4}\/\d{2}\/\d{2}/)) {
          const aiDate = new Date(
            p.note.split(" ")[0] + " " + (p.note.split(" ")[1] || "12:00")
          );
          if (!isNaN(aiDate.getTime())) recordTime = aiDate.getTime();
        }
        const conv = toJpyRec(parseInt(p.amount), p.currency || "JPY");
        newRecs.push({
          _spot: receiptTarget(p).spotId,
          id: timestamp + idx + 100,
          timestamp: recordTime,
          note: p.note,
          category: p.category || "other",
          ...(p.itemsFull && p.itemsFull.length ? { itemsFull: p.itemsFull } : {}),
          ...conv,
        });
      }
    });
    if (newRecs.length > 0) {
      // 疑似重複偵測：同景點已有「金額相同＋消費時間差1分鐘內」的記錄（含家人同步的）→ 確認後才入帳
      const allExisting = Object.values(expenses).flat();
      const dups = newRecs.filter((r) =>
        allExisting.some(
          (e) =>
            e.amount === r.amount &&
            Math.abs((e.timestamp || 0) - (r.timestamp || 0)) < 60000
        )
      );
      if (dups.length > 0) {
        const list = dups.map((d) => "・" + d.note + "（¥" + d.amount + "）").join("\n");
        if (
          !window.confirm(
            "⚠️ 疑似重複入帳（同金額＋同時間已存在，可能是同一張收據掃了兩次）：\n\n" +
              list +
              "\n\n仍要入帳嗎？"
          )
        )
          return;
      }
      // 記帳人暱稱（雲端同步時顯示在全家帳目）
      const finalRecs = SYNC_BASE
        ? newRecs.map((r) => ({ ...r, by: getSyncName() }))
        : newRecs;
      // 依收據自動分站（手動記帳＝目前這站）
      const bySpot = {};
      finalRecs.forEach((r) => { const k = r._spot || currentEditingSpot.id; const { _spot, ...rec } = r; (bySpot[k] = bySpot[k] || []).push(rec); });
      setExpenses((p) => { const n = { ...p }; Object.entries(bySpot).forEach(([k, list]) => { n[k] = [...(n[k] || []), ...list]; }); return n; });
      const moved = Object.keys(bySpot).filter((k) => k !== currentEditingSpot.id);
      const unmatched = pendingReceipts.filter((p) => p.isChecked && !p.isAnalyzing && !receiptTarget(p).auto && !pendingTargets[p.id]).length;
      if (window.__metroToast && (moved.length || unmatched)) {
        const names = moved.map((k) => { const o = spotIndex[k]; return o ? o.label : k; });
        window.__metroToast((moved.length ? "🧾 已自動分到：" + names.join("、") : "") + (unmatched ? (moved.length ? "；" : "") + `⚠️ ${unmatched} 張找不到對應站，記在「${metroShort(currentEditingSpot.name)}」` : ""));
      }
      setPendingTargets({});
      // 推送到雲端（離線時留在佇列，連網自動補傳）
      finalRecs.forEach((r) =>
        enqueueSync({ type: "put", spotId: r._spot || currentEditingSpot.id, recId: r.id, rec: r })
      );
      flushSyncQueue().then((remain) => {
        if (remain === 0) {
          const now = new Date();
          const timeStr =
            now.getMonth() + 1 + "/" + now.getDate() + " " +
            String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
          localStorage.setItem("sync_last", timeStr);
          setSyncStatus({ state: "ok", text: "⬆ 已上傳・" + timeStr });
        } else if (remain > 0) {
          setSyncStatus({ state: "warn", text: remain + " 筆待上傳（離線佇列）" });
        }
      });
      setIsModalOpen(false);
    }
  };
  const deleteExpense = (sid, rid) => {
    try { const d = JSON.parse(localStorage.getItem("exp_deleted") || "{}"); d[sid + "|" + rid] = Date.now(); localStorage.setItem("exp_deleted", JSON.stringify(d)); } catch (e) {}
    setExpenses((p) => ({ ...p, [sid]: p[sid].filter((r) => r.id !== rid) }));
    // 同步刪除雲端記錄
    enqueueSync({ type: "del", spotId: sid, recId: rid });
    flushSyncQueue();
  };

  const handleOpenEmailClick = () => {
    setEmailInput(localStorage.getItem("user_email") || "");
    setIsEmailModalOpen(true);
  };
  const handleOpenDailyDetail = (dayData) => {
    setSelectedDailyStats(dayData);
    setIsDailyDetailOpen(true);
  };
  // --- 產生 Gmail 友善的詳細明細 HTML（全 inline style、table 排版）---
  const buildExpenseReportHtml = () => {
    const esc = (s) =>
      String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const yen = (n) => "&yen;" + (n || 0).toLocaleString();
    const tdL = 'style="padding:6px 8px;border-bottom:1px solid #eee;font-size:13px;color:#444;text-align:left"';
    const tdR = 'style="padding:6px 8px;border-bottom:1px solid #eee;font-size:13px;color:#444;text-align:right;font-family:Consolas,monospace;white-space:nowrap"';

    const catTotals = {};
    let grand = 0;
    let daysHtml = "";

    tripData.forEach((day) => {
      const rows = [];
      day.spots.forEach((spot) => {
        (expenses[spot.id] || []).forEach((r) => {
          const k = CATEGORY_META[r.category] ? r.category : "other";
          const noteWithOrig =
            r.note +
            (r.currency === "TWD" && r.origAmount != null
              ? "（NT$" + r.origAmount.toLocaleString() + "）"
              : "");
          const spotLabel = spot.name + (r.by ? "・" + r.by : "");
          rows.push({ cat: k, note: noteWithOrig, spot: spotLabel, ts: r.timestamp, amount: r.amount || 0 });
        });
        const t = getTicket(spot, ticketOverrides);
        if (t && (t.adult > 0 || t.child > 0)) {
          const c = spotTicketCounts[spot.id] || { adult: 2, child: 2 };
          if (isHotel(spot.name)) {
            const cost = t.adult * c.adult;
            if (cost > 0) rows.push({ cat: "lodging", note: "住宿 (" + c.adult + " 房)", spot: spot.name, ts: 0, amount: cost });
          } else {
            const cost = t.adult * c.adult + t.child * c.child;
            if (cost > 0) rows.push({ cat: "ticket", note: "門票 (大" + c.adult + " 小" + c.child + ")", spot: spot.name, ts: 0, amount: cost });
          }
        }
      });
      const dayTotal = rows.reduce((s, r) => s + r.amount, 0);
      grand += dayTotal;
      rows.forEach((r) => (catTotals[r.cat] = (catTotals[r.cat] || 0) + r.amount));
      if (rows.length === 0) return;
      rows.sort((a, b) => (a.ts || 0) - (b.ts || 0));

      let body = "";
      rows.forEach((r, i) => {
        const bg = i % 2 === 0 ? "#ffffff" : "#faf8f6";
        const timeStr = r.ts > 0 ? formatTime(r.ts) : "";
        body +=
          '<tr style="background:' + bg + '">' +
          "<td " + tdL + ">" + catMeta(r.cat).icon + " " + esc(catMeta(r.cat).label) + "</td>" +
          "<td " + tdL + ">" + esc(r.note) + '<br><span style="font-size:11px;color:#999">' + esc(r.spot) + (timeStr ? "・" + esc(timeStr) : "") + "</span></td>" +
          "<td " + tdR + ">" + yen(r.amount) + "</td>" +
          "</tr>";
      });
      daysHtml +=
        '<h3 style="margin:22px 0 6px;font-size:15px;color:#4a4a4a;border-left:4px solid #E4C2C1;padding-left:8px">' +
        esc(day.date + " " + day.title) + "</h3>" +
        '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #eee;border-radius:6px">' +
        '<tr style="background:#f3efec">' +
        '<th style="padding:6px 8px;font-size:12px;color:#888;text-align:left;width:70px">類別</th>' +
        '<th style="padding:6px 8px;font-size:12px;color:#888;text-align:left">項目 / 地點</th>' +
        '<th style="padding:6px 8px;font-size:12px;color:#888;text-align:right;width:90px">金額</th>' +
        "</tr>" + body +
        '<tr style="background:#f9f4f3"><td colspan="2" style="padding:7px 8px;font-size:13px;font-weight:bold;color:#4a4a4a">小計</td>' +
        '<td style="padding:7px 8px;font-size:14px;font-weight:bold;color:#c76b68;text-align:right;font-family:Consolas,monospace">' + yen(dayTotal) + "</td></tr>" +
        "</table>";
    });

    // 類別統計
    let catRows = "";
    Object.entries(catTotals)
      .sort((a, b) => b[1] - a[1])
      .forEach(([k, v]) => {
        catRows +=
          "<tr><td " + tdL + ">" + catMeta(k).icon + " " + esc(catMeta(k).label) + "</td>" +
          "<td " + tdR + ">" + yen(v) + "</td>" +
          "<td " + tdR + ">" + (grand > 0 ? Math.round((v / grand) * 100) : 0) + "%</td></tr>";
      });

    const converted = (grand * exchangeRate).toLocaleString(undefined, { maximumFractionDigits: 0 });
    const now = new Date();
    const genTime = now.getFullYear() + "/" + (now.getMonth() + 1) + "/" + now.getDate() + " " +
      String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");

    return (
      '<div style="font-family:\'Microsoft JhengHei\',\'PingFang TC\',Arial,sans-serif;max-width:640px;margin:0 auto;padding:8px;color:#4a4a4a">' +
      '<h2 style="margin:0 0 4px;font-size:20px;color:#4a4a4a">🗾 ' + esc(window.APP_TITLE || "旅遊") + " 花費明細</h2>" +
      '<p style="margin:0 0 16px;font-size:12px;color:#999">製表時間 ' + genTime + "・幣別 JPY（日圓）</p>" +
      '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#faf7f5;border:1px solid #eee;border-radius:6px">' +
      '<tr><td style="padding:12px 14px"><div style="font-size:12px;color:#999">總花費</div>' +
      '<div style="font-size:26px;font-weight:bold;color:#c76b68;font-family:Consolas,monospace">' + yen(grand) + "</div>" +
      '<div style="font-size:12px;color:#999">約合 ' + esc(selectedCurrency.code) + " " + esc(selectedCurrency.symbol) + converted + "</div></td></tr></table>" +
      '<h3 style="margin:18px 0 6px;font-size:15px;color:#4a4a4a;border-left:4px solid #A9BFA8;padding-left:8px">類別統計</h3>' +
      '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #eee">' +
      '<tr style="background:#f0f3ef"><th style="padding:6px 8px;font-size:12px;color:#888;text-align:left">類別</th>' +
      '<th style="padding:6px 8px;font-size:12px;color:#888;text-align:right;width:100px">金額</th>' +
      '<th style="padding:6px 8px;font-size:12px;color:#888;text-align:right;width:60px">佔比</th></tr>' +
      catRows + "</table>" +
      daysHtml +
      '<p style="margin:20px 0 0;font-size:11px;color:#bbb">由 ' + esc(window.APP_TITLE || "") + " App 自動產生・門票/住宿為預估或 AI 查價，實際以收據為準</p>" +
      "</div>"
    );
  };

  const handleSendEmail = async () => {
    if (!emailInput) {
      alert("請輸入信箱");
      return;
    }
    setIsSendingEmail(true);
    localStorage.setItem("user_email", emailInput);
    try {
      const htmlMessage = buildExpenseReportHtml();
      await window.emailjs.send("service_5yh7x6g", "template_dlbyml8", {
        email: emailInput,
        to_email: emailInput,
        subject: (window.APP_TITLE || "旅遊") + " 花費明細 " + new Date().toLocaleDateString("zh-TW"),
        message: htmlMessage,
      });
      alert("發送成功！");
      setIsEmailModalOpen(false);
    } catch (e) {
      alert("發送失敗: " + e.message);
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    setIsAnalyzingReceipt(true);
    setQuotaStatus({ type: "normal", text: "分析中..." });
    const newItems = files.map((f) => ({
      id: Math.random().toString(36),
      file: f,
      isAnalyzing: true,
      isChecked: true,
      amount: 0,
      note: "辨識中...",
    }));
    setPendingReceipts((p) => [...p, ...newItems]);

    const processFile = (item) => {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const res = await generateGeminiContent(
              `這是一張日本消費收據（レシート）的照片。請仔細擷取以下欄位：
1. amount：實付總額（優先找「合計」「お買上げ計」「クレジット支払」的稅込金額，純數字）
2. store：店家名稱（收據抬頭，保留日文即可）
3. date：交易日期時間，轉為西曆 "YYYY/MM/DD HH:mm"。注意令和年號換算：令和N年 = 2018+N 年（例：令和8年=2026）。找不到回傳 null
4. category：消費分類，從以下擇一：food(餐飲/超商食品)、shopping(購物/藥妝/玩具/雜貨)、transport(加油/過路費/交通票)、parking(停車費)、other(其他)
5. items：主要品項摘要，最多列 3 項、共 15 字內（例如「牛丼×2、味噌湯」），超過加「等」；看不清楚回傳 null
6. currency：幣別判斷。日本收據（円、税込、日文格式）回傳 "JPY"；台灣收據（NT$、新台幣、統一發票、台灣門市如超商/LOUISA/路易莎）回傳 "TWD"；其他國家回傳 ISO 代碼
7. itemsFull：完整逐項明細陣列 [{"name":"品名","price":淨價數字,"cat":"該品項分類（food/shopping/transport/parking/other）"}, ...]，規則：
   - 「免税5%引き」「値引」「割引」等折扣行不是獨立品項，要併入前一項算成折後淨價
   - ¥0 的行（如付款方式、VISA免税優待、袋代0円）與「小計」「合計」「お預り」「お釣り」行都排除
   - 品名保留收據原文即可；同品項×N 就寫「品名×N」價格寫合計
   - 自我驗算：所有 price 加總應等於 amount，不一致時仍以「合計」為 amount
   - 收據品項超過 30 項或看不清楚時回傳 null
只回傳純 JSON：{amount, store, date, category, items, currency, itemsFull}`,
              reader.result
            );
            const jsonMatch = res.match(/\{[\s\S]*\}/);
            const json = JSON.parse(jsonMatch ? jsonMatch[0] : res);
            setPendingReceipts((prev) =>
              prev.map((p) => {
                if (p.id !== item.id) return p;
                const cur = json.currency || "JPY";
                const displayNote =
                  (json.date ? json.date + " " : "") +
                  (json.store || "未命名收據") +
                  (json.items ? "・" + json.items : "") +
                  (cur !== "JPY" ? "（" + cur + " " + json.amount + "）" : "");
                return {
                  ...p,
                  isAnalyzing: false,
                  amount: json.amount,
                  currency: cur,
                  note: displayNote,
                  itemsFull: Array.isArray(json.itemsFull) ? json.itemsFull : null,
                  store: json.store || "",
                  hasTime: !!(json.date && /\d{1,2}:\d{2}/.test(json.date)),
                  category: json.category || "other",
                  timestamp: json.date
                    ? new Date(json.date).getTime()
                    : Date.now(),
                };
              })
            );
          } catch (e) {
            setPendingReceipts((prev) =>
              prev.map((p) =>
                p.id === item.id
                  ? { ...p, isAnalyzing: false, note: "辨識失敗" }
                  : p
              )
            );
          } finally {
            resolve();
          }
        };
        reader.readAsDataURL(item.file);
      });
    };
    await Promise.all(newItems.map(processFile));
    setIsAnalyzingReceipt(false);
    setQuotaStatus({ type: "normal", text: "完成" });
  };

  // --- Handle Auto Estimate ALL Costs (Tickets + Hotels) ---


  const handleOpenMap = () => {
    let points = [];
    if (selectedDay === "all") {
      tripData.forEach((day) => {
        day.spots.forEach((spot) => {
          if (spot.lat && spot.lon && spot.lat > 30) {
            points.push(`${spot.lat},${spot.lon}`);
          }
        });
      });
    } else {
      const currentDay = tripData.find((d) => d.dayId === selectedDay);
      if (currentDay) {
        points = currentDay.spots.filter((s) => s.lat && s.lon && s.lat > 30).map((s) => `${s.lat},${s.lon}`);
      }
    }

    // Google 地圖網址最多 9 個中繼站：全程只帶 5 間飯店當中繼；單日超過 9 站就等距抽樣
    let mids = points.slice(1, -1);
    if (selectedDay === "all") {
      // 先放 5 間飯店當錨點，剩下的名額給「繞路最遠」的景點（例如 Day2 的六甲山／和田山），
      // 反覆挑選直到 9 個，這樣全程預覽才會沿著實際路線走，而不是飯店間的直線捷徑。
      const allSpots = [];
      tripData.forEach((day) => day.spots.forEach((s) => { if (s.lat && s.lon && s.lat > 30) allSpots.push({ lat: +s.lat, lon: +s.lon, hotel: isHotel(s.name) || !!s.mapAnchor }); }));
      const anchors = [allSpots[0]];
      allSpots.forEach((s) => { const prev = anchors[anchors.length - 1]; if (s.hotel && haversineKm(prev.lat, prev.lon, s.lat, s.lon) > 1) anchors.push(s); });
      anchors.push(allSpots[allSpots.length - 1]);
      const idxOf = (pt) => allSpots.indexOf(pt);
      while (anchors.length - 2 < 9) {
        let best = null;
        for (let k = 0; k + 1 < anchors.length; k++) {
          const a = anchors[k], b = anchors[k + 1];
          const base = haversineKm(a.lat, a.lon, b.lat, b.lon);
          for (let i = idxOf(a) + 1; i < idxOf(b); i++) {
            const s = allSpots[i];
            const detour = haversineKm(a.lat, a.lon, s.lat, s.lon) + haversineKm(s.lat, s.lon, b.lat, b.lon) - base;
            if (!best || detour > best.detour) best = { detour, spot: s, at: k + 1 };
          }
        }
        if (!best || best.detour < 3) break;
        anchors.splice(best.at, 0, best.spot);
      }
      mids = anchors.slice(1, -1).map((s) => `${s.lat},${s.lon}`);
    } else if (mids.length > 9) {
      const step = mids.length / 9;
      mids = Array.from({ length: 9 }, (_, i) => mids[Math.floor(i * step)]);
    }
    if (points.length > 0) {
      const url = `https://www.google.com/maps/dir/?api=1&origin=${
        points[0]
      }&destination=${points[points.length - 1]}&waypoints=${mids.join("|")}&travelmode=driving`;
      window.open(url, "_blank");
    } else {
      alert("目前行程無有效的座標點");
    }
  };

  const [showMore, setShowMore] = useState(false);
  const [metroSimRequest, setMetroSimRequest] = useState(0);
  const [intelAllRequest, setIntelAllRequest] = useState(0);
  const [radarRequest, setRadarRequest] = useState(0);
  // 更多 › AI 查核今天所有站：在 App 層跑（切分頁也不會中斷），結果用底部面板逐站顯示
  const [intelJob, setIntelJob] = useState(null);
  const intelCancelRef = useRef(false);
  useEffect(() => {
    if (!intelAllRequest) return;
    if (!localStorage.getItem("gemini_api_key")) { setIsKeyModalOpen(true); return; }
    let sim = null; try { sim = JSON.parse(localStorage.getItem("metro_sim") || "null"); } catch (e) {}
    const stNow = computeMetroState(tripData, new Date(), null, shoppingList);
    const reqDay = typeof intelAllRequest === "object" && intelAllRequest.dayIdx != null ? intelAllRequest.dayIdx : null;
    const di = reqDay != null ? reqDay : sim ? sim.dayIdx : stNow.phase === "trip" ? stNow.dayIdx : 0;
    const day = tripData[di];
    if (!day) return;
    intelCancelRef.current = false;
    const items = day.spots.map((sp) => ({ id: sp.id, name: metroShort(sp.name), state: "wait" }));
    setIntelJob({ dayIdx: di, dayTitle: day.title, date: day.date, items, done: false, min: false, startedAt: Date.now() });
    const patch = (i, o) => setIntelJob((j) => j ? { ...j, items: j.items.map((x, k) => (k === i ? { ...x, ...o } : x)) } : j);
    (async () => {
      const all = loadIntel();
      let stopReason = "";
      for (let i = 0; i < day.spots.length; i++) {
        if (intelCancelRef.current) { stopReason = "cancel"; break; }
        const sp = day.spots[i];
        patch(i, { state: "run" });
        const t0 = Date.now();
        try {
          const dep = minutesToTimeStr(timeToMinutes(sp.time) + parseStayDuration(sp.stay));
          // 關掉思考模式：實測 3–4 秒即回，開著要 20–25 秒；逾時 40 秒就跳下一站
          const text = await generateGeminiContent(buildIntelPrompt(sp, day, sp.time, dep, (transportModes[sp.id] || "car"), day.spots[i + 1]), null, true, { maxTokens: 4096, timeoutMs: 40000, systemInstruction: INTEL_SYSTEM });
          const o = parseIntel(text); o.at = Date.now(); all[sp.id] = o; saveIntel(all);
          setTicketOverrides((prev) => { let nextO = prev; applyIntelTicket(sp, o, prev, (fn) => { nextO = fn(prev); }); return nextO; });
          patch(i, { state: o.status_level === "closed" ? "closed" : o.status_level === "warn" ? "warn" : "ok", status: o.status || o.must_know || o.raw || "已查到", ms: Date.now() - t0 });
        } catch (e) {
          const m = e.message || "";
          patch(i, { state: "err", status: /TIMEOUT/.test(m) ? "逾時，已跳過" : /QUOTA/.test(m) ? "配額用完" : /BAD_API_KEY/.test(m) ? "金鑰無效" : "查詢失敗，已跳過", ms: Date.now() - t0 });
          if (/QUOTA|BAD_API_KEY|NO_API_KEY/.test(m)) { stopReason = /QUOTA/.test(m) ? "quota" : "key"; break; }
        }
        if (i < day.spots.length - 1) await new Promise((r) => setTimeout(r, 1200));
      }
      setIntelJob((j) => j ? { ...j, done: true, stopReason, min: false } : j);
    })();
  }, [intelAllRequest]);
  const openIntelStation = (i) => {
    const j = intelJob; if (!j) return;
    setIntelJob(null); setActiveTab("metro");
    metroGo({ level: "station", day: j.dayIdx, spot: i });
  };
  const launchGeminiPriceCheck = () => launchGemini(window.GEMINI_PRICE_PROMPT || GEMINI_PRICE_PROMPT_DEFAULT);
  const shoppingBody = (
    <>
            {/* 清單項目 */}
            <div className="space-y-2 mb-4">
              {shoppingList.map(item => (
                <div key={item.id} className={`flex items-center gap-3 p-3 rounded-xl border-2 transition ${item.bought ? "bg-gray-50 border-gray-100 opacity-50" : "bg-white border-gray-200"}`}>
                  <button onClick={() => toggleBought(item.id)} className="text-xl flex-shrink-0">
                    {item.bought ? "✅" : "⬜"}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`font-bold text-sm ${item.bought ? "line-through text-gray-400" : "text-gray-900"}`}>
                      {item.icon} {item.name}
                    </div>
                    {item.note && <div className="text-xs text-gray-400 truncate">{item.note}</div>}
                    <div className="text-xs text-blue-400 mt-0.5">{item.keywords?.join(" / ")}</div>
                  </div>
                  <button onClick={() => removeShoppingItem(item.id)} className="text-gray-300 hover:text-red-400 p-1 flex-shrink-0">
                    <Icons.X size={16} />
                  </button>
                </div>
              ))}
            </div>

            {/* 新增項目 */}
            <details className="mb-4">
              <summary className="text-sm font-bold text-indigo-600 cursor-pointer">+ 新增購物項目</summary>
              <div className="mt-2 space-y-2 bg-gray-50 p-3 rounded-xl">
                <input id="shop-name" placeholder="商品名稱" className="w-full p-2 rounded-lg border text-sm" />
                <input id="shop-keywords" placeholder="關鍵字（逗號分隔，如：BOOKOFF,Hard Off）" className="w-full p-2 rounded-lg border text-sm" />
                <input id="shop-note" placeholder="備註（選填）" className="w-full p-2 rounded-lg border text-sm" />
                <button onClick={() => {
                  const n = document.getElementById("shop-name").value;
                  const k = document.getElementById("shop-keywords").value;
                  const note = document.getElementById("shop-note").value;
                  if (n && k) {
                    addShoppingItem(n, "custom", k, "🛒", note);
                    document.getElementById("shop-name").value = "";
                    document.getElementById("shop-keywords").value = "";
                    document.getElementById("shop-note").value = "";
                  }
                }} className="w-full py-2 bg-indigo-600 text-white rounded-lg font-bold text-sm">新增</button>
              </div>
            </details>

            {/* AI 附近掃描 */}
            <button
              onClick={() => triggerGPSRadar()}
              disabled={scanningNearby}
              className="w-full py-4 bg-amber-500 text-white rounded-xl font-black text-lg shadow-lg active:scale-95 transition-transform disabled:opacity-50 mb-3"
            >
              {scanningNearby ? "🔍 AI 掃描中..." : "📡 AI 購物雷達（GPS 即時定位）"}
            </button>

            {/* AI 結果 */}
            {nearbyResults && (
              <div className="space-y-3">
                <div className="font-bold text-blue-700 text-sm">🤖 AI 搜尋結果</div>
                {nearbyResults.stores?.map((store, i) => {
                  const dLabel = store.dist == null ? "距離不明" : store.dist >= 1000 ? "約 " + (store.dist / 1000).toFixed(1) + " km" : "約 " + store.dist + " m";
                  const badgeCls = store.dist == null ? "bg-gray-100 text-gray-500" : store.dist <= 1000 ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-700";
                  return (
                  <div key={i} className="bg-white border-2 border-gray-200 rounded-xl p-3">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-bold text-sm text-gray-900">{store.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${badgeCls}`}>🚶 {dLabel}</span>
                    </div>
                    {store.addr && store.addr !== "?" && (
                      <div className="text-[10px] text-gray-400 mb-2">{store.addr}</div>
                    )}
                    <div className="flex flex-wrap gap-1 mb-2">
                      {store.items?.map((item, j) => (
                        <span key={j} className="bg-amber-50 text-amber-800 px-2 py-0.5 rounded-full text-xs font-bold border border-amber-200">{item}</span>
                      ))}
                    </div>
                    <a href={store.navUrl} target="_blank" rel="noreferrer"
                      className="block w-full py-3 bg-gray-900 text-white text-center rounded-xl font-bold text-sm">
                      🚶 步行導航（{dLabel}）
                    </a>
                  </div>
                  );
                })}
                {nearbyResults.notes?.map((note, i) => (
                  <div key={i} className="text-xs text-gray-500 px-1">{note}</div>
                ))}
                {nearbyResults.raw && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-gray-700 whitespace-pre-wrap">
                    {nearbyResults.raw}
                    {nearbyResults.fallbackUrl && (
                      <a href={nearbyResults.fallbackUrl} target="_blank" rel="noreferrer"
                        className="block mt-3 py-3 bg-gray-900 text-white text-center rounded-xl font-bold text-sm">
                        🔍 改用 Google 地圖搜附近
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
    </>
  );
  return (
    <div className={"min-h-screen bg-[#F9F7F5] " + (activeTab === "metro" ? (metroView.level === "station" ? "" : "pb-24 !bg-[#F7F4EE]") : "pb-24")}>
      {activeTab !== "metro" && (
        <nav className="sticky top-0 z-50 border-b" style={{ background: "#F7F4EE", borderColor: "#E6E0D5", paddingTop: "env(safe-area-inset-top)" }}>
          <div className="flex items-center gap-2 px-4" style={{ minHeight: 56 }}>
            <button onClick={() => setActiveTab("metro")} aria-label="回路線圖" className="w-11 h-11 rounded-full flex items-center justify-center" style={{ color: "#1F1D1A" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
            </button>
            <div className="flex-1 font-black text-[17px]" style={{ color: "#1F1D1A" }}>{{ info: "資訊", list: "清單", stats: "統計", guard: "防雷", compare: "比價", }[activeTab] || window.APP_TITLE}</div>
            <CurrencySwitcher
              selectedCurrency={selectedCurrency}
              exchangeRate={exchangeRate}
              isRateLoading={isRateLoading}
              setSelectedCurrency={setSelectedCurrency}
            />
            <button onClick={() => setShowMore(true)} aria-label="更多" className="w-11 h-11 rounded-full flex items-center justify-center border-2 bg-white" style={{ borderColor: "#E6E0D5", color: "#5E584E" }}>
              <Icons.Settings size={20} />
            </button>
          </div>
        </nav>
      )}
      {activeTab === "metro" && (
        <MetroTab
          tripData={tripData}
          view={metroView}
          go={metroGo}
          back={metroBack}
          shoppingList={shoppingList}
          toggleBought={toggleBought}
          handleDepartureToggle={handleDepartureToggle}
          simDeps={simDeps}
          setSimDeps={setSimDeps}
          openExpenseModal={openExpenseModal}
          openChainFinder={openChainFinder}
          scanSpotNearby={scanSpotNearby}
          openSettings={() => setShowMore(true)}
          openKeyModal={setIsKeyModalOpen}
          twdJpyRate={twdJpyRate}
          setTwdJpyRate={setTwdJpyRate}
          radarRequest={radarRequest}
          runIntelAll={(dayIdx) => setIntelAllRequest({ t: Date.now(), dayIdx })}
          addCustomSpot={addCustomSpot}
          removeCustomSpot={removeCustomSpot}
          organize={{ composeDay, moveSpotTo, moveAfterHotel, setWalkFrom, toggleSkip, insertSpotAt, skipMap, setDayOrder, planSync: planSyncApi, openExpenseTable: () => setExpTableOpen(true) }}
          addShoppingItem={addShoppingItem}
          intelAllRequest={intelAllRequest}
          simRequest={metroSimRequest}
          launchGemini={() => setActiveTab("compare")}
          openDetail={null}
          edit={{
            stays, handleStayChangeNew, STAY_OPTIONS: window.STAY_OPTIONS,
            dayStartTimes, handleDayStartTimeChange,
            transportModes, handleTransportToggle,
            ticketOverrides, setTicketOverrides, getTicketCounts, updateSpotTicketCount,
            expenses,
          }}
          winterRoutes={window.WINTER_ROUTES}
        />
      )}
      <main className={activeTab === "metro" ? "hidden" : "max-w-5xl mx-auto p-4 md:p-8"}>
        {activeTab === "info" && <InfoTab />}
        {activeTab === "stats" && (
          <StatsTab
            dailyStats={dailyStats}
            stats={stats}
            selectedCurrency={selectedCurrency}
            exchangeRate={exchangeRate}
            handleOpenDailyDetail={(d) => {
              setSelectedDailyStats(d);
              setIsDailyDetailOpen(true);
            }}
            handleOpenEmailClick={() => setIsEmailModalOpen(true)}
            syncStatus={syncStatus}
            onSyncNow={syncNow}
            syncEnabled={!!SYNC_BASE}
          />
        )}
        {activeTab === "guard" && (
          <GuardTab
            tripData={tripData}
            flightInfo={window.FLIGHT_INFO}
            hotelInfo={window.HOTEL_INFO}
            openKeyModal={setIsKeyModalOpen}
            aiLoading={aiLoading}
            setAiLoading={setAiLoading}
          />
        )}
        {activeTab === "compare" && (
          <CompareTab
            aiLoading={aiLoading}
            setAiLoading={setAiLoading}
            openKeyModal={setIsKeyModalOpen}
            twdJpyRate={twdJpyRate}
          />
        )}
        {activeTab === "list" && (
          <div className="space-y-6 pb-20">
            <button onClick={launchGeminiPriceCheck} className="w-full flex items-center gap-3 p-4 rounded-2xl bg-[#1C1B19] text-white text-left shadow-lg active:scale-[.98] transition-transform">
              <span className="text-3xl">📸</span>
              <span className="flex-1"><span className="block font-black text-base">拍照比價・抓地雷（手機 Gemini）</span><span className="block text-xs text-white/70">按一下 → 開啟 Gemini → 貼上指令 → 拍標價。算台幣、比台灣行情、提醒缺件盜版</span></span>
            </button>
            <div className="glass-panel p-5 rounded-3xl bg-white border-gray-100 shadow-lg">
              <h2 className="text-xl font-black text-gray-900 mb-3">🛒 購物清單</h2>
              {shoppingBody}
            </div>
          </div>
        )}
      </main>
      {/* 連鎖店搜尋面板 */}
      {showChainPanel && chainMidpoint && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center" onClick={() => setShowChainPanel(false)}>
          <div className="bg-white w-full max-w-lg rounded-t-3xl p-6 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-1">
              <h2 className="text-lg font-black text-gray-900">🍚 沿途連鎖店</h2>
              <button onClick={() => setShowChainPanel(false)} className="p-2 text-gray-400"><Icons.X size={24} /></button>
            </div>
            <div className="text-xs text-gray-400 mb-1">{chainMidpoint.fromName} → {chainMidpoint.toName}</div>
            <div className="bg-gray-50 rounded-lg px-3 py-2 mb-3 text-center text-sm">
              📏 直達 <span className="font-black text-gray-900">{chainMidpoint.d1km} km</span>
              {chainMidpoint.d1min != null && (
                <span className="text-gray-500"> ・🚗 約 {chainMidpoint.d1min} 分</span>
              )}
              {chainMidpoint.passMinutes != null && (
                <span className="text-gray-400 text-xs"> ・預計 {minutesToTimeStr(chainMidpoint.passMinutes)} 出發</span>
              )}
            </div>

            <div className="text-[11px] text-gray-500 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3 leading-relaxed">
              點品牌後會<b>自動複製關鍵字</b>並開啟 Google Maps 導航（目前位置 → {chainMidpoint.toName}）。
              在 Maps 按「<b>⋮ 新增停靠站</b>」→ 長按<b>貼上</b>關鍵字，即可沿路線即時搜尋、自選分店。
            </div>
            {copiedChain && (
              <div className="text-xs font-bold text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-3">
                ✅ 已複製「{copiedChain}」，到 Maps 新增停靠站貼上即可
              </div>
            )}
            <div className="space-y-2">
              {[
                { cat: "丼飯", label: "🍚 丼飯連鎖", box: "bg-orange-50 border-orange-200 text-orange-800", head: "text-orange-600" },
                { cat: "超市", label: "🛒 超市", box: "bg-green-50 border-green-200 text-green-800", head: "text-green-600" },
                { cat: "挖寶", label: "🎁 挖寶（二手）", box: "bg-purple-50 border-purple-200 text-purple-800", head: "text-purple-600" },
                { cat: "文具", label: "✏️ 文具／生活雜貨", box: "bg-blue-50 border-blue-200 text-blue-800", head: "text-blue-600" },
                { cat: "家電", label: "🔌 家電量販", box: "bg-purple-50 border-purple-200 text-purple-800", head: "text-purple-600" },
              ].map((g) => {
                const items = chains.filter((c) => c.cat === g.cat);
                if (items.length === 0) return null;
                return (
                  <div key={g.cat}>
                    <div className={`text-xs font-bold mb-2 ${g.head}`}>{g.label}</div>
                    <div className="grid grid-cols-2 gap-2 mb-4">
                      {items.map((c, i) => (
                        <button key={i} onClick={() => launchChain(c, chainMidpoint)}
                          className={`flex items-center gap-2 p-3 rounded-xl border-2 text-sm font-bold text-left active:scale-95 transition ${g.box}`}>
                          <span className="text-lg">{c.icon}</span><span className="flex-1 min-w-0 truncate">{c.name}</span><span className="text-xs">🚗</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 購物清單浮動按鈕 */}
      {false && <button
        onClick={() => { if (!showShoppingPanel && SHOP_BASE) syncNow(); setShowShoppingPanel(!showShoppingPanel); }}
        className="fixed bottom-20 right-4 z-50 w-14 h-14 bg-amber-500 text-white rounded-full shadow-lg flex items-center justify-center text-2xl active:scale-90 transition-transform"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        🛒
        {shoppingList.filter(i => !i.bought).length > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
            {shoppingList.filter(i => !i.bought).length}
          </span>
        )}
      </button>}

      {/* 購物清單面板 */}
      {showShoppingPanel && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center" onClick={() => { setShowShoppingPanel(false); setNearbyResults(null); }}>
          <div className="bg-white w-full max-w-lg rounded-t-3xl p-6 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-black text-gray-900">🛒 購物清單</h2>
              <button onClick={() => { setShowShoppingPanel(false); setNearbyResults(null); }} className="p-2 text-gray-400"><Icons.X size={24} /></button>
            </div>

            {shoppingBody}
          </div>
        </div>
      )}

      {intelJob && <IntelJobSheet job={intelJob} onMin={(m) => setIntelJob((j) => j && { ...j, min: m })} onCancel={() => { intelCancelRef.current = true; }} onClose={() => setIntelJob(null)} onOpen={openIntelStation} />}
      {!(activeTab === "metro" && metroView.level === "station") && <div className="fixed bottom-0 w-full bg-white/95 backdrop-blur-md border-t-2 border-gray-200 z-40 flex justify-around pt-2 text-xs font-bold text-gray-500" style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom))" }}>
        <button
          onClick={() => setActiveTab("metro")}
          className={`flex flex-col items-center gap-1 p-2 min-w-[64px] ${
            activeTab === "metro" ? "text-[#13804A]" : "hover:text-gray-900"
          }`}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="4" r="1.6" fill="currentColor" /><circle cx="4" cy="12" r="1.6" fill="currentColor" /><circle cx="20" cy="14" r="2.4" fill="#E2342F" stroke="none" /></svg> 路線圖
        </button>
        <button
          onClick={() => setActiveTab("info")}
          className={`flex flex-col items-center gap-1 p-2 min-w-[64px] ${
            activeTab === "info" ? "text-[#13804A]" : "hover:text-gray-900"
          }`}
        >
          <Icons.LayoutGrid size={26} /> 資訊
        </button>
        <button
          onClick={() => { if (SHOP_BASE) syncNow(); setActiveTab("list"); }}
          className={`relative flex flex-col items-center gap-1 p-2 min-w-[64px] ${
            activeTab === "list" ? "text-[#13804A]" : "hover:text-gray-900"
          }`}
        >
          <span className="text-[22px] leading-[26px]">🛍️</span> 清單
          {shoppingList.filter(i => !i.bought).length > 0 && (
            <span className="absolute top-1 right-2 bg-[#E2342F] text-white text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center font-black">
              {shoppingList.filter(i => !i.bought).length}
            </span>
          )}
        </button>
        <button
          onClick={() => setShowMore(true)}
          className={`flex flex-col items-center gap-1 p-2 min-w-[64px] ${
            ["stats", "guard", "compare"].includes(activeTab) ? "text-[#13804A]" : "hover:text-gray-900"
          }`}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2.4" /><circle cx="12" cy="12" r="2.4" /><circle cx="19" cy="12" r="2.4" /></svg> 更多
        </button>
      </div>}
      {showMore && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-end" onClick={() => setShowMore(false)}>
          <div className="bg-white w-full rounded-t-3xl p-4" style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }} onClick={e => e.stopPropagation()}>
            <div className="w-10 h-1 rounded bg-gray-300 mx-auto mb-3" />
            <div className="text-xs text-gray-400 px-2 mb-2">不常用的功能都收在這裡（AI 查核、票價、活動雷達已併進站點頁與當日頁）</div>
            {[
              ["stats", "📊", "統計", "總花費・每日明細・寄帳單"],
              ["guard", "❄️", "全線雪況與應變", "氣象廳降雪雷達・大雪封路替代道路・航班／飯店聯絡"],
              ["compare", "💱", "現場比價", "拍價格標算退稅台幣・查 momo／蝦皮行情・待買清單"],
            ].map(([t, ic, name, desc]) => (
              <button key={t} onClick={() => { setShowMore(false); setActiveTab(t); }} className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-gray-50 text-left min-h-[56px]">
                <span className="text-2xl w-9 text-center">{ic}</span>
                <span className="flex-1"><span className="block font-black text-gray-800">{name}</span><span className="block text-xs text-gray-400">{desc}</span></span>
              </button>
            ))}
            <button onClick={() => { setShowMore(false); handleOpenMap(); }} className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-gray-50 text-left min-h-[56px]">
              <span className="text-2xl w-9 text-center">🗺️</span>
              <span className="flex-1"><span className="block font-black text-gray-800">全程地圖預覽</span><span className="block text-xs text-gray-400">在地圖上看所有站點</span></span>
            </button>
            <button onClick={() => { setShowMore(false); setMetroSimRequest(Date.now()); setActiveTab("metro"); }} className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-gray-50 text-left min-h-[56px]">
              <span className="text-2xl w-9 text-center">🎮</span>
              <span className="flex-1"><span className="block font-black text-gray-800">試玩旅途中畫面</span><span className="block text-xs text-gray-400">出發前預覽「我在這」的樣子</span></span>
            </button>
            <div className="text-xs text-gray-400 px-2 pt-2">金鑰、匯率、旅伴、備份 → 路線圖右上角 ⚙️</div>
          </div>
        </div>
      )}
      {isKeyModalOpen && <BackCloser onClose={() => setIsKeyModalOpen(false)} />}
      {isModalOpen && <BackCloser onClose={() => setIsModalOpen(false)} />}
      {isEmailModalOpen && <BackCloser onClose={() => setIsEmailModalOpen(false)} />}
      {isDailyDetailOpen && <BackCloser onClose={() => setIsDailyDetailOpen(false)} />}
      {intelJob && !intelJob.min && <BackCloser onClose={() => setIntelJob((j) => j && { ...j, min: true })} />}
      {showMore && <BackCloser onClose={() => setShowMore(false)} />}
      {showChainPanel && <BackCloser onClose={() => setShowChainPanel(false)} />}
      <ApiKeyModal
        isOpen={isKeyModalOpen}
        onClose={() => setIsKeyModalOpen(false)}
      />
      <ExpenseModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        currentEditingSpot={currentEditingSpot}
        expenseForm={expenseForm}
        twdJpyRate={twdJpyRate}
        setExpenseForm={setExpenseForm}
        handleImageUpload={handleImageUpload}
        pendingReceipts={pendingReceipts}
        receiptTarget={receiptTarget}
        spotOptions={spotOptions}
        setPendingTarget={(id, sid) => setPendingTargets((p) => ({ ...p, [id]: sid }))}
        openExpenseTable={() => setExpTableOpen(true)}
        saveExpense={saveExpense}
        expenses={expenses}
        deleteExpense={deleteExpense}
        quotaStatus={quotaStatus}
        togglePendingReceipt={(id) =>
          setPendingReceipts((p) =>
            p.map((x) => (x.id === id ? { ...x, isChecked: !x.isChecked } : x))
          )
        }
        removePendingReceipt={(id) =>
          setPendingReceipts((p) => p.filter((x) => x.id !== id))
        }
        isAnalyzingReceipt={isAnalyzingReceipt}
      />
      {expTableOpen && <ExpenseTable tripData={tripData} expenses={expenses} close={() => setExpTableOpen(false)} />}
      <EmailModal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        emailInput={emailInput}
        setEmailInput={setEmailInput}
        handleSendEmail={handleSendEmail}
        isSendingEmail={isSendingEmail}
      />
      <DailyDetailModal
        isOpen={isDailyDetailOpen}
        onClose={() => setIsDailyDetailOpen(false)}
        dayData={selectedDailyStats}
        allExpenses={expenses}
        spotTicketCounts={spotTicketCounts}
        selectedCurrency={selectedCurrency}
        exchangeRate={exchangeRate}
        tripData={dailyStats}
        ticketOverrides={ticketOverrides}
        getTicketCounts={getTicketCounts}
      />
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
