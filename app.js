const API_URL =
  "https://script.google.com/macros/s/AKfycbyDe3kQkmB09CycmLK0jAkAVCMpMZOl40pgXD_cqsW3W1cNfxteSlinF1jzUvOBp0IU8w/exec";

const STORAGE_KEY = "pf_pwa_cache_v1";

const DEFAULT_CATEGORIES = [
  { cat_id: "CAT-01", level1: "อาหาร", level2: "ข้าวราดแกง/ตามสั่ง", type: "expense", monthly_budget: 5000, keywords_csv: "ค่าข้าว,ข้าว,กะเพรา,ก๋วยเตี๋ยว,อาหาร", is_active: true },
  { cat_id: "CAT-02", level1: "เครื่องดื่ม", level2: "กาแฟ/เครื่องดื่ม", type: "expense", monthly_budget: 1000, keywords_csv: "กาแฟ,ชา,นม,คาเฟ่", is_active: true },
  { cat_id: "CAT-03", level1: "การเดินทาง", level2: "น้ำมัน/เติมรถ/ทางด่วน", type: "expense", monthly_budget: 1500, keywords_csv: "น้ำมันรถ,เข้าศูนย์,ทางด่วน", is_active: true },
  { cat_id: "CAT-04", level1: "ค่าหอ/สาธารณูปโภค", level2: "ค่าหอ/สาธารณูปโภค", type: "expense", monthly_budget: 5500, keywords_csv: "ค่าหอ,ค่าโทร,ของใช้", is_active: true },
  { cat_id: "CAT-05", level1: "รายได้", level2: "เงินเดือน", type: "income", monthly_budget: 0, keywords_csv: "เงินเดือน,โบนัส,รายได้", is_active: true },
  { cat_id: "CAT-06", level1: "การเงิน", level2: "ชำระบัตรเครดิต", type: "cc_payment", monthly_budget: 0, keywords_csv: "จ่ายบัตร,ชำระบัตร,cc", is_active: true },
  { cat_id: "CAT-07", level1: "รถยนต์", level2: "ค่าผ่อนรถ", type: "expense", monthly_budget: 13000, keywords_csv: "ผ่อนรถ", is_active: true },
  { cat_id: "CAT-08", level1: "บุหรี่", level2: "บุหรี่", type: "expense", monthly_budget: 700, keywords_csv: "บุหรี่", is_active: true },
  { cat_id: "CAT-09", level1: "แฟน", level2: "กินข้าวกับแฟน/ของขวัญ", type: "expense", monthly_budget: 1000, keywords_csv: "ชาบู,เนื้อย่าง,กินข้าวกับแฟน", is_active: true },
  { cat_id: "CAT-10", level1: "ซักผ้า", level2: "ซักผ้า", type: "expense", monthly_budget: 400, keywords_csv: "ซักผ้า", is_active: true },
  { cat_id: "CAT-11", level1: "อื่นๆ", level2: "", type: "expense", monthly_budget: 0, keywords_csv: "อื่นๆ", is_active: true }
];

const state = {
  transactions: [],
  categories: [...DEFAULT_CATEGORIES],
  ccConfig: [],
  ccSummary: [],
  auditLogs: [],
  pendingDrafts: [],
activeView: "entry",
  selectedMonth: new Date().toISOString().slice(0, 7),
  trendGranularity: "day",
  trendDayRange: "month",
  isSaving: false,
  lastSync: null
};

const $ = (id) => document.getElementById(id);

const fmtBath = (n) =>
  "฿" + Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 0 });

function normalizeDate(val) {
  const s = String(val || "").trim();
  const m = s.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : new Date().toISOString().slice(0, 10);
}

function isActiveFlag(val) {
  if (val === false) return false;
  const s = String(val ?? "true").trim().toLowerCase();
  return s !== "false" && s !== "0" && s !== "no" && s !== "inactive";
}

function isCreditMethod(val) {
  const s = String(val || "").toLowerCase();
  return s === "credit" || s === "credit_card" || s === "cc";
}

function makeReqId() {
  return "req_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
}

