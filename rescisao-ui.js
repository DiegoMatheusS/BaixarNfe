/* Rescisão CLT: assistente em tela cheia (um passo por vez), no mesmo estilo do IR do espólio (espolio.css).
 * Cálculo em rescisao.js (window.RescisaoCLT). Nada é enviado nem salvo: o estado fica só na memória da página. */
(function () {
  'use strict';
  const R = window.RescisaoCLT;
  const root = document.getElementById('esp-wizard');
  if (!R || !root) return;

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = R.brl;
  const num2 = (n) => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2).replace('.', ',');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // Lê o valor digitado. "1.250" e "1.250,90" são mil duzentos e cinquenta; "0,85" e "0.85" são decimais.
  const parseMoney = (s) => {
    const t = String(s == null ? '' : s).replace(/[^\d,.-]/g, '');
    if (!t) return 0;
    const v = t.includes(',') || /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  // ---------- validação: sem negativo, sem fração onde é inteiro, vazio nunca vira zero sem aviso ----------
  const RE_MOEDA = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/;
  function erroMoeda(str, rotulo, obrigatorio) {
    const t = String(str == null ? '' : str).trim();
    if (!t) return obrigatorio ? `${rotulo}: informe o valor (digite 0 se não houver).` : null;
    return RE_MOEDA.test(t) ? null : `${rotulo}: use só números, com vírgula nos centavos (exemplo: 1.250,90). Valores negativos não são aceitos.`;
  }
  function erroInteiro(str, rotulo, min, max, obrigatorio) {
    const t = String(str == null ? '' : str).trim();
    if (!t && !obrigatorio) return null;
    return /^\d{1,3}$/.test(t) && +t >= min && +t <= max ? null : `${rotulo}: use um número inteiro, de ${min} a ${max}.`;
  }
  const temValor = (s) => String(s == null ? '' : s).trim() !== '';
  const fmtISO = (iso) => { const d = R.parseISO(iso); return d ? R.fmtData(d) : ''; };

  const NOVO = () => ({
    step: 0, modalidade: '', aviso: '', adm: '', saida: '', termo: '', salario: '', dependentes: '', media: '', variaveis: '',
    vencidos: '', adiantado: '', outros: '', fgts: '', solicitacao: '',
  });
  const S = NOVO();

  const OPCOES = [
    ['sem-justa', 'A empresa me dispensou sem justa causa', 'A mais comum. Tem aviso prévio, multa de 40% do FGTS, saque do FGTS e, se cumprir os requisitos, seguro-desemprego.'],
    ['pedido', 'Eu pedi demissão', 'Sem multa nem saque do FGTS. Se não cumprir o aviso, a empresa pode descontar.'],
    ['acordo', 'Acordo entre mim e a empresa (art. 484-A)', 'Aviso indenizado pela metade, multa de 20%, saque de 80% do FGTS, sem seguro-desemprego.'],
    ['justa', 'A empresa me dispensou por justa causa', 'Só saldo de salário e férias vencidas com 1/3.'],
    ['termino', 'O contrato de experiência ou por prazo determinado terminou', 'Chegou ao fim na data prevista: sem aviso e sem multa de 40%, com saque do FGTS.'],
    ['antecipada-empregador', 'A empresa encerrou o contrato a prazo antes do fim', 'Contrato de experiência ou a prazo cortado pela empresa: há indenização de metade do que faltava (art. 479).'],
    ['antecipada-empregado', 'Eu encerrei o contrato a prazo antes do fim', 'Pode haver indenização à empresa pelos prejuízos (art. 480).'],
  ];
  const temAviso = () => ['sem-justa', 'acordo', 'pedido'].includes(S.modalidade);
  const AVISOS = {
    'sem-justa': [['indenizado', 'Indenizado', 'A empresa dispensou de trabalhar e paga o aviso em dinheiro.'], ['trabalhado', 'Trabalhado', 'Você cumpre o aviso na empresa e a saída é no último dia trabalhado.']],
    acordo: [['indenizado', 'Indenizado', 'A empresa paga metade do aviso (art. 484-A).'], ['trabalhado', 'Trabalhado', 'Você cumpre o aviso na empresa.']],
    pedido: [['cumprido', 'Cumprido', 'Você trabalhou o aviso.'], ['dispensado', 'A empresa me dispensou de cumprir', 'Sem desconto, mas conferir com o contador.'], ['nao-cumprido', 'Não cumprido', 'A empresa pode descontar até um mês de remuneração das verbas.']],
  };
  const eleg = () => (S.modalidade && R.MODALIDADES[S.modalidade] ? R.MODALIDADES[S.modalidade].seguro : 'nao');

  // ---------- entrada para o cálculo ----------
  function entrada(extra) {
    return Object.assign({
      modalidade: S.modalidade, aviso: S.aviso, adm: S.adm, saida: S.saida, termo: S.termo,
      salario: parseMoney(S.salario), media: parseMoney(S.media), variaveisMes: parseMoney(S.variaveis),
      dependentes: Math.max(0, parseInt(S.dependentes, 10) || 0), decimoAdiantado: parseMoney(S.adiantado), outrosDescontos: parseMoney(S.outros),
      saldoFgts: temValor(S.fgts) ? parseMoney(S.fgts) : null, solicitacao: parseInt(S.solicitacao, 10) || 1,
    }, extra || {});
  }
  function completosAtuais() { // períodos de 12 meses completos até o fim projetado, para decidir se o passo de férias existe
    if (!S.modalidade || !S.adm || !S.saida) return 0;
    const r = R.calcular(entrada({ salario: parseMoney(S.salario) || 1, termo: S.termo || '2099-01-01' }));
    return r.erro ? 0 : r.completos;
  }
  function resultado() {
    const c = completosAtuais();
    const venc = Math.max(0, Math.min(c, parseInt(S.vencidos, 10) || 0));
    return R.calcular(entrada({ periodosGozados: c - venc }));
  }

  // ---------- relatório (modelo único usado na tela, na impressão e no Word) ----------
  const FONTES = [
    ['CLT (Decreto-Lei 5.452/1943), arts. 59, 137, 146, 147, 457, 462, 477, 479 a 481, 484-A, 487 e 488', 'https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm'],
    ['Lei 12.506/2011, aviso prévio proporcional ao tempo de serviço', 'https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2011/lei/l12506.htm'],
    ['Lei 4.090/1962, gratificação de Natal (13º salário)', 'https://www.planalto.gov.br/ccivil_03/leis/l4090.htm'],
    ['Lei 8.036/1990, FGTS (arts. 15, 18 e 20)', 'https://www.planalto.gov.br/ccivil_03/leis/l8036consol.htm'],
    ['Lei 7.998/1990, seguro-desemprego (arts. 3º e 4º)', 'https://www.planalto.gov.br/ccivil_03/leis/l7998compilado.htm'],
    ['Lei 15.270/2025, tabela e redução do IRRF a partir de 2026', 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15270.htm'],
    ['Valores do seguro-desemprego 2026, Ministério do Trabalho e Emprego', 'https://agenciagov.ebc.com.br/noticias/202601/mte-reajusta-valores-do-beneficio-seguro-desemprego'],
  ];
  const VALIDAR_FIXO = [
    'Média de horas extras, comissões e adicionais: se integra aviso, férias e 13º e como entra o descanso semanal remunerado, conforme convenção coletiva e contracheques.',
    'Saldo do FGTS: a multa incide sobre o saldo corrigido e todos os depósitos devidos, inclusive de meses anteriores ainda não feitos. Confira o extrato do FGTS com a base da multa.',
    'Imposto de Renda: a tabela de 2026 e a redução da Lei 15.270/2025 aplicadas ao saldo de salário e ao 13º, e a opção pelo desconto simplificado, conforme o programa de folha da empresa.',
    'Estabilidades (gestante, acidente de trabalho, CIPA, dirigente sindical) e indenização adicional da data-base (Lei 7.238/1984, art. 9º): não são calculadas aqui.',
    'Seguro-desemprego: valor e número de parcelas dependem da média dos três últimos salários e do histórico de todos os vínculos. Vale o cálculo do sistema do Ministério do Trabalho.',
  ];

  function modeloRelatorio() {
    const r = resultado();
    if (r.erro) return { erro: r.erro };
    const adm = fmtISO(S.adm), saida = fmtISO(S.saida);
    const dados = [
      ['Tipo de rescisão', r.modalidade],
      ...(S.aviso && temAviso() ? [['Aviso prévio', (AVISOS[S.modalidade].find((a) => a[0] === S.aviso) || [0, S.aviso])[1]]] : []),
      ['Data de admissão', adm],
      ['Data de saída', saida + (r.avisoIndenizado ? ` (contrato projetado até ${R.fmtData(r.fim)} pelo aviso indenizado)` : '')],
      ...(S.termo ? [['Fim previsto do contrato', fmtISO(S.termo)]] : []),
      ['Salário mensal', brl(parseMoney(S.salario))],
      ['Média de extras e adicionais', brl(parseMoney(S.media))],
      ['Remuneração usada em férias, 13º e aviso', brl(r.rem)],
      ['Tempo de serviço', `${r.anos} ${r.anos === 1 ? 'ano completo' : 'anos completos'}`],
    ];
    const resumo = [
      ['Total bruto das verbas', brl(r.bruto)],
      ['Descontos', `− ${brl(r.totalDescontos)}`],
      ['Líquido das verbas rescisórias', brl(r.liquido)],
      ['FGTS a depositar pela empresa (8%)', brl(r.fgts.deposito)],
      ...(r.fgts.taxaMulta > 0 ? [[`Multa de ${r.fgts.taxaMulta * 100}% do FGTS (paga pela empresa)`, brl(r.fgts.multa)]] : []),
      ...(r.fgts.taxaSaque > 0 ? [[`FGTS liberado para saque (${r.fgts.taxaSaque * 100}%)`, brl(r.fgts.saque)]] : []),
      ...(r.fgts.multa + r.fgts.saque > 0 ? [['Total em mãos (líquido + multa + saque)', brl(r.totalEmMaos)]] : []),
      ['Prazo para pagar a rescisão', r.prazo.data],
    ];
    const seguro = [];
    if (r.seguro.elegivel === 'nao') seguro.push(r.seguro.motivo);
    else {
      if (r.seguro.parcelas) seguro.push(`Estimativa: ${r.seguro.parcelas} parcelas de cerca de ${brl(r.seguro.valor)} (${r.seguro.solicitacao}ª solicitação, ${r.seguro.meses36} meses de vínculo nos últimos 36). Piso e teto de 2026: ${brl(R.SEGURO.piso)} e ${brl(R.SEGURO.teto)}.`);
      else seguro.push(r.seguro.motivo);
      seguro.push('O pedido é feito até 120 dias após a dispensa, pelo app Carteira de Trabalho Digital ou no gov.br. Valor e parcelas oficiais saem do sistema do Ministério do Trabalho: conferir.');
      if (r.seguro.elegivel === 'conferir') seguro.push('No término do contrato a prazo, o direito ao seguro-desemprego não é automático: conferir no Ministério do Trabalho.');
    }
    const incertos = r.verbas.concat(r.descontos).filter((x) => x.incerto).map((x) => `${x.nome}: ${x.fundamento}`);
    return { r, dados, resumo, seguro, incertos, avisos: r.avisos, validar: incertos.concat(VALIDAR_FIXO) };
  }

  const tagC = '<span class="esp-tag">Conferir</span> ';
  const avisosHTML = (arr) => (arr && arr.length ? `<ul class="esp-warn">${arr.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '');
  const tabelaItens = (itens, sinal, paraRelatorio) => {
    const rot = sinal ? "Desconto" : "Verba";
    const linhas = itens.map((x) => `<tr><td data-l="${rot}"><b>${esc(x.nome)}</b>${x.incerto ? ` ${tagC}` : ''}</td><td data-l="Como foi calculado">${esc(x.memoria)}${paraRelatorio ? `<br><small>${esc(x.fundamento)}</small>` : ''}</td><td data-l="Valor"><b>${sinal}${brl(x.valor)}</b></td></tr>`).join('');
    return `<div class="esp-tablewrap"><table class="esp-res"><thead><tr><th>${rot}</th><th>Como foi calculado${paraRelatorio ? ' e fundamento' : ''}</th><th>Valor</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
  };
  const listaDl = (rows) => `<dl class="esp-dl">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;

  function relatorioHTML(paraImpressao) {
    const m = modeloRelatorio();
    if (m.erro) return `<p class="esp-note">${esc(m.erro)}</p>`;
    const { r } = m;
    let h = `<header class="esp-rhead"><h1>Rescisão do contrato de trabalho: memória de cálculo</h1><p>Gerado em ${R.fmtData(R.parseISO(hojeISO()))} em procurandodanfe.com.br. Estimativa informativa com as tabelas de 2026: não substitui o termo de rescisão, o contador nem o advogado.</p></header>`;
    h += `<section><h2>1. Dados informados</h2>${listaDl(m.dados)}</section>`;
    h += `<section><h2>2. Resumo</h2>${listaDl(m.resumo)}${avisosHTML(r.avisos)}</section>`;
    h += `<section><h2>3. Verbas rescisórias</h2>${tabelaItens(r.verbas, '', true)}<p><b>Total bruto: ${brl(r.bruto)}</b></p></section>`;
    h += `<section><h2>4. Descontos</h2>${r.descontos.length ? tabelaItens(r.descontos, '− ', true) : '<p>Sem descontos.</p>'}<p><b>Total de descontos: ${brl(r.totalDescontos)}. Líquido: ${brl(r.liquido)}</b></p></section>`;
    const f = r.fgts;
    h += `<section><h2>5. FGTS</h2><ul><li>Depósito rescisório: 8% de ${brl(f.baseDeposito)} (saldo de salário, 13º e aviso indenizado) = <b>${brl(f.deposito)}</b>. Fundamento: Lei 8.036/1990, art. 15 e 18, e Súmula 305 do TST.</li>` +
      (f.taxaMulta > 0 ? `<li>Base da multa: saldo do FGTS ${f.estimado ? '(estimado, sem correção) ' : ''}${brl(f.saldoBase)} + depósito ${brl(f.deposito)} = ${brl(f.baseMulta)}. Multa de ${f.taxaMulta * 100}% = <b>${brl(f.multa)}</b>, paga pela empresa e não descontada do saldo.</li>` : '<li>Não há multa do FGTS nesta modalidade.</li>') +
      (f.taxaSaque > 0 ? `<li>Saque liberado: ${f.taxaSaque * 100}% de ${brl(f.baseMulta)} = <b>${brl(f.saque)}</b> (Lei 8.036/1990, art. 20).</li>` : '<li>Não há saque do FGTS nesta modalidade; o saldo fica na conta.</li>') + '</ul></section>';
    h += `<section><h2>6. Prazo de pagamento</h2><p>Até <b>${r.prazo.data}</b>. ${esc(r.prazo.fundamento)} ${esc(r.prazo.obs || '')}</p></section>`;
    h += `<section><h2>7. Seguro-desemprego (informativo)</h2><ul>${m.seguro.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`;
    h += `<section><h2>8. O que um contador deve validar</h2><ul>${m.validar.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`;
    h += `<section><h2>9. Fontes</h2><ul>${FONTES.map(([t, u]) => `<li>${esc(t)}${paraImpressao ? ` (${esc(u)})` : ` <a href="${esc(u)}" target="_blank" rel="noopener">abrir</a>`}</li>`).join('')}</ul></section>`;
    return h;
  }

  // ---------- passos ----------
  const radio = (name, valor, titulo, desc, marcado) => `<label class="esp-opt"><input type="radio" name="${name}" value="${esc(valor)}"${marcado ? ' checked' : ''}><span><b>${esc(titulo)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
  const campo = (id, rotulo, valor, extra) => `<label class="esp-field"><span>${esc(rotulo)}</span><input id="${id}" ${extra || ''} value="${esc(valor)}"></label>`;
  const marcado = (name) => { const r = root.querySelector(`input[name=${name}]:checked`); return r ? r.value : ''; };

  function listaSteps() {
    const s = ['inicio', 'modalidade'];
    if (temAviso()) s.push('aviso');
    s.push('datas');
    if (S.modalidade.startsWith('antecipada')) s.push('termo');
    s.push('salario', 'media');
    if (completosAtuais() > 0) s.push('ferias');
    s.push('ajustes');
    if (S.modalidade && (R.MODALIDADES[S.modalidade].multa > 0 || R.MODALIDADES[S.modalidade].saque > 0)) s.push('fgts');
    if (eleg() !== 'nao') s.push('seguro');
    s.push('res-verbas', 'res-final', 'relatorio');
    return s;
  }

  const PASSOS = {
    inicio() {
      return { titulo: 'Vamos calcular a sua rescisão, um passo por vez.', lead: 'Em poucos minutos você descobre as verbas a receber, os descontos de INSS e Imposto de Renda, o FGTS e o prazo de pagamento. No fim, recebe um relatório com a memória de cálculo de cada verba para imprimir, salvar em PDF ou baixar em Word.',
        corpo: '<ul class="esp-checks"><li>Saldo de salário, aviso prévio proporcional, férias e 13º</li><li>Multa e saque do FGTS, INSS e IRRF com as tabelas de 2026</li><li>Seguro-desemprego (informativo) e prazo para a empresa pagar</li></ul><p class="esp-note">Nada do que você digita é enviado ou guardado: tudo fica só nesta janela. Se fechar a página, as respostas se perdem. O resultado é uma estimativa e não substitui o termo de rescisão, o contador ou o advogado.</p>', proximo: 'Começar' };
    },
    modalidade() {
      return { titulo: 'Como o contrato terminou?', lead: 'O tipo de rescisão define quais verbas você recebe.',
        corpo: OPCOES.map(([v, t, d]) => radio('mod', v, t, d, S.modalidade === v)).join(''),
        validar() { const v = marcado('mod'); if (!v) return 'Escolha uma opção para continuar.'; if (v !== S.modalidade) { S.modalidade = v; S.aviso = ''; } return null; } };
    },
    aviso() {
      const lista = AVISOS[S.modalidade];
      return { titulo: 'Como foi o aviso prévio?', lead: S.modalidade === 'pedido' ? 'Quem pede demissão deve avisar a empresa com 30 dias de antecedência.' : 'O aviso é de 30 dias mais 3 dias por ano completo de serviço, até 90 dias (Lei 12.506/2011).',
        corpo: lista.map(([v, t, d]) => radio('avi', v, t, d, S.aviso === v)).join(''),
        validar() { const v = marcado('avi'); if (!v) return 'Escolha como foi o aviso prévio.'; S.aviso = v; return null; } };
    },
    datas() {
      const indeniz = S.aviso === 'indenizado';
      return { titulo: 'Quais são as datas do contrato?', lead: indeniz ? 'Como o aviso é indenizado, use na saída a data em que você foi dispensado. A projeção do aviso é calculada automaticamente.' : 'Use o último dia em que você trabalhou, incluindo o aviso prévio trabalhado, se houve.',
        corpo: '<div class="esp-two">' + campo('f-adm', 'Data de admissão', S.adm, 'type="date" max="' + hojeISO() + '"') + campo('f-sai', indeniz ? 'Data da dispensa' : 'Último dia de trabalho', S.saida, 'type="date"') + '</div>',
        validar() {
          S.adm = $('#f-adm').value; S.saida = $('#f-sai').value;
          const a = R.parseISO(S.adm), s = R.parseISO(S.saida);
          if (!a || !s) return 'Informe as duas datas.';
          if (s < a) return 'A saída não pode ser antes da admissão.';
          return null;
        } };
    },
    termo() {
      return { titulo: 'Quando o contrato terminaria?', lead: 'Informe a data prevista para o fim do contrato a prazo. Ela define quantos dias faltavam e o valor da indenização do art. 479 ou 480.',
        corpo: campo('f-termo', 'Data prevista de término', S.termo, 'type="date"'),
        validar() { S.termo = $('#f-termo').value; const t = R.parseISO(S.termo), s = R.parseISO(S.saida); if (!t || t <= s) return 'A data prevista deve ser depois da saída.'; return null; } };
    },
    salario() {
      return { titulo: 'Qual é o seu salário?', lead: 'Salário bruto mensal, o valor do contrato antes dos descontos.',
        corpo: campo('f-sal', 'Salário bruto mensal (R$)', S.salario, 'inputmode="decimal" placeholder="Ex.: 3.000,00" autocomplete="off"') + campo('f-dep', 'Dependentes para o Imposto de Renda (opcional)', S.dependentes, 'inputmode="numeric" placeholder="0"') + '<p class="esp-note">Cada dependente reduz a base do Imposto de Renda. Deixe em branco se não declara dependentes na empresa.</p>',
        validar() { S.salario = $('#f-sal').value; S.dependentes = $('#f-dep').value; return erroMoeda(S.salario, 'Salário', true) || erroInteiro(S.dependentes, 'Dependentes', 0, 20) || (parseMoney(S.salario) > 0 ? null : 'Informe o salário, por exemplo 3.000,00.'); } };
    },
    media() {
      return { titulo: 'Você recebe horas extras, comissões ou adicionais?', lead: 'Opcional. Valores variáveis entram na base de aviso, férias e 13º pela média. Se não recebe, deixe em branco e continue.',
        corpo: campo('f-med', 'Média mensal de extras, comissões e adicionais (R$)', S.media, 'inputmode="decimal" placeholder="0,00"') + campo('f-var', 'Quanto recebeu disso no último mês trabalhado (R$)', S.variaveis, 'inputmode="decimal" placeholder="0,00"') + '<p class="esp-note">A média costuma ser dos últimos 12 meses, mas convenções coletivas podem mudar isso. Esse ponto aparece em "conferir" no relatório.</p>',
        validar() { S.media = $('#f-med').value; S.variaveis = $('#f-var').value; return erroMoeda(S.media, 'Média mensal') || erroMoeda(S.variaveis, 'Último mês'); } };
    },
    ferias() {
      const c = completosAtuais();
      const r = R.calcular(entrada({ salario: parseMoney(S.salario) || 1, periodosGozados: c }));
      return { titulo: 'Você tem férias vencidas?', lead: `Pelas datas informadas, você completou ${c} ${c === 1 ? 'período' : 'períodos'} de 12 meses de trabalho${r.avisoIndenizado ? ' (já com a projeção do aviso)' : ''}. Quantos deles você ainda não tirou nem recebeu?`,
        corpo: campo('f-ven', 'Períodos de férias vencidos', S.vencidos, 'inputmode="numeric" autocomplete="off" placeholder="Ex.: 0"') + '<p class="esp-note">Digite 0 se todas as férias de períodos completos já foram tiradas ou pagas. Férias não concedidas dentro do prazo são pagas em dobro (CLT, art. 137), e a calculadora aplica isso automaticamente.</p>',
        validar() { S.vencidos = $('#f-ven').value.trim(); return erroInteiro(S.vencidos, 'Períodos vencidos', 0, c, true); } };
    },
    ajustes() {
      return { titulo: 'Há algo a descontar ou já pago?', lead: 'Opcional. Deixe em branco se não se aplica.',
        corpo: campo('f-adi', '13º já adiantado neste ano (R$)', S.adiantado, 'inputmode="decimal" placeholder="0,00"') + campo('f-out', 'Outros descontos: vale, empréstimo, adiantamento (R$)', S.outros, 'inputmode="decimal" placeholder="0,00"'),
        validar() { S.adiantado = $('#f-adi').value; S.outros = $('#f-out').value; return erroMoeda(S.adiantado, '13º já adiantado') || erroMoeda(S.outros, 'Outros descontos'); } };
    },
    fgts() {
      return { titulo: 'Qual é o saldo do seu FGTS?', lead: 'Opcional, mas deixa a multa e o saque exatos. Veja no extrato do app FGTS, do saldo total da conta deste emprego.',
        corpo: campo('f-fgts', 'Saldo do FGTS na conta (R$)', S.fgts, 'inputmode="decimal" placeholder="Ex.: 20.000,00"') + '<p class="esp-note">Se deixar em branco, o saldo é estimado em 8% da remuneração por mês trabalhado, sem correção. Isso costuma subestimar o valor real.</p>',
        validar() { S.fgts = $('#f-fgts').value; return erroMoeda(S.fgts, 'Saldo do FGTS'); } };
    },
    seguro() {
      return { titulo: 'É a sua primeira vez pedindo seguro-desemprego?', lead: 'O número de parcelas depende de quantas vezes você já recebeu o benefício.',
        corpo: radio('sol', '1', 'Primeira solicitação', '', S.solicitacao === '1') + radio('sol', '2', 'Segunda solicitação', '', S.solicitacao === '2') + radio('sol', '3', 'Terceira ou mais', '', S.solicitacao === '3') + (eleg() === 'conferir' ? '<p class="esp-note">No término do contrato a prazo, o direito ao benefício não é automático: confira no Ministério do Trabalho.</p>' : ''),
        validar() { const v = marcado('sol'); if (!v) return 'Escolha uma das opções para continuar.'; S.solicitacao = v; return null; } };
    },
    'res-verbas'() {
      const r = resultado();
      if (r.erro) return { titulo: 'Faltam dados.', lead: r.erro, corpo: '', proximo: 'Continuar' };
      return { titulo: `Verbas rescisórias: ${brl(r.bruto)} brutos.`, lead: 'Cada linha mostra como o valor foi calculado. Itens marcados como "Conferir" têm uma regra que a lei não fecha ou que depende de convenção coletiva.',
        corpo: `${tabelaItens(r.verbas, '', false)}${avisosHTML(r.avisos)}`, proximo: 'Ver descontos e FGTS' };
    },
    'res-final'() {
      const m = modeloRelatorio();
      if (m.erro) return { titulo: 'Faltam dados.', lead: m.erro, corpo: '', proximo: 'Continuar' };
      const { r } = m;
      return { titulo: `Líquido das verbas: ${brl(r.liquido)}.`, lead: r.fgts.multa + r.fgts.saque > 0 ? `Somando a multa e o saque do FGTS, o total em mãos é de ${brl(r.totalEmMaos)}.` : 'Veja os descontos, o FGTS e o prazo de pagamento.',
        corpo: `<h3>Descontos</h3>${r.descontos.length ? tabelaItens(r.descontos, '− ', false) : '<p>Sem descontos.</p>'}<h3>Resumo</h3>${listaDl(m.resumo)}<h3>Seguro-desemprego</h3><ul class="esp-checks">${m.seguro.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p class="esp-note">Prazo: ${esc(r.prazo.fundamento)}</p>`, proximo: 'Ver o relatório' };
    },
    relatorio() {
      return { titulo: 'Pronto! Seu relatório está aqui.', lead: 'Imprima, salve em PDF ou baixe em Word para levar ao contador ou conferir com o RH.', raw: true,
        corpo: `<div class="esp-actions"><button type="button" class="esp-btn" data-act="imprimir">Imprimir ou salvar em PDF</button><button type="button" class="esp-btn esp-sec" data-act="word">Baixar em Word</button><button type="button" class="esp-btn esp-sec" data-act="reiniciar">Começar de novo</button></div><div class="esp-report-box">${relatorioHTML(false)}</div>`, ultimo: true };
    },
  };

  // ---------- engine do assistente (mesma mecânica do espólio) ----------
  function stepAtual() {
    const ids = listaSteps();
    if (S.step >= ids.length) S.step = ids.length - 1;
    if (S.step < 0) S.step = 0;
    const nome = ids[S.step];
    return { nome, def: PASSOS[nome](), total: ids.length };
  }
  const reduz = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Só a barra de progresso anima (largura); o texto dos passos nunca muda de opacidade nem de posição.
  let pctAnterior = 0;
  const trocar = (delta) => { S.step += delta; render(true, delta); };

  // Cinco etapas fixas: o total não muda com o tipo de rescisão e a barra não anda para trás ao avançar.
  const ETAPAS = [
    ['Contrato', ['inicio', 'modalidade', 'aviso', 'datas', 'termo']],
    ['Salário e férias', ['salario', 'media', 'ferias']],
    ['Descontos e FGTS', ['ajustes', 'fgts', 'seguro']],
    ['Resultado', ['res-verbas', 'res-final']],
    ['Relatório', ['relatorio']],
  ];
  function progresso(nome) {
    const e = ETAPAS.findIndex((x) => x[1].includes(nome));
    const daEtapa = listaSteps().filter((x) => ETAPAS[e][1].includes(x));
    const pct = nome === 'relatorio' ? 100 : Math.round(((e + daEtapa.indexOf(nome) / daEtapa.length) / ETAPAS.length) * 100);
    return { pct, rotulo: `Etapa ${e + 1} de ${ETAPAS.length}: ${ETAPAS[e][0]}` };
  }

  function render(foco, dir) {
    const { nome, def } = stepAtual();
    const prog = progresso(nome);
    const pct = dir < 0 ? prog.pct : Math.max(prog.pct, pctAnterior);
    const animar = foco !== false && !reduz();
    const larguraInicial = animar ? pctAnterior : pct;
    pctAnterior = pct;
    const primeiro = S.step === 0;
    root.innerHTML = `<div class="esp-top"><div class="esp-topbar"><span>${esc(prog.rotulo)}</span><button type="button" class="esp-close" data-act="fechar" aria-label="Fechar assistente">✕ Fechar</button></div><div class="esp-progwrap"><div class="esp-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(prog.rotulo)}"><i style="width:${larguraInicial}%"></i></div></div></div>
<main class="esp-stage"><div class="esp-inner"><h2 id="esp-h" tabindex="-1">${def.raw ? def.titulo : esc(def.titulo)}</h2><p class="esp-lead">${esc(def.lead)}</p>${def.corpo || ''}<p id="esp-erro" class="esp-erro" role="alert"></p></div></main>
<footer class="esp-foot"><div class="esp-footin">${primeiro ? '<span></span>' : '<button type="button" class="esp-btn esp-sec" data-act="voltar">Voltar</button>'}<span class="esp-extra"></span>${def.ultimo ? '<span></span>' : `<button type="button" class="esp-btn" data-act="continuar">${esc(def.proximo || 'Continuar')}</button>`}</div></footer>`;
    const stage = root.querySelector('.esp-stage');
    if (foco !== false) { stage.scrollTop = 0; const h = $('#esp-h'); if (h) h.focus({ preventScroll: true }); }
    root.dataset.nome = nome;
    if (animar) {
      const barra = root.querySelector('.esp-prog i');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (barra) barra.style.width = pct + '%'; }));
    }
  }
  function erro(msg) { const el = $('#esp-erro'); if (el) el.textContent = msg || ''; }
  function continuar() {
    const { def } = stepAtual();
    if (def.validar) { const e = def.validar(); if (e) { erro(e); return; } }
    trocar(1);
  }
  function voltar() { if (S.step > 0) trocar(-1); }

  function imprimir() {
    let alvo = document.getElementById('esp-print');
    if (!alvo) { alvo = document.createElement('div'); alvo.id = 'esp-print'; alvo.className = 'esp-report'; document.body.appendChild(alvo); }
    alvo.innerHTML = relatorioHTML(true);
    document.body.classList.add('esp-printing');
    const fim = () => { document.body.classList.remove('esp-printing'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }
  function baixar(blob, nome) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function carregarScript(src) {
    return new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => falha(new Error('falha ao carregar ' + src)); document.head.appendChild(s); });
  }
  async function baixarWord() {
    const m = modeloRelatorio();
    if (m.erro) return;
    try {
      if (!window.JSZip) await carregarScript('/vendor/jszip.min.js');
      if (!window.rescBuildDocx) await carregarScript('/rescisao-docx.js?v=1');
      const blob = await window.rescBuildDocx(modeloDocx(m), window.JSZip);
      baixar(blob, 'rescisao-memoria-de-calculo.docx');
    } catch (e) {
      erro('Não foi possível gerar o Word agora. Use "Imprimir ou salvar em PDF".');
    }
  }
  function modeloDocx(m) {
    const { r } = m;
    const itens = (arr, sinal) => arr.map((x) => [x.nome + (x.incerto ? ' [Conferir]' : ''), x.memoria + ' ' + x.fundamento, sinal + brl(x.valor)]);
    const f = r.fgts;
    return {
      titulo: 'Rescisão do contrato de trabalho: memória de cálculo',
      subtitulo: `Gerado em ${R.fmtData(R.parseISO(hojeISO()))} em procurandodanfe.com.br. Estimativa informativa com as tabelas de 2026: não substitui o termo de rescisão, o contador nem o advogado.`,
      secoes: [
        { t: '1. Dados informados', pares: m.dados },
        { t: '2. Resumo', pares: m.resumo, lista: r.avisos },
        { t: '3. Verbas rescisórias', tabela: { cab: ['Verba', 'Como foi calculado e fundamento', 'Valor'], linhas: itens(r.verbas, '') }, nota: `Total bruto: ${brl(r.bruto)}` },
        { t: '4. Descontos', tabela: r.descontos.length ? { cab: ['Desconto', 'Como foi calculado e fundamento', 'Valor'], linhas: itens(r.descontos, '− ') } : null, nota: `Total de descontos: ${brl(r.totalDescontos)}. Líquido: ${brl(r.liquido)}` },
        { t: '5. FGTS', lista: [
          `Depósito rescisório: 8% de ${brl(f.baseDeposito)} = ${brl(f.deposito)} (Lei 8.036/1990, arts. 15 e 18; Súmula 305 do TST).`,
          f.taxaMulta > 0 ? `Base da multa: saldo ${f.estimado ? '(estimado, sem correção) ' : ''}${brl(f.saldoBase)} + depósito ${brl(f.deposito)} = ${brl(f.baseMulta)}. Multa de ${f.taxaMulta * 100}%: ${brl(f.multa)}.` : 'Não há multa do FGTS nesta modalidade.',
          f.taxaSaque > 0 ? `Saque liberado (${f.taxaSaque * 100}%): ${brl(f.saque)} (Lei 8.036/1990, art. 20).` : 'Não há saque do FGTS nesta modalidade.',
        ] },
        { t: '6. Prazo de pagamento', lista: [`Até ${r.prazo.data}. ${r.prazo.fundamento} ${r.prazo.obs || ''}`.trim()] },
        { t: '7. Seguro-desemprego (informativo)', lista: m.seguro },
        { t: '8. O que um contador deve validar', lista: m.validar },
        { t: '9. Fontes', lista: FONTES.map(([t, u]) => `${t} (${u})`) },
      ],
    };
  }

  function copiarNada() {}
  function abrir() { root.hidden = false; document.documentElement.classList.add('esp-lock'); render(); }
  function fechar() { root.hidden = true; document.documentElement.classList.remove('esp-lock'); const b = document.getElementById('esp-start'); if (b) b.focus(); }
  function reiniciar() { Object.assign(S, NOVO()); pctAnterior = 0; render(); }

  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'continuar') continuar();
    else if (a === 'voltar') voltar();
    else if (a === 'fechar') fechar();
    else if (a === 'imprimir') imprimir();
    else if (a === 'word') baixarWord();
    else if (a === 'reiniciar') reiniciar();
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'radio' && ev.target.type !== 'checkbox') { ev.preventDefault(); continuar(); }
    if (ev.key === 'Escape') fechar();
  });
  const start = document.getElementById('esp-start');
  if (start) start.addEventListener('click', abrir);
  window.RescisaoWizard = { abrir, fechar, estado: S, relatorioHTML, modeloRelatorio };
})();
