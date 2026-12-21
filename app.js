const API_URL =
  "https://script.google.com/macros/s/AKfycbyDe3kQkmB09CycmLK0jAkAVCMpMZOl40pgXD_cqsW3W1cNfxteSlinF1jzUvOBp0IU8w/exec";

const STORAGE_KEY = "pf_pwa_cache_v2";

const DEFAULT_CATEGORIES = [
  { cat_id: "CAT-01", level1: "อาหาร", level2: "ข้าวราดแกง/ตามสั่ง", type: "expense", monthly_budget: 5000, keywords_csv: "ค่าข้าว,ข้าว,กะเพรา,ก๋วยเตี๋ยว,อาหาร,มื้อ,ตามสั่ง,หมูกรอบ,ผัดไทย", is_active: true },
  { cat_id: "CAT-02", level1: "เครื่องดื่ม", level2: "กาแฟ/เครื่องดื่ม", type: "expense", monthly_budget: 1000, keywords_csv: "กาแฟ,ชา,นม,น้ำ,โอเลี้ยง,อเมซอน,คาเฟ่,เครื่องดื่ม", is_active: true },
  { cat_id: "CAT-03", level1: "การเดินทาง", level2: "น้ำมัน/เติมรถ", type: "expense", monthly_budget: 1500, keywords_csv: "น้ำมัน,เติมรถ,แก๊ส,pcx,grab,แกร็บ,วิน,ทางด่วน", is_active: true },
  { cat_id: "CAT-04", level1: "ที่อยู่อาศัย", level2: "ค่าหอ/สาธารณูปโภค", type: "expense", monthly_budget: 5000, keywords_csv: "ค่าหอ,หอ,ค่าน้ำ,ค่าไฟ,เน็ต,ของใช้", is_active: true },
  { cat_id: "CAT-05", level1: "รายได้", level2: "เงินเดือน", type: "income", monthly_budget: 0, keywords_csv: "เงินเดือน,โบนัส,รายได้,รับเงิน", is_active: true },
  { cat_id: "CAT-06", level1: "การเงิน", level2: "ชำระบัตรเครดิต", type: "cc_payment", monthly_budget: 0, keywords_csv: "จ่ายบัตร,ชำระบัตร,cc", is_active: true },
  { cat_id: "CAT-07", level1: "รถยนต์", level2: "ค่าผ่อน", type: "expense", monthly_budget: 13000, keywords_csv: "ผ่อนรถ,รถยนต์", is_active: true },
  { cat_id: "CAT-08", level1: "บุหรี่", level2: "บุหรี่", type: "expense", monthly_budget: 700, keywords_csv: "บุหรี่", is_active: true },
  { cat_id: "CAT-09", level1: "แฟน", level2: "กินข้าวกับแฟน/ของขวัญ", type: "expense", monthly_budget: 1000, keywords_csv: "ชาบู,เนื้อย่าง,กินข้าวกับแฟน,แฟน", is_active: true }
];

const state = {
  transactions: [],
  categories: [...DEFAULT_CATEGORIES],
  ccConfig: null,
  ccSummary: [],
  pendingDrafts: [],
  lastSync: null
};

const $ = (id) => document.getElementById(id);

const fmtBath = (n) => {
  const num = Number(n || 0);
  const abs = Math.abs(num).toLocaleString("th-TH", { maximumFractionDigits: 0 });
  return num < 0 ? `-฿${abs}` : `฿${abs}`;
};

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeDate(val) {
  if (!val) return todayISO();
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(val);
  if (isNaN(d.getTime())) return todayISO();
  return d.toISOString().slice(0, 10);
}

function isActiveFlag(val) {
  if (val === false) return false;
  const s = String(val ?? "true").trim().toLowerCase();
  return s !== "false" && s !== "0" && s !== "no" && s !== "inactive";
}

function makeReqId() {
  return "REQ-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
}