function showMsgBox(message, isError = false) {
  let box = $("pfMsgBox");
  if (!box) {
    box = document.createElement("div");
    box.id = "pfMsgBox";
    box.setAttribute("role", "status");
    box.style.cssText = [
      "position:fixed",
      "left:50%",
      "bottom:88px",
      "transform:translateX(-50%)",
      "z-index:999",
      "max-width:90vw",
      "padding:12px 18px",
      "border-radius:14px",
      "font-weight:700",
      "font-size:0.92rem",
      "box-shadow:0 10px 28px rgba(15,23,42,0.24)",
      "transition:opacity 0.2s ease",
      "pointer-events:none"
    ].join(";");
    document.body.appendChild(box);
  }
  box.textContent = message;
  box.style.background = isError ? "#991b1b" : "#0f172a";
  box.style.color = "#ffffff";
  box.style.opacity = "1";
  clearTimeout(showMsgBox._timer);
  showMsgBox._timer = setTimeout(() => {
    box.style.opacity = "0";
  }, 2400);
}

function saveCache() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      transactions: state.transactions,
      categories: state.categories,
      ccConfig: state.ccConfig,
      ccSummary: state.ccSummary,
      lastSync: state.lastSync
    }));
  } catch (_) {}
}

function loadCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.transactions)) state.transactions = data.transactions;
    if (Array.isArray(data.categories) && data.categories.length) state.categories = data.categories;
    if (Array.isArray(data.ccConfig)) state.ccConfig = data.ccConfig;
    if (Array.isArray(data.ccSummary)) state.ccSummary = data.ccSummary;
    state.lastSync = data.lastSync || null;
  } catch (_) {}
}

function setStatus(text) {
  const el = $("syncStatus");
  if (el) el.textContent = text;
}

async function syncFromSheet(showToast = true) {
  setStatus("กำลังซิงก์...");
  try {
    let res = await fetch(`${API_URL}?action=bootstrap`, { method: "GET" });
    let json = await res.json();

    if (!json || json.ok === false) {
      res = await fetch(API_URL, { method: "GET" });
      json = await res.json();
    }

    const txRows = Array.isArray(json.transactions)
      ? json.transactions
      : Array.isArray(json.data?.transactions)
      ? json.data.transactions
      : [];

    state.transactions = txRows.filter(
      (t) => String(t.is_deleted ?? "").toLowerCase() !== "true"
    );

    const catRows = Array.isArray(json.categories)
      ? json.categories
      : Array.isArray(json.data?.categories)
      ? json.data.categories
      : [];

    state.categories = catRows.length
      ? catRows.filter((c) => isActiveFlag(c.is_active))
      : [...DEFAULT_CATEGORIES];

    state.ccConfig = Array.isArray(json.cc_config) ? json.cc_config : [];
    state.ccSummary = Array.isArray(json.cc_summary) ? json.cc_summary : [];
    state.auditLogs = Array.isArray(json.audit_logs) ? json.audit_logs : [];
    state.lastSync = new Date().toISOString();

    saveCache();
    renderAll();
    if (showToast) setStatus(`ซิงก์แล้ว (${state.transactions.length} รายการ)`);
  } catch (err) {
    console.error("Sync error:", err);
    renderAll();
    setStatus(`ซิงก์ไม่สำเร็จ: ${err.message || "ออฟไลน์ / ใช้แคชล่าสุด"}`);
  }
}

async function postTransaction(payload) {
  const body = {
    action: "create_transaction",
    client_req_id: makeReqId(),
    ...payload,
    date: normalizeDate(payload.date)
  };

  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body)
  });
  const json = await res.json();
  if (!json || json.ok === false) {
    throw new Error(json?.error || "Save failed");
  }
  return json;
}

function getExpenseLevel1List() {
  const set = new Set();
  state.categories
    .filter((c) => String(c.type || "expense") === "expense" && isActiveFlag(c.is_active))
    .forEach((c) => {
      const l1 = String(c.level1 || "").trim();
      if (l1) set.add(l1);
    });
  if (!set.size) {
    DEFAULT_CATEGORIES.filter((c) => c.type === "expense").forEach((c) => set.add(c.level1));
  }
  return [...set];
}

