// Testes da lógica de correção monetária. Rodar: node tests/correcao-monetaria.test.js
const assert = require('assert');
const C = require('../correcao-monetaria.js');

let n = 0;
const eq = (a, b, label) => { n += 1; assert.strictEqual(a, b, `${label}: obtido ${a}, esperado ${b}`); };
const near = (a, b, tol, label) => { n += 1; assert(Math.abs(a - b) <= tol, `${label}: obtido ${a}, esperado ${b}`); };

// IPCA mensal de 2025 (SGS 433, copiado da API do Banco Central em 28/12/2026). Acumulado oficial do ano: 4,26%.
const ipca2025 = [0.16, 1.31, 0.56, 0.43, 0.26, 0.24, 0.26, -0.11, 0.48, 0.09, 0.18, 0.33]
  .map((valor, i) => ({ data: `01/${String(i + 1).padStart(2, '0')}/2025`, valor: String(valor) }));
const mapa = C.parseSgs(ipca2025);
eq(mapa.size, 12, 'meses lidos');

// Datas
assert.strictEqual(C.parseISO('2025-02-30'), null); n += 1;
assert.deepStrictEqual(C.parseISO('2025-02-28'), { y: 2025, m: 2, d: 28 }); n += 1;
assert.strictEqual(C.parseISO('28/02/2025'), null); n += 1;

// Competências: de jan/2025 a jan/2026 entram os 12 meses de 2025 (o índice de jan/2026 não entra).
const ini = C.parseISO('2025-01-10');
const fim = C.parseISO('2026-01-10');
const comps = C.competencias(ini, fim, false);
eq(comps.length, 12, '12 competências'); eq(comps[0].key, '2025-01', 'primeira'); eq(comps[11].key, '2025-12', 'última');
eq(C.competencias(ini, fim, true).length, 13, 'com mês final');
eq(C.competencias(ini, C.parseISO('2025-01-30'), false).length, 0, 'mesmo mês não corrige');

// Fator do ano de 2025 = 1,0426 (IPCA oficial 4,26%)
const r = C.fatorAcumulado(comps, mapa);
near(r.fator, 1.04264385, 1e-8, 'fator IPCA 2025'); eq(r.faltantes.length, 0, 'sem faltantes');
near(r.linhas[11].fator, r.fator, 0, 'última linha = fator');

// R$ 10.000 corrigidos pelo IPCA de 2025 -> R$ 10.426,44
const calc = C.calcular({ valor: 10000, fator: r.fator });
eq(calc.corrigido, 10426.44, 'corrigido'); eq(calc.correcao, 426.44, 'correção'); eq(calc.total, 10426.44, 'total sem juros');
near(calc.variacao, 4.264385, 1e-6, 'variação %');

// Mês sem índice divulgado: não inventa valor
const fut = C.fatorAcumulado(C.competencias(ini, C.parseISO('2026-03-10'), false), mapa);
assert.deepStrictEqual(fut.faltantes, ['2026-01', '2026-02']); n += 1;
eq(fut.linhas.length, 12, 'só usa os meses conhecidos');

// SGS: ignora lixo, aceita vírgula
const sujo = C.parseSgs([{ data: '01/05/2025', valor: '0,5' }, { data: 'x', valor: '1' }, { data: '01/06/2025', valor: '' }, { data: '01/07/2025', valor: 'abc' }]);
eq(sujo.size, 1, 'linhas válidas'); eq(sujo.get('2025-05'), 0.5, 'vírgula');
assert.throws(() => C.parseSgs({ erro: 1 })); n += 1;

// Meses entre datas
eq(C.mesesEntre(C.parseISO('2025-01-10'), C.parseISO('2026-01-10')), 12, '12 meses');
eq(C.mesesEntre(C.parseISO('2025-01-10'), C.parseISO('2025-02-25')), 1.5, '1 mês e 15 dias');
eq(C.mesesEntre(C.parseISO('2025-01-31'), C.parseISO('2025-02-28')), 28 / 30, 'fim de mês curto');
eq(C.mesesEntre(C.parseISO('2025-03-10'), C.parseISO('2025-01-10')), 0, 'datas invertidas');

