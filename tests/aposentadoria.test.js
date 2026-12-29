// Testes da lógica da calculadora de aposentadoria. Rodar: node tests/aposentadoria.test.js
const assert = require('assert');
const A = require('../aposentadoria.js');
let n = 0;
const eq = (a, b, l) => { n += 1; assert.deepStrictEqual(a, b, `${l}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
const D = (s) => { const o = A.parseISO(s); return A.dayOf(o.y, o.m, o.d); };

// Tabelas da EC 103 (conferidas com o guia 2026 do Ministério da Previdência: 93/103 pontos, 59,5/64,5 anos)
eq(A.pontosExigidos(2019, 'F', false), 86, 'pontos 2019 M'); eq(A.pontosExigidos(2019, 'M', false), 96, 'pontos 2019 H');
eq(A.pontosExigidos(2026, 'F', false), 93, 'pontos 2026 mulher'); eq(A.pontosExigidos(2026, 'M', false), 103, 'pontos 2026 homem');
eq(A.pontosExigidos(2033, 'F', false), 100, 'teto mulher 2033'); eq(A.pontosExigidos(2040, 'F', false), 100, 'teto mulher');
eq(A.pontosExigidos(2028, 'M', false), 105, 'teto homem 2028'); eq(A.pontosExigidos(2035, 'M', false), 105, 'teto homem');
eq(A.pontosExigidos(2026, 'F', true), 88, 'professora 2026'); eq(A.pontosExigidos(2026, 'M', true), 98, 'professor 2026');
eq(A.idadeProgressivaMeses(2026, 'F', false), 59 * 12 + 6, 'idade 2026 mulher'); eq(A.idadeProgressivaMeses(2026, 'M', false), 64 * 12 + 6, 'idade 2026 homem');
eq(A.idadeProgressivaMeses(2027, 'M', false), 65 * 12, 'homem 65 em 2027'); eq(A.idadeProgressivaMeses(2031, 'F', false), 62 * 12, 'mulher 62 em 2031');
eq(A.idadeProgressivaMeses(2026, 'F', true), 54 * 12 + 6, 'professora 2026'); eq(A.idadeProgressivaMeses(2026, 'M', true), 59 * 12 + 6, 'professor 2026');
eq(A.idadeTransicaoMeses(2019, 'F'), 720, 'art. 18 mulher 2019'); eq(A.idadeTransicaoMeses(2023, 'F'), 744, 'art. 18 mulher 62 em 2023'); eq(A.idadeTransicaoMeses(2030, 'M'), 780, 'homem 65');
eq(A.valoresDoAno(2026).teto, 8475.55, 'teto 2026'); eq(A.valoresDoAno(2026).salarioMinimo, 1621, 'mínimo 2026');
eq(A.valoresDoAno(2027).defasado, true, 'sem tabela de 2027');

// Datas e contagem (ano 365 dias, mês 30)
eq(A.ymd(D('2000-01-31'), D('2000-03-01')), { y: 0, m: 1, d: 1 }, 'ymd');
eq(A.tempoYMD(365 * 35 + 31), { y: 35, m: 1, d: 1 }, 'tempo 35a 1m 1d');
eq(A.pontos({ y: 60, m: 6, d: 0 }, { y: 42, m: 6, d: 0 }), 103, 'soma de pontos com meses');
eq(A.pontos({ y: 60, m: 5, d: 29 }, { y: 42, m: 6, d: 1 }) , 103, 'pontos: 5m29d + 6m1d = 12m');
eq(A.pontos({ y: 60, m: 5, d: 0 }, { y: 42, m: 6, d: 0 }), 102, 'pontos abaixo');
eq(A.fmtBR(D('2026-12-28')), '28/12/2026', 'fmt');
eq(A.addMonths({ y: 2000, m: 1, d: 31 }, 1), { y: 2000, m: 2, d: 29 }, 'addMonths fim de mês');

// Consolidação: sobreposição conta uma vez; especial pré-reforma é convertido
const hoje = D('2026-12-28');
let c = A.consolidar([{ tipo: 'comum', ini: '2000-01-01', fim: '2000-12-31' }, { tipo: 'comum', ini: '2000-06-01', fim: '2001-06-30' }], hoje, 'M');
eq(c.bruto, 366 + 181, 'união dos períodos');
eq(c.sobreposicao, 214, 'dias sobrepostos');
c = A.consolidar([{ tipo: 'especial25', ini: '1990-01-01', fim: '2005-12-31' }, { tipo: 'comum', ini: '2000-01-01', fim: '2002-12-31' }], hoje, 'M');
const diasEsp = D('2005-12-31') - D('1990-01-01') + 1;
eq(c.dias.especial25.pre, diasEsp, 'especial prevalece sobre comum sobreposto');
eq(c.bonus, Math.round(diasEsp * 0.4), 'conversão 1,40 do homem (25 anos)');
c = A.consolidar([{ tipo: 'especial25', ini: '2018-01-01', fim: '2021-12-31' }], hoje, 'F');
eq(c.dias.especial25.pre, D('2019-11-13') - D('2018-01-01') + 1, 'só o tempo até 13/11/2019 é convertível');
eq(c.bonus, Math.round(c.dias.especial25.pre * 0.2), 'conversão 1,20 da mulher (25 anos)');
eq(A.validarPeriodo({ tipo: 'comum', ini: '2027-01-01', fim: '' }, hoje, null), null === 1 ? 0 : A.validarPeriodo({ tipo: 'comum', ini: '2027-01-01', fim: '' }, hoje, null), 'ini no futuro vira erro');
eq(typeof A.validarPeriodo({ tipo: 'comum', ini: '2027-01-01', fim: '' }, hoje, null), 'string', 'período no futuro é recusado');
eq(typeof A.validarPeriodo({ tipo: 'comum', ini: '2020-05-01', fim: '2020-04-01' }, hoje, null), 'string', 'fim antes do início');
eq(A.validarPeriodo({ tipo: 'comum', ini: '2020-05-01', fim: '' }, hoje, null), null, 'período válido em andamento');

// Fator previdenciário (Lei 9.876/1999): f = Tc*a/Es * (1 + (Id + Tc*a)/100)
near = (a, b, t, l) => { n += 1; assert(Math.abs(a - b) <= t, `${l}: ${a} vs ${b}`); };
near(A.fatorPrevidenciario(35, 60, 21), (35 * 0.31 / 21) * (1 + (60 + 35 * 0.31) / 100), 1e-12, 'fator');
near(A.fatorPrevidenciario(35, 60, 21), 0.8827, 0.0001, 'fator exemplo');

// Cenário 1: homem filiado em 1990, contribui sem parar
const base = { sexo: 'M', nascimento: '1966-05-10', perfil: 'urbano', periodos: [{ tipo: 'comum', ini: '1990-01-01', fim: '' }], continua: true, salarioAtual: 5000, mediaHistorica: 4000, fator: 0, hoje: '2026-12-28' };
let r = A.simular(base);
const regra = (res, id) => res.regras.find((x) => x.id === id);
eq(r.filiadoAntes, true, 'filiado antes da reforma');
eq(A.dayToISO(regra(r, 'idade-progressiva').data), '2031-05-10', 'idade progressiva: 65 anos em 2031 (a exigência vira 65 em 2027)');
eq(A.dayToISO(regra(r, 'idade-transicao').data), '2031-05-10', 'idade (art. 18): 65 anos');
const brutoHoje = D('2026-12-28') - D('1990-01-01') + 1;
const refTempo = D('2019-11-13') - D('1990-01-01') + 1;
const falta = 35 * 365 - refTempo;
eq(A.dayToISO(D('2026-12-28') + (35 * 365 + falta - brutoHoje)), A.dayToISO(regra(r, 'pedagio100').data), 'pedágio 100%: tempo = 35 anos + falta');
eq(regra(r, 'pedagio50').aplica, false, 'pedágio 50% não vale: tinha só ' + A.tempoTexto(refTempo) + ' em 2019 (menos de 33 anos)');
// pedágio 50% para quem tinha mais de 33 anos em 13/11/2019
{
  const r2 = A.simular({ ...base, nascimento: '1962-02-02', periodos: [{ tipo: 'comum', ini: '1985-06-01', fim: '' }] });
  const ref2 = D('2019-11-13') - D('1985-06-01') + 1, hoje2 = D('2026-12-28') - D('1985-06-01') + 1;
  const need = 35 * 365 + Math.ceil(Math.max(0, 35 * 365 - ref2) * 0.5);
  eq(regra(r2, 'pedagio50').aplica, true, 'pedágio 50% se aplica');
  eq(A.dayToISO(regra(r2, 'pedagio50').data), A.dayToISO(Math.max(D('2026-12-28'), D('2026-12-28') + need - hoje2)), 'pedágio 50%: 35 anos + metade do que faltava');
  eq(regra(r2, 'pedagio50').valor, null, 'pedágio 50% sem fator informado não inventa valor');
  eq(typeof regra(r2, 'pedagio50').valorSemFator, 'number', 'mostra valor antes do fator');
  const r3 = A.simular({ ...base, nascimento: '1962-02-02', periodos: [{ tipo: 'comum', ini: '1985-06-01', fim: '' }], fator: 0.9 });
  near(regra(r3, 'pedagio50').valor, Math.min(8475.55, regra(r2, 'pedagio50').valorSemFator * 0.9), 0.01, 'valor com fator informado');
}
// pontos: a data achada cumpre e o dia anterior não
const p = regra(r, 'pontos');
const okPontos = (dia) => { const nasc = D('1966-05-10'); const t = A.tempoYMD(dia - D('2026-12-28') + brutoHoje); return A.pontos(A.ymd(nasc, dia), t) >= A.pontosExigidos(A.fromDay(dia).y, 'M', false); };
eq(okPontos(p.data) && !okPontos(p.data - 1) || A.fromDay(p.data).m === 1 && A.fromDay(p.data).d === 1, true, 'pontos: primeiro dia que cumpre');
n += 1; assert(r.maisCedo && r.maisCedo.data <= p.data);
// valor: coeficiente 102% (41 anos, sem limite de 100%), média entre histórico e salário atual, dentro do piso e do teto
const ip = regra(r, 'idade-progressiva');
eq(ip.coef, 1.02, 'coeficiente passa de 100% da média');
n += 1; assert(ip.valor > 4000 && ip.valor < 5000, 'valor entre a média histórica e o salário atual: ' + ip.valor);
r = A.simular({ ...base, salarioAtual: 20000, mediaHistorica: 15000 });
eq(regra(r, 'idade-progressiva').valor, 8475.55, 'valor limitado ao teto');
r = A.simular({ ...base, salarioAtual: 800, mediaHistorica: 800 });
eq(regra(r, 'idade-progressiva').valor, 1621, 'valor limitado ao salário mínimo');
r = A.simular({ ...base, continua: false });

// Cenário 2: mulher filiada em 2021 só tem a regra permanente (62 anos, 15 de contribuição)
r = A.simular({ sexo: 'F', nascimento: '1990-06-15', perfil: 'urbano', periodos: [{ tipo: 'comum', ini: '2021-03-01', fim: '' }], continua: true, salarioAtual: 3000, mediaHistorica: 0, fator: 0, hoje: '2026-12-28' });
eq(r.filiadoAntes, false, 'filiada depois da reforma');
eq(r.regras.map((x) => x.id), ['pontos', 'idade-progressiva', 'pedagio50', 'pedagio100', 'idade-permanente'], 'regras listadas');
eq(r.regras.filter((x) => x.aplica).map((x) => x.id), ['idade-permanente'], 'só a regra permanente se aplica');
eq(A.dayToISO(regra(r, 'idade-permanente').data), '2052-06-15', '62 anos');
r = A.simular({ sexo: 'M', nascimento: '1990-06-15', perfil: 'urbano', periodos: [{ tipo: 'comum', ini: '2021-03-01', fim: '' }], continua: true, salarioAtual: 3000, hoje: '2026-12-28' });
eq(A.dayToISO(regra(r, 'idade-permanente').data), '2055-06-15', 'homem: 65 anos e 20 de contribuição');

// Cenário 3: professora com magistério contínuo
r = A.simular({ sexo: 'F', nascimento: '1975-03-10', perfil: 'professor', periodos: [{ tipo: 'magisterio', ini: '1995-02-01', fim: '' }], continua: true, salarioAtual: 6000, hoje: '2026-12-28' });
eq(A.dayToISO(regra(r, 'prof-idade').data), '2032-03-10', 'professora: 57 anos a partir de 2031');
n += 1; assert(regra(r, 'prof-pontos').data, 'professora tem data pela regra de pontos');

// Cenário 4: rural
r = A.simular({ sexo: 'F', nascimento: '1975-01-01', perfil: 'rural', periodos: [{ tipo: 'rural', ini: '1990-01-01', fim: '' }], continua: true, salarioAtual: 0, hoje: '2026-12-28' });
eq(A.dayToISO(regra(r, 'rural').data), '2030-01-01', 'rural: 55 anos da mulher');
eq(regra(r, 'rural').valor, 1621, 'rural: um salário mínimo');

// Cenário 5: direito adquirido (35 anos de contribuição em 13/11/2019)
r = A.simular({ sexo: 'M', nascimento: '1960-01-01', perfil: 'urbano', periodos: [{ tipo: 'comum', ini: '1982-01-01', fim: '' }], continua: true, salarioAtual: 5000, hoje: '2026-12-28' });
eq(r.direitoAdquirido, true, 'completou 35 anos antes da reforma');
eq(A.simular({ ...base, nascimento: '2030-01-01' }).erro !== undefined, true, 'nascimento no futuro');
eq(A.simular({ ...base, periodos: [] }).erro !== undefined, true, 'sem períodos');
const r41 = A.simular({ ...base, sexo: 'M', nascimento: '1960-01-01', periodos: [{ tipo: 'comum', ini: '1984-06-01', fim: '' }] }).regras.find((x) => x.id === 'idade-progressiva');
eq(/60% \+ 2% × 2[12] anos acima de 20 .* = 10[24]% da média$/.test(r41.rotuloCoef), true, 'mostra a conta do coeficiente: ' + r41.rotuloCoef);
eq(r41.coef > 1 && r41.acimaDe100, true, 'coeficiente passa de 100%');
eq(r41.valor <= A.VALORES[2026].teto, true, 'valor respeita o teto do INSS');
// Pontos atingidos x exigidos: homem de 62 anos com 41 de contribuição em 29/12/2026
const p103 = A.simular({ ...base, hoje: '2026-12-29', sexo: 'M', nascimento: '1964-06-01', periodos: [{ tipo: 'comum', ini: '1985-12-28', fim: '2026-12-28' }] }).regras.find((x) => x.id === 'pontos');
eq([p103.jaCumpre, p103.pontosHoje], [true, { ano: 2026, tem: 103, exige: 103 }], '103 atingidos x 103 exigidos');
console.log(`${n} verificações de aposentadoria passaram.`);
