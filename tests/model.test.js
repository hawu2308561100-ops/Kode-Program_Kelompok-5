/*
 * model.test.js
 * Pengujian unit untuk js/model.js. Nilai acuan diambil dari implementasi Python
 * pada laporan UAS (data latih 30 bulan, uji 6 bulan).
 * Jalankan: npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/model.js');

const TRAIN = m.Y0.slice(0, m.Y0.length - m.N_TEST);
const TEST = m.Y0.slice(m.Y0.length - m.N_TEST);
const close = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);

test('grid berisi 19 nilai dari 0,05 sampai 0,95', () => {
  assert.equal(m.GRID.length, 19);
  assert.equal(m.GRID[0], 0.05);
  assert.equal(m.GRID[18], 0.95);
});

test('Holt-Winters dengan alpha 0,05, beta 0,05, gamma 0,55 sesuai laporan', () => {
  const r = m.fitModel('hw', m.Y0, {a: 0.05, b: 0.05, g: 0.55}, 6);
  close(r.fitted[12], 3303.583);   // ŷ_12 (Januari 2024)
  close(r.fitted[13], 3382.648);   // ŷ_13 (Februari 2024)
  close(r.L[35], 4233.594);        // L_35 (Desember 2025)
  close(r.T[35], 27.866);          // T_35
  close(r.forecast[0], 4078.482);  // ramalan Januari 2026
});

test('metrik data uji Holt-Winters: MAE 94,47; RMSE 102,28; MAPE 2,21%', () => {
  const p = m.fitModel('hw', TRAIN, {a: 0.05, b: 0.05, g: 0.55}, m.N_TEST).forecast;
  const mt = m.metrics(TEST, p);
  close(mt.MAE, 94.472, 0.01);
  close(mt.RMSE, 102.278, 0.01);
  close(mt.MAPE, 2.210, 0.01);
});

test('grid search Holt-Winters pada data latih menghasilkan 0,05 / 0,05 / 0,55', () => {
  const best = m.searchBest('hw', TRAIN);
  assert.deepEqual(best.p, {a: 0.05, b: 0.05, g: 0.55});
  close(best.sse, 180652.92, 0.05);
});

test('pembanding model sesuai laporan (MAPE)', () => {
  const mape = model => {
    const b = m.searchBest(model, TRAIN);
    const p = b ? b.p : {a: 0, b: 0, g: 0};
    return m.metrics(TEST, m.fitModel(model, TRAIN, p, m.N_TEST).forecast).MAPE;
  };
  close(mape('holt'), 2.441, 0.01);    // alpha 0,6; beta 0,05
  close(mape('ses'), 3.636, 0.01);     // alpha 0,7
  close(mape('naive'), 9.038, 0.01);   // nilai tahun sebelumnya
});

test('naive musiman mengulang nilai 12 bulan sebelumnya', () => {
  const y = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const r = m.naiveFit(y, 3);
  assert.deepEqual(r.forecast, [3, 4, 5]);
  assert.ok(Number.isNaN(r.fitted[0]));
  assert.equal(r.fitted[12], 1);
});

test('SES dan Holt linear menghasilkan nilai awal yang benar', () => {
  const s = m.sesFit([10, 20, 30], 0.5, 1);
  assert.ok(Number.isNaN(s.fitted[0]));
  assert.equal(s.fitted[1], 10);       // ramalan t=1 = level awal
  assert.equal(s.fitted[2], 15);       // L1 = 0,5*20 + 0,5*10
  assert.equal(s.forecast[0], 22.5);   // L2 = 0,5*30 + 0,5*15
  const h = m.holtLinear([1, 2, 3, 4], 0.5, 0.5, 1);
  assert.equal(h.fitted[1], 2);        // L0 + T0
});

test('metrik SSE hanya menghitung titik yang memiliki fitted', () => {
  const fit = {fitted: [NaN, 10, 12]};
  assert.equal(m.sseOf(fit, [0, 11, 10]), 1 + 4);
});
