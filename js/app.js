/*
 * app.js
 * Logika antarmuka: data, kontrol, grafik SVG, tabel, dan penyimpanan preferensi.
 */
// ================= ANTARMUKA =================
const $ = id => document.getElementById(id);
const KEY = "galon-demo-v2";
const MONTHS = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const MODEL_NAME = {hw: "Holt-Winters aditif", holt: "Holt linear", ses: "SES", naive: "Naive musiman"};
const DEF = {a: 0.05, b: 0.05, g: 0.55};

const state = {
  src: "default", y: Y0.slice(), sy: 2023, sm: 0,
  model: "hw", a: DEF.a, b: DEF.b, g: DEF.g, h: 6, pct: 0, tab: "fc"
};
let cmpCache = null;

const fmt = (v, d = 0) => (v === null || v === undefined || isNaN(v)) ? "-"
  : v.toLocaleString("id-ID", {minimumFractionDigits: d, maximumFractionDigits: d});
const labelOf = i => {
  const k = state.sm + i;
  return MONTHS[k % 12] + " " + (state.sy + Math.floor(k / 12));
};
const evalOK = () => state.y.length >= MIN_LEN_EVAL;
const hwOK = () => state.y.length >= MIN_LEN_HW;

function paramsUsed(model) {
  return {alpha: model !== "naive", beta: model === "hw" || model === "holt", gamma: model === "hw"};
}

function currentParams() { return {a: +$("a").value, b: +$("b").value, g: +$("g").value}; }

// ---- penyimpanan preferensi (aman bila diblokir) ----
function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify({model: state.model, a: state.a, b: state.b, g: state.g,
      h: state.h, pct: state.pct, tab: state.tab}));
  } catch (e) { /* penyimpanan tidak tersedia; abaikan */ }
}
function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (["hw","holt","ses","naive"].includes(s.model)) state.model = s.model;
    const clamp = (v, lo, hi, d) => (typeof v === "number" && v >= lo && v <= hi) ? v : d;
    state.a = clamp(s.a, 0.05, 0.95, DEF.a);
    state.b = clamp(s.b, 0.05, 0.95, DEF.b);
    state.g = clamp(s.g, 0.05, 0.95, DEF.g);
    state.h = clamp(s.h, 1, 12, 6);
    state.pct = clamp(s.pct, -30, 30, 0);
    if (["fc","comp","res","cmp"].includes(s.tab)) state.tab = s.tab;
  } catch (e) { /* data tersimpan rusak; pakai default */ }
}

// ---- pengaturan UI dari state ----
function syncControls() {
  $("src").value = state.src;
  $("model").value = state.model;
  $("a").value = state.a; $("b").value = state.b; $("g").value = state.g;
  $("h").value = state.h; $("pct").value = state.pct;
  $("sy").value = state.sy; $("sm").value = state.sm;
  const used = paramsUsed(state.model);
  $("a").disabled = !used.alpha; $("b").disabled = !used.beta; $("g").disabled = !used.gamma;
  $("best").disabled = state.model === "naive";
  $("ao").textContent = used.alpha ? state.a.toFixed(2) : "-";
  $("bo").textContent = used.beta ? state.b.toFixed(2) : "-";
  $("go").textContent = used.gamma ? state.g.toFixed(2) : "-";
  $("ho").textContent = state.h + " bulan";
  $("po").textContent = (state.pct > 0 ? "+" : "") + state.pct + "%";
  document.querySelectorAll("button.tab").forEach(btn => {
    btn.setAttribute("aria-selected", btn.dataset.tab === state.tab ? "true" : "false");
  });
  ["fc","comp","res","cmp"].forEach(t => $("tab-" + t).classList.toggle("hidden", t !== state.tab));
}

function monthOptions() {
  $("sm").innerHTML = MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join("");
}

