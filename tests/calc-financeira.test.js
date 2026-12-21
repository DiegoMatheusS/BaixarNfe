// Testes do motor da calculadora financeira. Rodar: node tests/calc-financeira.test.js
const assert = require('assert');
const { create, formatFixed } = require('../calc-financeira.js');

const KEY = { '.': 'dot', '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' };
function run(c, seq) {
  for (const tok of seq.trim().split(/\s+/)) {
    if (/^-?[\d.]+$/.test(tok)) {
      for (const ch of tok) c.press(ch === '-' ? 'chs' : ch === '.' ? 'dot' : ch);
    } else c.press(tok);
  }
  return c.x;
}
let n = 0;
const near = (a, b, tol, label) => { n++; assert(Math.abs(a - b) <= tol, `${label}: obtido ${a}, esperado ${b}`); };

// --- RPN básico
let c = create();
near(run(c, '3 enter 4 add 5 mul'), 35, 1e-12, '(3+4)*5');
c = create(); near(run(c, '2 enter 3 pow'), 8, 1e-12, '2^3');
c = create(); near(run(c, '200 enter 15 pct'), 30, 1e-12, '15% de 200');
c = create(); near(run(c, '80 enter 100 delta'), 25, 1e-12, 'delta%');
c = create(); near(run(c, '50 enter 200 pctt'), 400, 1e-12, '%T');
c = create(); run(c, '1 enter 2 enter 3 enter 4 rdn'); near(c.x, 3, 0, 'R↓');
c = create(); near(run(c, '7 chs'), -7, 0, 'CHS na entrada');
c = create(); run(c, '5 enter 0 div'); assert.strictEqual(c.state.error, 0); n++;
c = create(); run(c, '9 enter 4 add'); run(c, 'g enter'); near(c.x, 4, 0, 'LSTx');

// --- Financiamento: PV=100000, n=360, i=1% a.m. → PMT = -PV·i/(1-(1+i)^-n)
const pmtRef = -100000 * 0.01 / (1 - Math.pow(1.01, -360));
c = create();
run(c, '100000 pv 360 n 1 i pmt');
near(c.x, pmtRef, 1e-9, 'PMT financiamento'); near(c.x, -1028.61, 0.005, 'PMT ≈ -1.028,61');
// recuperar PV, n, i, FV a partir do PMT
near(run(c, 'pv'), 100000, 1e-6, 'PV de volta');
c.state.fin.n = 0; near(run(c, 'n'), 360, 0, 'n de volta');
c.state.fin.i = 0; near(run(c, 'i'), 1, 1e-8, 'i de volta');
near(run(c, 'fv'), 0, 1e-6, 'FV zero');

// --- FV composto
c = create(); run(c, '1000 chs pv 12 n 1 i');
near(run(c, 'fv'), 1000 * Math.pow(1.01, 12), 1e-9, 'FV composto'); near(c.x, 1126.825, 1e-3, 'FV ≈ 1.126,83');
// i a partir de PV, FV, n
c = create(); run(c, '1000 chs pv 2000 fv 12 n');
near(run(c, 'i'), (Math.pow(2, 1 / 12) - 1) * 100, 1e-8, 'i dobrar em 12 meses');
// n (arredondado para cima)
c = create(); run(c, '1000 chs pv 2000 fv 1 i');
near(run(c, 'n'), Math.ceil(Math.log(2) / Math.log(1.01)), 0, 'n dobrar a 1%');
// i = 0
c = create(); run(c, '1200 pv 12 n 0 i'); near(run(c, 'pmt'), -100, 1e-12, 'PMT sem juros');
// BEG: PMT antecipada = PMT postecipada / (1+i)
c = create(); run(c, '100000 pv 360 n 1 i g 7'); near(run(c, 'pmt'), pmtRef / 1.01, 1e-9, 'PMT BEG');
// PV de anuidade com FV (balão)
c = create(); run(c, '100 chs pmt 12 n 2 i 1000 chs fv');
{ const r = 0.02; near(run(c, 'pv'), 100 * (1 - Math.pow(1 + r, -12)) / r + 1000 * Math.pow(1 + r, -12), 1e-9, 'PV com balão'); }
// n e i com x≥ 12×
c = create(); near(run(c, '2 enter 12 mul'), 24, 0, 'mult'); c = create(); run(c, '2 g n'); near(c.state.fin.n, 24, 0, '12×');
c = create(); run(c, '12 g i'); near(c.state.fin.i, 1, 0, '12÷');
// erro: sem solução
c = create(); run(c, '1000 pv 1000 pmt 12 n 5 i fv'); near(run(c, '0'), 0, 0, 'ok'); // FV existe
c = create(); run(c, '1000 pv 10 pmt 5 i n'); assert.strictEqual(c.state.error, 5); n++;