function matchCategoryByText(text, type = "expense") {
  const q = String(text || "").toLowerCase().trim();
  const pool = state.categories.filter(
    (c) => String(c.type || "expense") === type && isActiveFlag(c.is_active)
  );

  if (
    type === "expense" &&
    /น้ำมัน|ดีเซล|แก๊สโซฮอล์|e20|e85|ปตท|ptt|shell|เชลล์|บางจาก|ปั๊ม|เข้าศูนย์|ทางด่วน/.test(q)
  ) {
    const travel = pool.find((c) => String(c.level1 || "").includes("การเดินทาง"));
    return {
      level1: travel ? String(travel.level1).trim() : "การเดินทาง",
      level2: travel ? String(travel.level2 || "").trim() : "น้ำมัน/เติมรถ/ทางด่วน"
    };
  }

  const candidates = [];
  for (const cat of pool) {
    const kws = String(cat.keywords_csv || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    for (const kw of kws) {
      if (kw === "น้ำ" && q.includes("น้ำมัน")) continue;
      if (q.includes(kw)) {
        candidates.push({ cat, len: kw.length });
      }
    }
  }

  if (candidates.length) {
    candidates.sort((a, b) => b.len - a.len);
    const best = candidates[0].cat;
    return {
      level1: String(best.level1 || "อื่นๆ").trim(),
      level2: String(best.level2 || "").trim()
    };
  }

  if (/กาแฟ|ชา|นม|โกโก้|มัทฉะ|คาเฟ่|เครื่องดื่ม/.test(q)) {
    return { level1: "เครื่องดื่ม", level2: "กาแฟ/เครื่องดื่ม" };
  }
  if (/ข้าว|กะเพรา|ก๋วยเตี๋ยว|หมู|ไก่|กุ้ง|มื้อ|ตามสั่ง|แกง|ผัด/.test(q)) {
    return { level1: "อาหาร", level2: "ข้าวราดแกง/ตามสั่ง" };
  }

  const fallback = pool.find((c) => String(c.level1 || "").trim() === "อื่นๆ") || pool[0];
  return {
    level1: fallback ? String(fallback.level1 || "อื่นๆ").trim() : "อื่นๆ",
    level2: fallback ? String(fallback.level2 || "").trim() : ""
  };
}

function parseQuickEntry(rawText) {
  const lines = String(rawText || "")
    .split(/\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);
  const drafts = [];
  const today = new Date().toISOString().slice(0, 10);

  lines.forEach((text, lineIdx) => {
    const exprMatch = text.match(/(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)+)/);
    if (exprMatch) {
      const parts = exprMatch[1].split("+").map((s) => Number(s.trim())).filter((n) => n > 0);
      const label = text.replace(exprMatch[1], "").trim();
      const matched = matchCategoryByText(label || text, "expense");
      parts.forEach((amt, idx) => {
        drafts.push({
          id: `draft_${Date.now()}_${lineIdx}_${idx}`,
          date: today,
          type: "expense",
          amount: amt,
          category_l1: matched.level1,
          category_l2: matched.level2,
          note: label || text,
          payment_method: "cash",
          card_id: ""
        });
      });
      return;
    }

    const numMatch = text.match(/(\d+(?:\.\d+)?)/);
    if (!numMatch) return;
    const amt = Number(numMatch[1]);
    if (!(amt > 0)) return;
    const isCcPay = /จ่ายบัตร|ชำระบัตร|cc/i.test(text);
    const isIncome = /เงินเดือน|รับเงิน|โบนัส|รายได้/.test(text);
    const type = isCcPay ? "cc_payment" : isIncome ? "income" : "expense";
    const matched = matchCategoryByText(text, type);

    drafts.push({
      id: `draft_${Date.now()}_${lineIdx}`,
      date: today,
      type,
      amount: amt,
      category_l1: type === "expense" ? matched.level1 : type === "income" ? "รายได้" : "การเงิน",
      category_l2: matched.level2,
      note: text,
      payment_method: "cash",
      card_id: ""
    });
  });

  return drafts;
}

