const API_URL = "https://script.google.com/macros/s/AKfycbyDe3kQkmB09CycmLK0jAkAVCMpMZOl40pgXD_cqsW3W1cNfxteSlinF1jzUvOBp0IU8w/exec";

const state = {
  transactions: [],
  categories: [],
  ccConfig: null,
  ccSummary: [],
  previewItems: []
};

document.getElementById("apiUrlText").textContent = API_URL;
document.getElementById("formDate").value = new Date().toISOString().slice(0, 10);

// ===== Navigation =====
document.querySelectorAll(".bottom-nav button").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".bottom-nav button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const view = btn.dataset.view;
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${view}`));
    if (view === "dashboard") renderDashboard();
    if (view === "analytics") renderAnalytics();
    if (view === "history") renderHistory();
  });
});

// ===== Safe Math (+ / - only) =====
function evalSimpleMath(expr) {
  const cleaned = expr.replace(/\s+/g, "");
  if (!/^[0-9]+([+-][0-9]+)*(\.[0-9]+)?$/.test(cleaned)) return null;
  const tokens = cleaned.match(/[+-]?[0-9]+(?:\.[0-9]+)?/g);
  if (!tokens) return null;
  return tokens.reduce((acc, t) => acc + Number(t), 0);
}

// ===== Simple Levenshtein for Fuzzy Typo Match (e.g. ค่าข่าว -> ค่าข้าว) =====
function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function matchCategory(rawText) {
  const text = rawText.toLowerCase();
  const activeCats = state.categories.filter(c => String(c.is_active).toLowerCase() !== "false");

  // 1. Keyword match
  for (const cat of activeCats) {
    const kws = String(cat.keywords_csv || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    if (kws.some(k => text.includes(k))) {
      return { cat, matchedBy: "keyword" };
    }
  }

  // 2. Fuzzy match against keywords
  let best = null;
  let bestScore = Infinity;
  for (const cat of activeCats) {
    const kws = String(cat.keywords_csv || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    for (const k of kws) {
      const dist = levenshtein(text.slice(0, Math.max(k.length, 2)), k);
      const norm = dist / Math.max(k.length, 1);
      if (norm < bestScore) {
        bestScore = norm;
        best = cat;
      }
    }
  }
  if (best && bestScore <= 0.45) {
    return { cat: best, matchedBy: "fuzzy" };
  }

  return {
    cat: { level1: "อื่นๆ", level2: "", type: "expense" },
    matchedBy: "fallback"
  };
}

function parseQuickText(raw) {
  const chunks = raw.split(/\n|;/).map(s => s.trim()).filter(Boolean);
  const today = new Date().toISOString().slice(0, 10);

  return chunks.map((chunk, idx) => {
    const mathMatch = chunk.match(/([0-9]+(?:\s*[+-]\s*[0-9]+)*(?:\.[0-9]+)?)\s*$/);
    const amount = mathMatch ? evalSimpleMath(mathMatch[1]) : 0;
    const label = mathMatch ? chunk.slice(0, mathMatch.index).trim() : chunk;
    const { cat, matchedBy } = matchCategory(label || chunk);

    let type = cat.type || "expense";
    let payment_method = "cash";
    if (type === "cc_payment" || /จ่ายบัตร|ชำระบัตร|cc/i.test(chunk)) {
      type = "cc_payment";
      payment_method = "transfer";
    }

    return {
      client_req_id: `REQ-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      date: today,
      type,
      amount: Number(amount) || 0,
      payment_method,
      category_l1: cat.level1 || "อื่นๆ",
      category_l2: cat.level2 || "",
      note: label || chunk,
      raw_input: chunk,
      matchedBy
    };
  });
}