function setStatus(text) {
  const el = $("syncStatus");
  if (el) el.textContent = text;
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
    if (data.ccConfig) state.ccConfig = data.ccConfig;
    if (Array.isArray(data.ccSummary)) state.ccSummary = data.ccSummary;
    state.lastSync = data.lastSync || null;
  } catch (_) {}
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

    const txRows = Array.isArray(json.transactions) ? json.transactions : [];
    state.transactions = txRows.filter((t) => String(t.is_deleted ?? "").toLowerCase() !== "true");

    const catRows = Array.isArray(json.categories) ? json.categories : [];
    state.categories = catRows.length
      ? catRows.filter((c) => isActiveFlag(c.is_active))
      : [...DEFAULT_CATEGORIES];

    state.ccConfig = json.ccConfig || json.cc_config || null;
    state.ccSummary = Array.isArray(json.ccSummary)
      ? json.ccSummary
      : Array.isArray(json.cc_summary)
      ? json.cc_summary
      : [];
    state.lastSync = new Date().toISOString();

    saveCache();
    renderAll();
    if (showToast) setStatus(`ซิงก์แล้ว (${state.transactions.length} รายการ)`);
  } catch (err) {
    console.error("Sync error:", err);
    renderAll();
    setStatus(`ออฟไลน์ / ใช้แคชล่าสุด`);
  }
}

async function postTransaction(payload) {
  const body = {
    action: "create_transaction",
    client_req_id: payload.client_req_id || makeReqId(),
    ...payload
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

function getLevel1ListByType(type = "expense") {
  const set = new Set();
  state.categories
    .filter((c) => String(c.type || "expense") === type && isActiveFlag(c.is_active))
    .forEach((c) => {
      const l1 = String(c.level1 || "").trim();
      if (l1) set.add(l1);
    });
  if (!set.size) {
    if (type === "income") return ["รายได้"];
    if (type === "cc_payment") return ["การเงิน"];
    return ["อาหาร", "เครื่องดื่ม", "การเดินทาง", "ที่อยู่อาศัย", "รถยนต์", "บุหรี่", "แฟน"];
  }
  return [...set];
}

function matchCategoryByText(text, type = "expense") {
  const q = String(text || "").toLowerCase().trim();
  const pool = state.categories.filter(
    (c) => String(c.type || "expense") === type && isActiveFlag(c.is_active)
  );

  for (const cat of pool) {
    const kws = String(cat.keywords_csv || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (kws.some((k) => q.includes(k))) {
      return {
        level1: String(cat.level1 || "อื่นๆ").trim(),
        level2: String(cat.level2 || "").trim()
      };
    }
  }

  // Fallback แยก อาหาร / เครื่องดื่ม ชัดเจน
  if (type === "expense") {
    if (/กาแฟ|ชา|นม|น้ำ|โกโก้|มัทฉะ|อเมริกาโน่|ลาเต้|คาเฟ่|เครื่องดื่ม/.test(q)) {
      return { level1: "เครื่องดื่ม", level2: "กาแฟ/เครื่องดื่ม" };
    }
    if (/ข้าว|ข่าว|กะเพรา|ก๋วยเตี๋ยว|หมู|ไก่|กุ้ง|มื้อ|ตามสั่ง|แกง|ผัด|อาหาร/.test(q)) {
      return { level1: "อาหาร", level2: "ข้าวราดแกง/ตามสั่ง" };
    }
  }

  const first = pool[0];
  return {
    level1: first ? String(first.level1 || "อื่นๆ").trim() : "อื่นๆ",
    level2: first ? String(first.level2 || "").trim() : ""
  };
}

function parseQuickEntry(rawText) {
  const lines = String(rawText || "")
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const drafts = [];
  const today = todayISO();

  lines.forEach((line, lineIdx) => {
    const isCcPay = /จ่ายบัตร|ชำระบัตร|cc/i.test(line);
    const isIncome = /เงินเดือน|รับเงิน|โบนัส|รายได้/.test(line);
    const type = isCcPay ? "cc_payment" : isIncome ? "income" : "expense";
    const payment_method = isCcPay ? "transfer" : /โอน/.test(line) ? "transfer" : /บัตร/.test(line) ? "credit" : "cash";

    const exprMatch = line.match(/(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)+)/);
    if (exprMatch) {
      const parts = exprMatch[1].split("+").map((s) => Number(s.trim())).filter((n) => n > 0);
      const label = line.replace(exprMatch[1], "").trim() || line;
      const matched = matchCategoryByText(label, type);
      parts.forEach((amt, idx) => {
        drafts.push({
          id: `draft_${Date.now()}_${lineIdx}_${idx}`,
          date: today,
          type,
          amount: amt,
          payment_method,
          category_l1: matched.level1,
          category_l2: matched.level2,
          note: label,
          raw_input: line
        });
      });
      return;
    }

    const numMatch = line.match(/(\d+(?:\.\d+)?)/);
    if (!numMatch) return;
    const amt = Number(numMatch[1]);
    if (amt <= 0) return;
    const label = line.replace(numMatch[1], "").trim() || line;
    const matched = matchCategoryByText(label, type);

    drafts.push({
      id: `draft_${Date.now()}_${lineIdx}`,
      date: today,
      type,
      amount: amt,
      payment_method,
      category_l1: matched.level1,
      category_l2: matched.level2,
      note: label,
      raw_input: line
    });
  });

  return drafts;
}

function renderFormCategories() {
  const typeSel = $("formType");
  const catSel = $("formCatL1");
  if (!catSel) return;
  const type = typeSel?.value || "expense";
  const list = getLevel1ListByType(type);
  const prev = catSel.value;
  catSel.innerHTML = list.map((c) => `<option value="${c}">${c}</option>`).join("");
  if (prev && list.includes(prev)) catSel.value = prev;
}

function renderPreview() {
  const box = $("previewBox");
  const listEl = $("previewList");
  const countEl = $("previewCount");
  if (!box || !listEl || !countEl) return;

  if (!state.pendingDrafts.length) {
    box.classList.add("hidden");
    listEl.innerHTML = "";
    countEl.textContent = "0 รายการ";
    return;
  }

  box.classList.remove("hidden");
  countEl.textContent = `${state.pendingDrafts.length} รายการ`;

  listEl.innerHTML = state.pendingDrafts.map((d, i) => {
    const cats = getLevel1ListByType(d.type);
    return `
      <div class="card" style="padding:10px; background:rgba(15,23,42,0.5);">
        <div class="row-between">
          <strong>${d.note}</strong>
          <strong>${fmtBath(d.amount)}</strong>
        </div>
        <div class="grid-2" style="margin-top:8px;">
          <select data-draft-cat="${i}">
            ${cats.map((c) => `<option value="${c}" ${c === d.category_l1 ? "selected" : ""}>${c}</option>`).join("")}
          </select>
          <button type="button" class="btn-ghost" data-remove-draft="${i}">ลบ</button>
        </div>
      </div>
    `;
  }).join("");

  listEl.querySelectorAll("[data-draft-cat]").forEach((sel) => {
    sel.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.draftCat);
      if (state.pendingDrafts[idx]) state.pendingDrafts[idx].category_l1 = e.target.value;
    });
  });

  listEl.querySelectorAll("[data-remove-draft]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.removeDraft);
      state.pendingDrafts.splice(idx, 1);
      renderPreview();
    });
  });
}