function renderCategorySelects() {
  const sel = $("formCatL1");
  if (!sel) return;
  const list = getExpenseLevel1List();
  const prev = sel.value;
  sel.innerHTML = list.map((cat) => `<option value="${cat}">${cat}</option>`).join("");
  if (prev && list.includes(prev)) sel.value = prev;
}

function renderPreviewBox() {
  const box = $("previewBox");
  const list = $("previewList");
  const count = $("previewCount");
  if (!box || !list) return;

  const drafts = state.pendingDrafts;
  if (!drafts.length) {
    box.classList.add("hidden");
    list.innerHTML = "";
    if (count) count.textContent = "0 รายการ";
    return;
  }

  box.classList.remove("hidden");
  if (count) count.textContent = `${drafts.length} รายการ`;
  const cats = getExpenseLevel1List();

  list.innerHTML = drafts.map((d, i) => `
    <div class="card" style="padding:12px;margin-bottom:0;background:#f8fafc;color:#0f172a;">
      <div class="row-between" style="flex-wrap:wrap;gap:8px;">
        <div>
          <strong>${d.note}</strong>
          <div class="muted" style="color:#334155;">${d.type} · ${fmtBath(d.amount)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select data-draft-cat="${i}" style="width:auto;padding:7px 10px;color:#0f172a;background:#fff;">
            ${cats.map((c) => `<option value="${c}" ${c === d.category_l1 ? "selected" : ""}>${c}</option>`).join("")}
          </select>
          <select data-draft-pay="${i}" style="width:auto;padding:7px 10px;color:#0f172a;background:#fff;">
            <option value="cash" ${!isCreditMethod(d.payment_method) ? "selected" : ""}>เงินสด / โอน</option>
            <option value="credit" ${isCreditMethod(d.payment_method) ? "selected" : ""}>บัตรเครดิต</option>
          </select>
          <button type="button" class="btn-ghost" data-remove-draft="${i}">ลบ</button>
        </div>
      </div>
    </div>
  `).join("");

  list.querySelectorAll("[data-draft-cat]").forEach((el) => {
    el.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.draftCat);
      if (state.pendingDrafts[idx]) state.pendingDrafts[idx].category_l1 = e.target.value;
    });
  });

  list.querySelectorAll("[data-draft-pay]").forEach((el) => {
    el.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.draftPay);
      if (state.pendingDrafts[idx]) state.pendingDrafts[idx].payment_method = e.target.value;
    });
  });

  list.querySelectorAll("[data-remove-draft]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.currentTarget.dataset.removeDraft);
      state.pendingDrafts.splice(idx, 1);
      renderPreviewBox();
    });
  });
}

// สูตรรอบบิล KTC: ตัดรอบ 18 เดือนก่อน - 17 เดือนนี้ (จ่ายวันที่ 2)
function getKtcCycleRange(yearMonth) {
  const [y, m] = String(yearMonth || new Date().toISOString().slice(0, 7)).split("-").map(Number);
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    cycleStart: fmt(new Date(y, m - 2, 18)),
    cycleEnd: fmt(new Date(y, m - 1, 17)),
    nextCycleStart: fmt(new Date(y, m - 1, 18))
  };
}

function computeKtcBalances(txList, yearMonth) {
  const { cycleStart, cycleEnd, nextCycleStart } = getKtcCycleRange(yearMonth);
  let billedSpend = 0;
  let billedPayment = 0;
  let unbilledSpend = 0;

  for (const t of txList) {
    const d = normalizeDate(t.date);
    const amt = Number(t.amount || 0);
    if (t.type === "expense" && isCreditMethod(t.payment_method)) {
      if (d >= cycleStart && d <= cycleEnd) billedSpend += amt;
      else if (d >= nextCycleStart) unbilledSpend += amt;
    }
    if (t.type === "cc_payment" && d >= cycleStart && d <= cycleEnd) {
      billedPayment += amt;
    }
  }
  return {
    dueAmount: Math.max(0, billedSpend - billedPayment),
    unbilledSpend,
    cycleLabel: `${cycleStart} ถึง ${cycleEnd}`
  };
}

