// Testes da lógica da pensão alimentícia. Rodar: node tests/pensao.test.js
const assert = require('assert');
const P = require('../pensao.js');

let n = 0;
const eq = (a, b, label) => { n += 1; assert.deepStrictEqual(a, b, `${label}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
const near = (a, b, tol, label) => { n += 1; assert(Math.abs(a - b) <= tol, `${label}: obtido ${a}, esperado ${b}`); };

// INSS 2026 (faixas progressivas)
eq(P.calcInss(1621), 121.57, 'INSS no piso');
eq(P.calcInss(5000), 501.51, 'INSS de 5.000');
eq(P.calcInss(20000), 988.09, 'INSS no teto');
eq(P.SALARIO_MINIMO[2026], 1621, 'salário mínimo 2026');

// IRRF: pensão reduz a base
const ir0 = P.calcIrrf(8000, { inss: P.calcInss(8000), pensao: 0 });
const ir1 = P.calcIrrf(8000, { inss: P.calcInss(8000), pensao: 1500 });
assert(ir1.valor < ir0.valor); n += 1;
eq(ir0.base, round(8000 - P.calcInss(8000)), 'base sem pensão (deduções legais)');
function round(x) { return Math.round(x * 100) / 100; }
// Rendimento baixo: desconto simplificado e isenção pela redução
eq(P.calcIrrf(3000, { inss: P.calcInss(3000) }).valor, 0, 'R$ 3.000 isento (redução)');

// Percentual da renda líquida: ponto fixo (a pensão = pct da base calculada com o IRRF já reduzido pela pensão)
const r = P.pensaoPercentual({ bruto: 10000, pct: 30, base: 'liquido' });
near(r.pensao, r.baseCalculo * 0.3, 0.01, 'ponto fixo 30% da líquida');
near(r.baseCalculo, 10000 - r.inss - r.ir.valor, 0.01, 'base líquida = bruto − INSS − IRRF');
// Percentual do bruto
const rb = P.pensaoPercentual({ bruto: 10000, pct: 20, base: 'bruto' });
eq(rb.pensao, 2000, '20% do bruto');

// calcMensal: quatro tipos
const m1 = P.calcMensal({ salario: 5000, tipo: 'liquido', pct: 30, alimentandos: 2 });
near(m1.pensaoTotal, m1.baseCalculo * 0.3, 0.01, 'mensal líquida');
eq(m1.porAlimentando, Math.round(m1.pensaoTotal / 2 * 100) / 100, 'por alimentando');
const m2 = P.calcMensal({ salario: 5000, tipo: 'sm', pct: 30, alimentandos: 1 });
eq(m2.pensaoTotal, 486.3, '30% do SM 2026 (1.621 × 30%)');
const m3 = P.calcMensal({ salario: 5000, tipo: 'sm', pct: 30, alimentandos: 2, valorPor: 'cada' });
eq(m3.pensaoTotal, 972.6, '30% do SM por alimentando × 2');
const m4 = P.calcMensal({ salario: 5000, tipo: 'fixo', valorFixo: 1200, alimentandos: 3 });
eq(m4.pensaoTotal, 1200, 'valor fixo total');
eq(m4.porAlimentando, 400, 'valor fixo por alimentando');
eq(P.calcMensal({ salario: 5000, tipo: 'bruto', pct: 25, alimentandos: 1 }).pensaoTotal, 1250, '25% do bruto');
// líquido após pensão
near(m4.liquidoApos, m4.bruto - m4.inss - m4.ir.valor - 1200, 0.01, 'líquido do alimentante');

// 13º: percentual aplica sobre o 13º; fixo sem 13º = 0
const a1 = P.calcAnual({ salario: 6000, tipo: 'liquido', pct: 25, alimentandos: 1, trezeModo: 'percentual', feriasIncide: true });
assert(a1.treze.pensao > 0 && a1.ferias.pensao > 0); n += 1;
near(a1.total, a1.mensais + a1.treze.pensao + a1.ferias.pensao, 0.01, 'total anual');
const a2 = P.calcAnual({ salario: 6000, tipo: 'fixo', valorFixo: 1000, alimentandos: 1, trezeModo: 'nao' });
eq(a2.total, 12000, 'fixo sem 13º');
const a3 = P.calcAnual({ salario: 6000, tipo: 'fixo', valorFixo: 1000, alimentandos: 1, trezeModo: 'parcela' });
eq(a3.total, 13000, 'fixo com 13ª parcela');

// Binômio
const b = P.calcBinomio({ despesas: { moradia: 1000, alimentacao: 800, saude: 400, educacao: 800 }, rendaAlimentante: 6000, rendaOutro: 4000, pagoDireto: 200 });
eq(b.total, 3000, 'despesas totais');
eq(b.cotaAlimentante, 1800, 'cota 60%');
eq(b.cotaOutro, 1200, 'cota 40%');
eq(b.pensao, 1600, 'pensão = cota − pago direto');
assert(P.calcBinomio({ despesas: { a: 100 } }).erro); n += 1;

// Reajuste
const rj = P.calcReajuste({ valor: 1000, modo: 'sm', smAnterior: 1518, smNovo: 1621 });
near(rj.taxa, 6.785, 0.001, 'variação do SM 2025→2026');
eq(rj.novo, 1067.85, 'reajuste por SM');
eq(P.calcReajuste({ valor: 1000, modo: 'indice', pct: 4.5 }).novo, 1045, 'reajuste por índice');

// Folha (CPC 529 § 3º)
const f = P.calcFolha({ ganhosLiquidos: 5000, pensaoMensal: 1500, debito: 10000 });
eq(f.teto, 2500, '50% dos ganhos'); eq(f.margem, 1000, 'margem'); eq(f.meses, 10, 'meses para quitar');
eq(P.calcFolha({ ganhosLiquidos: 2000, pensaoMensal: 1200, debito: 500 }).margem, 0, 'sem margem');

// Parcelas e atrasos (índices sintéticos)
const g = P.gerarParcelas({ inicio: '2026-01', fim: '2026-04', dia: 31, valor: 500, mudanca: { desde: '2026-03', valor: 600 } });
eq(g.parcelas.map((p) => p.vencimento), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'], 'vencimentos');
eq(g.parcelas.map((p) => p.valor), [500, 500, 600, 600], 'mudança de valor');
assert(P.gerarParcelas({ inicio: '2026-05', fim: '2026-01', valor: 1 }).erro); n += 1;
const idx = new Map([['2026-01', 1], ['2026-02', 1], ['2026-03', 1], ['2026-04', 1]]);
const at = P.calcAtrasos({ parcelas: g.parcelas.slice(0, 1), dataBase: '2026-04-30', indiceMapa: idx, jurosModo: 'simples1' });
// parcela de 31/01: competências jan, fev, mar → 1,01^3
near(at.corrigido, Math.round(500 * Math.pow(1.01, 3) * 100) / 100, 0.01, 'correção composta mensal');
assert(at.juros > 0); n += 1;
near(at.total, at.corrigido + at.juros, 0.01, 'total = corrigido + juros');
// Índice faltando não é estimado
const falta = P.calcAtrasos({ parcelas: g.parcelas.slice(0, 1), dataBase: '2026-04-30', indiceMapa: new Map([['2026-01', 1]]) });
assert(falta.erro && /Faltam índices/.test(falta.erro)); n += 1;
// Modo manual, multa e honorários, pago
const man = P.calcAtrasos({ parcelas: [{ competencia: '2026-01', vencimento: '2026-01-10', valor: 1000 }], dataBase: '2026-03-10', fatorManual: 1.02, jurosModo: 'custom', jurosMes: 1, multaPct: 10, honorariosPct: 10, jaPago: 100 });
eq(man.corrigido, 1020, 'fator manual');
eq(man.juros, 20.4, 'juros 2 meses × 1% sobre 1020');
eq(man.multa, 104.04, 'multa 10%'); eq(man.honorarios, 104.04, 'honorários 10%');
eq(man.total, 1148.48, 'total com abatimento');
// Taxa legal: Selic − IPCA com piso zero
const sel = new Map([['2026-01', 1.0], ['2026-02', 0.8]]);
const ipc = new Map([['2026-01', 0.4], ['2026-02', 1.2]]);
const leg = P.calcAtrasos({ parcelas: [{ competencia: '2026-01', vencimento: '2026-01-10', valor: 1000 }], dataBase: '2026-03-10', fatorManual: 1, jurosModo: 'legal', selicMapa: sel, ipcaMapa: ipc });
eq(leg.juros, 6, 'taxa legal: 0,6% em jan e piso zero em fev');
// Rito da prisão: 3 últimas antes do ajuizamento + as do curso do processo
const g2 = P.gerarParcelas({ inicio: '2025-01', fim: '2025-08', dia: 5, valor: 100 });
const rito = P.calcAtrasos({ parcelas: g2.parcelas, dataBase: '2025-09-01', fatorManual: 1, jurosModo: 'nenhum', dataAjuizamento: '2025-06-20' });
eq(rito.rito.qtdPrisao, 3 + 2, 'rito da prisão: 3 anteriores (abr, mai, jun) + 2 do curso (jul, ago)');
eq(rito.rito.qtdPenhora, 3, 'rito da penhora: jan a mar');
eq(rito.rito.prisao, 500, 'valor rito da prisão');
// Parcela a vencer não entra
const av = P.calcAtrasos({ parcelas: [{ competencia: '2026-05', vencimento: '2026-05-10', valor: 100 }], dataBase: '2026-04-30', fatorManual: 1, jurosModo: 'nenhum' });
eq(av.qtd, 0, 'parcela a vencer fora do atraso');

// IRPF: dedução da pensão reduz o imposto e nunca deixa negativo
const ip = P.calcIrpfPensao({ rendimentos: 150000, inss: 10000, pensaoPaga: 24000 });
assert(ip.economia > 0 && ip.com.devido >= 0 && ip.com.devido < ip.sem.devido); n += 1;
const ip2 = P.calcIrpfPensao({ rendimentos: 50000, inss: 4000, pensaoPaga: 12000 });
eq(ip2.com.devido, 0, 'renda baixa: sem imposto');
console.log(`pensao.test.js: ${n} verificações ok`);
eq(P.calcAnual({ tipo: 'sm', pct: 30, alimentandos: 2, trezeModo: 'parcela' }).media, 526.83, 'média mensal com 13ª: 6.321,90 / 12 sobe o meio centavo');
// índice manual ao mês: (1+r)^meses de competência
const tm = P.calcAtrasos({ parcelas: [{ competencia: '2026-01', vencimento: '2026-01-10', valor: 1000 }], dataBase: '2026-04-10', taxaManualMes: 0.5, jurosModo: 'nenhum' });
eq(tm.corrigido, Math.round(1000 * Math.pow(1.005, 3) * 100) / 100, 'taxa manual ao mês');
console.log('pensao.test.js (manual): ok');
