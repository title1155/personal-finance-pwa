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
  selectedMonth: new Date().toISOString().slice(0, 7),
  chartRange: "month",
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
      "bottom:84px",
      "transform:translateX(-50%)",
      "z-index:999",
      "max-width:90vw",
      "padding:12px 18px",
      "border-radius:14px",
      "font-weight:700",
      "font-size:0.92rem",
      "box-shadow:0 10px 28px rgba(15,23,42,0.22)",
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

  // ดักคำค่าน้ำมัน/เติมรถให้ลง CAT-03 การเดินทาง ก่อนคำสั้นอย่าง "น้ำ"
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
      payment_method: isCcPay ? "cash" : "cash",
      card_id: ""
    });
  });

  return drafts;
}

function renderCategorySelects() {
  const sel = $("categoryL1");
  if (!sel) return;
  const list = getExpenseLevel1List();
  const prev = sel.value;
  sel.innerHTML = list.map((cat) => `<option value="${cat}">${cat}</option>`).join("");
  if (prev && list.includes(prev)) sel.value = prev;
}

function renderPreviewChips() {
  const box = $("previewList");
  if (!box) return;
  const cats = getExpenseLevel1List();

  if (!state.pendingDrafts.length) {
    box.innerHTML = "";
    return;
  }

  box.innerHTML = state.pendingDrafts.map((d, i) => `
    <div class="preview-chip" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 12px;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;color:#0f172a;margin-bottom:8px;">
      <span>${d.note} · <b>${fmtBath(d.amount)}</b></span>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <select data-draft-idx="${i}" class="draft-cat-select" style="color:#0f172a;background:#f8fafc;">
          ${cats.map((c) => `<option value="${c}" ${c === d.category_l1 ? "selected" : ""}>${c}</option>`).join("")}
        </select>
        <select data-pay-idx="${i}" class="draft-pay-select" style="color:#0f172a;background:#f8fafc;">
          <option value="cash" ${d.payment_method !== "credit_card" ? "selected" : ""}>เงินสด / โอน</option>
          <option value="credit_card" ${d.payment_method === "credit_card" ? "selected" : ""}>บัตรเครดิต</option>
        </select>
        <button type="button" data-save-draft="${i}">บันทึก</button>
        <button type="button" data-remove-draft="${i}">ลบ</button>
      </div>
    </div>
  `).join("");

  box.querySelectorAll(".draft-cat-select").forEach((el) => {
    el.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.draftIdx);
      if (state.pendingDrafts[idx]) state.pendingDrafts[idx].category_l1 = e.target.value;
    });
  });

  box.querySelectorAll(".draft-pay-select").forEach((el) => {
    el.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.payIdx);
      if (state.pendingDrafts[idx]) state.pendingDrafts[idx].payment_method = e.target.value;
    });
  });

  box.querySelectorAll("[data-remove-draft]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.currentTarget.dataset.removeDraft);
      state.pendingDrafts.splice(idx, 1);
      renderPreviewChips();
    });
  });

  box.querySelectorAll("[data-save-draft]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      if (state.isSaving) return;
      const idx = Number(e.currentTarget.dataset.saveDraft);
      const draft = state.pendingDrafts[idx];
      if (!draft) return;

      state.isSaving = true;
      btn.disabled = true;
      btn.textContent = "...";
      try {
        await postTransaction(draft);
        state.pendingDrafts.splice(idx, 1);
        renderPreviewChips();
        await syncFromSheet(true);
        showMsgBox("บันทึกเสร็จแล้ว");
      } catch (err) {
        alert("บันทึกไม่สำเร็จ: " + err.message);
        showMsgBox("บันทึกไม่สำเร็จ", true);
        btn.disabled = false;
        btn.textContent = "บันทึก";
      } finally {
        state.isSaving = false;
      }
    });
  });
}

// สูตรรอบบิล KTC: ตัดรอบ 18 เดือนก่อน - 17 เดือนนี้ (จ่ายวันที่ 2)
function getKtcCycleRange(yearMonth) {
  const [y, m] = String(yearMonth || new Date().toISOString().slice(0, 7)).split("-").map(Number);
  const prevDate = new Date(y, m - 2, 18);
  const endDate = new Date(y, m - 1, 17);
  const nextStart = new Date(y, m - 1, 18);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    cycleStart: fmt(prevDate),
    cycleEnd: fmt(endDate),
    nextCycleStart: fmt(nextStart)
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
    if (t.type === "expense" && t.payment_method === "credit_card") {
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
    cycleLabel: `${cycleStart.slice(5)} ถึง ${cycleEnd.slice(5)}`
  };
}