function buildTrendSeries(txList, gran, dayRange = "month", selectedMonth = state.selectedMonth) {
  const map = new Map();
  for (const t of txList) {
    if (t.type !== "expense") continue;
    const d = normalizeDate(t.date);
    const key = gran === "year" ? d.slice(0, 4) : gran === "month" ? d.slice(0, 7) : d;
    map.set(key, (map.get(key) || 0) + Number(t.amount || 0));
  }

  const fmtDate = (dt) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

  if (gran === "day") {
    const today = new Date();
    const todayStr = fmtDate(today);
    const currentMonthStr = todayStr.slice(0, 7);
    const [y, m] = String(selectedMonth || currentMonthStr).split("-").map(Number);

    if (dayRange === "month") {
      const daysInMonth = new Date(y, m, 0).getDate();
      const endDay = selectedMonth === currentMonthStr ? Math.min(today.getDate(), daysInMonth) : daysInMonth;
      const out = [];
      for (let d = 1; d <= endDay; d++) {
        const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        out.push({ label: key.slice(5), fullKey: key, amount: map.get(key) || 0 });
      }
      return out;
    }

    const count = Number(dayRange) || 14;
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - i);
      const key = fmtDate(dt);
      out.push({ label: key.slice(5), fullKey: key, amount: map.get(key) || 0 });
    }
    return out;
  }

  if (gran === "month") {
    const out = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      out.push({ label: key.slice(2), fullKey: key, amount: map.get(key) || 0 });
    }
    return out;
  }

  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, amount]) => ({ label: key, fullKey: key, amount }));
}