function render() {
  syncControls();
  const y = state.y, n = y.length;
  const model = state.model;
  const h = state.h;
  const p = {a: state.a, b: state.b, g: state.g};

  // ramalan model pada seluruh data
  const full = fitModel(model, y, p, h);
  const factor = 1 + state.pct / 100;

  // evaluasi pada data uji (enam bulan terakhir)
  const train = y.slice(0, n - N_TEST), test = y.slice(n - N_TEST);
  let mt = null, sseTr = null, testPred = null;
  if (evalOK()) {
    const tf = fitModel(model, train, p, N_TEST);
    testPred = tf.forecast;
    mt = metrics(test, testPred);
    sseTr = sseOf(tf, train);
  }
  $("mae").textContent = mt ? fmt(mt.MAE, 1) : "-";
  $("rmse").textContent = mt ? fmt(mt.RMSE, 1) : "-";
  $("mape").textContent = mt ? fmt(mt.MAPE, 2) : "-";
  $("sse").textContent = sseTr !== null ? fmt(sseTr, 0) : "-";

  const warn = [];
  if (!evalOK()) warn.push(`Data hanya ${n} nilai. Evaluasi akurasi memerlukan minimal ${MIN_LEN_EVAL} nilai; ramalan tetap ditampilkan.`);
  if (model === "hw" && !hwOK()) warn.push("Holt-Winters memerlukan minimal 24 nilai. Silakan ganti model atau tambah data.");
  $("evalwarn").textContent = warn.join(" ");
  $("evalwarn").classList.toggle("hidden", warn.length === 0);

  $("splitnote").textContent = evalOK()
    ? `Garis putus-putus menandai awal data uji (${labelOf(n - N_TEST)}). Model: ${MODEL_NAME[model]}.`
    : `Model: ${MODEL_NAME[model]}.`;

  drawForecast(y, full, factor, h);
  renderForecastTable(full.forecast, factor);
  renderTestTable(test, testPred);
  renderComponents(model, y);
  renderResiduals(y, full);
  saveSettings();
}

function niceStep(lo, hi) {
  const span = hi - lo, raw = span / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const k of [1, 2, 5, 10]) if (k * mag >= raw) return k * mag;
  return 10 * mag;
}

function axes(W, H, pad, lo, hi, total, x, yv, labelEvery) {
  let s = "";
  const step = niceStep(lo, hi);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yv(v)}" y2="${yv(v)}" stroke="var(--border)"/>`;
    s += `<text x="${pad.l - 6}" y="${yv(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(v)}</text>`;
  }
  for (let i = 0; i < total; i += labelEvery) {
    s += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="var(--muted)">${labelOf(i)}</text>`;
  }
  return s;
}

function drawForecast(y, full, factor, h) {
  const W = 920, H = 360, pad = {l: 60, r: 16, t: 16, b: 34};
  const n = y.length, total = n + h;
  const fc = full.forecast.map(v => v * factor);
  const vals = [...y, ...fc, ...full.fitted.filter(v => !isNaN(v))];
  const lo = Math.floor((Math.min(...vals) - 80) / 100) * 100;
  const hi = Math.ceil((Math.max(...vals) + 80) / 100) * 100;
  const x = i => pad.l + (i / Math.max(total - 1, 1)) * (W - pad.l - pad.r);
  const yv = v => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const path = (arr, off = 0) => arr.map((v, i) => isNaN(v) ? null : [x(i + off), yv(v)]).filter(Boolean)
    .map((p, k) => (k ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");

  const labelEvery = total > 24 ? 6 : 3;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik aktual, fitted, dan ramalan">`;
  svg += axes(W, H, pad, lo, hi, total, x, yv, labelEvery);
  if (evalOK()) {
    const sx = x(n - N_TEST);
    svg += `<line x1="${sx}" x2="${sx}" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--muted)" stroke-dasharray="3 3"/>`;
  }
  svg += `<path d="${path(full.fitted)}" fill="none" stroke="var(--accent2)" stroke-width="2" stroke-dasharray="6 4"/>`;
  svg += `<path d="${path(y)}" fill="none" stroke="var(--accent)" stroke-width="2.2"/>`;
  svg += `<path d="${path(fc, n)}" fill="none" stroke="var(--accent3)" stroke-width="2.4"/>`;
  y.forEach((v, i) => svg += `<circle cx="${x(i)}" cy="${yv(v)}" r="2.3" fill="var(--accent)"/>`);
  fc.forEach((v, i) => svg += `<rect x="${x(n + i) - 3}" y="${yv(v) - 3}" width="6" height="6" fill="var(--accent3)"/>`);
  svg += `</svg>`;
  $("chart").innerHTML = svg;
}