function renderPreview() {
  const box = document.getElementById("previewBox");
  const list = document.getElementById("previewList");
  const count = document.getElementById("previewCount");

  if (!state.previewItems.length) {
    box.classList.add("hidden");
    return;
  }
  box.classList.remove("hidden");
  count.textContent = `${state.previewItems.length} รายการ`;
  list.innerHTML = "";

  const l1Options = [...new Set(state.categories.map(c => c.level1).concat(["อื่นๆ"]))];

  state.previewItems.forEach((item, i) => {
    const el = document.createElement("div");
    el.className = "preview-item";
    el.innerHTML = `
      <div class="row-between">
        <strong>${item.note || item.raw_input}</strong>
        <span class="badge">${item.matchedBy}</span>
      </div>
      <div class="grid-2">
        <input type="number" step="0.01" value="${item.amount}" data-i="${i}" data-f="amount" />
        <select data-i="${i}" data-f="payment_method">
          <option value="cash" ${item.payment_method === "cash" ? "selected" : ""}>เงินสด</option>
          <option value="transfer" ${item.payment_method === "transfer" ? "selected" : ""}>โอนเงิน</option>
          <option value="credit" ${item.payment_method === "credit" ? "selected" : ""}>บัตรเครดิต</option>
        </select>
        <select data-i="${i}" data-f="category_l1">
          ${l1Options.map(o => `<option value="${o}" ${o === item.category_l1 ? "selected" : ""}>${o}</option>`).join("")}
        </select>
        <select data-i="${i}" data-f="type">
          <option value="expense" ${item.type === "expense" ? "selected" : ""}>รายจ่าย</option>
          <option value="income" ${item.type === "income" ? "selected" : ""}>รายรับ</option>
          <option value="cc_payment" ${item.type === "cc_payment" ? "selected" : ""}>จ่ายบัตร</option>
        </select>
      </div>
    `;
    list.appendChild(el);
  });

  list.querySelectorAll("[data-i]").forEach(ctrl => {
    ctrl.addEventListener("change", e => {
      const idx = Number(e.target.dataset.i);
      const field = e.target.dataset.f;
      state.previewItems[idx][field] = field === "amount" ? Number(e.target.value) : e.target.value;
    });
  });
}

// ===== API Calls =====
async function fetchInit() {
  setStatus("กำลังซิงก์...");
  try {
    const res = await fetch(`${API_URL}?action=init`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "API error");
    state.transactions = data.transactions || [];
    state.categories = data.categories || [];
    state.ccConfig = data.ccConfig || null;
    state.ccSummary = data.ccSummary || [];
    populateCategorySelects();
    renderSettings();
    setStatus(`ซิงก์แล้ว (${state.transactions.length} รายการ)`);
  } catch (err) {
    setStatus(`ซิงก์ไม่สำเร็จ: ${err.message}`);
  }
}

async function postAction(payload) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

function setStatus(msg) {
  document.getElementById("syncStatus").textContent = msg;
}

function populateCategorySelects() {
  const sel = document.getElementById("formCatL1");
  const l1s = [...new Set(state.categories.map(c => c.level1).concat(["อื่นๆ"]))];
  sel.innerHTML = l1s.map(l => `<option value="${l}">${l}</option>`).join("");
}

// ===== Event Listeners =====
document.getElementById("btnRefresh").addEventListener("click", fetchInit);
document.getElementById("btnParse").addEventListener("click", () => {
  const raw = document.getElementById("quickInput").value;
  state.previewItems = parseQuickText(raw);
  renderPreview();
});
document.getElementById("btnClearInput").addEventListener("click", () => {
  document.getElementById("quickInput").value = "";
  state.previewItems = [];
  renderPreview();
});

document.getElementById("btnSavePreview").addEventListener("click", async () => {
  if (!state.previewItems.length) return;
  setStatus("กำลังบันทึก...");
  const res = await postAction({
    action: "add_transactions",
    client_req_id: `BATCH-${Date.now()}`,
    items: state.previewItems
  });
  if (res.ok) {
    alert(`บันทึกสำเร็จ (เพิ่ม ${res.added.length}, กันซ้ำ ${res.skipped.length})`);
    document.getElementById("quickInput").value = "";
    state.previewItems = [];
    renderPreview();
    await fetchInit();
  } else {
    alert(`ผิดพลาด: ${res.error}`);
    setStatus("บันทึกไม่สำเร็จ");
  }
});

