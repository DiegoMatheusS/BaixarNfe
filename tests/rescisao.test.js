// Testes da lógica da rescisão CLT. Rodar: node tests/rescisao.test.js
// As tabelas de INSS e IRRF vêm de ferramentas.js (window.PNTabelas), carregado aqui com um document de mentira.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const w = {};
const ctx = { window: w, document: { body: { dataset: {} }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: {} }, navigator: {}, localStorage: { getItem() {}, setItem() {} }, Intl, console, setTimeout, fetch() {}, URL };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'ferramentas.js'), 'utf8'), ctx);
const T = w.PNTabelas;
const R = require('../rescisao.js')(T);

let n = 0;
const eq = (a, b, label) => { n += 1; assert.deepStrictEqual(a, b, `${label}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
const v = (r, id) => (r.verbas.find((x) => x.id === id) || {}).valor;
const d = (r, id) => (r.descontos.find((x) => x.id === id) || {}).valor;

// Tabelas 2026 (mesmos valores da calculadora de férias)
eq(T.calcInss(1500), 112.5, 'INSS 1.500');
eq(T.calcInss(3000), 248.6, 'INSS 3.000');
eq(T.calcIrrf(6000, 641.51, 0).valor, 385.1, 'IRRF 13º de 6.000 (exemplo da página)');

// Datas
eq(R.meses13(R.parseISO('2026-03-20'), R.parseISO('2026-06-14')), 2, '13º: março (12 dias) e junho (14 dias) não contam');
eq(R.meses13(R.parseISO('2020-01-01'), R.parseISO('2026-06-15')), 6, '13º: 6 meses até 15/06');
eq(R.anosCompletos(R.parseISO('2022-03-01'), R.parseISO('2026-02-28')), 3, 'anos completos antes do aniversário');
eq(R.anosCompletos(R.parseISO('2024-02-29'), R.parseISO('2025-02-28')), 0, 'aniversário de 29/02: 28/02 ainda não completou');
eq(R.anosCompletos(R.parseISO('2024-02-29'), R.parseISO('2025-03-01')), 1, 'aniversário de 29/02: completa em 01/03 (CC, art. 132, § 3º)');
eq(R.parseISO('2026-02-30'), null, 'data inválida');

// 1. Sem justa causa, aviso indenizado (exemplo 1 da página)
let r = R.calcular({ modalidade: 'sem-justa', aviso: 'indenizado', adm: '2022-03-01', saida: '2026-06-15', salario: 3000, periodosGozados: 3, saldoFgts: 20000 });
eq(r.diasAviso, 42, 'aviso 30 + 3 × 4');
eq(R.fmtData(r.fim), '27/07/2026', 'projeção do aviso');
eq([v(r, 'saldo'), v(r, 'aviso'), v(r, 'd13'), v(r, 'fv'), v(r, 'fv3'), v(r, 'fp'), v(r, 'fp3')], [1500, 4200, 1750, 3000, 1000, 1250, 416.67], 'verbas do exemplo 1');
eq(r.bruto, 13116.67, 'bruto ex. 1');
eq([d(r, 'inss'), d(r, 'irrf'), d(r, 'inss13'), d(r, 'irrf13')], [112.5, 0, 133.19, 0], 'descontos ex. 1');
eq(r.liquido, 12870.98, 'líquido ex. 1');
eq([r.fgts.deposito, r.fgts.baseMulta, r.fgts.multa, r.fgts.saque], [596, 20596, 8238.4, 20596], 'FGTS ex. 1');
eq(r.prazo.data, '25/06/2026', 'prazo de 10 dias');
eq(r.seguro.parcelas, 5, 'seguro: 1ª solicitação com 24+ meses = 5 parcelas');
eq(r.seguro.valor, 2166.65, 'seguro: faixa intermediária');

// 2. Pedido de demissão com aviso cumprido (exemplo 2)
r = R.calcular({ modalidade: 'pedido', aviso: 'cumprido', adm: '2025-02-10', saida: '2026-09-20', salario: 2500, periodosGozados: 1 });
eq([r.bruto, r.liquido], [5486.11, 5215.98], 'pedido: bruto e líquido');
eq([r.fgts.multa, r.fgts.saque], [0, 0], 'pedido: sem multa nem saque');
eq(r.seguro.elegivel, 'nao', 'pedido: sem seguro');

// 3. Acordo, aviso indenizado (exemplo 3)
r = R.calcular({ modalidade: 'acordo', aviso: 'indenizado', adm: '2023-08-01', saida: '2026-11-30', salario: 4000, periodosGozados: 3, saldoFgts: 15000 });
eq(r.diasAviso, 19.5, 'acordo: metade do aviso');
eq([r.bruto, r.liquido, r.fgts.multa, r.fgts.saque], [12822.23, 12085.03, 3169.6, 12678.4], 'acordo');

// 4. Justa causa: só saldo e férias vencidas
r = R.calcular({ modalidade: 'justa', adm: '2024-01-10', saida: '2026-05-20', salario: 2000, periodosGozados: 1 });
eq([v(r, 'saldo'), v(r, 'fv'), v(r, 'fv3'), v(r, 'd13'), v(r, 'fp')], [1333.33, 2000, 666.67, undefined, undefined], 'justa causa: verbas');
eq([r.bruto, d(r, 'inss'), d(r, 'irrf'), r.liquido], [4000, 100, 0, 3900], 'justa causa: totais');
eq([r.fgts.multa, r.fgts.saque], [0, 0], 'justa causa: sem multa nem saque');

// 5. Dobra das férias (CLT, art. 137): período concessivo vencido
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2020-01-01', saida: '2026-03-31', salario: 3000, periodosGozados: 4 });
eq([r.vencidos, r.nDobra], [2, 1], 'dobra só do período 5 (o 6º ainda está no prazo)');
eq(v(r, 'fdobra'), 4000, 'dobra = remuneração + 1/3');
eq(r.verbas.find((x) => x.id === 'fdobra').incerto, true, 'dobra marcada como Conferir');

// 6. Término de contrato de experiência: sem aviso, sem multa, com saque
r = R.calcular({ modalidade: 'termino', adm: '2026-03-01', saida: '2026-05-29', salario: 2000 });
eq([v(r, 'aviso'), v(r, 'd13'), r.mFerias, r.fgts.taxaMulta, r.fgts.taxaSaque], [undefined, 500, 3, 0, 1], 'término de experiência: 13º de 3/12 sobre 2.000');
eq(r.seguro.elegivel, 'conferir', 'término: seguro marcado para conferir');

// 7. Rescisão antecipada: art. 479 = metade dos dias restantes
r = R.calcular({ modalidade: 'antecipada-empregador', adm: '2026-02-15', saida: '2026-04-15', termo: '2026-06-14', salario: 3000 });
eq(v(r, 'i479'), 3000, 'art. 479: 60 dias restantes');
eq(r.fgts.taxaMulta, 0.4, 'antecipada pela empresa: multa de 40%');
r = R.calcular({ modalidade: 'antecipada-empregado', adm: '2026-02-15', saida: '2026-04-15', termo: '2026-06-14', salario: 3000 });
eq(d(r, 'i480'), 3000, 'art. 480 limitado ao valor do art. 479');
eq(r.fgts.taxaSaque, 0, 'antecipada pelo empregado: sem saque');

// 8. Aviso: 30 + 3 por ano, máximo 90
r = R.calcular({ modalidade: 'sem-justa', aviso: 'indenizado', adm: '1990-01-01', saida: '2026-06-15', salario: 3000, periodosGozados: 36 });
eq(r.diasAviso, 90, 'aviso limitado a 90 dias');

// 9. Pedido de demissão sem cumprir o aviso: desconto de até um mês de remuneração
r = R.calcular({ modalidade: 'pedido', aviso: 'nao-cumprido', adm: '2025-02-10', saida: '2026-09-20', salario: 2500, periodosGozados: 1 });
eq(d(r, 'avisoNC'), 2500, 'desconto do aviso não cumprido');
r = R.calcular({ modalidade: 'pedido', aviso: 'nao-cumprido', adm: '2026-09-01', saida: '2026-09-10', salario: 2500 });
eq(d(r, 'avisoNC') <= r.bruto, true, 'desconto não passa das verbas devidas');

// 10. Horas extras na média, 13º adiantado e outros descontos
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2025-01-01', saida: '2026-06-30', salario: 3000, media: 600, periodosGozados: 1, decimoAdiantado: 500, outrosDescontos: 100 });
eq(r.rem, 3600, 'remuneração com média');
eq(v(r, 'd13'), 1800, '13º de 6/12 sobre 3.600');
eq([d(r, 'adiant13'), d(r, 'outros')], [500, 100], 'descontos informados');

// 11. Seguro-desemprego: parcelas por solicitação e meses (Lei 7.998, art. 4º)
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2025-06-01', saida: '2026-06-30', salario: 3000, periodosGozados: 1, solicitacao: 1 });
eq(r.seguro.parcelas, 4, '1ª solicitação, 13 meses: 4 parcelas');
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2025-10-01', saida: '2026-06-30', salario: 3000, solicitacao: 1 });
eq(r.seguro.parcelas, 0, '1ª solicitação, 9 meses: sem direito');
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2025-10-01', saida: '2026-06-30', salario: 3000, solicitacao: 2 });
eq(r.seguro.parcelas, 3, '2ª solicitação, 9 meses: 3 parcelas');
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2026-01-01', saida: '2026-06-30', salario: 3000, solicitacao: 3 });
eq(r.seguro.parcelas, 3, '3ª solicitação, 6 meses: 3 parcelas');
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2020-01-01', saida: '2026-06-30', salario: 1000, periodosGozados: 6 });
eq(r.seguro.valor, 1621, 'seguro: piso de 2026');
r = R.calcular({ modalidade: 'sem-justa', aviso: 'trabalhado', adm: '2020-01-01', saida: '2026-06-30', salario: 8000, periodosGozados: 6 });
eq(r.seguro.valor, 2518.65, 'seguro: teto de 2026');

// 12. Validação
eq(typeof R.calcular({ modalidade: 'sem-justa', adm: '2026-05-01', saida: '2026-04-01', salario: 1000 }).erro, 'string', 'saída antes da admissão');
eq(typeof R.calcular({ modalidade: 'antecipada-empregador', adm: '2026-01-01', saida: '2026-04-01', termo: '2026-03-01', salario: 1000 }).erro, 'string', 'termo antes da saída');
eq(typeof R.calcular({ modalidade: 'x', adm: '2026-01-01', saida: '2026-04-01', salario: 1000 }).erro, 'string', 'modalidade inválida');

console.log(`ok: ${n} verificações da rescisão`);