// --- NPV / IRR
const flows = [-10000, 3000, 3000, 3000, 4000, 4000];
const npv = (r) => flows.reduce((a, f, t) => a + f / Math.pow(1 + r, t), 0);
c = create(); run(c, '10000 chs g pv 3000 g pmt 3 g fv 4000 g pmt 2 g fv 10 i f pv');
near(c.x, npv(0.10), 1e-6, 'NPV'); near(c.x, 1.0 * npv(0.1), 1e-9, 'NPV igual');
near(run(c, 'f fv'), (() => { let lo = 0, hi = 1; for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (npv(m) > 0) lo = m; else hi = m; } return lo * 100; })(), 1e-6, 'IRR');
c = create(); run(c, '1000 g pv 500 g pmt'); run(c, 'f fv'); assert.strictEqual(c.state.error, 7); n++;
c = create(); run(c, '100 chs g pv 110 g pmt'); near(run(c, 'f fv'), 10, 1e-8, 'IRR 10%');

// --- AMORT: 12 primeiros meses do financiamento
c = create(); run(c, '100000 pv 360 n 1 i pmt');
{
  const pmt = Math.round(c.x * 100) / 100; let bal = 100000, ti = 0;
  for (let k = 0; k < 12; k++) { const it = Math.round(bal * 0.01 * 100) / 100; ti -= it; bal = bal + (pmt + it); }
  run(c, '12 f n');
  near(c.x, ti, 0.005, 'AMORT juros 12m'); near(run(c, 'xy'), (pmt * 12) - ti, 0.005, 'AMORT principal');
  near(run(c, 'rcl pv'), bal, 0.005, 'saldo devedor');
}

// --- Depreciação
c = create(); run(c, '10000 pv 1000 fv 5 n 1 f pctt'); near(c.x, 1800, 1e-9, 'SL ano 1'); near(run(c, 'xy'), 7200, 1e-9, 'SL restante');
c = create(); run(c, '10000 pv 1000 fv 5 n 2 f delta'); near(c.x, 9000 * 4 / 15, 1e-9, 'SOYD ano 2');
c = create(); run(c, '10000 pv 1000 fv 5 n 200 i 2 f pct'); near(c.x, 2400, 1e-9, 'DB ano 2 (40%)');
c = create(); run(c, '10000 pv 1000 fv 5 n 200 i 5 f pct'); near(c.x, Math.max(Math.min(10000 * 0.6 ** 4 * 0.4, 10000 * 0.6 ** 4 - 1000), 0), 1e-9, 'DB ano 5');

// --- Datas
c = create(); run(c, '1.012026 enter 12.312026 g eex');
near(c.x, 364, 0, 'ΔDYS reais'); near(run(c, 'xy'), 360, 0, 'ΔDYS 30/360');
c = create(); run(c, '1.012026 enter 90 g chs'); near(c.x, 4.012026, 1e-9, 'DATE +90'); near(c.state.weekday, 3, 0, 'dia da semana (quarta)');
c = create(); run(c, 'g 4'); near(run(c, '15.032026 enter 30 g chs'), 14.042026, 1e-9, 'DATE em D.MY');

// --- Estatística
c = create(); run(c, '1 enter 2 sigma 2 enter 4 sigma 3 enter 6 sigma');
near(c.x, 3, 0, 'Σ+ n'); run(c, 'g 0'); near(c.x, 4, 1e-12, 'x̄'); near(run(c, 'xy'), 2, 1e-12, 'ȳ');
c = create(); run(c, '1 enter 2 sigma 2 enter 4 sigma 3 enter 6 sigma 5 g 1'); near(c.x, 2.5, 1e-9, 'ŷ regressão'); near(run(c, 'xy'), 1, 1e-9, 'r');
c = create(); run(c, '0 enter 1 sigma 0 enter 3 sigma g dot'); near(c.x, Math.SQRT2, 1e-12, 's');
c = create(); near(run(c, '5 g 3'), 120, 0, '5!');

// --- STO / RCL
c = create(); run(c, '42 sto 3 7 sto add 3 rcl 3'); near(c.x, 49, 0, 'STO+');
c = create(); run(c, '1500 sto pv rcl pv'); near(c.x, 1500, 0, 'STO PV');

// --- Visor
assert.strictEqual(formatFixed(1234567.891, 2).text, '1.234.567,89'); n++;
assert.strictEqual(formatFixed(-0.004, 2).text, '0,00'); n++;
assert.strictEqual(formatFixed(12345678901, 2).kind, 'sci'); n++;
c = create(); run(c, '1234.5'); assert.strictEqual(c.getDisplay().text, '1234,5'); n++;

console.log(`OK: ${n} verificações`);