function buildDailyExpenseSeries(txList, rangeMode, yearMonth) {
  const map = new Map();
  for (const t of txList) {
    if (t.type !== "expense") continue;
    const d = normalizeDate(t.date);
    map.set(d, (map.get(d) || 0) + Number(t.amount || 0));
  }

  const dates = [...map.keys()].sort();
  if (!dates.length) return [];

  if (rangeMode === "month") {
    return dates.filter((d) => d.startsWith(yearMonth)).map((date) => ({ date, amount: map.get(date) }));
  }
  const days = rangeMode === "7d" ? 7 : rangeMode === "14d" ? 14 : 30;
  const anchor = new Date(dates[dates.length - 1] + "T00:00:00");
  const start = new Date(anchor);
  start.setDate(anchor.getDate() - (days - 1));
  const startStr = start.toISOString().slice(0, 10);
  return dates.filter((d) => d >= startStr).map((date) => ({ date, amount: map.get(date) }));
}

function drawTrendChart(series) {
  const canvas = $("expenseTrendChart") || document.querySelector("canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width || 640;
  const h = canvas.height || 220;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = "#0f172a";
  ctx.font = "12px sans-serif";

  if (!series.length) {
    ctx.fillText("ไม่มีข้อมูลรายจ่ายในช่วงที่เลือก", 16, h / 2);
    return;
  }

  const pad = { top: 24, right: 16, bottom: 34, left: 56 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const prevDays = series.slice(0, -1);
  const avgBeforeLatest = prevDays.length
    ? prevDays.reduce((s, x) => s + x.amount, 0) / prevDays.length
    : series[0].amount;

  const maxVal = Math.max(...series.map((x) => x.amount), avgBeforeLatest, 1);

  // แกนแนวนอนและกริด
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top + plotH);
  ctx.lineTo(pad.left + plotW, pad.top + plotH);
  ctx.stroke();

  const stepX = series.length > 1 ? plotW / (series.length - 1) : 0;

  // เส้นประ: รายจ่ายเฉลี่ยก่อนวันล่าสุด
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
  ctx.fillText(`เฉลี่ยก่อนวันล่าสุด ${fmtBath(avgBeforeLatest)}`, pad.left + 6, Math.max(14, avgY - 6));

  // เส้นแนวโน้มรายจ่าย
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  series.forEach((pt, idx) => {
    const x = pad.left + idx * stepX;
    const y = pad.top + plotH - (pt.amount / maxVal) * plotH;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // จุดข้อมูลและป้ายวัน
  ctx.fillStyle = "#0f172a";
  series.forEach((pt, idx) => {
    const x = pad.left + idx * stepX;
    const y = pad.top + plotH - (pt.amount / maxVal) * plotH;
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (idx === 0 || idx === series.length - 1 || idx % Math.ceil(series.length / 5) === 0) {
      ctx.fillText(pt.date.slice(5), x - 16, h - 10);
    }
  });
}

function renderDashboard() {
  const monthTx = state.transactions.filter((t) => normalizeDate(t.date).startsWith(state.selectedMonth));
  const income = monthTx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount || 0), 0);
  const expense = monthTx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount || 0), 0);

  const uniqueDays = new Set(monthTx.filter((t) => t.type === "expense").map((t) => normalizeDate(t.date))).size;
  const avgExpense = uniqueDays ? expense / uniqueDays : 0;

  const ktc = computeKtcBalances(state.transactions, state.selectedMonth);

  const budgetByCat = {};
  state.categories
    .filter((c) => String(c.type || "expense") === "expense" && isActiveFlag(c.is_active))
    .forEach((c) => {
      const key = String(c.level1 || "อื่นๆ").trim();
      budgetByCat[key] = (budgetByCat[key] || 0) + Number(c.monthly_budget || 0);
    });

  const entries = Object.entries(budgetByCat);
  const totalBudget = entries.reduce((s, [, bud]) => s + bud, 0);

  const setText = (id, val) => {
    const el = $(id);
    if (!el) return;
    el.textContent = val;
    el.style.color = "#0f172a";
  };

  setText("kpiIncome", fmtBath(income));
  setText("kpiExpense", fmtBath(expense));
  // แทนที่กระแสเงินสดสุทธิด้วยเฉลี่ยรายจ่าย
  setText("kpiNet", `${fmtBath(avgExpense)}/วัน`);
  setText("kpiCcDue", `${fmtBath(ktc.dueAmount)} (รอบใหม่ ${fmtBath(ktc.unbilledSpend)})`);
  setText("kpiBudgetLeft", fmtBath(totalBudget - expense));

  const budgetList = $("budgetList");
  if (budgetList) {
    budgetList.style.color = "#0f172a";
    budgetList.innerHTML = entries.map(([cat, bud]) => {
      const spent = monthTx
        .filter((t) => t.type === "expense" && String(t.category_l1 || "").trim() === cat)
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      const pct = bud > 0 ? Math.min(100, (spent / bud) * 100) : 0;
      const barColor = spent > bud && bud > 0 ? "#dc2626" : "#0f766e";
      return `
        <div class="budget-row" style="color:#0f172a;">
          <div class="row-between"><span>${cat}</span><span>${fmtBath(spent)} / ${fmtBath(bud)}</span></div>
          <div class="progress-wrap"><div class="progress-bar" style="width:${pct}%; background:${barColor};"></div></div>
        </div>
      `;
    }).join("");
  }

  const series = buildDailyExpenseSeries(state.transactions, state.chartRange, state.selectedMonth);
  drawTrendChart(series);
}