function drawTrendChart() {
  const canvas = $("trendCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const rangeSel = $("trendDayRange");
  if (rangeSel) {
    rangeSel.style.display = state.trendGranularity === "day" ? "inline-block" : "none";
  }

  const series = buildTrendSeries(
    state.transactions,
    state.trendGranularity,
    state.trendDayRange,
    state.selectedMonth
  );

  ctx.fillStyle = "#0f172a";
  ctx.font = "12px sans-serif";

  if (!series.length) {
    ctx.fillText("ยังไม่มีข้อมูลรายจ่าย", 16, h / 2);
    return;
  }

  const pad = { top: 30, right: 14, bottom: 34, left: 60 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const prev = series.slice(0, -1);
  const avgBeforeLatest = prev.length
    ? prev.reduce((s, x) => s + x.amount, 0) / prev.length
    : series[0].amount;

  const rawMax = Math.max(...series.map((x) => x.amount), avgBeforeLatest, 100);
  const maxVal = Math.ceil(rawMax / 100) * 100;

  const ticks = 4;
  ctx.font = "11px sans-serif";
  for (let i = 0; i <= ticks; i++) {
    const val = (maxVal / ticks) * i;
    const y = pad.top + plotH - (val / maxVal) * plotH;
    ctx.strokeStyle = i === 0 ? "#94a3b8" : "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();

    ctx.fillStyle = "#475569";
    ctx.textAlign = "right";
    ctx.fillText(fmtBath(val), pad.left - 8, y + 4);
  }
  ctx.textAlign = "left";

  const slotW = plotW / series.length;
  const barW = Math.max(4, Math.min(34, slotW * 0.66));

  series.forEach((pt, i) => {
    const cx = pad.left + slotW * i + slotW / 2;
    const x = cx - barW / 2;
    const barH = (pt.amount / maxVal) * plotH;
    const y = pad.top + plotH - barH;

    ctx.fillStyle = i === series.length - 1 ? "#0f766e" : "#5eead4";
    if (pt.amount > 0) {
      ctx.fillRect(x, y, barW, barH);
    }

    const step = series.length > 14 ? Math.ceil(series.length / 7) : 1;
    if (i === 0 || i === series.length - 1 || i % step === 0) {
      ctx.fillStyle = "#334155";
      ctx.textAlign = "center";
      ctx.fillText(pt.label, cx, h - 10);
    }
  });
  ctx.textAlign = "left";

  const avgY = pad.top + plotH - (avgBeforeLatest / maxVal) * plotH;
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad.left, avgY);
  ctx.lineTo(pad.left + plotW, avgY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#b45309";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText(`เฉลี่ยก่อนล่าสุด ${fmtBath(avgBeforeLatest)}`, pad.left + 6, Math.max(15, avgY - 6));
}

function drawParetoChart() {
  const canvas = $("paretoCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const byCat = new Map();
  state.transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      const k = String(t.category_l1 || "อื่นๆ");
      byCat.set(k, (byCat.get(k) || 0) + Number(t.amount || 0));
    });

  const rows = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  ctx.fillStyle = "#0f172a";
  ctx.font = "12px sans-serif";
  if (!rows.length) {
    ctx.fillText("ยังไม่มีข้อมูลหมวดรายจ่าย", 16, h / 2);
    return;
  }

  const maxVal = Math.max(...rows.map((r) => r[1]), 1);
  const pad = { top: 20, right: 16, bottom: 44, left: 54 };
  const barW = (w - pad.left - pad.right) / rows.length - 10;

  rows.forEach(([cat, amt], i) => {
    const x = pad.left + i * (barW + 10);
    const barH = (amt / maxVal) * (h - pad.top - pad.bottom);
    const y = h - pad.bottom - barH;
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(x, y, Math.max(12, barW), barH);
    ctx.fillStyle = "#0f172a";
    ctx.fillText(cat.slice(0, 8), x, h - 18);
  });
}

function renderDashboard() {
  const monthTx = state.transactions.filter((t) => normalizeDate(t.date).startsWith(state.selectedMonth));
  const income = monthTx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount || 0), 0);
  const expense = monthTx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount || 0), 0);
  const uniqueDays = new Set(monthTx.filter((t) => t.type === "expense").map((t) => normalizeDate(t.date))).size;
  const avgExpense = uniqueDays ? expense / uniqueDays : 0;
  const ktc = computeKtcBalances(state.transactions, state.selectedMonth);

  const setText = (id, val) => {
    const el = $(id);
    if (el) {
      el.textContent = val;
      el.style.color = id === "kpiBudgetLeft" ? "#ffffff" : "#0f172a";
    }
  };

  const netCardLabel = $("kpiNet")?.parentElement?.querySelector("span");
  if (netCardLabel) netCardLabel.textContent = "เฉลี่ยรายจ่าย/วัน";

  setText("kpiIncome", fmtBath(income));
  setText("kpiExpense", fmtBath(expense));
  setText("kpiNet", fmtBath(avgExpense));
  setText("kpiCcDue", `${fmtBath(ktc.dueAmount)} (ใหม่ ${fmtBath(ktc.unbilledSpend)})`);

  const budgetByCat = {};
  state.categories
    .filter((c) => String(c.type || "expense") === "expense" && isActiveFlag(c.is_active))
    .forEach((c) => {
      const key = String(c.level1 || "อื่นๆ").trim();
      budgetByCat[key] = (budgetByCat[key] || 0) + Number(c.monthly_budget || 0);
    });

  const entries = Object.entries(budgetByCat);
  const totalBudget = entries.reduce((s, [, bud]) => s + bud, 0);
  setText("kpiBudgetLeft", fmtBath(totalBudget - expense));

  const budgetList = $("budgetList");
  if (budgetList) {
    budgetList.innerHTML = entries.map(([cat, bud]) => {
      const spent = monthTx
        .filter((t) => t.type === "expense" && String(t.category_l1 || "").trim() === cat)
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      const pct = bud > 0 ? Math.min(100, (spent / bud) * 100) : 0;
      const barColor = spent > bud && bud > 0 ? "#dc2626" : "#0f766e";
      return `
        <div style="color:#0f172a;">
          <div class="row-between"><strong>${cat}</strong><span>${fmtBath(spent)} / ${fmtBath(bud)}</span></div>
          <div class="progress-wrap"><div class="progress-bar" style="width:${pct}%;background:${barColor};"></div></div>
        </div>
      `;
    }).join("");
  }

  drawTrendChart();
}

