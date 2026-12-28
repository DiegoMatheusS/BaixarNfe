// Testes da lógica do IR no espólio. Rodar: node tests/espolio.test.js
const assert = require('assert');
const E = require('../espolio.js');

let n = 0;
const eq = (a, b, label) => { n += 1; assert.deepStrictEqual(a, b, `${label}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
const near = (a, b, tol, label) => { n += 1; assert(Math.abs(a - b) <= tol, `${label}: obtido ${a}, esperado ${b}`); };

// Datas e dia útil
eq(E.parseISO('2026-02-30'), null, 'data inválida');
eq(E.parseISO('2026-12-28'), { y: 2026, m: 12, d: 28 }, 'data válida');
eq(E.pascoa(2027), { y: 2027, m: 3, d: 28 }, 'Páscoa 2027');
eq(E.pascoa(2026), { y: 2026, m: 4, d: 5 }, 'Páscoa 2026');
eq(E.ultimoDiaUtilAbril(2027), '2027-04-30', 'último dia útil abril/2027 (sexta)');
eq(E.ultimoDiaUtilAbril(2026), '2026-04-30', 'último dia útil abril/2026 (quinta)');
eq(E.ultimoDiaUtilAbril(2025), '2025-04-30', 'último dia útil abril/2025 (quarta)');
eq(E.ultimoDiaUtilDoMes(2026, 5), '2026-05-29', 'último dia útil maio/2026 (sexta; 31/05 é domingo)');

// Prazo da DFE conforme P&R 107
eq(E.prazoDFE({ forma: 'escritura', decisao: '2025-07-10' }).data, '2026-05-29', 'escritura 2025 -> 29/05/2026');
eq(E.prazoDFE({ forma: 'judicial', decisao: '2025-11-20', transito: '2026-02-27' }).data, '2026-05-29', 'trânsito até fev/2026 -> 29/05/2026');
eq(E.prazoDFE({ forma: 'judicial', decisao: '2025-11-20', transito: '2026-02-27' }).anoCalendario, 2025, 'AC da DFE');
eq(E.prazoDFE({ forma: 'judicial', decisao: '2026-03-10', transito: '2026-04-15' }).data, '2027-04-30', 'trânsito 1/mar/2026 em diante -> abril/2027');
eq(E.prazoDFE({ forma: 'judicial', decisao: '2026-12-01', transito: '2027-02-28' }).data, '2027-04-30', 'trânsito até fev/2027 -> abril/2027');
eq(E.prazoDFE({ forma: 'judicial', decisao: '2026-12-01', transito: '2027-03-01' }).data, '2028-04-28', 'trânsito em 1/mar/2027 -> abril/2028 (28/04/2028, 30/04 é domingo)');
eq(E.prazoDFE({ forma: 'judicial', decisao: '2026-12-01', transito: '2026-11-01' }).erro !== undefined, true, 'trânsito antes da decisão');

// Declarações
let d = E.declaracoes({ obito: '2023-05-10', partilha: '2026-09-01', anterior: 'nao_entregue' });
eq(d.itens.map((i) => i.id), ['falecido-anterior', 'inicial', 'intermediaria-2024', 'intermediaria-2025', 'final'], 'lista de declarações');
d = E.declaracoes({ obito: '2026-03-01', partilha: '2026-11-01', anterior: 'entregue' });
eq(d.itens.map((i) => i.id), ['final'], 'óbito e partilha no mesmo ano');
eq(d.avisos.length, 1, 'aviso do mesmo ano');

// Ganho de capital: 15% fixo sobre a diferença (Lei 9.532, art. 23)
let g = E.calcGanhoBens([{ descricao: 'Casa', categoria: 'imovel_urbano', valorDeclarado: 200000, valorMercado: 500000, opcao: 'mercado' }]);
eq(g.itens[0].ganhoBruto, 300000, 'ganho bruto');
eq(g.itens[0].imposto, 45000, 'imposto 15% de 300 mil');
eq(g.total, 45000, 'total');
// Opção pelo valor declarado: nenhum imposto e valor de transferência = declarado
g = E.calcGanhoBens([{ categoria: 'imovel_urbano', valorDeclarado: 200000, valorMercado: 500000, opcao: 'declarado' }]);
eq([g.itens[0].imposto, g.itens[0].valorTransferencia], [0, 200000], 'opção declarado');
// Único imóvel até 440 mil: isento
g = E.calcGanhoBens([{ categoria: 'imovel_urbano', valorDeclarado: 100000, valorMercado: 440000, opcao: 'mercado', unicoImovel: true }]);
eq(g.itens[0].imposto, 0, 'único imóvel 440 mil isento');
g = E.calcGanhoBens([{ categoria: 'imovel_urbano', valorDeclarado: 100000, valorMercado: 440000.01, opcao: 'mercado', unicoImovel: true }]);
eq(g.itens[0].imposto > 0, true, 'único imóvel acima de 440 mil é tributado');
// Pequeno valor: soma por natureza até 35 mil
g = E.calcGanhoBens([
  { categoria: 'veiculo', valorDeclarado: 10000, valorMercado: 20000, opcao: 'mercado' },
  { categoria: 'veiculo', valorDeclarado: 5000, valorMercado: 15000, opcao: 'mercado' }]);
eq(g.total, 0, 'dois veículos somando 35 mil: isentos');
g = E.calcGanhoBens([
  { categoria: 'veiculo', valorDeclarado: 10000, valorMercado: 20000, opcao: 'mercado' },
  { categoria: 'veiculo', valorDeclarado: 5000, valorMercado: 15001, opcao: 'mercado' }]);
eq(g.total, 3000.15, 'acima de 35 mil: 15% de (10000 + 10001)');
// Até 1969
g = E.calcGanhoBens([{ categoria: 'imovel_rural', valorDeclarado: 1000, valorMercado: 900000, opcao: 'mercado', ate1969: true }]);
eq(g.total, 0, 'imóvel até 1969 isento');
// Valor de mercado abaixo do declarado: sem ganho e transferência pelo declarado
g = E.calcGanhoBens([{ categoria: 'outro', valorDeclarado: 50000, valorMercado: 40000, opcao: 'mercado' }]);
eq([g.total, g.itens[0].valorTransferencia], [0, 50000], 'mercado abaixo do declarado');

// Vários herdeiros: limite sobre o total; a leitura por herdeiro só gera o aviso "Conferir"
const casa = (v) => [{ categoria: 'imovel_urbano', valorDeclarado: 100000, valorMercado: v, opcao: 'mercado', unicoImovel: true }];
const conferir = (r) => r.avisos.some((a) => a.startsWith('Conferir'));
g = E.calcGanhoBens(casa(800000), { herdeiros: 1 });
eq([g.total, conferir(g)], [105000, false], '800 mil, 1 herdeiro: tributado, sem aviso');
g = E.calcGanhoBens(casa(800000), { herdeiros: 2 });
eq([g.total, g.totalPorHerdeiro, conferir(g)], [105000, 0, true], '800 mil, 2 herdeiros: tributado, com aviso');
g = E.calcGanhoBens(casa(900000), { herdeiros: 2 });
eq([g.total, conferir(g)], [120000, false], '900 mil, 2 herdeiros: as duas leituras tributam');
g = E.calcGanhoBens(casa(400000), { herdeiros: 2 });
eq([g.total, conferir(g)], [0, false], '400 mil: isento nas duas leituras');
// Mais de um imóvel: não existe único imóvel
g = E.calcGanhoBens([...casa(400000), { categoria: 'imovel_rural', valorDeclarado: 50000, valorMercado: 50000, opcao: 'declarado' }]);
eq(g.total, 45000, 'único imóvel ignorado com dois imóveis');
// Pequeno valor soma também os bens da mesma natureza transferidos pelo valor declarado
g = E.calcGanhoBens([
  { categoria: 'veiculo', valorDeclarado: 30000, valorMercado: 40000, opcao: 'declarado' },
  { categoria: 'veiculo', valorDeclarado: 10000, valorMercado: 20000, opcao: 'mercado' }]);
eq(g.total, 1500, 'veículos somando 50 mil: tributado');

// Venda futura pelo herdeiro (progressivo, Lei 8.981 art. 21)
eq(E.impostoVendaProgressivo(5e6), 750000, '15% até 5 milhões');
eq(E.impostoVendaProgressivo(6e6), 750000 + 175000, '17,5% sobre o que passa de 5 milhões');
eq(E.impostoVendaProgressivo(31e6), 750000 + 875000 + 4000000 + 225000, 'quatro faixas');

// Imposto da DFE (tabela mensal 2026, Lei 15.270)
let f = E.calcImpostoDFE({ meses: 1, rendimentos: 10000 });
// base 10000: 27,5% - 908,73 = 1841,27; sem redução (acima de 7.350)
eq(f.impostoTabela, 1841.27, 'tabela mensal 1 mês');
eq(f.reducao, 0, 'sem redução acima de 7.350');
f = E.calcImpostoDFE({ meses: 6, rendimentos: 60000 });
// 6 meses: faixa 27,5%: 60000*0,275 - 908,73*6 = 16500 - 5452,38 = 11047,62; limite de redução 7.350*6 = 44.100: sem redução
eq(f.impostoTabela, 11047.62, 'tabela de 6 meses');
f = E.calcImpostoDFE({ meses: 3, rendimentos: 15000, irrfRetido: 100 });
// base 15000 em 3 meses: faixa limite 4664,68*3 = 13994,04 < 15000 -> 27,5%: 4125 - 2726,19 = 1398,81; redução até 15000 (5000*3): min(1398,81; 938,67) = 938,67
eq(f.impostoTabela, 1398.81, '3 meses');
eq(f.reducao, 938.67, 'redução 3 meses');
eq(f.saldo, round(1398.81 - 938.67 - 100), 'saldo');
function round(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }
f = E.calcImpostoDFE({ meses: 1, rendimentos: 7000, dependentes: 0 });
// redução = 978,62 - 0,133145*7000 = 46,605 -> impostoTabela = 7000*.275 - 908,73 = 1016,27
near(f.reducao, 46.6, 0.01, 'redução entre 5.000 e 7.350');
// Deduções reduzem a base
f = E.calcImpostoDFE({ meses: 1, rendimentos: 10000, inss: 900, dependentes: 2, saude: 500 });
near(f.deducoesLegais, 900 + 2 * 189.59 + 500, 0.001, 'deduções legais');

// Cenário conferido por fora pelo Diego: R$ 60 mil em 6 meses, 1 dependente, R$ 5.000 de despesas médicas
f = E.calcImpostoDFE({ meses: 6, rendimentos: 60000, dependentes: 1, saude: 5000 });
eq([f.base, f.impostoTabela, f.reducao, f.impostoDevido], [53862.46, 9359.8, 0, 9359.8], 'cenário 60 mil em 6 meses');

// ITCMD MG
eq(E.calcItcmdMG(300000), 15000, 'ITCMD MG 5%');

console.log(`espolio: ${n} verificações ok`);