function renderForecastTable(fc, factor) {
  let t = `<tr><th>Periode</th><th>Ramalan dasar</th><th>Ramalan skenario</th></tr>`;
  const n = state.y.length;
  fc.forEach((v, i) => {
    t += `<tr><td>${labelOf(n + i)}</td><td>${fmt(Math.round(v))}</td><td>${fmt(Math.round(v * factor))}</td></tr>`;
  });
  $("fc").innerHTML = t;
}

function renderTestTable(test, pred) {
  if (!pred) { $("tt").innerHTML = `<tr><td>Data kurang untuk evaluasi.</td></tr>`; return; }
  const n = state.y.length;
  let t = `<tr><th>Periode</th><th>Aktual</th><th>Ramalan</th><th>APE (%)</th></tr>`;
  test.forEach((v, i) => {
    const ape = Math.abs((v - pred[i]) / v) * 100;
    t += `<tr><td>${labelOf(n - N_TEST + i)}</td><td>${fmt(v)}</td><td>${fmt(pred[i], 1)}</td><td>${fmt(ape, 2)}</td></tr>`;
  });
  $("tt").innerHTML = t;
}

function miniChart(title, series, color, labelFn) {
  const W = 920, H = 150, pad = {l: 60, r: 16, t: 14, b: 26};
  const lo = Math.min(...series), hi = Math.max(...series);
  const pad2 = (hi - lo) * 0.08 || 1;
  const x = i => pad.l + (i / (series.length - 1)) * (W - pad.l - pad.r);
  const yv = v => pad.t + (1 - (v - (lo - pad2)) / ((hi + pad2) - (lo - pad2))) * (H - pad.t - pad.b);
  const d = series.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + yv(v).toFixed(1)).join(" ");
  let s = `<div><h2 style="font-size:.95rem">${title}</h2><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">`;
  s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yv(lo)}" y2="${yv(lo)}" stroke="var(--border)"/>`;
  s += `<text x="${pad.l - 6}" y="${yv(hi) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(hi, 0)}</text>`;
  s += `<text x="${pad.l - 6}" y="${yv(lo) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(lo, 0)}</text>`;
  for (let i = 0; i < series.length; i += 6) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--muted)">${labelFn(i)}</text>`;
  s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2"/></svg></div>`;
  return s;
}

function renderComponents(model, y) {
  const box = $("comp");
  if (model !== "hw") {
    box.innerHTML = `<p class="note">Dekomposisi level, tren, dan musiman hanya tersedia untuk Holt-Winters. Pilih model Holt-Winters pada bagian 2.</p>`;
    $("compnote").textContent = "";
    return;
  }
  const r = holtWinters(y, M, state.a, state.b, state.g, 0);
  const L = r.L.slice(M - 1), T = r.T.slice(M - 1), S = r.S.slice(M - 1);
  const off = M - 1;
  box.innerHTML = miniChart("Level (L_t)", L, "var(--accent)", i => labelOf(i + off))
    + miniChart("Tren (T_t): kenaikan per bulan", T, "var(--accent2)", i => labelOf(i + off))
    + miniChart("Musiman (S_t)", S, "var(--accent3)", i => labelOf(i + off));
  $("compnote").textContent = "Komponen dihitung dari bulan ke-12 (setelah inisialisasi).";
}