function drawTrendChart() {
  const canvas = $("trendCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const gran = $("trendGranularity")?.value || "month";
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const buckets = {};
  state.transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      const d = normalizeDate(t.date);
      const key = gran === "day" ? d : gran === "year" ? d.slice(0, 4) : d.slice(0, 7);
      buckets[key] = (buckets[key] || 0) + Number(t.amount || 0);
    });

  const entries = Object.entries(buckets).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "16px sans-serif";
    ctx.fillText("ยังไม่มีข้อมูลรายจ่าย", 20, H / 2);
    return;
  }

  const maxVal = Math.max(...entries.map(([, v]) => v), 1);
  const padL = 20, padR = 20, padT = 20, padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const barW = Math.min(80, plotW / entries.length - 12);

  entries.forEach(([label, val], i) => {
    const x = padL + (i + 0.5) * (plotW / entries.length) - barW / 2;
    const h = Math.max(4, (val / maxVal) * plotH);
    const y = padT + plotH - h;
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(x, y, barW, h);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px sans-serif";
    ctx.fillText(label, x, H - 12);
    ctx.fillText(Math.round(val).toString(), x, Math.max(14, y - 6));
  });
}

function drawParetoChart() {
  const canvas = $("paretoCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const byCat = {};
  state.transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      const k = String(t.category_l1 || "อื่นๆ").trim();
      byCat[k] = (byCat[k] || 0) + Number(t.amount || 0);
    });

  const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "16px sans-serif";
    ctx.fillText("ยังไม่มีข้อมูลรายจ่าย", 20, H / 2);
    return;
  }

  const maxVal = entries[0][1] || 1;
  const padL = 20, padR = 20, padT = 20, padB = 40;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const barW = Math.min(70, plotW / entries.length - 10);

  entries.forEach(([label, val], i) => {
    const x = padL + (i + 0.5) * (plotW / entries.length) - barW / 2;
    const h = Math.max(4, (val / maxVal) * plotH);
    const y = padT + plotH - h;
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(x, y, barW, h);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px sans-serif";
    ctx.fillText(label.slice(0, 8), x, H - 14);
  });
}

