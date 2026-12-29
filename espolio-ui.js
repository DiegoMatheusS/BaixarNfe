/* IR no espólio: assistente em tela cheia (um passo por vez). Lógica em espolio.js (window.EspolioIR).
 * Nada é enviado nem salvo: o estado fica só na memória da página. */
(function () {
  'use strict';
  const E = window.EspolioIR;
  const root = document.getElementById('esp-wizard');
  if (!E || !root) return;

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
  const num = (n) => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2).replace('.', ',');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // Lê o valor digitado. "1.250" e "1.250,90" são mil duzentos e cinquenta; "0,85" e "0.85" são decimais.
  const parseMoney = (s) => {
    const t = String(s == null ? '' : s).replace(/[^\d,.-]/g, '');
    if (!t) return 0;
    const v = t.includes(',') || /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  // Valor em reais no padrão brasileiro: 1.250,90 ou 1250,90. Não aceita sinal negativo, ponto decimal nem letras.
  const RE_MOEDA = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/;
  function lerMoeda(str, rotulo, obrigatorio) {
    const t = String(str == null ? '' : str).trim();
    if (!t) return obrigatorio ? { erro: `${rotulo}: informe o valor (digite 0 se não houver).` } : { v: 0 };
    if (!RE_MOEDA.test(t)) return { erro: `${rotulo}: use só números, com vírgula nos centavos (exemplo: 1.250,90). Valores negativos não são aceitos.` };
    return { v: parseMoney(t) };
  }
  const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

  const S = {
    step: 0, obito: '', anterior: '', forma: '', decisao: '', transito: '', herdeiros: '',
    bens: [], draft: null, estimarDFE: null,
    rend: { rendimentos: '', irrf: '' }, deduc: { inss: '', dependentes: '', pensao: '', saude: '' },
    uf: '', itcmdBase: '', erro: '',
  };
  const novoDraft = () => ({ descricao: '', categoria: '', valorDeclarado: '', valorMercado: '' });
  S.draft = novoDraft();

  // ---------- modelo calculado ----------
  function modelo() {
    const m = {};
    const o = E.parseISO(S.obito), p = E.parseISO(S.decisao);
    m.prazo = p ? E.prazoDFE({ forma: S.forma, decisao: S.decisao, transito: S.transito }) : null;
    m.decl = o && p ? E.declaracoes({ obito: S.obito, partilha: S.decisao, anterior: S.anterior }) : null;
    m.ganho = S.bens.length ? E.calcGanhoBens(S.bens, { herdeiros: parseInt(S.herdeiros, 10) || 1 }) : null;
    if (S.estimarDFE && p) {
      m.dfe = E.calcImpostoDFE({
        meses: p.m, rendimentos: parseMoney(S.rend.rendimentos), irrfRetido: parseMoney(S.rend.irrf),
        inss: parseMoney(S.deduc.inss), dependentes: Math.max(0, parseInt(S.deduc.dependentes, 10) || 0),
        pensao: parseMoney(S.deduc.pensao), saude: parseMoney(S.deduc.saude), ano: p.y,
      });
    }
    return m;
  }

  // ---------- passo a passo de preenchimento (usado na tela e no relatório) ----------
  function guiaDFE(m) {
    const p = m.prazo && !m.prazo.erro ? m.prazo : null;
    const dec = E.parseISO(S.decisao);
    return [
      { onde: 'Programa', campo: 'Qual programa usar', valor: p ? `Programa gerador do IRPF do ano-calendário ${p.anoCalendario}, para Declaração Final de Espólio` : '', obs: 'A final é feita em computador e enviada pela internet ou entregue em mídia removível numa unidade da Receita. Fonte: P&R 094.' },
      { onde: 'Identificação', campo: 'Em nome de quem', valor: 'Do falecido (CPF dele), apresentada pelo inventariante', obs: 'Informe nome, CPF e endereço do inventariante. Antes de abrir o inventário, quem apresenta é o cônjuge meeiro, o sucessor ou um representante. Fonte: P&R 101.' },
      { onde: 'Identificação', campo: 'Natureza da ocupação', valor: '81 – Espólio', copiar: '81', obs: 'Deixe em branco o código da ocupação principal. Fonte: P&R 101. O rótulo exato do campo no programa não consta na pergunta: confira na tela.', incerto: true },
      { onde: 'Rendimentos', campo: 'Período a declarar', valor: dec ? `1º/01/${dec.y} até ${E.fmtBR(S.decisao)}` : '', obs: 'Rendimentos recebidos entre 1º de janeiro e a data da decisão ou da escritura. Fonte: P&R 108.' },
      { onde: 'Deduções', campo: 'Desconto simplificado', valor: 'Não usar', obs: 'Na final de espólio só valem as deduções legais; o desconto simplificado não pode ser usado. Funeral, taxas e honorários do inventário não são dedutíveis. Fonte: P&R 098 e 100.' },
      { onde: 'Pagamento', campo: 'Prazo da entrega e do imposto', valor: p ? E.fmtBR(p.data) : '', copiar: p ? E.fmtBR(p.data) : '', obs: 'O imposto vence na mesma data da entrega e não pode ser parcelado. Fonte: P&R 107.' },
    ].filter((r) => r.valor !== '');
  }

  function guiaGanho(m) {
    const rows = [];
    const g = m.ganho;
    if (!g) return rows;
    g.itens.forEach((b, i) => {
      const nome = b.descricao || `Bem ${i + 1}`;
      rows.push({ onde: `Bens e Direitos – ${nome}`, campo: 'Situação na Data da Partilha (R$)', valor: brl(b.declarado), copiar: num(b.declarado), obs: 'Valor da última declaração do falecido (atualizado até 31/12/1995) ou o valor de aquisição, se comprado depois dessa data. Fonte: P&R 109.' });
      rows.push({ onde: `Bens e Direitos – ${nome}`, campo: 'Valor de Transferência (R$)', valor: brl(b.valorTransferencia), copiar: num(b.valorTransferencia), obs: `Valor pelo qual o bem entra na declaração de cada herdeiro (${b.mercadoOpt && b.ganhoBruto > 0 ? 'valor de mercado' : 'valor declarado'}). Informe também, por herdeiro, nome, CPF e a parte que cabe a cada um. Fonte: P&R 109 e 611.` });
    });
    rows.push({ onde: 'Demonstrativo da Apuração dos Ganhos de Capital', campo: 'Apuração do ganho', valor: 'Preencher no programa específico e exportar para a Declaração Final de Espólio', obs: 'Fonte: P&R 609 e 612. Os campos internos do demonstrativo não estão detalhados nas Perguntas e Respostas: siga a tela do programa.', incerto: true });
    if (g.total > 0) {
      rows.push({ onde: 'DARF', campo: 'Contribuinte', valor: 'O espólio (CPF do falecido), pago pelo inventariante', obs: 'Fonte: P&R 609 (a.2) e 612.' });
      rows.push({ onde: 'DARF', campo: 'Valor do principal', valor: brl(g.total), copiar: num(g.total), obs: 'Soma do imposto de 15% sobre o ganho de cada bem tributado. Fonte: P&R 609 e 612; Lei 9.532/1997, art. 23.' });
      if (m.prazo && !m.prazo.erro) rows.push({ onde: 'DARF', campo: 'Vencimento', valor: E.fmtBR(m.prazo.data), copiar: E.fmtBR(m.prazo.data), obs: 'Mesmo prazo da Declaração Final de Espólio. Fonte: P&R 612.' });
      rows.push({ onde: 'DARF', campo: 'Código de receita', valor: 'Não confirmado em fonte oficial', obs: 'Nas Perguntas e Respostas não consta o código. Ao emitir no Sicalc (site da Receita), procure a receita de ganho de capital de pessoa física e confirme com um contador.', incerto: true });
    }
    return rows;
  }

  function guiaImpostoDFE(m) {
    const d = m.dfe;
    if (!d) return [];
    return [
      { onde: 'Rendimentos Tributáveis Recebidos de Pessoa Jurídica', campo: 'Rendimentos do período', valor: brl(d.rendimentos), copiar: num(d.rendimentos), obs: 'Lance cada fonte pagadora separadamente, com o valor recebido de 1º/01 até a data da decisão. Nome da ficha conforme os exemplos das P&R; os campos você confere na tela.', incerto: true },
      { onde: 'Rendimentos Tributáveis Recebidos de Pessoa Jurídica', campo: 'Imposto retido na fonte', valor: brl(parseMoney(S.rend.irrf)), copiar: num(parseMoney(S.rend.irrf)), obs: 'Campo "imposto retido na fonte" da mesma ficha (P&R, exemplos de preenchimento).' },
      { onde: 'Dependentes e Pagamentos Efetuados', campo: 'Deduções legais', valor: brl(d.deducoesLegais), copiar: num(d.deducoesLegais), obs: 'Previdência oficial, dependentes, pensão alimentícia e despesas médicas. Em qual ficha cada uma entra (por exemplo, Pagamentos Efetuados) não está nas P&R consultadas: confira no programa.', incerto: true },
      { onde: 'Resumo da Declaração / Cálculo do Imposto', campo: 'Imposto devido (estimativa)', valor: brl(d.impostoDevido), copiar: num(d.impostoDevido), obs: 'O programa calcula sozinho; use este valor só para conferir a ordem de grandeza. Saldo estimado após o imposto retido: ' + brl(d.saldo) + '.' },
    ];
  }

  function guiaHerdeiros() {
    return [
      { onde: 'Bens e Direitos (de cada herdeiro)', campo: 'Valor do bem recebido', valor: 'O "Valor de Transferência" da final de espólio', obs: 'O custo para um ganho de capital futuro é esse valor, e a data de aquisição é a da abertura da sucessão (falecimento). Fonte: P&R 609 (d) e 611.' },
      { onde: 'Rendimentos Isentos e Não Tributáveis (de cada herdeiro)', campo: 'Tipo 14 – Transferências patrimoniais – doações e heranças', valor: 'O valor recebido', obs: 'As Perguntas e Respostas citam esse tipo ao tratar de doações recebidas (P&R 464 e 465); o texto do tipo inclui "heranças". Confirme com o contador se o seu caso exige lançar.', incerto: true },
    ];
  }

  function tabelaGuia(rows, comCopiar) {
    if (!rows.length) return '';
    const linhas = rows.map((r) => `<tr><th scope="row">${esc(r.onde)}</th><td>${esc(r.campo)}</td><td class="esp-val">${esc(r.valor)}${comCopiar && r.copiar ? ` <button type="button" class="esp-copy" data-copy="${esc(r.copiar)}" aria-label="Copiar ${esc(r.copiar)}">Copiar</button>` : ''}</td><td>${r.incerto ? '<span class="esp-tag">Conferir</span> ' : ''}${esc(r.obs)}</td></tr>`).join('');
    return `<div class="esp-tablewrap"><table class="esp-guide"><thead><tr><th>Ficha / onde</th><th>Campo</th><th>O que lançar</th><th>Observação e fonte</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
  }
  const avisosHTML = (arr) => (arr && arr.length ? `<ul class="esp-warn">${arr.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '');

  // ---------- passos ----------
  const radio = (name, valor, titulo, desc, marcado) => `<label class="esp-opt"><input type="radio" name="${name}" value="${esc(valor)}"${marcado ? ' checked' : ''}><span><b>${esc(titulo)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
  const campo = (id, rotulo, valor, extra) => `<label class="esp-field"><span>${esc(rotulo)}</span><input id="${id}" ${extra || ''} value="${esc(valor)}"></label>`;

  function listaSteps() {
    const s = ['inicio', 'obito', 'anterior', 'forma', 'datas', 'res-decl', 'herdeiros', 'bens'];
    S.bens.forEach((_, i) => s.push('opcao:' + i));
    s.push('res-ganho', 'quer-dfe');
    if (S.estimarDFE) s.push('rend', 'deduc', 'res-dfe');
    s.push('itcmd', 'relatorio');
    return s;
  }

  function itcmdTexto() {
    const r = lerMoeda(S.itcmdBase, 'Valor dos bens', true);
    return r.erro ? 'informe o valor dos bens' : brl(E.calcItcmdMG(r.v));
  }

  const PASSOS = {
    inicio() {
      return { titulo: 'Vamos organizar o imposto de renda do espólio, um passo por vez.', lead: 'Em poucos minutos você descobre quais declarações precisam ser entregues, até quando, e quanto de imposto pode incidir na partilha. No fim, recebe um relatório com o passo a passo de preenchimento para imprimir, salvar em PDF ou baixar em Word.',
        corpo: '<ul class="esp-checks"><li>Cálculo do ganho de capital na partilha, bem a bem</li><li>Prazos das declarações e do imposto</li><li>O que lançar em cada ficha do programa da Receita, com botão para copiar os valores</li></ul><p class="esp-note">Nada do que você digita é enviado ou guardado: tudo fica só nesta janela. Se fechar a página, as respostas se perdem. Esta ferramenta orienta e não substitui contador ou advogado.</p>', proximo: 'Começar' };
    },
    obito() {
      return { titulo: 'Quando a pessoa faleceu?', lead: 'Use a data que consta na certidão de óbito.', corpo: campo('f-obito', 'Data do óbito', S.obito, 'type="date" max="' + hojeISO() + '" autocomplete="off"'),
        validar() { S.obito = $('#f-obito').value; const o = E.parseISO(S.obito); if (!o) return 'Informe uma data válida.'; if (S.obito > hojeISO()) return 'A data do óbito não pode estar no futuro.'; return null; } };
    },
    anterior() {
      return { titulo: 'A declaração do ano anterior ao óbito já tinha sido entregue?', lead: 'Isso importa principalmente quando o óbito foi no começo do ano. Se a pessoa morreu antes de entregar a declaração que estava obrigada, ela passa a ser entregue em nome dela.',
        corpo: radio('anterior', 'entregue', 'Sim, já tinha sido entregue', '', S.anterior === 'entregue') + radio('anterior', 'nao_entregue', 'Não foi entregue, ou não sei', 'Vamos incluir essa declaração na lista para você conferir.', S.anterior === 'nao_entregue') + radio('anterior', 'nao_obrigado', 'A pessoa não estava obrigada a declarar', '', S.anterior === 'nao_obrigado'),
        validar() { const r = root.querySelector('input[name=anterior]:checked'); S.anterior = r ? r.value : ''; return r ? null : 'Escolha uma das opções para continuar.'; } };
    },
    forma() {
      return { titulo: 'Como o inventário foi (ou será) feito?', lead: 'O prazo da declaração final depende disso.',
        corpo: radio('forma', 'judicial', 'Na Justiça (inventário judicial)', 'A partilha é decidida pelo juiz e depois transita em julgado.', S.forma === 'judicial') + radio('forma', 'escritura', 'No cartório (escritura pública)', 'Inventário extrajudicial, em que a escritura é lavrada no cartório.', S.forma === 'escritura'),
        validar() { const r = root.querySelector('input[name=forma]:checked'); S.forma = r ? r.value : ''; return r ? null : 'Escolha como o inventário foi (ou será) feito.'; } };
    },
    datas() {
      const jud = S.forma === 'judicial';
      return { titulo: jud ? 'Quando saiu a decisão da partilha?' : 'Quando foi lavrada a escritura?', lead: 'Se ainda não aconteceu, informe a data prevista. Você pode refazer depois.',
        corpo: campo('f-dec', jud ? 'Data da decisão judicial da partilha (ou adjudicação)' : 'Data da escritura de inventário e partilha', S.decisao, 'type="date"') + (jud ? campo('f-tra', 'Data do trânsito em julgado (real ou prevista)', S.transito, 'type="date"') + '<p class="esp-note">O trânsito em julgado é a data em que a decisão não admite mais recurso. Está na certidão de trânsito. O prazo da declaração segue essa data.</p>' : ''),
        validar() {
          S.decisao = $('#f-dec').value; S.transito = jud ? $('#f-tra').value : '';
          const r = E.prazoDFE({ forma: S.forma, decisao: S.decisao, transito: S.transito });
          if (r.erro) return r.erro;
          if (E.cmp(E.parseISO(S.decisao), E.parseISO(S.obito)) < 0) return 'A partilha não pode ser antes do óbito.';
          return null;
        } };
    },
    'res-decl'() {
      const m = modelo();
      const p = m.prazo;
      const cards = m.decl.itens.map((i) => `<li class="esp-card${i.tipo === 'final' ? ' is-main' : ''}"><b>${esc(i.titulo)}</b><p>${esc(i.texto)}</p><small>Obrigatória: ${esc(i.obrigatoria)}. Fonte: ${esc(i.fonte)}.</small></li>`).join('');
      const vencido = E.parseISO(p.data) && p.data < hojeISO();
      return { titulo: 'Estas são as declarações que você precisa conferir.', lead: 'A mais importante é a Declaração Final de Espólio.',
        corpo: `<div class="esp-deadline"><span>Prazo da Declaração Final de Espólio e do imposto</span><strong>${E.fmtBR(p.data)}</strong><button type="button" class="esp-copy" data-copy="${E.fmtBR(p.data)}">Copiar data</button>${vencido ? '<em>Esse prazo já passou. Entregue o quanto antes: há multa por atraso.</em>' : ''}</div>${avisosHTML(p.avisos.concat(m.decl.avisos))}<ul class="esp-cards">${cards}</ul><h3>Como preencher a Declaração Final de Espólio</h3>${tabelaGuia(guiaDFE(m), true)}`, proximo: 'Continuar para os bens' };
    },
    herdeiros() {
      return { titulo: 'Quantas pessoas vão receber os bens?', lead: 'Conte os herdeiros e legatários que recebem bens na partilha, inclusive o cônjuge, se ele também herda. Isso serve para avisar quando a divisão entre eles puder mudar uma isenção do ganho de capital.',
        corpo: campo('f-herd', 'Número de herdeiros', S.herdeiros, 'inputmode="numeric" placeholder="Ex.: 3"') + '<p class="esp-note"><span class="esp-tag">Conferir</span> A Receita não diz se os limites de isenção (R$ 440.000,00 e R$ 35.000,00) valem para o valor total ou para a parte de cada herdeiro. O cálculo usa o valor total e avisa quando a outra leitura, com partes iguais, daria isenção.</p>',
        validar() { S.herdeiros = $('#f-herd').value.trim(); if (!/^\d{1,2}$/.test(S.herdeiros) || +S.herdeiros < 1) return 'Informe um número inteiro de herdeiros, de 1 a 99.'; return null; } };
    },
    bens() {
      const dr = S.draft;
      const lista = S.bens.length ? `<ul class="esp-bens">${S.bens.map((b, i) => `<li><span>${esc(b.descricao || 'Bem ' + (i + 1))} <small>${esc(E.CATEGORIAS[b.categoria].nome)}: declarado ${brl(+b.valorDeclarado)} · mercado ${brl(+b.valorMercado)}</small></span><button type="button" class="esp-link" data-act="rm-bem" data-i="${i}">Remover</button></li>`).join('')}</ul>` : '';
      const cats = `<option value=""${dr.categoria === '' ? ' selected' : ''}>Escolha…</option>` + Object.keys(E.CATEGORIAS).map((k) => `<option value="${k}"${dr.categoria === k ? ' selected' : ''}>${esc(E.CATEGORIAS[k].nome)}</option>`).join('');
      return { titulo: S.bens.length ? 'Quer incluir outro bem?' : 'Vamos calcular o ganho de capital bem a bem.', lead: 'Informe um bem de cada vez. Se a partilha não tem bens que possam gerar ganho (por exemplo, só dinheiro em conta), use "Pular".',
        corpo: `${lista}<div class="esp-form"><label class="esp-field"><span>Descrição (opcional)</span><input id="b-desc" value="${esc(dr.descricao)}" placeholder="Ex.: Apartamento na Rua das Flores"></label><label class="esp-field"><span>Tipo do bem</span><select id="b-cat">${cats}</select></label>${campo('b-decl', 'Valor na última declaração do falecido (R$)', dr.valorDeclarado, 'inputmode="decimal" placeholder="0,00"')}${campo('b-merc', 'Valor de mercado hoje (R$)', dr.valorMercado, 'inputmode="decimal" placeholder="0,00"')}</div><p class="esp-note">Informe só a parte do falecido (a herança). A meação do cônjuge sobrevivente entra pelo valor da última declaração e não gera ganho (P&R 610). Se o bem foi comprado depois de 1995, o valor declarado é o de aquisição.</p>`,
        extra: '<button type="button" class="esp-btn esp-sec" data-act="add-bem">Salvar e adicionar outro</button><button type="button" class="esp-link" data-act="pular-bens">Pular, não tenho bens para analisar</button>', proximo: 'Salvar e continuar',
        validar() { lerDraft(); return salvarDraft(S.bens.length === 0 && !draftPreenchido() ? 'Informe os valores do bem, ou use "Pular".' : null); } };
    },
    opcao(i) {
      const b = S.bens[i];
      const ganho = E.calcGanhoBens(S.bens.map((x, k) => (k === i ? { ...x, opcao: 'mercado' } : { ...x })), { herdeiros: parseInt(S.herdeiros, 10) || 1 });
      const it = ganho.itens[i];
      const dec = E.calcGanhoBens(S.bens.map((x, k) => (k === i ? { ...x, opcao: 'declarado' } : { ...x })), { herdeiros: parseInt(S.herdeiros, 10) || 1 }).itens[i];
      const ehImovel = it.ehImovel;
      const soUm = ganho.itens.filter((x) => x.ehImovel).length === 1;
      const extras = ehImovel ? `<div class="esp-extras">${!soUm ? '<p class="esp-note">Como há mais de um imóvel na lista, a isenção de único imóvel não se aplica (P&R 575 e 686).</p>' : `<label class="esp-check"><input type="checkbox" id="o-unico"${b.unicoImovel ? ' checked' : ''}><span>O falecido tinha só este imóvel e não vendeu outro imóvel nos últimos 5 anos <small>(o ganho fica isento se o valor do imóvel for de até R$ 440.000,00; o limite é sobre o valor do imóvel, não sobre o ganho)</small></span></label>`}<label class="esp-check"><input type="checkbox" id="o-1969"${b.ate1969 ? ' checked' : ''}><span>O imóvel foi adquirido até 1969 <small>(ganho isento)</small></span></label></div>` : '';
      const opcaoAtual = b.opcao || '';
      return { titulo: `Como transferir ${b.descricao ? '“' + esc(b.descricao) + '”' : 'este bem'} aos herdeiros?`, lead: `Bem ${i + 1} de ${S.bens.length}. A escolha vale para todos os herdeiros deste bem e não pode ser corrigida depois da entrega.`, raw: true,
        corpo: `<div class="esp-two">${radio('opcao', 'declarado', 'Pelo valor declarado', `Imposto agora: R$ 0,00. O herdeiro recebe o bem com custo de ${brl(dec.valorTransferencia)}.`, opcaoAtual === 'declarado')}${radio('opcao', 'mercado', 'Pelo valor de mercado', `Imposto agora: ${brl(it.imposto)}${it.isencao ? ' (isento)' : ''}. O herdeiro recebe o bem com custo de ${brl(it.valorTransferencia)}.`, opcaoAtual === 'mercado')}</div>${extras}${it.isencao ? `<p class="esp-note is-ok">${esc(it.isencao)}</p>` : ''}${it.ganhoBruto > 0 ? `<p class="esp-note">Ganho apurado se for pelo valor de mercado: ${brl(it.ganhoBruto)}. Alíquota na herança: 15% fixos (Lei 9.532/1997, art. 23). Custo maior para o herdeiro reduz o ganho dele numa venda futura, que usa alíquotas de 15% a 22,5%.</p>` : '<p class="esp-note">Pelo valor de mercado informado não há ganho (o valor não passa do declarado).</p>'}${avisosHTML(ganho.avisos.filter((a) => /reduções|^Conferir/.test(a)))}`,
        validar() { const r = root.querySelector('input[name=opcao]:checked'); b.opcao = r ? r.value : ''; const u = $('#o-unico'); const a = $('#o-1969'); b.unicoImovel = !!(u && u.checked); b.ate1969 = !!(a && a.checked); return r ? null : 'Escolha como transferir este bem para continuar.'; },
        aoMudar() { const r = root.querySelector('input[name=opcao]:checked'); b.opcao = r ? r.value : b.opcao; const u = $('#o-unico'); const a = $('#o-1969'); b.unicoImovel = !!(u && u.checked); b.ate1969 = !!(a && a.checked); renderSemPular(); } };
    },
    'res-ganho'() {
      const m = modelo();
      if (!m.ganho) return { titulo: 'Sem ganho de capital para informar.', lead: 'Você não incluiu bens para análise. Na final de espólio, ainda é preciso declarar todos os bens e direitos do inventário e distribuir a parte de cada herdeiro.', corpo: '<p class="esp-note">Se os bens forem transferidos pelo valor da última declaração do falecido, não há ganho de capital (P&R 110).</p>', proximo: 'Continuar' };
      const g = m.ganho;
      const linhas = g.itens.map((b, i) => `<tr><td data-l="Bem">${esc(b.descricao || 'Bem ' + (i + 1))}</td><td data-l="Transferido por">${b.mercadoOpt && b.ganhoBruto > 0 ? 'Mercado' : 'Declarado'}</td><td data-l="Valor de transferência">${brl(b.valorTransferencia)}</td><td data-l="Ganho tributável">${brl(b.ganhoTributavel)}</td><td data-l="Imposto (15%)">${brl(b.imposto)}</td></tr>`).join('');
      return { titulo: g.total > 0 ? `Imposto sobre ganho de capital na partilha: ${brl(g.total)}.` : 'Nenhum imposto sobre ganho de capital na partilha.', lead: 'Veja o resultado por bem e o que preencher no programa da Receita.',
        corpo: `<div class="esp-tablewrap"><table class="esp-res"><thead><tr><th>Bem</th><th>Transferido por</th><th>Valor de transferência</th><th>Ganho tributável</th><th>Imposto (15%)</th></tr></thead><tbody>${linhas}</tbody><tfoot><tr><th colspan="4">Total a pagar em DARF</th><th>${brl(g.total)} ${g.total > 0 ? `<button type="button" class="esp-copy" data-copy="${num(g.total)}">Copiar</button>` : ''}</th></tr></tfoot></table></div>${g.itens.filter((b) => b.isencao).map((b) => `<p class="esp-note is-ok"><b>${esc(b.descricao || 'Bem')}:</b> ${esc(b.isencao)}</p>`).join('')}${avisosHTML(g.avisos)}<h3>O que preencher</h3>${tabelaGuia(guiaGanho(m), true)}`, proximo: 'Continuar' };
    },
    'quer-dfe'() {
      return { titulo: 'Quer estimar o imposto sobre os rendimentos da declaração final?', lead: 'Na declaração final, os rendimentos de 1º de janeiro até a partilha (aposentadoria, aluguéis, salários etc.) também são tributados, pela soma das tabelas mensais. Se o espólio teve poucos rendimentos, pode pular.',
        corpo: radio('dfe', 'sim', 'Sim, estimar', 'Pergunto os rendimentos e as deduções principais.', S.estimarDFE === true) + radio('dfe', 'nao', 'Não, pular', 'O programa da Receita calcula quando você lançar os rendimentos.', S.estimarDFE === false),
        validar() { const r = root.querySelector('input[name=dfe]:checked'); if (!r) return 'Escolha uma das opções para continuar.'; S.estimarDFE = r.value === 'sim'; return null; } };
    },
    rend() {
      const p = E.parseISO(S.decisao);
      return { titulo: 'Quanto o espólio recebeu de rendimentos tributáveis no período?', lead: `De 1º/01/${p.y} até ${E.fmtBR(S.decisao)} (${p.m} ${p.m === 1 ? 'mês' : 'meses'}). Some salários, aposentadoria, pensão, aluguéis e outros rendimentos tributáveis brutos.`,
        corpo: campo('r-rend', 'Rendimentos tributáveis no período (R$)', S.rend.rendimentos, 'inputmode="decimal" placeholder="0,00"') + campo('r-irrf', 'Imposto já retido na fonte nesses rendimentos (R$), em branco se não houve', S.rend.irrf, 'inputmode="decimal" placeholder="0,00"') + '<p class="esp-note">Os meses contados vão de janeiro até o mês da decisão, inclusive. A Receita explica que o imposto usa a soma das tabelas mensais desses meses (P&R 108).</p>',
        validar() { S.rend.rendimentos = $('#r-rend').value; S.rend.irrf = $('#r-irrf').value; const a = lerMoeda(S.rend.rendimentos, 'Rendimentos tributáveis', true); if (a.erro) return a.erro.replace('digite 0 se não houver', 'digite 0 se o espólio não teve rendimentos'); const b = lerMoeda(S.rend.irrf, 'Imposto retido na fonte', false); return b.erro || null; } };
    },
    deduc() {
      return { titulo: 'Quais deduções legais o espólio teve no período?', lead: 'Deixe em branco o que não houve. Despesas de funeral e honorários do inventário não são dedutíveis (P&R 100).',
        corpo: campo('d-inss', 'Contribuição à previdência oficial (R$)', S.deduc.inss, 'inputmode="decimal" placeholder="0,00"') + campo('d-dep', 'Número de dependentes', S.deduc.dependentes, 'inputmode="numeric" placeholder="0"') + campo('d-pen', 'Pensão alimentícia paga (R$)', S.deduc.pensao, 'inputmode="decimal" placeholder="0,00"') + campo('d-sau', 'Despesas médicas e de saúde (R$)', S.deduc.saude, 'inputmode="decimal" placeholder="0,00"'),
        validar() { S.deduc.inss = $('#d-inss').value; S.deduc.dependentes = $('#d-dep').value.trim(); S.deduc.pensao = $('#d-pen').value; S.deduc.saude = $('#d-sau').value; for (const [v, r] of [[S.deduc.inss, 'Previdência oficial'], [S.deduc.pensao, 'Pensão alimentícia'], [S.deduc.saude, 'Despesas médicas']]) { const x = lerMoeda(v, r, false); if (x.erro) return x.erro; } if (S.deduc.dependentes && !/^\d{1,2}$/.test(S.deduc.dependentes)) return 'Número de dependentes: use só um número inteiro, como 0, 1 ou 2.'; return null; } };
    },
    'res-dfe'() {
      const m = modelo(); const d = m.dfe;
      return { titulo: d.saldo >= 0 ? `Estimativa de imposto da declaração final: ${brl(d.saldo)} a pagar.` : `Estimativa: ${brl(-d.saldo)} a restituir.`, lead: 'Use como ordem de grandeza. O valor oficial é o do programa da Receita.',
        corpo: `<dl class="esp-dl"><div><dt>Rendimentos tributáveis</dt><dd>${brl(d.rendimentos)}</dd></div><div><dt>Deduções legais</dt><dd>${brl(d.deducoesLegais)}</dd></div><div><dt>Base de cálculo</dt><dd>${brl(d.base)}</dd></div><div><dt>Imposto pela tabela de ${d.meses} ${d.meses === 1 ? 'mês' : 'meses'}</dt><dd>${brl(d.impostoTabela)}</dd></div><div><dt>Redução (Lei 15.270/2025)</dt><dd>${brl(d.reducao)}</dd></div><div><dt>Imposto devido</dt><dd>${brl(d.impostoDevido)}</dd></div><div><dt>Imposto retido</dt><dd>${brl(parseMoney(S.rend.irrf))}</dd></div></dl>${avisosHTML(d.avisos)}<h3>O que preencher</h3>${tabelaGuia(guiaImpostoDFE(m), true)}`, proximo: 'Continuar' };
    },
    itcmd() {
      const ufs = UFS.map((u) => `<option value="${u}"${S.uf === u ? ' selected' : ''}>${u}</option>`).join('');
      let det = '';
      if (S.uf === 'MG') {
        det = `<div class="esp-form">${campo('i-base', 'Valor total dos bens para o ITCMD (R$)', S.itcmdBase, 'inputmode="decimal" placeholder="0,00"')}</div><p class="esp-big">ITCMD estimado em MG: <b id="i-res">${itcmdTexto()}</b></p><ul class="esp-warn"><li>Alíquota de 5% (Lei 14.941/2003, art. 10). A base é o valor venal na data da abertura da sucessão (art. 4º).</li><li>Prazo de pagamento: 180 dias da abertura da sucessão (art. 13, I). A lei permite desconto de até 20% para pagamento em 90 dias, a critério do Poder Executivo: confirme se está em vigor.</li><li>Há isenções (por exemplo, único imóvel residencial de baixo valor) em Ufemg: veja o art. 3º na legislação do estado.</li><li>Fonte: legislação no site da Secretaria de Fazenda de Minas Gerais (texto atualizado até a Lei 25.618, de 11/12/2025).</li></ul>`;
      } else if (S.uf) {
        det = `<p class="esp-note">Não calculamos o ITCMD de ${esc(S.uf)} porque não conseguimos confirmar a regra desse estado em fonte oficial. Consulte a Secretaria da Fazenda de ${esc(S.uf)}: alíquota, base de cálculo, isenções e prazo são definidos por lei estadual.</p>`;
      }
      return { titulo: 'E o ITCMD, o imposto estadual da herança?', lead: 'O ITCMD não é do Imposto de Renda: é cobrado pelo estado. Escolha o estado para ver a orientação.',
        corpo: `<label class="esp-field"><span>Estado do inventário</span><select id="i-uf"><option value="">Escolha…</option>${ufs}</select></label>${det}<p class="esp-note">O teto de 8% vem de resolução do Senado (fonte consultada: artigos de terceiros). A reforma tributária obriga progressividade e muda regras do ITCMD; cada estado precisa editar a sua lei, então valores de 2027 podem mudar.</p>`,
        aoMudar() { S.uf = $('#i-uf').value; S.itcmdBase = $('#i-base') ? $('#i-base').value : S.itcmdBase; renderSemPular(); },
        validar() { S.uf = $('#i-uf').value; if ($('#i-base')) { S.itcmdBase = $('#i-base').value; if (S.itcmdBase.trim()) { const r = lerMoeda(S.itcmdBase, 'Valor dos bens', false); if (r.erro) return r.erro; } } return null; }, proximo: 'Ver o relatório' };
    },
    relatorio() {
      return { titulo: 'Pronto! Seu relatório está aqui.', lead: 'Imprima, salve em PDF ou baixe em Word para levar ao contador.', raw: true,
        corpo: `<div class="esp-actions"><button type="button" class="esp-btn" data-act="imprimir">Imprimir ou salvar em PDF</button><button type="button" class="esp-btn esp-sec" data-act="word">Baixar em Word</button><button type="button" class="esp-btn esp-sec" data-act="reiniciar">Começar de novo</button></div><div class="esp-report-box">${relatorioHTML(false)}</div>`, ultimo: true };
    },
  };

  // ---------- relatório ----------
  function relatorioHTML(paraImpressao) {
    const m = modelo();
    const cp = !paraImpressao;
    const p = m.prazo;
    const o = E.parseISO(S.obito);
    let h = `<header class="esp-rhead"><h1>IR do espólio: relatório e guia de preenchimento</h1><p>Gerado em ${E.fmtBR(hojeISO())} em procurandodanfe.com.br. Estimativa informativa: não substitui contador ou advogado.</p></header>`;
    h += `<section><h2>1. Dados informados</h2><ul><li>Data do óbito: ${esc(E.fmtBR(S.obito))}</li><li>Inventário: ${S.forma === 'judicial' ? 'judicial' : 'extrajudicial (escritura)'}</li>${S.herdeiros ? `<li>Herdeiros que recebem bens: ${esc(S.herdeiros)} (partes iguais, só para o aviso sobre os limites de isenção)</li>` : ''}<li>${S.forma === 'judicial' ? 'Decisão da partilha' : 'Escritura'}: ${esc(E.fmtBR(S.decisao))}${S.forma === 'judicial' ? ` · trânsito em julgado: ${esc(E.fmtBR(S.transito))}` : ''}</li></ul></section>`;
    if (m.decl && p && !p.erro) {
      h += `<section><h2>2. Declarações e prazos</h2><p><b>Prazo da Declaração Final de Espólio e do imposto: ${E.fmtBR(p.data)}</b></p>${avisosHTML(p.avisos.concat(m.decl.avisos))}<ul>${m.decl.itens.map((i) => `<li><b>${esc(i.titulo)}</b>. ${esc(i.texto)} (Fonte: ${esc(i.fonte)})</li>`).join('')}</ul></section>`;
      h += `<section><h2>3. Passo a passo da Declaração Final de Espólio</h2>${tabelaGuia(guiaDFE(m), cp)}</section>`;
    }
    if (m.ganho) {
      const g = m.ganho;
      h += `<section><h2>4. Ganho de capital na partilha</h2><div class="esp-tablewrap"><table class="esp-res"><thead><tr><th>Bem</th><th>Valor declarado</th><th>Valor de mercado</th><th>Transferido por</th><th>Valor de transferência</th><th>Ganho tributável</th><th>Imposto 15%</th></tr></thead><tbody>${g.itens.map((b, i) => `<tr><td data-l="Bem">${esc(b.descricao || 'Bem ' + (i + 1))}<br><small>${esc(b.categoriaNome)}</small></td><td data-l="Valor declarado">${brl(b.declarado)}</td><td data-l="Valor de mercado">${brl(b.mercado)}</td><td data-l="Transferido por">${b.mercadoOpt && b.ganhoBruto > 0 ? 'Mercado' : 'Declarado'}</td><td data-l="Valor de transferência">${brl(b.valorTransferencia)}</td><td data-l="Ganho tributável">${brl(b.ganhoTributavel)}</td><td data-l="Imposto 15%">${brl(b.imposto)}</td></tr>`).join('')}</tbody><tfoot><tr><th colspan="6">Total do DARF</th><th>${brl(g.total)}</th></tr></tfoot></table></div>${g.itens.filter((b) => b.isencao).map((b) => `<p><b>${esc(b.descricao || 'Bem')}:</b> ${esc(b.isencao)}</p>`).join('')}${avisosHTML(g.avisos)}<h3>O que preencher</h3>${tabelaGuia(guiaGanho(m), cp)}<h3>O que cada herdeiro faz</h3>${tabelaGuia(guiaHerdeiros(), false)}</section>`;
    }
    if (m.dfe) {
      const d = m.dfe;
      h += `<section><h2>5. Imposto sobre os rendimentos da declaração final (estimativa)</h2><p>Rendimentos ${brl(d.rendimentos)}; deduções ${brl(d.deducoesLegais)}; base ${brl(d.base)}; imposto pela tabela de ${d.meses} meses ${brl(d.impostoTabela)}; redução ${brl(d.reducao)}; devido ${brl(d.impostoDevido)}; saldo estimado ${brl(d.saldo)}.</p>${avisosHTML(d.avisos)}${tabelaGuia(guiaImpostoDFE(m), cp)}</section>`;
    }
    h += `<section><h2>6. ITCMD (estadual)</h2>${S.uf === 'MG' && lerMoeda(S.itcmdBase, '', true).v > 0 ? `<p>Estimativa para MG: ${brl(E.calcItcmdMG(parseMoney(S.itcmdBase)))} (5% sobre ${brl(parseMoney(S.itcmdBase))}). Prazo: 180 dias da abertura da sucessão. Fonte: Lei 14.941/2003 (MG).</p>` : `<p>${S.uf ? 'Estado: ' + esc(S.uf) + '. ' : ''}Não calculado: consulte a Secretaria da Fazenda do estado para alíquota, base e prazo.</p>`}</section>`;
    h += `<section><h2>7. O que ainda é incerto e o que validar com um contador</h2><ul><li>Conferir: com mais de um herdeiro, a Receita não diz se os limites de isenção (R$ 440.000 e R$ 35.000) valem para o valor total ou para a parte de cada um. O cálculo usa o valor total.</li><li>Reduções do ganho de capital de imóveis antigos (Lei 7.713/1988 e Lei 11.196/2005) não foram aplicadas.</li><li>Código de receita do DARF do ganho de capital: não confirmado em fonte oficial.</li><li>Prazo da final: confirmar prorrogações no site da Receita (já houve em 2025 e 2026).</li><li>Imposto sobre rendimentos da final: a redução da Lei 15.270/2025 foi aplicada de forma proporcional aos meses; o valor oficial é o do programa.</li><li>ITCMD: só Minas Gerais foi confirmada; a reforma tributária pode mudar regras estaduais em 2027.</li><li>Nomes de campos e fichas do programa podem mudar a cada exercício.</li></ul></section>`;
    h += `<section><h2>8. Fontes</h2><ul><li>Receita Federal, Perguntas e Respostas IRPF 2026 (versão 1.00, 23/04/2026), perguntas 090 a 112, 575, 609 a 612, 656, 666, 667, 679 e 686.</li><li>Lei 9.532/1997, art. 23 (transmissão por herança) e Lei 8.981/1995, art. 21 (alíquotas do ganho de capital).</li><li>IN SRF 81/2001 (espólio) e Lei 15.270/2025 (tabela e redução do IRPF).</li><li>Lei 14.941/2003 de Minas Gerais (ITCMD).</li></ul></section>`;
    return h;
  }

  // ---------- engine ----------
  const draftPreenchido = () => parseMoney(S.draft.valorDeclarado) > 0 || parseMoney(S.draft.valorMercado) > 0 || S.draft.descricao.trim();
  function lerDraft() {
    if (!$('#b-cat')) return;
    S.draft = { descricao: $('#b-desc').value, categoria: $('#b-cat').value, valorDeclarado: $('#b-decl').value, valorMercado: $('#b-merc').value };
  }
  function salvarDraft(erroSeVazio) {
    lerDraft();
    if (!draftPreenchido() && !S.draft.categoria) return erroSeVazio || null;
    if (!S.draft.categoria) return 'Escolha o tipo do bem.';
    const rd = lerMoeda(S.draft.valorDeclarado, 'Valor na última declaração', true); if (rd.erro) return rd.erro;
    const rm = lerMoeda(S.draft.valorMercado, 'Valor de mercado', true); if (rm.erro) return rm.erro;
    const d = rd.v, mc = rm.v;
    if (d <= 0 && mc <= 0) return 'Informe pelo menos um dos valores do bem maior que zero.';
    S.bens.push({ descricao: S.draft.descricao.trim(), categoria: S.draft.categoria, valorDeclarado: d, valorMercado: mc, opcao: '', unicoImovel: false, ate1969: false });
    S.draft = novoDraft();
    return null;
  }

  let emTransicao = false;
  function stepAtual() {
    const ids = listaSteps();
    if (S.step >= ids.length) S.step = ids.length - 1;
    if (S.step < 0) S.step = 0;
    const id = ids[S.step];
    const [nome, arg] = id.split(':');
    const def = PASSOS[nome](arg == null ? undefined : +arg);
    return { id, nome, def, total: ids.length };
  }

  // ---- animação: só a barra de progresso anima entre os passos; o texto nunca muda de opacidade nem de posição ----
  const reduz = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let pctAnterior = 0;
  const trocar = (delta) => { S.step += delta; render(true, delta); };

  // Seis etapas fixas: o rótulo e a barra não mudam de tamanho quando o número de bens ou as escolhas mudam.
  const ETAPAS = [
    ['Dados do inventário', ['inicio', 'obito', 'anterior', 'forma', 'datas']],
    ['Declarações e prazos', ['res-decl']],
    ['Bens e ganho de capital', ['herdeiros', 'bens', 'opcao', 'res-ganho']],
    ['Rendimentos da declaração final', ['quer-dfe', 'rend', 'deduc', 'res-dfe']],
    ['ITCMD', ['itcmd']],
    ['Relatório', ['relatorio']],
  ];
  function progresso() {
    const ids = listaSteps();
    const id = ids[Math.min(S.step, ids.length - 1)];
    const nome = id.split(':')[0];
    const e = ETAPAS.findIndex((x) => x[1].includes(nome));
    const daEtapa = ids.filter((x) => ETAPAS[e][1].includes(x.split(':')[0]));
    const i = daEtapa.indexOf(id);
    const pct = nome === 'relatorio' ? 100 : Math.round(((e + i / daEtapa.length) / ETAPAS.length) * 100);
    return { pct, rotulo: `Etapa ${e + 1} de ${ETAPAS.length}: ${ETAPAS[e][0]}` };
  }

  function render(foco, dir) {
    const { nome, def, total } = stepAtual();
    const prog = progresso();
    // nunca anda para trás ao avançar; só diminui quando a pessoa clica em Voltar
    const pct = dir < 0 ? prog.pct : Math.max(prog.pct, pctAnterior);
    const animar = foco !== false && !reduz();
    const larguraInicial = animar ? pctAnterior : pct;
    pctAnterior = pct;
    const ultimo = !!def.ultimo;
    const primeiro = S.step === 0;
    root.innerHTML = `<div class="esp-top"><div class="esp-topbar"><span>${esc(prog.rotulo)}</span><button type="button" class="esp-close" data-act="fechar" aria-label="Fechar assistente">✕ Fechar</button></div><div class="esp-progwrap"><div class="esp-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(prog.rotulo)}"><i style="width:${larguraInicial}%"></i></div></div></div>
<main class="esp-stage"><div class="esp-inner"><h2 id="esp-h" tabindex="-1">${def.raw ? def.titulo : esc(def.titulo)}</h2><p class="esp-lead">${esc(def.lead)}</p>${def.corpo || ''}<p id="esp-erro" class="esp-erro" role="alert"></p></div></main>
<footer class="esp-foot"><div class="esp-footin">${primeiro ? '<span></span>' : '<button type="button" class="esp-btn esp-sec" data-act="voltar">Voltar</button>'}<span class="esp-extra">${def.extra || ''}</span>${ultimo ? '<span></span>' : `<button type="button" class="esp-btn" data-act="continuar">${esc(def.proximo || 'Continuar')}</button>`}</div></footer>`;
    const stage = root.querySelector('.esp-stage');
    if (foco !== false) { stage.scrollTop = 0; const h = $('#esp-h'); if (h) h.focus({ preventScroll: true }); }
    root.dataset.nome = nome;
    if (animar) {
      const barra = root.querySelector('.esp-prog i');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (barra) barra.style.width = pct + '%'; }));
    }
  }
  function renderSemPular() { // mantém a posição de rolagem ao reagir a uma escolha
    const st = root.querySelector('.esp-stage'); const y = st ? st.scrollTop : 0;
    render(false);
    const st2 = root.querySelector('.esp-stage'); if (st2) st2.scrollTop = y;
  }
  function erro(msg) { const el = $('#esp-erro'); if (el) el.textContent = msg || ''; }

  function continuar() {
    const { def } = stepAtual();
    if (def.validar) { const e = def.validar(); if (e) { erro(e); return; } }
    trocar(1);
  }
  function voltar() { if (S.step > 0) trocar(-1); }

  function baixarWord() {
    const css = 'body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111}h1{font-size:18pt}h2{font-size:14pt;color:#0d5c46;margin-top:16pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4pt;vertical-align:top;font-size:9.5pt;text-align:left}';
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>IR do espólio</title><style>${css}</style></head><body>${relatorioHTML(true)}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'ir-espolio-relatorio.doc';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function imprimir() {
    let alvo = document.getElementById('esp-print');
    if (!alvo) { alvo = document.createElement('div'); alvo.id = 'esp-print'; alvo.className = 'esp-report'; document.body.appendChild(alvo); }
    alvo.innerHTML = relatorioHTML(true);
    document.body.classList.add('esp-printing');
    const fim = () => { document.body.classList.remove('esp-printing'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }
  function copiar(btn) {
    const v = btn.dataset.copy;
    const ok = () => { const t = btn.textContent; btn.textContent = 'Copiado'; btn.classList.add('is-done'); setTimeout(() => { btn.textContent = t === 'Copiado' ? 'Copiar' : t; btn.classList.remove('is-done'); }, 1400); };
    const fallback = () => { const ta = document.createElement('textarea'); ta.value = v; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { /* ignora */ } ta.remove(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(ok, fallback); else fallback();
  }

  function abrir() {
    root.hidden = false; document.documentElement.classList.add('esp-lock'); render();
  }
  function fechar() { root.hidden = true; document.documentElement.classList.remove('esp-lock'); const b = document.getElementById('esp-start'); if (b) b.focus(); }
  function reiniciar() {
    Object.assign(S, { step: 0, obito: '', anterior: '', forma: '', decisao: '', transito: '', herdeiros: '', bens: [], estimarDFE: null, rend: { rendimentos: '', irrf: '' }, deduc: { inss: '', dependentes: '', pensao: '', saude: '' }, uf: '', itcmdBase: '' });
    S.draft = novoDraft(); pctAnterior = 0; render();
  }

  root.addEventListener('click', (ev) => {
    const c = ev.target.closest('.esp-copy'); if (c) { copiar(c); return; }
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'continuar') continuar();
    else if (a === 'voltar') voltar();
    else if (a === 'fechar') fechar();
    else if (a === 'imprimir') imprimir();
    else if (a === 'word') baixarWord();
    else if (a === 'reiniciar') reiniciar();
    else if (a === 'add-bem') { const e = salvarDraft('Informe os valores do bem antes de adicionar outro.'); if (e) erro(e); else renderSemPular(); }
    else if (a === 'rm-bem') { lerDraft(); S.bens.splice(+b.dataset.i, 1); renderSemPular(); }
    else if (a === 'pular-bens') { S.bens = []; S.draft = novoDraft(); trocar(1); }
  });
  root.addEventListener('change', (ev) => {
    const { nome, def } = stepAtual();
    if (def.aoMudar && (ev.target.matches('input[name=opcao], #o-unico, #o-1969, #i-uf') )) def.aoMudar();
  });
  root.addEventListener('input', (ev) => {
    if (root.dataset.nome === 'itcmd' && ev.target.id === 'i-base') { S.itcmdBase = ev.target.value; const o = $('#i-res'); if (o) o.textContent = itcmdTexto(); }
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'radio' && ev.target.type !== 'checkbox') {
      ev.preventDefault();
      if (root.dataset.nome === 'itcmd') { S.itcmdBase = ev.target.value; renderSemPular(); return; }
      continuar();
    }
    if (ev.key === 'Escape') fechar();
  });

  const start = document.getElementById('esp-start');
  if (start) start.addEventListener('click', abrir);
  document.querySelectorAll('[data-esp-open]').forEach((el) => el.addEventListener('click', abrir));
  window.EspolioWizard = { abrir, fechar, estado: S };
})();
