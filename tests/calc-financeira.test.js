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


// --- EEX (notação científica na entrada)
c = create(); near(run(c, '1.5 eex 3'), 1500, 1e-9, '1,5 EEX 3');
c = create(); near(run(c, 'eex 3'), 1000, 1e-9, 'EEX sem mantissa vale 1');
c = create(); near(run(c, '2 eex 3 chs'), 0.002, 1e-15, 'EEX com expoente negativo');
c = create(); near(run(c, '7 eex 1 2 3'), 7e23, 1e10, 'EEX guarda os dois últimos dígitos');
c = create(); near(run(c, '2 eex 3 enter 1 add'), 2001, 1e-9, 'EEX e depois conta');
c = create(); run(c, '1 2 eex 5'); assert.deepStrictEqual(c.getDisplay(), { kind: 'sci', text: '12', exp: ' 05' }); n++;
c = create(); run(c, '2 eex 3 bsp'); near(c.x, 2, 0, 'Backspace tira dígito do expoente'); run(c, 'bsp bsp'); near(c.x, 0, 0, 'Backspace esvazia a entrada');

// --- PRICE / YTM (cupom semestral, dias reais; exemplo do manual: 6,75% a 8,25% a.a., 28/4/2004 a 4/6/2018)
const BOND = '8.25 i 6.75 pmt 4.282004 enter 6.042018 ';
c = create(); run(c, BOND + 'f pow');
near(c.x, 87.6221, 5e-4, 'PRICE: preço limpo 87,62'); near(c.state.fin.pv, c.x, 0, 'PRICE guarda o preço em PV');
near(c.state.stack[1], 2.6926, 5e-4, 'PRICE: juros acumulados em Y'); near(c.x + c.state.stack[1], 90.31, 0.005, 'PRICE: preço total 90,31');
// YTM devolve a taxa original
c = create(); run(c, '87.6221055814302 pv 6.75 pmt 4.282004 enter 6.042018 f inv');
near(c.x, 8.25, 1e-6, 'YTM volta a 8,25%'); near(c.state.fin.i, 8.25, 1e-6, 'YTM guarda a taxa em i');
// cupom igual ao rendimento, comprando num dia de cupom: preço 100
c = create(); run(c, '6 i 6 pmt 6.042004 enter 6.042018 f pow'); near(c.x, 100, 1e-9, 'PRICE ao par');
// menos de um cupom restante: juros simples dentro do período (conferido à mão)
c = create(); run(c, '10 i 8 pmt 1.012026 enter 3.152026 f pow');
{
  const e = 181 /* 15/9/2025 a 15/3/2026 */, dsc = 73 /* 1/1 a 15/3 */, a = e - dsc;
  const ref = (100 + 4) / (1 + dsc / e * 0.05) - 4 * a / e;
  near(c.x, ref, 1e-9, 'PRICE com um cupom restante');
}
// preço abaixo do par com cupom menor que o rendimento, acima do par no caso contrário
c = create(); run(c, '10 i 6 pmt 1.012026 enter 1.012036 f pow'); assert(c.x < 100); n++;
c = create(); run(c, '4 i 6 pmt 1.012026 enter 1.012036 f pow'); assert(c.x > 100); n++;
// datas inválidas: liquidação depois do vencimento
c = create(); run(c, '6 i 6 pmt 6.042018 enter 4.282004 f pow'); assert.strictEqual(c.state.error, 8); n++;

// --- Programação
const PROG = 'f rs f rdn sto 0 sto 1 1 sto sub 0 rcl 0 g clx g rdn 1 0 sto mul 1 g rdn 0 3 rcl 1 rs f rs';
c = create(); run(c, PROG);
assert.strictEqual(c.state.prog.length, 11); n++;
assert.strictEqual(c.state.mode, 'run'); n++;
near(run(c, '5 rs'), 120, 0, 'programa 5! (laço, STO×, teste x=0, GTO)');
near(run(c, 'g rdn 0 0 10 rs'), 3628800, 0, 'programa 10!');
// MEM
run(c, 'g 9'); assert.deepStrictEqual(c.getDisplay(), { kind: 'text', text: 'P-11 r-19' }); n++;
c = create(); run(c, 'g 9'); assert.strictEqual(c.getDisplay().text, 'P-00 r-20'); n++;
// SST executa uma linha por vez e BST volta
c = create(); run(c, 'f rs f rdn 2 enter 3 mul f rs');
run(c, 'sst'); near(c.x, 2, 0, 'SST linha 1'); run(c, 'sst'); run(c, 'sst'); near(c.x, 3, 0, 'SST linha 3');
near(run(c, 'sst'), 6, 0, 'SST linha 4'); c.press('g'); c.press('sst'); assert.strictEqual(c.getDisplay().kind, 'prog'); n++;
// f PRGM no modo normal volta à linha 0
c = create(); run(c, 'f rs 2 3 f rs'); c.press('rs'); near(c.x, 23, 0, 'programa sem R/S roda até o fim'); assert.strictEqual(c.state.pc, 0); n++;
// R/S no meio: para e continua
c = create(); run(c, 'f rs f rdn 1 rs 2 f rs'); run(c, 'rs'); near(c.x, 1, 0, 'para no R/S'); run(c, 'rs'); near(c.x, 2, 0, 'continua após R/S');
// PSE guarda o que mostrou
c = create(); run(c, 'f rs f rdn 7 g rs 8 f rs'); run(c, 'rs'); assert.strictEqual(c.state.trace.length, 1); near(c.x, 8, 0, 'PSE e fim'); n++;
// teste falso pula a linha seguinte
c = create(); run(c, 'f rs f rdn 1 enter 2 g xy 9 3 f rs rs'); near(c.x, 3, 0, 'x≤y falso (2≤1) pula o 9');
c = create(); run(c, 'f rs f rdn 5 enter 2 g xy 9 3 f rs rs'); near(c.x, 93, 0, 'x≤y verdadeiro (2≤5) executa o 9');
// GTO do teclado e erro 4
c = create(); run(c, 'f rs f rdn 1 2 3 f rs'); run(c, 'g rdn 0 2 rs'); near(c.x, 3, 0, 'GTO 02 e R/S executa da linha 03');
c = create(); run(c, 'g rdn 0 5'); assert.strictEqual(c.state.error, 4); n++;
// laço infinito é interrompido
c = create(); run(c, 'f rs f rdn g rdn 0 0 f rs rs'); assert.strictEqual(c.state.running, false); assert(c.state.msg.includes('interrompido')); n++;
// limite de 99 linhas (Erro 4) e registradores tomados pelo programa (Erro 3)
c = create(); run(c, 'f rs f rdn'); for (let k = 0; k < 99; k++) c.press('1'); assert.strictEqual(c.state.error, null); c.press('1'); assert.strictEqual(c.state.error, 4); n++;
c = create(); run(c, 'f rs f rdn'); for (let k = 0; k < 99; k++) c.press('1'); run(c, 'f rs g 9'); assert.strictEqual(c.getDisplay().text, 'P-99 r-07'); n++;
run(c, '5 sto 8'); assert.strictEqual(c.state.error, 3); n++;
// linhas de programa mostram número e código
c = create(); run(c, 'f rs sto 1 g rdn 0 4 f 4'); assert.deepStrictEqual(c.getDisplay(), { kind: 'prog', line: '03', code: '42 4' }); n++;
c.press('g'); c.press('sst'); c.press('g'); c.press('sst'); assert.deepStrictEqual(c.getDisplay(), { kind: 'prog', line: '01', code: '44 1' }); n++;

console.log(`OK: ${n} verificações`);