function renderAnalytics() {
  drawParetoChart();
  const payBox = $("paymentBreakdown");
  if (payBox) {
    const totals = { cash: 0, transfer: 0, credit: 0 };
    state.transactions.filter((t) => t.type === "expense").forEach((t) => {
      if (isCreditMethod(t.payment_method)) totals.credit += Number(t.amount || 0);
      else if (String(t.payment_method) === "transfer") totals.transfer += Number(t.amount || 0);
      else totals.cash += Number(t.amount || 0);
    });
    payBox.innerHTML = `
      <div class="row-between"><span>เงินสด</span><strong>${fmtBath(totals.cash)}</strong></div>
      <div class="row-between"><span>โอนเงิน</span><strong>${fmtBath(totals.transfer)}</strong></div>
      <div class="row-between"><span>บัตรเครดิต</span><strong>${fmtBath(totals.credit)}</strong></div>
    `;
  }

  const ccBox = $("ccSummaryBox");
  if (ccBox) {
    const ktc = computeKtcBalances(state.transactions, state.selectedMonth);
    ccBox.style.color = "#0f172a";
    ccBox.innerHTML = `รอบ KTC (18–17): <b>${ktc.cycleLabel}</b> · ยอดจ่ายวันที่ 2: <b>${fmtBath(ktc.dueAmount)}</b> · รูดรอบใหม่: <b>${fmtBath(ktc.unbilledSpend)}</b>`;
  }
}

function renderHistory() {
  const list = $("txList");
  if (!list) return;
  const q = ($("searchInput")?.value || "").trim().toLowerCase();
  const fType = $("filterType")?.value || "all";

  const rows = [...state.transactions]
    .reverse()
    .filter((t) => fType === "all" || t.type === fType)
    .filter((t) => !q || `${t.category_l1} ${t.category_l2} ${t.note}`.toLowerCase().includes(q));

  list.innerHTML = rows.length
    ? rows.map((t) => `
      <div class="card" style="padding:12px;margin-bottom:0;color:#0f172a;">
        <div class="row-between">
          <div>
            <strong>${t.category_l1 || "อื่นๆ"}</strong>
            <div class="muted" style="color:#334155;">${t.note || "-"} · ${normalizeDate(t.date)} · ${t.payment_method || "cash"}</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <strong>${t.type === "income" ? "+" : "-"}${fmtBath(t.amount)}</strong>
            <button type="button" class="btn-ghost" data-del-tx="${t.tx_id || ""}">ลบ</button>
          </div>
        </div>
      </div>
    `).join("")
    : `<div class="card"><p class="muted">ไม่พบรายการ</p></div>`;

  list.querySelectorAll("[data-del-tx]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const txId = btn.dataset.delTx;
      if (!txId) return alert("ไม่พบ tx_id ของรายการนี้");
      if (!confirm("ยืนยันลบรายการนี้?")) return;
      btn.disabled = true;
      btn.textContent = "กำลังลบ...";
      try {
        const res = await fetch(API_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "delete_transaction", client_req_id: makeReqId(), tx_id: txId })
        });
        const json = await res.json();
        if (!json.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
        await syncFromSheet(true);
        showMsgBox("ลบรายการแล้ว");
      } catch (err) {
        alert("ลบไม่สำเร็จ: " + err.message);
        btn.disabled = false;
        btn.textContent = "ลบ";
      }
    });
  });
}