function renderHistory() {
  const list = $("txList") || $("historyList");
  if (!list) return;
  const q = ($("searchInput")?.value || "").trim().toLowerCase();
  const fType = $("filterType")?.value || "all";

  const rows = [...state.transactions]
    .reverse()
    .filter((t) => fType === "all" || t.type === fType)
    .filter((t) => {
      if (!q) return true;
      return `${t.category_l1} ${t.category_l2} ${t.note}`.toLowerCase().includes(q);
    });

  list.innerHTML = rows.length
    ? rows.map((t) => `
      <div class="card" style="padding:12px;color:#0f172a;">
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
          body: JSON.stringify({
            action: "delete_transaction",
            client_req_id: makeReqId(),
            tx_id: txId
          })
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

function renderAll() {
  renderCategorySelects();
  renderDashboard();
  renderHistory();
}

function bindEvents() {
  $("btnRefresh")?.addEventListener("click", () => syncFromSheet(true));

  if ($("monthFilter")) {
    $("monthFilter").value = state.selectedMonth;
    $("monthFilter").addEventListener("change", (e) => {
      state.selectedMonth = e.target.value || new Date().toISOString().slice(0, 7);
      renderDashboard();
    });
  }

  document.querySelectorAll("[data-chart-range]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chartRange = btn.dataset.chartRange;
      document.querySelectorAll("[data-chart-range]").forEach((b) => b.classList.toggle("active", b === btn));
      drawTrendChart(buildDailyExpenseSeries(state.transactions, state.chartRange, state.selectedMonth));
    });
  });

  // 1. Quick Entry: แยกและพรีวิวเท่านั้น ไม่ยุ่งกับฟอร์ม
  $("btnParse")?.addEventListener("click", () => {
    const input = $("quickInput");
    const drafts = parseQuickEntry(input?.value || "");
    if (!drafts.length) {
      alert("ไม่พบตัวเลขในข้อความ ลองพิมพ์เช่น 'ข้าว 60' หรือ 'น้ำมัน 1000'");
      return;
    }
    state.pendingDrafts = drafts;
    renderPreviewChips();
  });

  // 2. ปุ่มยืนยันบันทึกทั้งหมดของ Quick Entry (ถ้ามีในหน้า)
  $("btnConfirmDrafts")?.addEventListener("click", async (e) => {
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
      renderPreviewChips();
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

  // 3. บันทึกแบบฟอร์ม: อ่านเฉพาะค่าในฟอร์ม ไม่ดึง pendingDrafts
  $("txForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.isSaving) return;

    const type = $("txType")?.value || "expense";
    const amount = Number($("txAmount")?.value || 0);
    const category_l1 = $("categoryL1")?.value || "อื่นๆ";
    const note = $("txNote")?.value || "";
    const date = normalizeDate($("txDate")?.value);
    const payment_method = $("txPaymentMethod")?.value || "cash";
    if (!(amount > 0)) return;

    const submitBtn = e.target.querySelector("button[type='submit']");
    state.isSaving = true;
    if (submitBtn) submitBtn.disabled = true;

    try {
      await postTransaction({
        date,
        type,
        amount,
        category_l1,
        category_l2: "",
        note,
        payment_method,
        card_id: ""
      });
      e.target.reset();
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

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.classList.toggle("active", p.id === "tab-" + target);
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadCache();
  bindEvents();
  renderAll();
  syncFromSheet(true);
});