// Juros e multa: R$ 1.000 corrigidos a 1,10, juros 1% a.m. por 12 meses, multa 2%
let k = C.calcular({ valor: 1000, fator: 1.1, jurosMes: 1, meses: 12, multa: 2 });
eq(k.corrigido, 1100, 'corrigido'); eq(k.juros, 132, 'juros simples sobre o corrigido'); eq(k.multa, 22, 'multa sobre o corrigido'); eq(k.total, 1254, 'total');
k = C.calcular({ valor: 1000, fator: 1.1, jurosMes: 1, meses: 12, jurosBase: 'original' });
eq(k.juros, 120, 'juros sobre o original');
k = C.calcular({ valor: 1000, fator: 1, jurosMes: 1, meses: 12, jurosTipo: 'composto' });
eq(k.juros, 126.83, 'juros compostos (1,01^12 − 1)');
// Confere com a fórmula da calculadora financeira (FV de 1.000 a 1% por 12 meses = 1.126,83)
near(1000 * Math.pow(1.01, 12), 1126.8250, 1e-3, 'FV 12C');

// Poder de compra de R$ 100 com o IPCA de 2025
const p = C.poderDeCompra(100, r.fator);
eq(p.valeNaFinal, 104.26, 'R$ 100 valem'); eq(p.equivaleNaInicial, 95.91, 'R$ 100 compram'); near(p.perdaPct, 4.0894, 1e-3, 'perda');
// Deflação: fator < 1 aumenta o poder de compra
const d = C.poderDeCompra(100, 0.99); eq(d.valeNaFinal, 99, 'deflação'); near(d.perdaPct, -1.0101, 1e-3, 'ganho');

console.log(`correcao-monetaria: ${n} verificações passaram.`);

// Exemplos da página (passo a passo na calculadora financeira): cada sequência precisa dar o valor que o texto promete.
const fs = require('fs');
const { create } = require('../calc-financeira.js');
const html = fs.readFileSync(__dirname + '/../ferramentas/correcao-monetaria/index.html', 'utf8');
const demos = { // sequência -> [valor esperado, como o valor aparece no texto da página]

  '10000 enter 1.04264385 mul': [10426.44, '10.426,44'],
  '10000 enter 4.26 pct add': [10426, '10.426,00'],
  '10000 enter 1.0016 mul 1.0131 mul 1.0056 mul': [10204.03, '10.204,03'],
  '10000 enter 10426.44 delta': [4.26, '<strong>4,26</strong>'],
  '10000 chs pv 10426.44 fv 12 n i': [0.35, '<strong>0,35</strong>'],
  '10426.44 enter 1 pct 12 mul add': [11677.61, '11.677,61'],
  '10426.44 chs pv 12 n 1 i fv': [11748.77, '11.748,77'],
  '10426.44 enter 2 pct add': [10634.97, '10.634,97'],
  '100 enter 1.33461426 mul': [133.46, '133,46'],
  '100 enter 1.33461426 div': [74.93, '74,93'],
};
for (const [seq, [esperado, texto]] of Object.entries(demos)) {
  n += 1; assert(html.includes(texto), `valor ${texto} ausente da página (${seq})`);
  const teclas = seq.split(' ').filter((x) => !['enter', 'mul', 'div', 'add', 'pct', 'delta', 'chs', 'pv', 'fv', 'n', 'i'].includes(x));
  n += 1; assert(teclas.every((x) => html.includes(x)), `número da sequência ausente da página: ${seq}`);
  const c = create(); c.press('f'); c.press('clx');
  for (const tok of seq.split(/\s+/)) { if (/^[0-9.]+$/.test(tok)) { for (const ch of tok) c.press(ch === '.' ? 'dot' : ch); } else c.press(tok); }
  near(Math.abs(c.x), Math.abs(esperado), 0.0051, `demo ${seq}`);
}
console.log(`demos da página conferidas: ${Object.keys(demos).length}.`);