function renderResiduals(y, full) {
  const res = y.map((v, i) => isNaN(full.fitted[i]) ? null : v - full.fitted[i]);
  const idx = res.map((r, i) => r === null ? -1 : i).filter(i => i >= 0);
  if (idx.length === 0) { $("resid").innerHTML = `<p class="note">Tidak ada residual untuk model ini pada data yang tersedia.</p>`; return; }
  const W = 920, H = 260, pad = {l: 60, r: 16, t: 14, b: 40};
  const vals = idx.map(i => res[i]);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const pad2 = (hi - lo) * 0.1 || 1;
  const L0 = lo - pad2, H0 = hi + pad2;
  const x = i => pad.l + (i / (y.length - 1 || 1)) * (W - pad.l - pad.r);
  const yv = v => pad.t + (1 - (v - L0) / (H0 - L0)) * (H - pad.t - pad.b);
  const bw = Math.max(2, (W - pad.l - pad.r) / y.length * 0.6);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Residual model">`;
  const step = niceStep(L0, H0);
  for (let v = Math.ceil(L0 / step) * step; v <= H0; v += step) {
    s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yv(v)}" y2="${yv(v)}" stroke="var(--border)"/>`;
    s += `<text x="${pad.l - 6}" y="${yv(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(v)}</text>`;
  }
  s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yv(0)}" y2="${yv(0)}" stroke="var(--muted)"/>`;
  idx.forEach(i => {
    const top = Math.min(yv(0), yv(res[i])), hgt = Math.abs(yv(res[i]) - yv(0));
    s += `<rect x="${x(i) - bw / 2}" y="${top}" width="${bw}" height="${Math.max(hgt, 1)}" fill="${res[i] >= 0 ? "var(--accent)" : "var(--accent2)"}"/>`;
  });
  for (let i = 0; i < y.length; i += 6) s += `<text x="${x(i)}" y="${H - 14}" text-anchor="middle" font-size="10" fill="var(--muted)">${labelOf(i)}</text>`;
  s += `</svg>`;
  const rmse = Math.sqrt(vals.reduce((a, v) => a + v * v, 0) / vals.length);
  $("resid").innerHTML = s + `<p class="note">Residual dalam sampel: rata-rata ${fmt(vals.reduce((a, v) => a + v, 0) / vals.length, 1)} galon, RMSE ${fmt(rmse, 1)} galon.</p>`;
}

function renderComparison() {
  const y = state.y, n = y.length;
  if (!evalOK()) { $("cmptable").innerHTML = `<tr><td>Perbandingan memerlukan minimal ${MIN_LEN_EVAL} nilai.</td></tr>`; return; }
  const key = y.join(",") + "|" + state.sy + "|" + state.sm;
  if (!cmpCache || cmpCache.key !== key) {
    const train = y.slice(0, n - N_TEST), test = y.slice(n - N_TEST);
    const rows = [];
    for (const model of ["hw", "holt", "ses", "naive"]) {
      if (model === "hw" && n < MIN_LEN_HW) continue;
      let p = {a: DEF.a, b: DEF.b, g: DEF.g}, label = "-";
      if (model !== "naive") {
        const best = searchBest(model, train);
        p = best.p;
        label = model === "hw" ? `alpha=${p.a}, beta=${p.b}, gamma=${p.g}`
          : model === "holt" ? `alpha=${p.a}, beta=${p.b}` : `alpha=${p.a}`;
      }
      const pred = fitModel(model, train, p, N_TEST).forecast;
      rows.push({model, label, m: metrics(test, pred)});
    }
    rows.sort((u, v) => u.m.MAPE - v.m.MAPE);
    cmpCache = {key, rows};
  }
  let t = `<tr><th>Model</th><th>Parameter terbaik (latih)</th><th>MAE</th><th>RMSE</th><th>MAPE (%)</th></tr>`;
  cmpCache.rows.forEach((r, i) => {
    t += `<tr><td>${i === 0 ? "<strong>" : ""}${MODEL_NAME[r.model]}${i === 0 ? " (terbaik)</strong>" : ""}</td>`
      + `<td style="text-align:left">${r.label}</td><td>${fmt(r.m.MAE, 1)}</td><td>${fmt(r.m.RMSE, 1)}</td><td>${fmt(r.m.MAPE, 2)}</td></tr>`;
  });
  $("cmptable").innerHTML = t;
}

