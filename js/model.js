/*
 * model.js
 * Model peramalan: Holt-Winters aditif, Holt linear, SES, dan naive musiman,
 * beserta metrik akurasi dan grid search parameter. Tanpa dependensi eksternal.
 */
const Y0 = [2983, 3058, 3035, 3423, 3456, 3465, 3571, 3622, 3461, 3413, 3621, 3842,
             3381, 3367, 3546, 3588, 3704, 3873, 3923, 3815, 3779, 3824, 3876, 4121,
             3777, 3865, 3807, 4091, 3969, 4177, 4171, 4383, 4227, 4201, 4157, 4528];
const M = 12, N_TEST = 6;
const GRID = Array.from({length: 19}, (_, i) => Math.round((0.05 + 0.05 * i) * 100) / 100);
const MIN_LEN_HW = 24, MIN_LEN_EVAL = 30, MAX_LEN = 600;

function avg(a) { return a.reduce((s, v) => s + v, 0) / a.length; }

// Holt-Winters aditif (sama dengan holt_winters_additive di Python)
function holtWinters(y, m, a, b, g, h = 0) {
  const n = y.length;
  const A1 = avg(y.slice(0, m)), A2 = avg(y.slice(m, 2 * m));
  const L = new Array(n).fill(0), T = new Array(n).fill(0), S = new Array(n).fill(0);
  const fitted = new Array(n).fill(NaN);
  T[m - 1] = (A2 - A1) / m;
  L[m - 1] = A1 + ((m - 1) / 2) * T[m - 1];
  for (let i = 0; i < m; i++) S[i] = y[i] - (A1 + (i - (m - 1) / 2) * T[m - 1]);
  for (let t = m; t < n; t++) {
    fitted[t] = L[t - 1] + T[t - 1] + S[t - m];
    L[t] = a * (y[t] - S[t - m]) + (1 - a) * (L[t - 1] + T[t - 1]);
    T[t] = b * (L[t] - L[t - 1]) + (1 - b) * T[t - 1];
    S[t] = g * (y[t] - L[t]) + (1 - g) * S[t - m];
  }
  const forecast = [];
  for (let k = 1; k <= h; k++) {
    const kk = Math.ceil(k / m);
    forecast.push(L[n - 1] + k * T[n - 1] + S[n - 1 + k - m * kk]);
  }
  return { fitted, forecast, L, T, S };
}

// Holt linear (sama dengan holt_linear di Python)
function holtLinear(y, a, b, h = 0) {
  const n = y.length;
  let L = y[0], T = y[1] - y[0];
  const fitted = [NaN];
  for (let t = 1; t < n; t++) {
    fitted.push(L + T);
    const Ln = a * y[t] + (1 - a) * (L + T);
    T = b * (Ln - L) + (1 - b) * T;
    L = Ln;
  }
  const forecast = [];
  for (let k = 1; k <= h; k++) forecast.push(L + k * T);
  return { fitted, forecast, L, T };
}

// SES (sama dengan ses di Python)
function sesFit(y, a, h = 0) {
  let L = y[0];
  const fitted = [NaN];
  for (let t = 1; t < y.length; t++) { fitted.push(L); L = a * y[t] + (1 - a) * L; }
  return { fitted, forecast: Array.from({length: h}, () => L), L };
}

// Naive musiman: ramalan = nilai bulan yang sama tahun sebelumnya
function naiveFit(y, h) {
  const n = y.length;
  const fitted = y.map((_, t) => (t >= M ? y[t - M] : NaN));
  const forecast = Array.from({length: h}, (_, k) => y[n - M + (k % M)]);
  return { fitted, forecast };
}

function fitModel(model, y, p, h) {
  if (model === 'hw') return holtWinters(y, M, p.a, p.b, p.g, h);
  if (model === 'holt') return holtLinear(y, p.a, p.b, h);
  if (model === 'ses') return sesFit(y, p.a, h);
  return naiveFit(y, h);
}

function sseOf(fit, y) {
  let s = 0;
  for (let t = 0; t < y.length; t++) if (!isNaN(fit.fitted[t])) s += (y[t] - fit.fitted[t]) ** 2;
  return s;
}

function metrics(actual, pred) {
  const n = actual.length;
  const e = actual.map((v, i) => v - pred[i]);
  return {
    MAE: e.reduce((s, v) => s + Math.abs(v), 0) / n,
    RMSE: Math.sqrt(e.reduce((s, v) => s + v * v, 0) / n),
    MAPE: 100 * actual.reduce((s, v, i) => s + Math.abs(e[i] / v), 0) / n
  };
}

// Grid search parameter model pada data latih; mengembalikan {p, sse} atau null jika tanpa parameter
function searchBest(model, train) {
  let best = null;
  const consider = p => {
    const s = sseOf(fitModel(model, train, p, 0), train);
    if (best === null || s < best.sse) best = { p, sse: s };
  };
  if (model === 'hw') for (const a of GRID) for (const b of GRID) for (const g of GRID) consider({a, b, g});
  else if (model === 'holt') for (const a of GRID) for (const b of GRID) consider({a, b, g: 0});
  else if (model === 'ses') for (const a of GRID) consider({a, b: 0, g: 0});
  return best;
}

// Ekspor untuk pengujian di Node.js (diabaikan di browser)
if (typeof module !== 'undefined') {
  module.exports = { Y0, M, N_TEST, GRID, holtWinters, holtLinear, sesFit, naiveFit,
    fitModel, sseOf, metrics, searchBest, avg };
}
