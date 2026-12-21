const API_URL =
  "https://script.google.com/macros/s/AKfycbyDe3kQkmB09CycmLK0jAkAVCMpMZOl40pgXD_cqsW3W1cNfxteSlinF1jzUvOBp0IU8w/exec";

const STORAGE_KEY = "pf_pwa_cache_v1";

const DEFAULT_CATEGORIES = [
  { cat_id: "CAT-01", level1: "อาหาร", level2: "ข้าวราดแกง/ตามสั่ง", type: "expense", monthly_budget: 5000, keywords_csv: "ข้าว,กะเพรา,ก๋วยเตี๋ยว,อาหาร,มื้อ,ตามสั่ง,หมูกรอบ,ผัดไทย", is_active: true },
  { cat_id: "CAT-02", level1: "เครื่องดื่ม", level2: "กาแฟ/เครื่องดื่ม", type: "expense", monthly_budget: 1000, keywords_csv: "กาแฟ,ชา,น้ำ,นม,โอเลี้ยง,อเมซอน,คาเฟ่,เครื่องดื่ม", is_active: true },
  { cat_id: "CAT-03", level1: "การเดินทาง", level2: "รถโดยสาร/วิน/แกร็บ", type: "expense", monthly_budget: 1500, keywords_csv: "grab,แกร็บ,วิน,bts,mrt,รถเมล์,ทางด่วน,ค่ารถ", is_active: true },
  { cat_id: "CAT-04", level1: "ที่อยู่อาศัย", level2: "ค่าเช่า/ค่าน้ำไฟ", type: "expense", monthly_budget: 5000, keywords_csv: "หอ,ค่าเช่า,ค่าน้ำ,ค่าไฟ,wifi,เน็ต", is_active: true },
  { cat_id: "CAT-05", level1: "รถยนต์", level2: "น้ำมัน/ซ่อมบำรุง", type: "expense", monthly_budget: 13000, keywords_csv: "น้ำมัน,ปั๊ม,ยาง,ล้างรถ,ประกันรถ,ซ่อมรถ", is_active: true },
  { cat_id: "CAT-06", level1: "อื่นๆ", level2: "เบ็ดเตล็ด", type: "expense", monthly_budget: 700, keywords_csv: "อื่นๆ,ของใช้,จุกจิก", is_active: true },
  { cat_id: "CAT-07", level1: "เงินเดือน", level2: "รายได้หลัก", type: "income", monthly_budget: 0, keywords_csv: "เงินเดือน,โบนัส,รับเงิน,รายได้", is_active: true },
  { cat_id: "CAT-08", level1: "ชำระบัตรเครดิต", level2: "จ่ายยอดบัตร", type: "cc_payment", monthly_budget: 0, keywords_csv: "จ่ายบัตร,ชำระบัตร,cc,บัตรเครดิต", is_active: true }
];

const state = {
  transactions: [],
  categories: [...DEFAULT_CATEGORIES],
  ccConfig: [],
  ccSummary: [],
  auditLogs: [],
  pendingDrafts: [],
  lastSync: null
};

const fmtBath = (n) =>
  "฿" + Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 0 });

function isActiveFlag(val) {
  if (val === false) return false;
  const s = String(val ?? "true").trim().toLowerCase();
  return s !== "false" && s !== "0" && s !== "no" && s !== "inactive";
}