// ---- data sendiri ----
function parseSeries(text) {
  const out = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let tokens = line.split(/[,;\t]/);
    if (tokens.length === 1) tokens = line.split(/\s+/);
    const v = Number(tokens[tokens.length - 1].trim());
    if (Number.isFinite(v) && v >= 0) out.push(v); else skipped++;
  }
  return {values: out.slice(0, MAX_LEN), skipped, truncated: out.length > MAX_LEN};
}

function setStatus(msg, isErr) {
  $("dstatus").textContent = msg;
  $("dstatus").style.color = isErr ? "var(--accent2)" : "";
}

function applyCustom(values, skipped, truncated) {
  if (values.length < MIN_LEN_HW) {
    setStatus(`Hanya ${values.length} nilai valid terbaca. Minimal ${MIN_LEN_HW} nilai diperlukan. Data sebelumnya tetap dipakai.`, true);
    return;
  }
  state.src = "custom";
  state.y = values;
  state.sy = Math.min(2100, Math.max(1900, +$("sy").value || 2023));
  state.sm = +$("sm").value;
  cmpCache = null;
  let msg = `Data sendiri diterapkan: ${values.length} nilai.`;
  if (skipped) msg += ` ${skipped} baris dilewati karena bukan angka.`;
  if (truncated) msg += ` Hanya ${MAX_LEN} nilai pertama yang dipakai.`;
  setStatus(msg, false);
  render();
}

// ================= EVENT =================
loadSettings();
monthOptions();
$("sm").value = state.sm;
render();

$("model").addEventListener("change", e => { state.model = e.target.value; cmpCache = null; render(); });
["a", "b", "g"].forEach(id => $(id).addEventListener("input", e => {
  state[id] = +e.target.value; render();
}));
$("h").addEventListener("input", e => { state.h = +e.target.value; render(); });
$("pct").addEventListener("input", e => { state.pct = +e.target.value; render(); });
document.querySelectorAll("button.tab").forEach(btn => btn.addEventListener("click", () => {
  state.tab = btn.dataset.tab; render();
}));

$("best").addEventListener("click", () => {
  const t0 = performance.now();
  const best = searchBest(state.model, state.y.slice(0, state.y.length - N_TEST));
  if (!best) return;
  state.a = best.p.a; state.b = best.p.b; state.g = best.p.g;
  $("gridinfo").textContent = `Terbaik pada data latih: ${Math.round(performance.now() - t0)} ms, SSE ${fmt(best.sse, 0)}.`;
  render();
});
$("reset").addEventListener("click", () => {
  state.a = DEF.a; state.b = DEF.b; state.g = DEF.g; $("gridinfo").textContent = ""; render();
});
$("resetdata").addEventListener("click", () => {
  state.src = "default"; state.y = Y0.slice(); state.sy = 2023; state.sm = 0; cmpCache = null;
  $("raw").value = ""; $("file").value = ""; setStatus("Kembali ke data bawaan.", false); render();
});
$("apply").addEventListener("click", () => {
  const parsed = parseSeries($("raw").value);
  if (parsed.values.length === 0) { setStatus("Tidak ada nilai yang bisa dibaca. Tempel data atau unggah berkas terlebih dahulu.", true); return; }
  applyCustom(parsed.values, parsed.skipped, parsed.truncated);
});
$("file").addEventListener("change", e => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    const parsed = parseSeries(String(reader.result || ""));
    $("raw").value = parsed.values.join("\n");
    applyCustom(parsed.values, parsed.skipped, parsed.truncated);
  };
  reader.onerror = () => setStatus("Berkas tidak dapat dibaca.", true);
  reader.readAsText(f);
});
$("src").addEventListener("change", e => {
  if (e.target.value === "default") { $("resetdata").click(); }
  else { setStatus("Tempel nilai atau unggah berkas, lalu tekan Terapkan.", false); state.src = "custom"; syncControls(); }
});
$("sy").addEventListener("change", e => { state.sy = +e.target.value; render(); });
$("sm").addEventListener("change", e => { state.sm = +e.target.value; render(); });
$("runcmp").addEventListener("click", () => renderComparison());
document.querySelectorAll("button.tab").forEach(btn => btn.addEventListener("click", () => {
  if (btn.dataset.tab === "cmp") renderComparison();
}));