function renderSettings() {
  const catBox = $("categoryList");
  if (catBox) {
    catBox.innerHTML = state.categories.map((c) => `
      <div class="row-between" style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#0f172a;">
        <span><b>${c.level1}</b> <small class="muted">(${c.level2 || c.type})</small></span>
        <span>งบ ${fmtBath(c.monthly_budget || 0)}</span>
      </div>
    `).join("");
  }
  if ($("apiUrlText")) $("apiUrlText").textContent = API_URL;
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll(".view").forEach((sec) => {
    sec.classList.toggle("active", sec.id === "view-" + viewName);
  });
  document.querySelectorAll(".bottom-nav button[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  if (viewName === "dashboard") renderDashboard();
  if (viewName === "analytics") renderAnalytics();
  if (viewName === "history") renderHistory();
  if (viewName === "settings") renderSettings();
}

function renderAll() {
  renderCategorySelects();
  renderPreviewBox();
  renderDashboard();
  renderAnalytics();
  renderHistory();
  renderSettings();
}

function bindEvents() {
  document.querySelectorAll(".bottom-nav button[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  $("btnRefresh")?.addEventListener("click", () => syncFromSheet(true));

$("trendGranularity")?.addEventListener("change", (e) => {
    state.trendGranularity = e.target.value;
    drawTrendChart();
  });

  $("trendDayRange")?.addEventListener("change", (e) => {
    state.trendDayRange = e.target.value;
    drawTrendChart();
  });
  
  $("btnClearInput")?.addEventListener("click", () => {
    if ($("quickInput")) $("quickInput").value = "";
    state.pendingDrafts = [];
    renderPreviewBox();
  });

  $("btnParse")?.addEventListener("click", () => {
    const drafts = parseQuickEntry($("quickInput")?.value || "");
    if (!drafts.length) {
      alert("ไม่พบตัวเลขในข้อความ ลองพิมพ์เช่น 'ข้าว 60' หรือ 'น้ำมัน 1000'");
      return;
    }
    state.pendingDrafts = drafts;
    renderPreviewBox();
  });

  $("btnSavePreview")?.addEventListener("click", async (e) => {
    if (!state.pendingDrafts.length || state.isSaving) return;
    const btn = e.currentTarget;
    state.isSaving = true;
    btn.disabled = true;
    try {
      for (const draft of state.pendingDrafts) {
        await postTransaction(draft);
      }
      state.pendingDrafts = [];
      if ($("quickInput")) $("quickInput").value = "";
      renderPreviewBox();
      await syncFromSheet(true);
      showMsgBox("บันทึกเสร็จแล้ว");
    } catch (err) {
      alert("บันทึกไม่สำเร็จ: " + err.message);
      showMsgBox("บันทึกไม่สำเร็จ", true);
    } finally {
      state.isSaving = false;
      btn.disabled = false;
    }
  });

  $("txForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.isSaving) return;

    const amount = Number($("formAmount")?.value || 0);
    if (!(amount > 0)) return;

    const submitBtn = e.target.querySelector("button[type='submit']");
    state.isSaving = true;
    if (submitBtn) submitBtn.disabled = true;

    try {
      await postTransaction({
        date: normalizeDate($("formDate")?.value),
        type: $("formType")?.value || "expense",
        amount,
        payment_method: $("formPayment")?.value || "cash",
        category_l1: $("formCatL1")?.value || "อื่นๆ",
        category_l2: ($("formCatL2")?.value || "").trim(),
        note: ($("formNote")?.value || "").trim(),
        card_id: ""
      });
      e.target.reset();
      if ($("formDate")) $("formDate").value = new Date().toISOString().slice(0, 10);
      await syncFromSheet(true);
      showMsgBox("บันทึกเสร็จแล้ว");
    } catch (err) {
      alert("บันทึกไม่สำเร็จ: " + err.message);
      showMsgBox("บันทึกไม่สำเร็จ", true);
    } finally {
      state.isSaving = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  $("searchInput")?.addEventListener("input", renderHistory);
  $("filterType")?.addEventListener("change", renderHistory);

  $("btnExportCsv")?.addEventListener("click", () => {
    const header = ["tx_id", "date", "type", "amount", "payment_method", "category_l1", "category_l2", "note"];
    const lines = [
      header.join(","),
      ...state.transactions.map((t) => header.map((k) => `"${String(t[k] ?? "").replace(/"/g, '""')}"`).join(","))
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
  type: "text/csv;charset=utf-8;"
});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transactions_${state.selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  if ($("formDate") && !$("formDate").value) {
    $("formDate").value = new Date().toISOString().slice(0, 10);
  }
  loadCache();
  bindEvents();
  renderAll();
  syncFromSheet(true);
});