function makeReqId() {
  return "req_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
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
  const el = document.getElementById("syncStatus");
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

    state.ccConfig = Array.isArray(json.cc_Config) ? json.cc_Config : [];
    state.ccSummary = Array.isArray(json.cc_Summary) ? json.cc_Summary : [];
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

function getExpenseLevel1List() {
  const set = new Set();
  state.categories
    .filter((c) => String(c.type || "expense") === "expense" && isActiveFlag(c.is_active))
    .forEach((c) => {
      const l1 = String(c.level1 || "").trim();
      if (l1) set.add(l1);
    });
  if (!set.size) {
    ["อาหาร", "เครื่องดื่ม", "การเดินทาง", "ที่อยู่อาศัย", "รถยนต์", "อื่นๆ"].forEach((x) => set.add(x));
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

  if (/กาแฟ|ชา|นม|น้ำ|โกโก้|มัทฉะ|อเมริกาโน่|ลาเต้|คาเฟ่/.test(q)) {
    return { level1: "เครื่องดื่ม", level2: "กาแฟ/เครื่องดื่ม" };
  }
  if (/ข้าว|กะเพรา|ก๋วยเตี๋ยว|หมู|ไก่|กุ้ง|มื้อ|ตามสั่ง|แกง|ผัด/.test(q)) {
    return { level1: "อาหาร", level2: "ข้าวราดแกง/ตามสั่ง" };
  }

  const fallback = pool[0];
  return {
    level1: fallback ? String(fallback.level1 || "อื่นๆ").trim() : "อื่นๆ",
    level2: fallback ? String(fallback.level2 || "").trim() : ""
  };
}

function parseQuickEntry(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return [];

  const exprMatch = text.match(/(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)+)/);
  if (exprMatch) {
    const parts = exprMatch[1].split("+").map((s) => Number(s.trim())).filter((n) => n > 0);
    const label = text.replace(exprMatch[1], "").trim();
    const matched = matchCategoryByText(label || text, "expense");
    return parts.map((amt, idx) => ({
      id: "draft_" + Date.now() + "_" + idx,
      date: new Date().toISOString().slice(0, 10),
      type: "expense",
      amount: amt,
      category_l1: matched.level1,
      category_l2: matched.level2,
      note: label || text,
      payment_method: "cash",
      card_id: ""
    }));
  }

  const numMatch = text.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return [];
  const amt = Number(numMatch[1]);
  const isCcPay = /จ่ายบัตร|ชำระบัตร|cc/i.test(text);
  const isIncome = /เงินเดือน|รับเงิน|โบนัส|รายได้/.test(text);
  const type = isCcPay ? "cc_payment" : isIncome ? "income" : "expense";
  const matched = matchCategoryByText(text, type);

  return [{
    id: "draft_" + Date.now(),
    date: new Date().toISOString().slice(0, 10),
    type,
    amount: amt,
    category_l1: type === "expense" ? matched.level1 : type === "income" ? "เงินเดือน" : "ชำระบัตรเครดิต",
    category_l2: matched.level2,
    note: text,
    payment_method: isCcPay ? "transfer" : "cash",
    card_id: ""
  }];
}

function renderCategorySelects() {
  const sel = document.getElementById("categoryL1");
  if (!sel) return;
  const list = getExpenseLevel1List();
  const prev = sel.value;
  sel.innerHTML = list.map((cat) => `<option value="${cat}">${cat}</option>`).join("");
  if (prev && list.includes(prev)) sel.value = prev;
}

function renderPreviewChips() {
  const box = document.getElementById("previewList");
  if (!box) return;
  const cats = getExpenseLevel1List();

  box.innerHTML = state.pendingDrafts.map((d, i) => `
    <div class="preview-chip">
      <span>${d.note} · <b>${fmtBath(d.amount)}</b></span>
      <select data-draft-idx="${i}" class="draft-cat-select">
        ${cats.map((c) => `<option value="${c}" ${c === d.category_l1 ? "selected" : ""}>${c}</option>`).join("")}
      </select>
      <button type="button" data-save-draft="${i}">บันทึก</button>
    </div>
  `).join("");

  box.querySelectorAll(".draft-cat-select").forEach((el) => {
    el.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.draftIdx);
      if (state.pendingDrafts[idx]) {
        state.pendingDrafts[idx].category_l1 = e.target.value;
      }
    });
  });

  box.querySelectorAll("[data-save-draft]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const idx = Number(e.target.dataset.saveDraft);
      const draft = state.pendingDrafts[idx];
      if (!draft) return;
      btn.disabled = true;
      btn.textContent = "...";
      try {
        await postTransaction(draft);
        state.pendingDrafts.splice(idx, 1);
        renderPreviewChips();
        await syncFromSheet(true);
      } catch (err) {
        alert("บันทึกไม่สำเร็จ: " + err.message);
        btn.disabled = false;
        btn.textContent = "บันทึก";
      }
    });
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

  const totalBudget = entries.reduce((s, [, bud]) => s + bud, 0);

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText("kpiIncome", fmtBath(income));
  setText("kpiExpense", fmtBath(expense));
  setText("kpiNet", (net < 0 ? "-฿" + Math.abs(net).toLocaleString("th-TH") : fmtBath(net)));
  setText("kpiCcDue", fmtBath(ccDue));
  setText("kpiBudgetLeft", fmtBath(totalBudget - expense));

  const budgetList = document.getElementById("budgetList");
  if (!budgetList) return;

  budgetList.innerHTML = entries.map(([cat, bud]) => {
    const spent = tx
      .filter((t) => t.type === "expense" && String(t.category_l1 || "").trim() === cat)
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const pct = bud > 0 ? Math.min(100, (spent / bud) * 100) : 0;
    const barColor = spent > bud && bud > 0 ? "#ef4444" : "#38bdf8";
    return `
      <div class="budget-row">
        <div class="row-between"><span>${cat}</span><span>${fmtBath(spent)} / ${fmtBath(bud)}</span></div>
        <div class="progress-wrap"><div class="progress-bar" style="width:${pct}%; background:${barColor};"></div></div>
      </div>
    `;
  }).join("");
}

function renderHistory() {
  const list = document.getElementById("historyList");
  if (!list) return;
  const rows = [...state.transactions].slice(-30).reverse();
  list.innerHTML = rows.map((t) => `
    <div class="tx-item">
      <div>
        <b>${t.category_l1 || "อื่นๆ"}</b> · <span>${t.note || "-"}</span>
        <div class="muted">${String(t.date || "").slice(0, 10)} · ${t.type}</div>
      </div>
      <div class="tx-amt">${t.type === "income" ? "+" : "-"}${fmtBath(t.amount)}</div>
    </div>
  `).join("");
}

function renderAll() {
  renderCategorySelects();
  renderDashboard();
  renderHistory();
}

function bindEvents() {
  document.getElementById("btnRefresh")?.addEventListener("click", () => syncFromSheet(true));

  document.getElementById("btnParse")?.addEventListener("click", () => {
    const input = document.getElementById("quickInput");
    const drafts = parseQuickEntry(input?.value || "");
    if (!drafts.length) {
      alert("ไม่พบตัวเลขในข้อความ ลองพิมพ์เช่น 'ข้าว 60' หรือ '50+60+30 กาแฟ'");
      return;
    }
    state.pendingDrafts = drafts;
    renderPreviewChips();
  });

  document.getElementById("txForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const type = document.getElementById("txType")?.value || "expense";
    const amount = Number(document.getElementById("txAmount")?.value || 0);
    const category_l1 = document.getElementById("categoryL1")?.value || "อื่นๆ";
    const note = document.getElementById("txNote")?.value || "";
    const date = document.getElementById("txDate")?.value || new Date().toISOString().slice(0, 10);
    if (amount <= 0) return;

    await postTransaction({ date, type, amount, category_l1, category_l2: "", note, payment_method: "cash", card_id: "" });
    e.target.reset();
    await syncFromSheet(true);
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
