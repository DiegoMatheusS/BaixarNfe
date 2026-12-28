/* Abertura de MEI e de empresa: assistente em tela cheia (um passo por vez). Lógica em mei.js (window.MeiAbertura).
 * Nada é enviado nem salvo: o estado fica só na memória da página. Estrutura copiada do assistente do espólio. */
(function () {
  'use strict';
  const M = window.MeiAbertura;
  const root = document.getElementById('mei-wizard');
  if (!M || !root) return;

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
  const pct = (n) => `${(n * 100).toFixed(2).replace('.', ',')}%`;
  const hoje = new Date();
  const hojeISO = () => `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const mesPadrao = () => { const y = hoje.getMonth() === 11 ? hoje.getFullYear() + 1 : hoje.getFullYear(); const m = hoje.getMonth() === 11 ? 1 : hoje.getMonth() + 2; return `${y}-${String(m).padStart(2, '0')}`; };
  const parseMoney = (s) => {
    const t = String(s == null ? '' : s).replace(/[^\d,.-]/g, '');
    if (!t) return 0;
    const v = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };

  const novoEstado = () => ({
    step: 0, ativs: [], q: '', tipo: 'auto', socios: false, outraEmpresa: false, servidorFederal: false, estab: false, empregados: '0',
    mes: mesPadrao(), receita: '', honorarios: '', proLabore: '',
  });
  const S = novoEstado();

  // ---------- modelo calculado ----------
  const ativsObj = () => S.ativs.map((c) => M.cnaePorCodigo(c)).filter(Boolean);
  const inicioObj = () => { const m = /^(\d{4})-(\d{2})$/.exec(S.mes); return m ? { ano: +m[1], mes: +m[2] } : null; };
  function modelo() {
    const at = ativsObj();
    const ini = inicioObj();
    const receita = parseMoney(S.receita);
    const perfil = { socios: S.socios, outraEmpresa: S.outraEmpresa, servidorFederal: S.servidorFederal, estabelecimentos: S.estab ? 2 : 1, empregados: +S.empregados || 0, receitaMensal: receita, inicio: ini };
    const rec = M.recomendar(perfil, at);
    const tipo = S.tipo === 'auto' ? M.tipoDasAtividades(at) : S.tipo;
    const cam = at.some((a) => a.cam);
    const das = ini ? M.dasMei({ ano: ini.ano, tipo, caminhoneiro: cam }) : null;
    const dasProx = ini && ini.ano === 2026 ? M.dasMei({ ano: 2027, tipo, caminhoneiro: cam }) : null;
    const meses = ini ? 13 - ini.mes : 0;
    const me = ini ? M.custoME({ receitaMensal: receita, tipo, industria: at.some((a) => a.ind && a.mei !== false) && !/S/.test(tipo), ano: ini.ano, proLabore: parseMoney(S.proLabore), honorarios: parseMoney(S.honorarios) }) : null;
    return { at, ini, perfil, rec, tipo, cam, das, dasProx, meses, me, receita };
  }
  const nomeTipo = (t) => (t === 'C' ? 'Comércio ou indústria (ICMS R$ 1,00)' : t === 'S' ? 'Serviços (ISS R$ 5,00)' : 'Comércio e serviços (ICMS R$ 1,00 e ISS R$ 5,00)');
  const avisosHTML = (arr, cls) => (arr && arr.length ? `<ul class="mei-warn"${cls ? ` data-k="${cls}"` : ''}>${arr.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '');
  const regimeDe = (m) => (m.rec.escolha === 'mei' ? 'mei' : 'me');

  // ---------- passos ----------
  const check = (id, titulo, desc, marcado) => `<label class="mei-check"><input type="checkbox" id="${id}"${marcado ? ' checked' : ''}><span>${esc(titulo)}${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
  const campo = (id, rotulo, valor, extra) => `<label class="mei-field"><span>${esc(rotulo)}</span><input id="${id}" ${extra || ''} value="${esc(valor)}"></label>`;
  const radio = (name, valor, titulo, desc, marcado) => `<label class="mei-opt"><input type="radio" name="${name}" value="${esc(valor)}"${marcado ? ' checked' : ''}><span><b>${esc(titulo)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;

  function listaSteps() { return ['inicio', 'atividade', 'tipo', 'quem', 'quando', 'res-decisao', 'res-custos', 'res-passos', 'res-obrig', 'relatorio']; }

  function resultadosHTML() {
    const itens = S.q.trim() ? M.buscarCnae(S.q, 8).filter((a) => !S.ativs.includes(a.c)) : [];
    if (!S.q.trim()) return '<p class="mei-nolist">Digite o que você faz, por exemplo "bolo", "cabeleireira", "motorista de aplicativo" ou "loja de roupas".</p>';
    if (!itens.length) return '<p class="mei-nolist">Nenhuma atividade encontrada na lista desta ferramenta. Ela é uma seleção das atividades mais comuns, não a tabela completa: procure a sua no Portal do Empreendedor e siga sem escolher, ou tente outra palavra.</p>';
    return `<ul class="mei-results">${itens.map((a) => `<li><button type="button" class="mei-pick" data-act="add-cnae" data-c="${esc(a.c)}"><span><b>${esc(a.n)}</b><small>CNAE ${esc(a.c)}${a.conf ? ' · conferir na lista oficial' : ''}</small></span><span class="mei-pill ${a.mei ? 'ok' : 'no'}">${a.mei ? 'Permitida ao MEI' : 'Não permitida ao MEI'}</span></button></li>`).join('')}</ul>`;
  }
  function escolhidasHTML() {
    const at = ativsObj();
    if (!at.length) return '';
    return `<h3>Atividades escolhidas</h3><ul class="mei-chosen">${at.map((a, i) => `<li><span><b>${esc(a.n)}</b><small>CNAE ${esc(a.c)} · ${i === 0 ? 'principal' : 'secundária'}</small></span><span><span class="mei-pill ${a.mei ? 'ok' : 'no'}">${a.mei ? 'MEI: sim' : 'MEI: não'}</span> <button type="button" class="mei-link" data-act="rm-cnae" data-c="${esc(a.c)}">Remover</button></span></li>`).join('')}</ul>`;
  }

  const PASSOS = {
    inicio() {
      return { titulo: 'Vamos descobrir como abrir o seu negócio, um passo por vez.', lead: 'Você escolhe a atividade, responde algumas perguntas e recebe a recomendação entre MEI e microempresa, quanto vai pagar, o passo a passo da abertura e as obrigações do primeiro ano. No fim, um relatório para imprimir, salvar em PDF ou baixar em Word.',
        corpo: '<ul class="mei-checks"><li>Busca da atividade (CNAE) por descrição, com aviso se o MEI permite</li><li>MEI ou ME no Simples: o que vale a pena no seu caso</li><li>Quanto pagar: guia mensal, custos de abertura e comparação</li><li>Prazos e obrigações do primeiro ano, mês a mês</li></ul><p class="mei-note">Nada do que você digita é enviado ou guardado: tudo fica só nesta janela. As regras e valores usam fontes oficiais citadas no relatório e, onde há dúvida, aparece "Conferir". Esta ferramenta orienta e não substitui contador.</p>', proximo: 'Começar' };
    },
    atividade() {
      return { titulo: 'O que você vai fazer ou vender?', lead: 'Busque a sua atividade pela descrição. A primeira que escolher será a principal; adicione outras se precisar. Esta é uma lista das atividades mais comuns, marcada como curada: a tabela oficial completa está no Portal do Empreendedor.',
        corpo: `<div class="mei-search"><label class="mei-field"><span>Buscar atividade ou CNAE</span><input id="a-q" type="search" autocomplete="off" placeholder="Ex.: confeiteira, eletricista, loja de roupas" value="${esc(S.q)}"></label></div><div id="a-res">${resultadosHTML()}</div><div id="a-sel">${escolhidasHTML()}</div><p class="mei-note">Não achou? Você pode continuar sem escolher: a ferramenta avisa que a atividade precisa ser conferida no Portal do Empreendedor antes de abrir.</p>`,
        validar() { return null; } };
    },
    tipo() {
      const at = ativsObj();
      const sug = M.tipoDasAtividades(at);
      const marcado = (v) => (S.tipo === 'auto' ? sug === v : S.tipo === v);
      const cam = at.some((a) => a.cam);
      return { titulo: 'Você vai vender produtos, prestar serviços ou os dois?', lead: 'Isso define quais impostos entram na guia mensal do MEI: ICMS para comércio e indústria, ISS para serviços.',
        corpo: radio('tipo', 'C', 'Vender produtos (comércio ou indústria)', 'A guia inclui R$ 1,00 de ICMS.', marcado('C')) + radio('tipo', 'S', 'Prestar serviços', 'A guia inclui R$ 5,00 de ISS.', marcado('S')) + radio('tipo', 'CS', 'Os dois', 'A guia inclui R$ 1,00 de ICMS e R$ 5,00 de ISS.', marcado('CS')) + `<p class="mei-note">Sugestão pelas atividades escolhidas: ${esc(nomeTipo(sug))}. Para alguns casos (alimentos prontos, transporte de carga), o imposto depende da sua cidade e do tipo de venda: confirme no PGMEI.${cam ? ' Você escolheu uma atividade de caminhoneiro: o MEI caminhoneiro tem INSS de 12% do salário mínimo e limite próprio.' : ''}</p>`,
        validar() { const r = root.querySelector('input[name=tipo]:checked'); S.tipo = r ? r.value : 'auto'; return null; } };
    },
    quem() {
      return { titulo: 'Conte um pouco sobre você e o negócio.', lead: 'Algumas situações impedem o MEI. Marque as que valem para você.',
        corpo: check('q-soc', 'Vou abrir com sócio(s)', 'O MEI é uma empresa individual.', S.socios) + check('q-out', 'Sou sócio, titular ou administrador de outra empresa', '', S.outraEmpresa) + check('q-srv', 'Sou servidor público federal da ativa', 'Servidor estadual ou municipal: depende do estatuto.', S.servidorFederal) + check('q-est', 'Vou ter mais de um estabelecimento (filial)', '', S.estab) + `<label class="mei-field"><span>Quantos empregados pretende ter?</span><select id="q-emp"><option value="0"${S.empregados === '0' ? ' selected' : ''}>Nenhum</option><option value="1"${S.empregados === '1' ? ' selected' : ''}>1</option><option value="2"${S.empregados === '2' ? ' selected' : ''}>2</option></select></label>`,
        validar() { S.socios = $('#q-soc').checked; S.outraEmpresa = $('#q-out').checked; S.servidorFederal = $('#q-srv').checked; S.estab = $('#q-est').checked; S.empregados = $('#q-emp').value; return null; } };
    },
    quando() {
      return { titulo: 'Quando pretende abrir e quanto espera faturar?', lead: 'Usamos a data para calcular o limite proporcional do primeiro ano e o calendário de prazos.',
        corpo: `<div class="mei-form">${campo('w-mes', 'Mês de abertura', S.mes, 'type="month" min="2026-01" max="2030-12"')}${campo('w-rec', 'Faturamento médio por mês (R$)', S.receita, 'inputmode="decimal" placeholder="0,00"')}${campo('w-hon', 'Honorário mensal do contador, se for ME (R$, opcional)', S.honorarios, 'inputmode="decimal" placeholder="0,00"')}${campo('w-pro', 'Pró-labore mensal do sócio, se for ME (R$, opcional)', S.proLabore, 'inputmode="decimal" placeholder="0,00"')}</div><p class="mei-note">Os dois últimos campos só entram na comparação com a microempresa e ficam em branco se você não informar. Não colocamos valor de honorário porque ele varia por cidade e por atividade: peça orçamento.</p>`,
        validar() {
          S.mes = $('#w-mes').value; S.receita = $('#w-rec').value; S.honorarios = $('#w-hon').value; S.proLabore = $('#w-pro').value;
          if (!inicioObj()) return 'Informe o mês de abertura.';
          const i = inicioObj(); if (i.ano < 2026 || i.ano > 2030) return 'Use um mês entre 2026 e 2030.';
          if (parseMoney(S.receita) <= 0) return 'Informe o faturamento mensal esperado (uma estimativa serve).';
          return null;
        } };
    },
    'res-decisao'() {
      const m = modelo();
      const r = m.rec;
      const mei = r.mei;
      const alt = r.escolha !== 'mei';
      const l = mei.limite;
      const exc = mei.excesso;
      const linhaLimite = `Limite do MEI em ${m.ini.ano}: ${brl(M.limiteMeiAno(m.ini.ano))} por ano; no primeiro ano, proporcional a ${l.meses} ${l.meses === 1 ? 'mês' : 'meses'}: ${brl(l.limite)} (${brl(l.mensal)} por mês). Receita prevista no primeiro ano: ${brl(mei.prevista)}.`;
      return { titulo: alt ? 'O MEI não é o melhor caminho para o seu caso.' : 'O MEI serve para o seu caso.', lead: 'Esta é a recomendação com base no que você informou.',
        corpo: `<div class="mei-hero${alt ? ' is-alt' : ''}"><span>Recomendação</span><strong>${esc(r.titulo)}</strong><p>${esc(r.motivo)}</p></div><h3>Requisitos conferidos</h3>${mei.impeditivos.length ? avisosHTML(mei.impeditivos) : '<p class="mei-note is-ok">Nenhum impedimento encontrado para o MEI com o que você informou.</p>'}${avisosHTML(mei.atencoes)}<p class="mei-note">${esc(linhaLimite)}${exc.zona === 'dentro' || exc.zona === 'atencao' ? '' : ` Excesso previsto: ${brl(exc.excesso)}.`}</p><h3>Como comparar</h3><div class="mei-tablewrap"><table class="mei-res"><thead><tr><th>Ponto</th><th>MEI</th><th>Microempresa (ME)</th></tr></thead><tbody><tr><td data-l="Ponto">Faturamento por ano</td><td data-l="MEI">até ${brl(M.limiteMeiAno(m.ini.ano))}</td><td data-l="ME">até ${brl(M.LIMITE_ME)}</td></tr><tr><td data-l="Ponto">Sócios</td><td data-l="MEI">não</td><td data-l="ME">sim (Ltda) ou sócio único (SLU/EI)</td></tr><tr><td data-l="Ponto">Imposto</td><td data-l="MEI">guia fixa mensal</td><td data-l="ME">percentual do faturamento (Simples)</td></tr><tr><td data-l="Ponto">Contador</td><td data-l="MEI">opcional</td><td data-l="ME">necessário na prática</td></tr><tr><td data-l="Ponto">Atividades</td><td data-l="MEI">só as do Anexo XI da CGSN 140/2018</td><td data-l="ME">quase todas (algumas vedadas pelo Simples)</td></tr></tbody></table></div>`, proximo: 'Ver quanto vou pagar' };
    },
    'res-custos'() {
      const m = modelo();
      const reg = regimeDe(m);
      const d = m.das;
      const me = m.me;
      const meiOk = m.rec.mei.ok;
      const linhasDas = `<div><dt>INSS (${m.cam ? '12%' : '5%'} do salário mínimo de ${brl(d.salario)})</dt><dd>${brl(d.inss)}</dd></div><div><dt>ICMS</dt><dd>${brl(d.icms)}</dd></div><div><dt>ISS</dt><dd>${brl(d.iss)}</dd></div><div><dt>Total da guia (DAS-MEI)</dt><dd>${brl(d.total)}</dd></div>`;
      const prox = m.dasProx ? `<p class="mei-note">Em janeiro de 2027 o salário mínimo sobe para ${brl(m.dasProx.salario)} e a guia passa a ${brl(m.dasProx.total)}. O valor de 2027 vem de decreto noticiado em dezembro de 2026: <span class="mei-tag">Conferir</span> no texto do decreto.</p>` : (d.incerto ? '<p class="mei-note">O salário mínimo de 2027 (R$ 1.743,00) vem de decreto noticiado em dezembro de 2026: <span class="mei-tag">Conferir</span> no texto oficial.</p>' : '');
      const custoAno = M.round2(d.total * m.meses);
      const comp = me.imposto > 0 || me.contador > 0 || me.inssSocio > 0 ? `<h3>Comparação com a microempresa no Simples</h3><dl class="mei-dl"><div><dt>MEI: guia mensal</dt><dd>${brl(d.total)}</dd></div><div><dt>ME: imposto sobre o faturamento (${esc(me.anexo)}, ${me.faixa}ª faixa, alíquota efetiva ${pct(me.efetiva)})</dt><dd>${brl(me.imposto)}</dd></div><div><dt>ME: INSS de 11% do pró-labore informado</dt><dd>${brl(me.inssSocio)}</dd></div><div><dt>ME: honorário do contador informado</dt><dd>${brl(me.contador)}</dd></div><div><dt>ME: total mensal estimado</dt><dd>${brl(me.total)}</dd></div></dl><p class="mei-note">Estimativa simples: alíquota do Anexo conforme o tipo de atividade, sobre a receita mensal informada, supondo a mesma receita nos 12 meses. Serviços de alguns tipos caem no Anexo V ou IV, e o fator r pode mudar o resultado. ${me.excedeME ? 'Atenção: a receita anual projetada passa de R$ 360.000,00, o limite da microempresa; acima dele, a empresa é de pequeno porte (EPP). ' : ''}O valor real depende do seu contador.</p>` : '';
      return { titulo: meiOk ? `A guia mensal do MEI é de ${brl(d.total)}.` : 'Quanto você vai pagar.', lead: meiOk ? 'Veja de onde vem o valor, o custo de abrir e a comparação com a microempresa.' : 'Mesmo com a recomendação de microempresa, veja o valor do MEI como referência e a estimativa para a ME.',
        corpo: `<h3>Guia mensal do MEI (DAS)</h3><dl class="mei-dl">${linhasDas}</dl>${prox}<p class="mei-note">Custo estimado do DAS no primeiro ano-calendário (${m.meses} ${m.meses === 1 ? 'mês' : 'meses'}, de ${M.MESES[m.ini.mes - 1]} a dezembro de ${m.ini.ano}): <b>${brl(custoAno)}</b>. A guia vence todo dia 20 e é devida mesmo sem faturar.</p><h3>Custos de abrir</h3><div class="mei-tablewrap"><table class="mei-res"><thead><tr><th>Item</th><th>MEI</th><th>ME / SLU / Ltda</th></tr></thead><tbody><tr><td data-l="Item">Registro e CNPJ</td><td data-l="MEI">Gratuito (LC 123/2006, art. 4º, § 3º)</td><td data-l="ME">Taxa da Junta Comercial: varia por estado <span class="mei-tag">Conferir</span></td></tr><tr><td data-l="Item">Alvará e licenças</td><td data-l="MEI">Sem taxa de abertura para baixo risco</td><td data-l="ME">Taxas municipais e estaduais: variam <span class="mei-tag">Conferir</span></td></tr><tr><td data-l="Item">Contador</td><td data-l="MEI">Opcional</td><td data-l="ME">Honorário mensal: peça orçamento</td></tr><tr><td data-l="Item">Certificado digital</td><td data-l="MEI">Não é preciso</td><td data-l="ME">Geralmente necessário: peça orçamento</td></tr></tbody></table></div>${comp}`, proximo: 'Ver o passo a passo' };
    },
    'res-passos'() {
      const m = modelo();
      const reg = regimeDe(m);
      const ps = M.passosAbertura(reg);
      return { titulo: reg === 'mei' ? 'Como abrir o MEI, em ordem.' : 'Como abrir a microempresa, em ordem.', lead: 'Siga os passos na sequência. Itens marcados como "Conferir" dependem do seu estado ou município.',
        corpo: `<ol class="mei-line">${ps.map((p, i) => `<li><em>Passo ${i + 1}</em><b>${esc(p.t)}</b><p>${esc(p.d)}</p>${p.incerto ? '<small><span class="mei-tag">Conferir</span> regra local ou que pode mudar</small>' : ''}</li>`).join('')}</ol>`, proximo: 'Ver as obrigações do primeiro ano' };
    },
    'res-obrig'() {
      const m = modelo();
      const it = M.calendarioPrimeiroAno({ inicio: m.ini, regime: regimeDe(m), empregados: m.perfil.empregados });
      return { titulo: 'Suas obrigações no primeiro ano.', lead: `Com abertura em ${M.MESES[m.ini.mes - 1]} de ${m.ini.ano}. Datas fixas aparecem em destaque; as demais acontecem a cada mês ou a cada venda.`,
        corpo: `<ol class="mei-line">${it.map((x) => `<li><em>${esc(x.quando)}</em><b>${esc(x.titulo)}</b><p>${esc(x.texto)}</p><small>Fonte: ${esc(x.fonte)}${x.incerto ? ' · <span class="mei-tag">Conferir</span>' : ''}</small></li>`).join('')}</ol>`, proximo: 'Ver o relatório' };
    },
    relatorio() {
      return { titulo: 'Pronto! Seu relatório está aqui.', lead: 'Imprima, salve em PDF ou baixe em Word para levar ao contador.', raw: true,
        corpo: `<div class="mei-actions"><button type="button" class="mei-btn" data-act="imprimir">Imprimir ou salvar em PDF</button><button type="button" class="mei-btn mei-sec" data-act="word">Baixar em Word</button><button type="button" class="mei-btn mei-sec" data-act="reiniciar">Começar de novo</button></div><div class="mei-report-box">${relatorioHTML()}</div>`, ultimo: true };
    },
  };

  // ---------- relatório ----------
  function relatorioHTML() {
    const m = modelo();
    const reg = regimeDe(m);
    const d = m.das;
    const mei = m.rec.mei;
    let h = `<header class="mei-rhead"><h1>Abertura de MEI ou empresa: relatório e checklist</h1><p>Gerado em ${M.fmtBR(hojeISO())} em procurandodanfe.com.br. Orientação informativa: não substitui contador.</p></header>`;
    h += `<section><h2>1. Resumo</h2><ul><li><b>Recomendação:</b> ${esc(m.rec.titulo)}. ${esc(m.rec.motivo)}</li><li>Abertura prevista: ${esc(M.MESES[m.ini.mes - 1])} de ${m.ini.ano}</li><li>Faturamento médio informado: ${brl(m.receita)} por mês</li>${reg === 'mei' ? `<li>Guia mensal do MEI (DAS): ${brl(d.total)} (${esc(nomeTipo(m.tipo))})</li>` : ''}</ul></section>`;
    h += `<section><h2>2. Atividades (CNAE)</h2>${m.at.length ? `<div class="mei-tablewrap"><table class="mei-res"><thead><tr><th>CNAE</th><th>Atividade</th><th>Função</th><th>MEI</th></tr></thead><tbody>${m.at.map((a, i) => `<tr><td data-l="CNAE">${esc(a.c)}</td><td data-l="Atividade">${esc(a.n)}</td><td data-l="Função">${i === 0 ? 'Principal' : 'Secundária'}</td><td data-l="MEI">${a.mei ? 'Permitida' : 'Não permitida'}${a.conf ? ' (conferir)' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p>Nenhuma atividade escolhida: confirme a ocupação no Portal do Empreendedor.</p>'}<p>Lista curada pela ferramenta (não é a tabela completa): confirme o CNAE na tabela oficial do Portal do Empreendedor e na Resolução CGSN 140/2018, Anexo XI.</p></section>`;
    h += `<section><h2>3. MEI ou microempresa</h2>${mei.impeditivos.length ? avisosHTML(mei.impeditivos) : '<p>Nenhum impedimento ao MEI com os dados informados.</p>'}${avisosHTML(mei.atencoes)}<p>Limite do MEI em ${m.ini.ano}: ${brl(M.limiteMeiAno(m.ini.ano))} por ano. No primeiro ano, proporcional a ${mei.limite.meses} meses: ${brl(mei.limite.limite)}. Receita prevista: ${brl(mei.prevista)}.</p></section>`;
    h += `<section><h2>4. O que pagar</h2><ul><li>DAS-MEI mensal: INSS ${brl(d.inss)} (${m.cam ? '12%' : '5%'} do salário mínimo de ${brl(d.salario)}) + ICMS ${brl(d.icms)} + ISS ${brl(d.iss)} = <b>${brl(d.total)}</b>, vencimento todo dia 20.</li>${m.dasProx ? `<li>A partir de janeiro de 2027: ${brl(m.dasProx.total)} (salário mínimo de ${brl(m.dasProx.salario)}). Conferir no decreto.</li>` : ''}<li>Custo do DAS no primeiro ano-calendário (${m.meses} meses): ${brl(M.round2(d.total * m.meses))}.</li><li>Abrir o MEI é gratuito (LC 123/2006, art. 4º, § 3º). Para ME, SLU ou Ltda: taxas da Junta Comercial, alvará, certificado digital e honorários variam por estado e cidade: peça orçamento.</li></ul>${m.me && (m.me.imposto > 0) ? `<p><b>Estimativa da microempresa no Simples:</b> ${esc(m.me.anexo)}, ${m.me.faixa}ª faixa, alíquota efetiva ${pct(m.me.efetiva)}: imposto de ${brl(m.me.imposto)} por mês${m.me.inssSocio ? `, mais ${brl(m.me.inssSocio)} de INSS sobre o pró-labore informado` : ''}${m.me.contador ? `, mais ${brl(m.me.contador)} de honorários` : ''}; total estimado ${brl(m.me.total)} por mês. Estimativa simples, sem fator r nem Anexos IV e V.</p>` : ''}</section>`;
    h += `<section><h2>5. Passo a passo da abertura</h2><ol>${M.passosAbertura(reg).map((p) => `<li><b>${esc(p.t)}.</b> ${esc(p.d)}${p.incerto ? ' <i>(Conferir)</i>' : ''}</li>`).join('')}</ol></section>`;
    h += `<section><h2>6. Obrigações do primeiro ano</h2><ul class="mei-line">${M.calendarioPrimeiroAno({ inicio: m.ini, regime: reg, empregados: m.perfil.empregados }).map((x) => `<li><em>${esc(x.quando)}</em> <b>${esc(x.titulo)}</b><p>${esc(x.texto)}</p><small>Fonte: ${esc(x.fonte)}${x.incerto ? ' (conferir)' : ''}</small></li>`).join('')}</ul></section>`;
    h += `<section><h2>7. O que validar com um contador</h2><ul><li>Se o CNAE escolhido é permitido ao MEI na tabela oficial vigente e se o CNAE secundário não gera conflito.</li><li>Valor da guia de 2027: salário mínimo de R$ 1.743,00 conforme decreto noticiado em dezembro de 2026.</li><li>Limite de R$ 110.000 (2027) e R$ 140.000 (2028): a LC 238/2026, art. 3º, condiciona a ampliação à previsão da renúncia de receita nas leis orçamentárias. Confirmar se está em vigor.</li><li>Se a atividade é tributada por ICMS, ISS ou ambos no seu município e estado.</li><li>Alvará, zoneamento, vistoria e licenças do município.</li><li>Prazos e taxas de abertura de ME, SLU ou Ltda na Junta Comercial do seu estado.</li><li>Anexo do Simples e fator r, no caso de ME de serviços.</li><li>Regras para servidor público estadual ou municipal, se for o caso.</li><li>Prazo de opção pelo Simples Nacional para empresa em início de atividade e calendário de DEFIS e eSocial.</li></ul></section>`;
    h += `<section><h2>8. Fontes</h2><ul><li>Lei Complementar 123/2006, arts. 3º, 4º, 16, 18-A e Anexos I a V.</li><li>Lei Complementar 238/2026 (limite do MEI de R$ 110.000 em 2027 e R$ 140.000 em 2028, até dois empregados, remissão de dívidas).</li><li>Resolução CGSN 140/2018, Anexo XI (ocupações permitidas ao MEI).</li><li>Receita Federal, Perguntas e Respostas do MEI ("Perguntão MEI").</li><li>Portal do Empreendedor (gov.br/mei) e lista de atividades permitidas.</li><li>Salário mínimo: R$ 1.621,00 em 2026; R$ 1.743,00 em 2027, por decreto de dezembro de 2026 (conferir).</li></ul></section>`;
    return h;
  }

  // ---------- engine ----------
  let emTransicao = false;
  function stepAtual() {
    const ids = listaSteps();
    if (S.step >= ids.length) S.step = ids.length - 1;
    if (S.step < 0) S.step = 0;
    const id = ids[S.step];
    return { id, nome: id, def: PASSOS[id](), total: ids.length };
  }
  const reduz = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let pctAnterior = 0, digitando = null;
  function pararDigitacao(completar) {
    if (!digitando) return;
    cancelAnimationFrame(digitando.raf);
    if (completar) digitando.chars.forEach((c) => c.classList.add('on'));
    digitando = null;
  }
  function prepararDigitacao(els) {
    const chars = [];
    els.forEach((el) => {
      if (!el) return;
      const texto = el.textContent;
      el.textContent = '';
      const frag = document.createDocumentFragment();
      for (const ch of texto) {
        if (ch === ' ' || ch === '\n') { frag.appendChild(document.createTextNode(ch)); continue; }
        const sp = document.createElement('span'); sp.className = 'mei-ch'; sp.textContent = ch; frag.appendChild(sp); chars.push(sp);
      }
      el.appendChild(frag);
    });
    if (!chars.length) return;
    const velocidade = Math.max(70, chars.length / 1.6);
    const ini = performance.now();
    digitando = { chars, raf: 0 };
    const d = digitando;
    const passo = (t) => {
      if (digitando !== d) return;
      const n = Math.max(0, Math.min(chars.length, Math.floor(((t - ini) / 1000) * velocidade)));
      for (let i = d.feitos || 0; i < n; i += 1) chars[i].classList.add('on');
      d.feitos = n;
      if (n >= chars.length) { digitando = null; return; }
      d.raf = requestAnimationFrame(passo);
    };
    d.raf = requestAnimationFrame(passo);
  }
  function trocar(delta) {
    if (emTransicao) return;
    const inner = root.querySelector('.mei-inner');
    pararDigitacao(true);
    if (reduz() || !inner) { S.step += delta; render(true, delta); return; }
    emTransicao = true;
    inner.classList.add(delta > 0 ? 'is-out' : 'is-out-back');
    setTimeout(() => { emTransicao = false; S.step += delta; render(true, delta); }, 160);
  }
  function render(foco, dir) {
    pararDigitacao(false);
    const { nome, def, total } = stepAtual();
    const p = Math.round(((S.step + 1) / total) * 100);
    const animar = foco !== false && !reduz();
    const larguraInicial = animar ? pctAnterior : p;
    pctAnterior = p;
    const ultimo = !!def.ultimo;
    const primeiro = S.step === 0;
    root.innerHTML = `<div class="mei-top"><div class="mei-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="Progresso"><i style="width:${larguraInicial}%"></i></div><div class="mei-topbar"><span>Passo ${S.step + 1} de ${total}</span><button type="button" class="mei-close" data-act="fechar" aria-label="Fechar assistente">✕ Fechar</button></div></div>
<main class="mei-stage"><div class="mei-inner"><h2 id="mei-h" tabindex="-1">${def.raw ? def.titulo : esc(def.titulo)}</h2><p class="mei-lead">${esc(def.lead)}</p>${def.corpo || ''}<p id="mei-erro" class="mei-erro" role="alert"></p></div></main>
<footer class="mei-foot"><div class="mei-footin">${primeiro ? '<span></span>' : '<button type="button" class="mei-btn mei-sec" data-act="voltar">Voltar</button>'}<span class="mei-extra">${def.extra || ''}</span>${ultimo ? '<span></span>' : `<button type="button" class="mei-btn" data-act="continuar">${esc(def.proximo || 'Continuar')}</button>`}</div></footer>`;
    const stage = root.querySelector('.mei-stage');
    if (foco !== false) { stage.scrollTop = 0; const h = $('#mei-h'); if (h) h.focus({ preventScroll: true }); }
    root.dataset.nome = nome;
    if (animar) {
      const inner = root.querySelector('.mei-inner');
      inner.classList.add(dir < 0 ? 'in-back' : 'in-next');
      const barra = root.querySelector('.mei-prog i');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (barra) barra.style.width = p + '%'; }));
      prepararDigitacao([$('#mei-h'), root.querySelector('.mei-lead')]);
    }
  }
  function erro(msg) { const el = $('#mei-erro'); if (el) el.textContent = msg || ''; }
  function continuar() {
    const { def } = stepAtual();
    if (def.validar) { const e = def.validar(); if (e) { erro(e); return; } }
    trocar(1);
  }
  function voltar() { if (S.step > 0) { const { def } = stepAtual(); if (def.validar) def.validar(); trocar(-1); } }
  function atualizarBusca() {
    const r = $('#a-res'); const s = $('#a-sel');
    if (r) r.innerHTML = resultadosHTML();
    if (s) s.innerHTML = escolhidasHTML();
  }

  function documentoWord() {
    const css = 'body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111}h1{font-size:18pt}h2{font-size:14pt;color:#0d5c46;margin-top:16pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4pt;vertical-align:top;font-size:9.5pt;text-align:left}li{margin-bottom:4pt}';
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Abertura de MEI ou empresa</title><style>${css}</style></head><body>${relatorioHTML()}</body></html>`;
  }
  function baixarWord() {
    const blob = new Blob(['\ufeff', documentoWord()], { type: 'application/msword' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'abertura-mei-empresa-relatorio.doc';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function imprimir() {
    let alvo = document.getElementById('mei-print');
    if (!alvo) { alvo = document.createElement('div'); alvo.id = 'mei-print'; document.body.appendChild(alvo); }
    alvo.innerHTML = relatorioHTML();
    document.body.classList.add('mei-printing');
    const fim = () => { document.body.classList.remove('mei-printing'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }

  function abrir() { root.hidden = false; document.documentElement.classList.add('mei-lock'); render(); }
  function fechar() { root.hidden = true; document.documentElement.classList.remove('mei-lock'); const b = document.getElementById('mei-start'); if (b) b.focus(); }
  function reiniciar() { Object.assign(S, novoEstado()); render(); }

  root.addEventListener('pointerdown', () => pararDigitacao(true), true);
  root.addEventListener('keydown', () => pararDigitacao(true), true);
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'continuar') continuar();
    else if (a === 'voltar') voltar();
    else if (a === 'fechar') fechar();
    else if (a === 'imprimir') imprimir();
    else if (a === 'word') baixarWord();
    else if (a === 'reiniciar') reiniciar();
    else if (a === 'add-cnae') {
      if (S.ativs.length >= M.LIMITES_ATIVIDADES_SECUNDARIAS + 1) { erro('Você pode escolher até 16 atividades.'); return; }
      if (!S.ativs.includes(b.dataset.c)) S.ativs.push(b.dataset.c);
      S.q = ''; const i = $('#a-q'); if (i) { i.value = ''; i.focus(); }
      S.tipo = 'auto'; atualizarBusca();
    } else if (a === 'rm-cnae') { S.ativs = S.ativs.filter((c) => c !== b.dataset.c); S.tipo = 'auto'; atualizarBusca(); }
  });
  root.addEventListener('input', (ev) => { if (ev.target.id === 'a-q') { S.q = ev.target.value; atualizarBusca(); } });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && !['radio', 'checkbox'].includes(ev.target.type)) { ev.preventDefault(); if (ev.target.id !== 'a-q') continuar(); else { const p = M.buscarCnae(S.q, 1)[0]; if (p && !S.ativs.includes(p.c)) { S.ativs.push(p.c); S.q = ''; ev.target.value = ''; S.tipo = 'auto'; atualizarBusca(); } } }
    if (ev.key === 'Escape') fechar();
  });

  const start = document.getElementById('mei-start');
  if (start) start.addEventListener('click', abrir);
  window.MeiWizard = { abrir, fechar, estado: S, modelo, relatorioHTML };
})();