function renderDashboard() {
  const tx = state.transactions;
  const income = tx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount || 0), 0);
  const expense = tx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount || 0), 0);
  const net = income - expense;

  const latestCc = state.ccSummary.length ? state.ccSummary[state.ccSummary.length - 1] : null;
  const ccDue = Number(latestCc?.outstanding_balance ?? latestCc?.balance ?? 0);

  const budgetByCat = {};
  state.categories
    .filter((c) => String(c.type || "expense") === "expense" && isActiveFlag(c.is_active))
    .forEach((c) => {
      const key = String(c.level1 || "อื่นๆ").trim();
      budgetByCat[key] = (budgetByCat[key] || 0) + Number(c.monthly_budget || 0);
    });

  const priority = ["อาหาร", "เครื่องดื่ม"];
  const entries = Object.entries(budgetByCat).sort(([a], [b]) => {
    const ia = priority.indexOf(a);
    const ib = priority.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b, "th");
  });

  const totalBudget = entries.reduce((s, [, b]) => s + b, 0);

  $("kpiIncome").textContent = fmtBath(income);
  $("kpiExpense").textContent = fmtBath(expense);
  $("kpiNet").textContent = fmtBath(net);
  $("kpiCcDue").textContent = fmtBath(ccDue);
  $("kpiBudgetLeft").textContent = fmtBath(totalBudget - expense);

  const budgetList = $("budgetList");
  if (budgetList) {
    budgetList.innerHTML = entries.map(([cat, bud]) => {
      const spent = tx
        .filter((t) => t.type === "expense" && String(t.category_l1 || "").trim() === cat)
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      const pct = bud > 0 ? Math.min(100, (spent / bud) * 100) : 0;
      const barColor = spent > bud && bud > 0 ? "#ef4444" : "#38bdf8";
      return `
        <div>
          <div class="row-between"><span>${cat}</span><span>${fmtBath(spent)} / ${fmtBath(bud)}</span></div>
          <div class="progress-wrap"><div class="progress-bar" style="width:${pct}%; background:${barColor};"></div></div>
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
    const byPay = {};
    state.transactions
      .filter((t) => t.type === "expense")
      .forEach((t) => {
        const k = t.payment_method || "cash";
        byPay[k] = (byPay[k] || 0) + Number(t.amount || 0);
      });
    const entries = Object.entries(byPay);
    payBox.innerHTML = entries.length
      ? entries.map(([k, v]) => `<div class="row-between"><span>${k}</span><strong>${fmtBath(v)}</strong></div>`).join("")
      : `<p class="muted">ยังไม่มีข้อมูล</p>`;
  }

  const ccBox = $("ccSummaryBox");
  if (ccBox) {
    if (!state.ccSummary.length) {
      ccBox.textContent = "ยังไม่มีรอบบิลบัตรเครดิต";
    } else {
      const last = state.ccSummary[state.ccSummary.length - 1];
      ccBox.innerHTML = `
        <div class="row-between"><span>ยอดใช้จ่ายรอบล่าสุด</span><strong>${fmtBath(last.spent_total)}</strong></div>
        <div class="row-between"><span>ชำระแล้ว</span><strong>${fmtBath(last.paid_total)}</strong></div>
        <div class="row-between"><span>ค้างชำระ</span><strong>${fmtBath(last.outstanding_balance)}</strong></div>
        <div class="row-between"><span>สถานะ</span><strong>${last.status || "-"}</strong></div>
      `;
    }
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
    .filter((t) => {
      if (!q) return true;
      return `${t.category_l1} ${t.category_l2} ${t.note}`.toLowerCase().includes(q);
    });

  list.innerHTML = rows.length
    ? rows.map((t) => `
      <div class="card" style="padding:12px;">
        <div class="row-between">
          <div>
            <strong>${t.category_l1 || "อื่นๆ"}</strong>
            <div class="muted">${t.note || "-"} · ${normalizeDate(t.date)} · ${t.payment_method || "cash"}</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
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
      <div class="row-between">
        <span><strong>${c.level1}</strong> · ${c.level2 || "-"} (${c.type})</span>
        <span>${fmtBath(c.monthly_budget)}</span>
      </div>
    `).join("");
  }
  const urlEl = $("apiUrlText");
  if (urlEl) urlEl.textContent = API_URL;
}

function renderAll() {
  renderFormCategories();
  renderPreview();
  renderDashboard();
  renderAnalytics();
  renderHistory();
  renderSettings();
}

function exportCsv() {
  const headers = ["date", "type", "amount", "payment_method", "category_l1", "category_l2", "note"];
  const lines = [headers.join(",")];
  state.transactions.forEach((t) => {
    lines.push(headers.map((h) => `"${String(t[h] ?? "").replace(/"/g, '""')}"`).join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `personal-finance-${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function bindEvents() {
  // เปลี่ยนแท็บเมนูล่าง (data-view)
  document.querySelectorAll(".bottom-nav button[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.view;
      document.querySelectorAll(".bottom-nav button").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${target}`));
      if (target === "dashboard") drawTrendChart();
      if (target === "analytics") drawParetoChart();
    });
  });

  $("btnRefresh")?.addEventListener("click", () => syncFromSheet(true));
  $("formType")?.addEventListener("change", renderFormCategories);
  $("trendGranularity")?.addEventListener("change", drawTrendChart);
  $("searchInput")?.addEventListener("input", renderHistory);
  $("filterType")?.addEventListener("change", renderHistory);
  $("btnExportCsv")?.addEventListener("click", exportCsv);

  $("btnParse")?.addEventListener("click", () => {
    const drafts = parseQuickEntry($("quickInput")?.value || "");
    if (!drafts.length) {
      alert("ไม่พบตัวเลข ลองพิมพ์เช่น ค่าข้าว 60 หรือ กาแฟ 50+60");
      return;
    }
    state.pendingDrafts = drafts;
    renderPreview();
  });

  $("btnClearInput")?.addEventListener("click", () => {
    if ($("quickInput")) $("quickInput").value = "";
    state.pendingDrafts = [];
    renderPreview();
  });

  $("btnSavePreview")?.addEventListener("click", async () => {
    const btn = $("btnSavePreview");
    if (!state.pendingDrafts.length) return;
    btn.disabled = true;
    btn.textContent = "กำลังบันทึก...";
    try {
      for (const d of state.pendingDrafts) {
        await postTransaction({
          date: d.date,
          type: d.type,
          amount: d.amount,
          payment_method: d.payment_method,
          category_l1: d.category_l1,
          category_l2: d.category_l2,
          note: d.note,
          raw_input: d.raw_input
        });
      }
      state.pendingDrafts = [];
      if ($("quickInput")) $("quickInput").value = "";
      renderPreview();
      await syncFromSheet(true);
    } catch (err) {
      alert("บันทึกไม่สำเร็จ: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "ยืนยันบันทึกลง Sheets";
    }
  });

  $("txForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      date: $("formDate")?.value || todayISO(),
      type: $("formType")?.value || "expense",
      amount: Number($("formAmount")?.value || 0),
      payment_method: $("formPayment")?.value || "cash",
      category_l1: $("formCatL1")?.value || "อาหาร",
      category_l2: $("formCatL2")?.value || "",
      note: $("formNote")?.value || "",
      raw_input: $("formNote")?.value || ""
    };
    if (payload.amount <= 0) return;

    try {
      await postTransaction(payload);
      e.target.reset();
      if ($("formDate")) $("formDate").value = todayISO();
      renderFormCategories();
      await syncFromSheet(true);
    } catch (err) {
      alert("บันทึกไม่สำเร็จ: " + err.message);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  if ($("formDate")) $("formDate").value = todayISO();
  loadCache();
  bindEvents();
  renderAll();
  syncFromSheet(true);
});
