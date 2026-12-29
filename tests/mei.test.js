// Testes da lógica do assistente de abertura de MEI. Rodar: node tests/mei.test.js
const assert = require('assert');
const M = require('../mei.js');

let n = 0;
const eq = (a, b, label) => { n += 1; assert.deepStrictEqual(a, b, `${label}: obtido ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };

// DAS-MEI 2026 (salário mínimo R$ 1.621,00): 5% = 81,05; comércio 82,05; serviços 86,05; ambos 87,05
eq(M.dasMei({ ano: 2026, tipo: 'C' }).total, 82.05, 'DAS comércio 2026');
eq(M.dasMei({ ano: 2026, tipo: 'S' }).total, 86.05, 'DAS serviços 2026');
eq(M.dasMei({ ano: 2026, tipo: 'CS' }).total, 87.05, 'DAS ambos 2026');
eq(M.dasMei({ ano: 2026, tipo: 'C' }).inss, 81.05, 'INSS 2026');
// MEI caminhoneiro: 12% = 194,52; + ICMS 1 = 195,52; + ISS 5 = 199,52; ambos 200,52
eq(M.dasMei({ ano: 2026, tipo: 'C', caminhoneiro: true }).total, 195.52, 'caminhoneiro ICMS');
eq(M.dasMei({ ano: 2026, tipo: 'S', caminhoneiro: true }).total, 199.52, 'caminhoneiro ISS');
eq(M.dasMei({ ano: 2026, tipo: 'CS', caminhoneiro: true }).total, 200.52, 'caminhoneiro ambos');
// 2027 (R$ 1.743,00): INSS 87,15
eq(M.dasMei({ ano: 2027, tipo: 'C' }).total, 88.15, 'DAS comércio 2027');
eq(M.dasMei({ ano: 2027, tipo: 'S' }).incerto, true, 'valor de 2027 marcado como incerto');
eq(M.dasMei({ ano: 2031, tipo: 'S' }), null, 'sem salário mínimo para anos futuros');

// Limites (LC 238/2026): 81.000 em 2026; 110.000 em 2027; 140.000 de 2028 em diante
eq(M.limiteMeiAno(2026), 81000, 'limite 2026');
eq(M.limiteMeiAno(2027), 110000, 'limite 2027');
eq(M.limiteMeiAno(2029), 140000, 'limite 2029');
eq(M.limiteProporcional(2027, 1).mensal, 9166.67, 'proporcional mensal 2027 (planalto: R$ 9.166,67)');
eq(M.limiteProporcional(2028, 1).mensal, 11666.67, 'proporcional mensal 2028 (R$ 11.666,67)');
eq(M.limiteProporcional(2026, 7).meses, 6, 'julho: 6 meses');
eq(M.limiteProporcional(2026, 7).limite, 40500, '81.000/12 x 6');
eq(M.limiteProporcional(2026, 12).meses, 1, 'dezembro: 1 mês');
eq(M.limiteProporcional(2027, 1, true).anual, 251600, 'caminhoneiro tem limite próprio');

// Excesso: dentro, atenção (>80%), até 20% e acima de 20%
eq(M.avaliarExcesso(50000, 81000).zona, 'dentro', 'dentro');
eq(M.avaliarExcesso(70000, 81000).zona, 'atencao', '>80%');
eq(M.avaliarExcesso(90000, 81000).zona, 'ate20', 'até 20%');
eq(M.avaliarExcesso(97200, 81000).zona, 'ate20', 'exatamente 20% (R$ 97.200)');
eq(M.avaliarExcesso(97201, 81000).zona, 'acima20', 'acima de 20%');
eq(M.avaliarExcesso(97200, 81000).teto20, 97200, 'teto de 20%');

// Simples: Anexo III, 1ª faixa 6%; 2ª faixa efetiva
eq(M.simplesEfetiva('III', 120000).efetiva, 0.06, 'Anexo III 1ª faixa');
const ef2 = M.simplesEfetiva('III', 300000);
eq(ef2.faixa, 2, 'faixa 2');
eq(Math.round(ef2.efetiva * 100000) / 100000, 0.0808, 'efetiva Anexo III 300 mil = (300000*0,112-9360)/300000');
eq(M.anexoPorTipo('C', false), 'I', 'comércio -> Anexo I');
eq(M.anexoPorTipo('C', true), 'II', 'indústria -> Anexo II');
eq(M.anexoPorTipo('S', false), 'III', 'serviço -> Anexo III');
const me = M.custoME({ receitaMensal: 10000, tipo: 'S', ano: 2027, proLabore: 1743, honorarios: 300 });
eq(me.imposto, 600, 'ME serviços 10 mil/mês: 6%');
eq(me.inssSocio, 191.73, 'INSS 11% do pró-labore');
eq(me.total, 1091.73, 'total ME');
eq(M.custoME({ receitaMensal: 40000, tipo: 'S', ano: 2027 }).excedeME, true, 'receita acima de 360 mil');

// Elegibilidade e recomendação
const perfilBase = { socios: false, outraEmpresa: false, servidorFederal: false, estabelecimentos: 1, empregados: 0, receitaMensal: 4000, inicio: { ano: 2027, mes: 1 } };
const doceira = M.cnaePorCodigo('1091-1/02');
eq(M.recomendar(perfilBase, [doceira]).escolha, 'mei', 'doceira cabe no MEI');
eq(M.recomendar({ ...perfilBase, socios: true }, [doceira]).escolha, 'ltda', 'com sócio vai para Ltda');
eq(M.recomendar({ ...perfilBase, outraEmpresa: true }, [doceira]).escolha, 'me', 'outra empresa impede MEI');
eq(M.recomendar(perfilBase, [M.cnaePorCodigo('6911-7/01')]).escolha, 'me', 'advocacia não é MEI');
eq(M.recomendar({ ...perfilBase, servidorFederal: true }, [doceira]).mei.ok, false, 'servidor federal');
eq(M.recomendar({ ...perfilBase, empregados: 2 }, [doceira]).mei.ok, true, '2 empregados permitidos em 2027');
eq(M.recomendar({ ...perfilBase, empregados: 2, inicio: { ano: 2026, mes: 12 } }, [doceira]).mei.ok, false, '2 empregados não valem em 2026');
eq(M.recomendar({ ...perfilBase, receitaMensal: 15000 }, [doceira]).escolha, 'me', 'receita 180 mil passa de 110 mil +20%');
eq(M.recomendar({ ...perfilBase, receitaMensal: 9000 }, [doceira]).escolha, 'mei', '108 mil no limite de 110 mil');
eq(M.recomendar({ ...perfilBase, receitaMensal: 10000 }, [doceira]).mei.excesso.zona, 'ate20', '120 mil: até 20% acima de 110 mil');
eq(M.recomendar({ ...perfilBase, receitaMensal: 11300 }, [doceira]).escolha, 'me', '135.600 passa de 132.000 (20%)');
// julho de 2026: limite 40.500; receita de 3.000 x 6 = 18.000
eq(M.recomendar({ ...perfilBase, receitaMensal: 3000, inicio: { ano: 2026, mes: 7 } }, [doceira]).mei.prevista, 18000, 'receita prevista no primeiro ano');

// Busca de CNAE
const nomes = (q) => M.buscarCnae(q, 8).map((a) => a.c);
eq(nomes('confeiteira').includes('1091-1/02'), true, 'busca confeiteira');
eq(nomes('CABELEIREIRA')[0], '9602-5/01', 'busca sem acento/maiúscula');
eq(nomes('programador').includes('6201-5/01'), true, 'programador aparece e é vedado');
eq(M.cnaePorCodigo('6201-5/01').mei, false, 'software não é MEI');
eq(nomes('uber').includes('4923-0/02'), true, 'busca pelo nome popular');
eq(nomes('9602').includes('9602-5/01'), true, 'busca por código');
eq(nomes('xyzqwerty'), [], 'sem resultado');
eq(nomes(''), [], 'busca vazia');
eq(M.tipoDasAtividades([M.cnaePorCodigo('1091-1/02'), M.cnaePorCodigo('9602-5/01')]), 'CS', 'ICMS + ISS');
eq(M.tipoDasAtividades([M.cnaePorCodigo('9602-5/01')]), 'S', 'só serviço');
// Códigos únicos e formato
const cods = M.CNAE.map((a) => a.c);
eq(new Set(cods).size, cods.length, 'códigos CNAE únicos');
eq(M.CNAE.every((a) => /^\d{4}-\d\/\d{2}$/.test(a.c)), true, 'formato do CNAE');

// Calendário
// Vencimento do DAS em dia útil: 20/02/2027 é sábado; 20/11/2026 é feriado numa sexta; 20/04/2027 é dia comum
eq(M.vencimentoDas(2027, 2).data, '2027-02-22', 'sábado passa para segunda');
eq(M.vencimentoDas(2026, 11).data, '2026-11-23', 'feriado na sexta passa para segunda');
eq(M.vencimentoDas(2026, 12).data, '2026-12-21', 'igual ao calendário fiscal');
eq(M.vencimentoDas(2027, 4).prorrogado, false, 'dia útil não muda');
const cal = M.calendarioPrimeiroAno({ inicio: { ano: 2027, mes: 3 }, regime: 'mei', empregados: 0 });
eq(cal.find((x) => /Primeiro DAS/.test(x.titulo)).data, '2027-04-20', 'primeiro DAS em 20/04');
eq(cal.find((x) => /DASN/.test(x.titulo)).data, '2028-05-31', 'DASN até 31/05 do ano seguinte');
eq(M.calendarioPrimeiroAno({ inicio: { ano: 2027, mes: 12 }, regime: 'mei', empregados: 0 }).find((x) => /Primeiro DAS/.test(x.titulo)).data, '2028-01-20', 'dezembro -> janeiro');
eq(M.calendarioPrimeiroAno({ inicio: { ano: 2027, mes: 3 }, regime: 'me', empregados: 0 }).some((x) => /DEFIS/.test(x.titulo)), true, 'ME tem DEFIS');
eq(M.passosAbertura('mei').length > 4, true, 'passos do MEI');
console.log(`mei.test.js: ${n} verificações OK`);
