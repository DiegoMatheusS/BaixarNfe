/* Rescisão CLT: lógica de cálculo (sem DOM), usada pelo assistente em rescisao-ui.js e pelos testes.
 * Tabelas de INSS e IRRF vêm de ferramentas.js (window.PNTabelas), as mesmas da calculadora de férias.
 * Cada verba traz a memória de cálculo e o fundamento legal; o que não foi confirmado em fonte oficial
 * fica com incerto:true e aparece como "Conferir". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.RescisaoCLT = factory(root.PNTabelas);
})(typeof window !== 'undefined' ? window : globalThis, function criar(T) {
  'use strict';
  const { FERIAS_TABELAS, calcInss, calcIrrf } = T;

  const DIA_MS = 86400000;
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
  const parseISO = (t) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || '');
    if (!m) return null;
    const d = utc(+m[1], +m[2] - 1, +m[3]);
    return d.getUTCMonth() === +m[2] - 1 ? d : null;
  };
  const addDays = (d, n) => new Date(d.getTime() + n * DIA_MS);
  const diasDoMes = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const addMonths = (d, n) => {
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + n;
    // Código Civil, art. 132, § 3º: prazo em meses ou anos expira no dia de igual número ou, se não houver, no dia imediato.
    return d.getUTCDate() > diasDoMes(y, m) ? utc(y, m + 1, 1) : utc(y, m, d.getUTCDate());
  };
  const fmtData = (d) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
  const num = (n) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);

  const anosCompletos = (adm, fim) => {
    let n = fim.getUTCFullYear() - adm.getUTCFullYear();
    if (fim < addMonths(adm, 12 * n)) n -= 1;
    return Math.max(0, n);
  };
  // Meses fechados + 1 se sobrarem 15 dias ou mais (CLT, art. 146, parágrafo único). O último dia entra na conta.
  const mesesComFracao = (ini, fim, teto = Infinity) => {
    const limite = addDays(fim, 1);
    let m = 0;
    while (m < teto && addMonths(ini, m + 1) <= limite) m += 1;
    const resto = Math.round((limite - addMonths(ini, m)) / DIA_MS);
    return resto >= 15 && m < teto ? m + 1 : m;
  };
  // 13º: mês com 15 dias ou mais de trabalho conta 1/12 (Lei 4.090/1962, art. 1º, § 2º).
  const meses13 = (adm, fim) => {
    const ano = fim.getUTCFullYear();
    let total = 0;
    for (let m = 0; m <= fim.getUTCMonth(); m += 1) {
      if (adm.getUTCFullYear() === ano && adm.getUTCMonth() > m) continue;
      const primeiro = adm.getUTCFullYear() === ano && adm.getUTCMonth() === m ? adm.getUTCDate() : 1;
      const ultimo = m === fim.getUTCMonth() ? fim.getUTCDate() : diasDoMes(ano, m);
      if (ultimo - primeiro + 1 >= 15) total += 1;
    }
    return total;
  };

  // Seguro-desemprego 2026: faixas divulgadas pelo Ministério do Trabalho (vigência a partir de 11/01/2026).
  const SEGURO = {
    ano: 2026, piso: 1621.00, teto: 2518.65,
    faixa1: 2222.17, faixa2: 3703.99, base2: 1777.74,
    // Lei 7.998/1990, art. 4º: parcelas conforme nº da solicitação e meses de vínculo nos 36 meses anteriores.
    parcelas: { 1: [[24, 5], [12, 4]], 2: [[24, 5], [12, 4], [9, 3]], 3: [[24, 5], [12, 4], [6, 3]] },
    carencia: { 1: 12, 2: 9, 3: 6 },
  };

  const MODALIDADES = {
    'sem-justa': { nome: 'Dispensa sem justa causa', d13: true, fProp: true, multa: 0.4, saque: 1, seguro: 'sim' },
    pedido: { nome: 'Pedido de demissão', d13: true, fProp: true, multa: 0, saque: 0, seguro: 'nao' },
    acordo: { nome: 'Acordo entre empregado e empresa (CLT, art. 484-A)', d13: true, fProp: true, multa: 0.2, saque: 0.8, seguro: 'nao' },
    justa: { nome: 'Dispensa por justa causa', d13: false, fProp: false, multa: 0, saque: 0, seguro: 'nao' },
    termino: { nome: 'Término do contrato de experiência ou por prazo determinado', d13: true, fProp: true, multa: 0, saque: 1, seguro: 'conferir' },
    'antecipada-empregador': { nome: 'Rescisão antecipada do contrato a termo pela empresa', d13: true, fProp: true, multa: 0.4, saque: 1, seguro: 'conferir' },
    'antecipada-empregado': { nome: 'Rescisão antecipada do contrato a termo pelo empregado', d13: true, fProp: true, multa: 0, saque: 0, seguro: 'nao' },
  };

  function validar(inp) {
    const adm = parseISO(inp.adm), saida = parseISO(inp.saida);
    if (!adm || !saida) return 'Informe as datas de admissão e de saída.';
    if (saida < adm) return 'A data de saída não pode ser anterior à admissão.';
    if (!(inp.salario > 0)) return 'Informe o salário mensal.';
    if (!MODALIDADES[inp.modalidade]) return 'Escolha o tipo de rescisão.';
    if ((inp.modalidade === 'antecipada-empregador' || inp.modalidade === 'antecipada-empregado')) {
      const termo = parseISO(inp.termo);
      if (!termo || termo <= saida) return 'Informe a data prevista para o fim do contrato, posterior à data de saída.';
    }
    return null;
  }

  function calcular(inp) {
    const erro = validar(inp);
    if (erro) return { erro };
    const M = MODALIDADES[inp.modalidade];
    const adm = parseISO(inp.adm), saida = parseISO(inp.saida);
    const salario = round2(inp.salario);
    const media = round2(inp.media || 0);
    const variaveis = round2(inp.variaveisMes || 0);
    const dep = Math.max(0, inp.dependentes | 0);
    const rem = round2(salario + media);
    const verbas = [], descontos = [], avisos = [];
    const v = (id, nome, valor, memoria, fundamento, extra) => verbas.push({ id, nome, valor: round2(valor), memoria, fundamento, ...(extra || {}) });
    const d = (id, nome, valor, memoria, fundamento, extra) => descontos.push({ id, nome, valor: round2(valor), memoria, fundamento, ...(extra || {}) });

    // ---- aviso prévio ----
    const anos = anosCompletos(adm, saida);
    const diasCheio = Math.min(90, 30 + 3 * anos);
    let diasAviso = 0, avisoIndenizado = false;
    if (inp.modalidade === 'sem-justa' && inp.aviso === 'indenizado') { diasAviso = diasCheio; avisoIndenizado = true; }
    if (inp.modalidade === 'acordo' && inp.aviso === 'indenizado') { diasAviso = diasCheio / 2; avisoIndenizado = true; }
    const fim = avisoIndenizado ? addDays(saida, Math.ceil(diasAviso)) : saida;

    // ---- saldo de salário (mês comercial de 30 dias) ----
    const mesmoMes = adm.getUTCFullYear() === saida.getUTCFullYear() && adm.getUTCMonth() === saida.getUTCMonth();
    const primeiroDia = mesmoMes ? adm.getUTCDate() : 1;
    const ultimoDia = saida.getUTCDate();
    const diasSaldo = primeiroDia === 1 && ultimoDia === diasDoMes(saida.getUTCFullYear(), saida.getUTCMonth()) ? 30 : Math.min(30, ultimoDia - primeiroDia + 1);
    const saldo = round2(salario / 30 * diasSaldo);
    v('saldo', `Saldo de salário (${diasSaldo} dias)`, saldo, `${brl(salario)} ÷ 30 × ${diasSaldo} dias`, 'CLT, art. 477 e 462. Mês comercial de 30 dias.');
    if (variaveis > 0) v('variaveis', 'Horas extras, comissões e adicionais do último mês', variaveis, `Valor informado: ${brl(variaveis)}`, 'CLT, art. 457, § 1º, e art. 59. Valor lançado por você: confira com o contracheque.', { incerto: true });

    // ---- aviso ----
    if (avisoIndenizado) {
      const base = `${brl(rem)} ÷ 30 × ${num(diasAviso)} dias`;
      v('aviso', `Aviso prévio indenizado (${num(diasAviso)} dias)`, rem / 30 * diasAviso,
        inp.modalidade === 'acordo' ? `${base}. São ${diasCheio} dias (30 + 3 por ano completo, máximo 90); no acordo paga-se metade.` : `${base}. São 30 dias + 3 por ano completo (${anos} ${anos === 1 ? 'ano' : 'anos'}), máximo 90.`,
        inp.modalidade === 'acordo' ? 'CLT, art. 484-A, I, a; Lei 12.506/2011.' : 'CLT, art. 487, § 1º; Lei 12.506/2011.');
    }
    if (inp.modalidade === 'acordo' && avisoIndenizado) avisos.push('No acordo, a projeção do aviso indenizado (pago pela metade) para 13º e férias foi feita só pelos dias pagos. A lei não detalha esse ponto: confira com o contador.');
    if (inp.aviso === 'trabalhado' && ['sem-justa', 'acordo'].includes(inp.modalidade)) avisos.push('Aviso trabalhado: durante os 30 dias (ou mais, no aviso proporcional) a jornada é reduzida em 2 horas por dia ou o empregado pode faltar 7 dias corridos sem perder salário (CLT, art. 488). A data de saída informada deve ser o último dia trabalhado.');
    if (inp.modalidade === 'pedido' && inp.aviso === 'dispensado') avisos.push('Se a empresa dispensa o cumprimento do aviso pedido pelo empregado, não há desconto, mas o texto da lei não trata de forma expressa do pagamento nesse caso. Conferir com o contador.');

    // ---- 13º proporcional ----
    const m13 = M.d13 ? meses13(adm, fim) : 0;
    const decimo = round2(rem / 12 * m13);
    if (M.d13) v('d13', `13º salário proporcional (${m13}/12)`, decimo, `${brl(rem)} ÷ 12 × ${m13} ${m13 === 1 ? 'mês' : 'meses'} (mês com 15 dias ou mais de trabalho conta inteiro)${avisoIndenizado ? `. Contagem até ${fmtData(fim)}, já com a projeção do aviso.` : ''}`, 'Lei 4.090/1962, art. 1º, § 2º, e art. 3º; Decreto 57.155/1965. A projeção do aviso indenizado vem do CLT, art. 487, § 1º.');

    // ---- férias ----
    const completos = anosCompletos(adm, fim);
    const gozados = Math.max(0, Math.min(completos, inp.periodosGozados == null ? completos : inp.periodosGozados | 0));
    const vencidos = completos - gozados;
    let nDobra = 0;
    for (let i = gozados; i < completos; i += 1) if (fim > addMonths(adm, 12 * (i + 2))) nDobra += 1;
    const vencidasSimples = round2(rem * vencidos);
    const vencidasTerco = round2(vencidasSimples / 3);
    if (vencidos > 0) {
      v('fv', `Férias vencidas (${vencidos} ${vencidos === 1 ? 'período' : 'períodos'})`, vencidasSimples, `${brl(rem)} × ${vencidos} ${vencidos === 1 ? 'período' : 'períodos'} de 30 dias`, 'CLT, art. 146, caput; Constituição, art. 7º, XVII.');
      v('fv3', 'Um terço constitucional das férias vencidas', vencidasTerco, `${brl(vencidasSimples)} ÷ 3`, 'Constituição, art. 7º, XVII.');
    }
    const dobra = round2(nDobra * (rem + rem / 3));
    if (nDobra > 0) {
      v('fdobra', `Dobra das férias vencidas e não concedidas no prazo (${nDobra} ${nDobra === 1 ? 'período' : 'períodos'})`, dobra, `(${brl(rem)} + 1/3) × ${nDobra}`, 'CLT, art. 137 (pagamento em dobro quando as férias não são concedidas nos 12 meses seguintes ao período aquisitivo). A incidência do terço sobre a dobra é discutida: conferir.', { incerto: true });
      avisos.push('Há férias com o prazo de concessão vencido, pagas em dobro (CLT, art. 137). O cálculo assume que elas nunca foram gozadas nem pagas; se foram, ajuste o número de períodos já tirados.');
    }
    const inicioPeriodo = addMonths(adm, 12 * completos);
    const mFerias = M.fProp ? mesesComFracao(inicioPeriodo, fim, 12) : 0;
    const proporcionais = round2(rem / 12 * mFerias);
    const proporcionaisTerco = round2(proporcionais / 3);
    if (M.fProp) {
      v('fp', `Férias proporcionais (${mFerias}/12)`, proporcionais, `${brl(rem)} ÷ 12 × ${mFerias} ${mFerias === 1 ? 'mês' : 'meses'} do período aquisitivo em curso (fração de 15 dias ou mais conta como mês)`, 'CLT, art. 146, parágrafo único, e art. 147; Súmulas 171 e 261 do TST.');
      v('fp3', 'Um terço constitucional das férias proporcionais', proporcionaisTerco, `${brl(proporcionais)} ÷ 3`, 'Constituição, art. 7º, XVII.');
    } else avisos.push('Na justa causa não há férias proporcionais nem 13º proporcional. As férias vencidas continuam devidas.');

    // ---- indenização do art. 479 (contrato a termo antecipado pela empresa) ----
    let indenizacao479 = 0;
    if (inp.modalidade === 'antecipada-empregador' || inp.modalidade === 'antecipada-empregado') {
      const termo = parseISO(inp.termo);
      const restantes = Math.round((termo - saida) / DIA_MS);
      indenizacao479 = round2(rem / 30 * restantes / 2);
      const mem = `${brl(rem)} ÷ 30 × ${restantes} dias restantes ÷ 2`;
      if (inp.modalidade === 'antecipada-empregador') v('i479', 'Indenização pela rescisão antecipada do contrato a termo', indenizacao479, mem, 'CLT, art. 479: metade da remuneração a que o empregado teria direito até o fim do contrato. Se o contrato tiver cláusula assecuratória do direito recíproco de rescisão (art. 481), valem as regras do contrato por prazo indeterminado: conferir.', { incerto: true });
      else d('i480', 'Indenização devida pela empresa pela saída antecipada do empregado', indenizacao479, mem, 'CLT, art. 480: o empregado responde pelos prejuízos, limitados ao valor do art. 479. O valor real depende da prova do prejuízo: conferir.', { incerto: true });
    }

    // ---- bruto ----
    const bruto = round2(verbas.reduce((s, x) => s + x.valor, 0));

    // ---- descontos ----
    const saldoTrib = round2(saldo + variaveis);
    const inssSaldo = calcInss(saldoTrib);
    const irSaldo = calcIrrf(saldoTrib, inssSaldo, dep);
    const inss13 = decimo > 0 ? calcInss(decimo) : 0;
    const ir13 = decimo > 0 ? calcIrrf(decimo, inss13, dep) : { valor: 0 };
    d('inss', 'INSS sobre saldo de salário', inssSaldo, `Tabela progressiva ${FERIAS_TABELAS.ano} sobre ${brl(saldoTrib)}`, 'Lei 8.212/1991, art. 20; Portaria Interministerial MPS/MF 13/2026. Aviso indenizado e férias indenizadas não têm INSS.');
    const detIr = (r, base) => (r.usaSimplificado ? `Base ${brl(r.base)} (${brl(base)} − desconto simplificado de ${brl(FERIAS_TABELAS.simplificado)})` : `Base ${brl(r.base)} (${brl(base)} − INSS e dependentes)`) + `; alíquota ${num(r.aliquota * 100)}%${r.reducao > 0 ? `; redução da Lei 15.270/2025 de ${brl(r.reducao)}` : ''}`;
    d('irrf', 'IRRF sobre saldo de salário', irSaldo.valor, detIr(irSaldo, saldoTrib), 'Lei 15.270/2025 (tabela e redução de 2026); Lei 7.713/1988.');
    if (decimo > 0) {
      d('inss13', 'INSS sobre o 13º', inss13, `Tabela progressiva sobre ${brl(decimo)}, à parte do salário`, 'Lei 8.212/1991, art. 28, § 7º; o 13º tem base própria.');
      d('irrf13', 'IRRF sobre o 13º (tributação exclusiva na fonte)', ir13.valor, detIr(ir13, decimo), 'Lei 8.134/1990, art. 16; Lei 15.270/2025, art. 3º-A, § 3º (redução vale também no 13º).');
    }
    let descAviso = 0;
    if (inp.modalidade === 'pedido' && inp.aviso === 'nao-cumprido') {
      const limite = Math.max(0, bruto - inssSaldo - irSaldo.valor - inss13 - ir13.valor);
      descAviso = round2(Math.min(rem, limite));
      d('avisoNC', 'Desconto do aviso prévio não cumprido', descAviso, `Até um mês de remuneração (${brl(rem)}), limitado às verbas devidas`, 'CLT, art. 487, § 2º, e art. 477, § 5º (a compensação não pode passar de um mês de remuneração).');
    }
    const adiantado = round2(inp.decimoAdiantado || 0);
    if (adiantado > 0) d('adiant13', '13º já adiantado (1ª parcela)', adiantado, `Valor informado: ${brl(adiantado)}`, 'Lei 4.749/1965, art. 2º. Abate do 13º proporcional.');
    const outros = round2(inp.outrosDescontos || 0);
    if (outros > 0) d('outros', 'Outros descontos (vale, empréstimo, adiantamentos)', outros, `Valor informado: ${brl(outros)}`, 'CLT, art. 462 e art. 477, § 5º. Confira o que a empresa pode descontar.', { incerto: true });
    const totalDescontos = round2(descontos.reduce((s, x) => s + x.valor, 0));
    const liquido = round2(bruto - totalDescontos);
    if (liquido < 0) avisos.push('Os descontos passaram das verbas devidas: o saldo ficou negativo. Confira os valores informados.');

    // ---- FGTS ----
    const mesesServico = mesesComFracao(adm, saida);
    const estimado = inp.saldoFgts == null || !(inp.saldoFgts >= 0);
    const saldoBase = estimado ? round2(0.08 * rem * mesesServico) : round2(inp.saldoFgts);
    const baseDeposito = round2(saldoTrib + decimo + (avisoIndenizado ? round2(rem / 30 * diasAviso) : 0));
    const deposito = round2(baseDeposito * 0.08);
    const baseMulta = round2(saldoBase + deposito);
    const multa = round2(baseMulta * M.multa);
    const saque = round2(baseMulta * M.saque);
    const fgts = { deposito, baseDeposito, saldoBase, estimado, baseMulta, taxaMulta: M.multa, multa, taxaSaque: M.saque, saque };
    if (estimado && M.multa > 0) avisos.push('O saldo do FGTS foi estimado em 8% da remuneração por mês trabalhado, sem correção. Informe o saldo do extrato para a multa ficar exata.');

    // ---- prazo de pagamento ----
    const prazo = { data: fmtData(addDays(saida, 10)), fundamento: 'CLT, art. 477, § 6º: até 10 dias corridos contados do término do contrato. Atraso gera multa de um salário (§ 8º).' };
    if (avisoIndenizado) prazo.obs = 'Com aviso indenizado, o prazo conta da data da dispensa (a saída informada).';

    // ---- seguro-desemprego (informativo) ----
    const seguro = { elegivel: M.seguro, parcelas: null, valor: null, motivo: '' };
    if (M.seguro === 'nao') seguro.motivo = inp.modalidade === 'acordo' ? 'Na rescisão por acordo (art. 484-A) não há seguro-desemprego.' : inp.modalidade === 'justa' ? 'Na justa causa não há seguro-desemprego.' : 'Quem pede demissão não tem direito ao seguro-desemprego.';
    else {
      const sol = [1, 2, 3].includes(inp.solicitacao) ? inp.solicitacao : 1;
      const meses36 = Math.min(36, mesesServico);
      const regra = SEGURO.parcelas[sol].find(([min]) => meses36 >= min);
      const medio = rem;
      const valor = medio <= SEGURO.faixa1 ? medio * 0.8 : medio <= SEGURO.faixa2 ? (medio - SEGURO.faixa1) * 0.5 + SEGURO.base2 : SEGURO.teto;
      seguro.valor = round2(Math.min(SEGURO.teto, Math.max(SEGURO.piso, valor)));
      seguro.parcelas = regra && meses36 >= SEGURO.carencia[sol] ? regra[1] : 0;
      seguro.solicitacao = sol;
      seguro.meses36 = meses36;
      seguro.motivo = seguro.parcelas ? '' : `Com ${meses36} meses neste vínculo, a carência da ${sol}ª solicitação (${SEGURO.carencia[sol]} meses) pode não estar cumprida. Se houver outros vínculos nos últimos 18 ou 12 meses, eles contam.`;
    }

    return {
      modalidade: M.nome, rem, anos, diasCheio, diasAviso, avisoIndenizado, fim, diasSaldo, m13, mFerias, vencidos, nDobra, completos,
      verbas, descontos, bruto, totalDescontos, liquido, fgts, prazo, seguro, avisos,
      totalEmMaos: round2(liquido + multa + saque),
    };
  }

  return { calcular, validar, MODALIDADES, SEGURO, parseISO, fmtData, addDays, anosCompletos, mesesComFracao, meses13, brl, round2 };
});