document.getElementById("txForm").addEventListener("submit", async e => {
  e.preventDefault();
  const item = {
    client_req_id: `FORM-${Date.now()}`,
    date: document.getElementById("formDate").value,
    type: document.getElementById("formType").value,
    amount: Number(document.getElementById("formAmount").value),
    payment_method: document.getElementById("formPayment").value,
    category_l1: document.getElementById("formCatL1").value,
    category_l2: document.getElementById("formCatL2").value.trim(),
    note: document.getElementById("formNote").value.trim(),
    raw_input: "form"
  };
  const res = await postAction({ action: "add_transactions", client_req_id: item.client_req_id, items: [item] });
  if (res.ok) {
    e.target.reset();
    document.getElementById("formDate").value = new Date().toISOString().slice(0, 10);
    await fetchInit();
  } else {
    alert(res.error);
  }
});

// ===== Rendering =====
const fmtBath = n => `฿${Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;

function renderDashboard() {
  const income = state.transactions.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount || 0), 0);
  const expense = state.transactions.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount || 0), 0);
  const ccPayment = state.transactions.filter(t => t.type === "cc_payment").reduce((s, t) => s + Number(t.amount || 0), 0);
  const net = income - expense - ccPayment;
  const ccDue = state.ccSummary[0]?.outstanding_balance ?? 0;

  const budgetByCat = {};
  state.categories.filter(c => c.type === "expense").forEach(c => {
    budgetByCat[c.level1] = (budgetByCat[c.level1] || 0) + Number(c.monthly_budget || 0);
  });
  const totalBudget = Object.values(budgetByCat).reduce((a, b) => a + b, 0);

  document.getElementById("kpiIncome").textContent = fmtBath(income);
  document.getElementById("kpiExpense").textContent = fmtBath(expense);
  document.getElementById("kpiNet").textContent = fmtBath(net);
  document.getElementById("kpiCcDue").textContent = fmtBath(ccDue);
  document.getElementById("kpiBudgetLeft").textContent = fmtBath(totalBudget - expense);

  const budgetList = document.getElementById("budgetList");
  budgetList.innerHTML = Object.entries(budgetByCat).map(([cat, bud]) => {
    const spent = state.transactions
      .filter(t => t.type === "expense" && t.category_l1 === cat)
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const pct = bud > 0 ? Math.min(100, (spent / bud) * 100) : 0;
    return `<div><div class="row-between"><span>${cat}</span><span>${fmtBath(spent)} / ${fmtBath(bud)}</span></div>
      <div class="progress-wrap"><div class="progress-bar" style="width:${pct}%"></div></div></div>`;
  }).join("");

  drawTrendChart();
}

function drawTrendChart() {
  const canvas = document.getElementById("trendCanvas");
  const ctx = canvas.getContext("2d");
  const gran = document.getElementById("trendGranularity").value;
  const map = {};

  state.transactions.filter(t => t.type === "expense").forEach(t => {
    const d = String(t.date || "");
    const key = gran === "year" ? d.slice(0, 4) : gran === "month" ? d.slice(0, 7) : d.slice(0, 10);
    if (!key) return;
    map[key] = (map[key] || 0) + Number(t.amount || 0);
  });

  const keys = Object.keys(map).sort().slice(-8);
  const vals = keys.map(k => map[k]);
  drawBarCanvas(ctx, canvas.width, canvas.height, keys, vals, "#38bdf8");
}

function renderAnalytics() {
  const byCat = {};
  state.transactions.filter(t => t.type === "expense").forEach(t => {
    const k = t.category_l1 || "อื่นๆ";
    byCat[k] = (byCat[k] || 0) + Number(t.amount || 0);
  });
  const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const canvas = document.getElementById("paretoCanvas");
  drawBarCanvas(canvas.getContext("2d"), canvas.width, canvas.height, sorted.map(x => x[0]), sorted.map(x => x[1]), "#22c55e");

  const byPay = {};
  state.transactions.filter(t => t.type === "expense").forEach(t => {
    const k = t.payment_method || "cash";
    byPay[k] = (byPay[k] || 0) + Number(t.amount || 0);
  });
  document.getElementById("paymentBreakdown").innerHTML = Object.entries(byPay)
    .map(([k, v]) => `<div class="tx-row"><span>${k}</span><strong>${fmtBath(v)}</strong></div>`).join("") || "ไม่มีข้อมูล";

  const sum = state.ccSummary[0];
  document.getElementById("ccSummaryBox").innerHTML = sum
    ? `รอบ: ${sum.cycle_key} | ใช้ไป: ${fmtBath(sum.spent_total)} | ชำระแล้ว: ${fmtBath(sum.paid_total)} | ค้างชำระ: <strong>${fmtBath(sum.outstanding_balance)}</strong> | ครบกำหนด: ${sum.due_date}`
    : "ยังไม่มีข้อมูลสรุปบัตรเครดิต";
}

function drawBarCanvas(ctx, w, h, labels, values, color) {
  ctx.clearRect(0, 0, w, h);
  if (!values.length) return;
  const max = Math.max(...values, 1);
  const pad = 28;
  const barW = (w - pad * 2) / values.length;

  values.forEach((v, i) => {
    const bh = ((h - pad * 2) * v) / max;
    const x = pad + i * barW + 6;
    const y = h - pad - bh;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(8, barW - 12), bh);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px sans-serif";
    ctx.fillText(String(labels[i]).slice(0, 10), x, h - 8);
  });
}

function renderHistory() {
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const type = document.getElementById("filterType").value;
  const rows = state.transactions.filter(t => {
    const okType = type === "all" || t.type === type;
    const okQ = !q || `${t.note} ${t.category_l1} ${t.category_l2}`.toLowerCase().includes(q);
    return okType && okQ;
  });

  const list = document.getElementById("txList");
  list.innerHTML = rows.map(t => `
    <div class="tx-row">
      <div>
        <strong>${t.note || t.category_l1}</strong>
        <div class="muted">${t.date} · ${t.type} · ${t.payment_method} · ${t.category_l1}</div>
      </div>
      <div class="row-between">
        <strong>${fmtBath(t.amount)}</strong>
        <button class="btn-danger" onclick="deleteTx('${t.tx_id}')">ลบ</button>
      </div>
    </div>
  `).join("") || `<div class="card muted">ไม่พบรายการ</div>`;
}

window.deleteTx = async function(txId) {
  if (!confirm("ลบรายการนี้ใช่ไหม?")) return;
  const res = await postAction({ action: "delete_transaction", tx_id: txId, client_req_id: `DEL-${Date.now()}` });
  if (res.ok) await fetchInit();
  else alert(res.error);
};

document.getElementById("searchInput").addEventListener("input", renderHistory);
document.getElementById("filterType").addEventListener("change", renderHistory);
document.getElementById("trendGranularity").addEventListener("change", drawTrendChart);

document.getElementById("btnExportCsv").addEventListener("click", () => {
  const headers = ["tx_id", "date", "type", "amount", "payment_method", "category_l1", "category_l2", "note"];
  const lines = [headers.join(",")].concat(
    state.transactions.map(t => headers.map(h => `"${String(t[h] ?? "").replace(/"/g, '""')}"`).join(","))
  );
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `transactions_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

function renderSettings() {
  document.getElementById("categoryList").innerHTML = state.categories
    .map(c => `<div class="tx-row"><span>${c.level1} / ${c.level2 || "-"}</span><span class="badge">${c.type} · งบ ${fmtBath(c.monthly_budget)}</span></div>`)
    .join("");
}

fetchInit();