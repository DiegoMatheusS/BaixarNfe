/* Aposentadoria: assistente em tela cheia (um passo por vez). Lógica em aposentadoria.js (window.AposentadoriaINSS).
 * Estrutura adaptada de espolio-ui.js (cópia, sem refatorar o original). Nada é enviado nem salvo: o estado fica só na memória da página. */
(function () {
  'use strict';
  const A = window.AposentadoriaINSS;
  const root = document.getElementById('apo-wizard');
  if (!A || !root) return;

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
  const pct = (n) => `${(n * 100).toFixed(0).replace('.', ',')}%`;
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
  const dtBR = (iso) => { const o = A.parseISO(iso); return o ? `${String(o.d).padStart(2, '0')}/${String(o.m).padStart(2, '0')}/${o.y}` : ''; };

  const novoDraft = () => ({ tipo: '', ini: '', fim: '', andamento: false });
  const S = { step: 0, perfil: '', sexo: '', nascimento: '', periodos: [], draft: null, continua: null, salario: '', media: '', fator: '', erro: '' };
  S.draft = novoDraft();

  // ---------- modelo ----------
  function modelo() {
    return A.simular({
      sexo: S.sexo, nascimento: S.nascimento, perfil: S.perfil, periodos: S.periodos, continua: S.continua,
      salarioAtual: parseMoney(S.salario), mediaHistorica: parseMoney(S.media), fator: parseMoney(S.fator), hoje: hojeISO(),
    });
  }
  const periodosTexto = (p) => `${esc(A.TIPOS[p.tipo].split(' (')[0])}: ${dtBR(p.ini)} a ${p.fim ? dtBR(p.fim) : 'hoje (em andamento)'}`;
  const quando = (hoje, data) => { const t = A.ymd(hoje, data); const partes = []; if (t.y) partes.push(`${t.y} ${t.y === 1 ? 'ano' : 'anos'}`); if (t.m) partes.push(`${t.m} ${t.m === 1 ? 'mês' : 'meses'}`); if (!partes.length) partes.push(`${t.d} ${t.d === 1 ? 'dia' : 'dias'}`); return partes.join(' e '); };
  const idadeTxt = (t) => `${t.y} anos${t.m ? ` e ${t.m} ${t.m === 1 ? 'mês' : 'meses'}` : ''}`;
  const avisosHTML = (arr) => (arr && arr.length ? `<ul class="apo-warn">${arr.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '');

  // Tempo de um período sozinho e do conjunto, para conferir antes de avançar.
  const hojeDia = () => A.dayOf(...Object.values(A.parseISO(hojeISO())));
  const tempoDoPeriodo = (p) => A.tempoTexto(A.consolidar([p], hojeDia(), S.sexo).bruto);
  const conf100 = '<p><span class="apo-tag">Conferir</span> O coeficiente passou de 100% da média porque o art. 26 da EC 103/2019 não limita esse percentual. O valor continua limitado ao teto do INSS. Compare com o simulador do Meu INSS.</p>';

  function statusRegra(r, m) {
    if (!r.aplica) return '<span class="apo-badge is-no">Não se aplica ao seu caso</span>';
    if (r.data == null) return '<span class="apo-badge is-no">Não alcançada</span>';
    if (r.jaCumpre) return '<span class="apo-badge is-ok">Você já cumpre os requisitos</span>';
    return `<span class="apo-badge is-wait">Previsto para ${A.fmtBR(r.data)} (em ${quando(m.hoje, r.data)})</span>`;
  }
  // Pontos atingidos × exigidos, nas regras que usam pontuação (idade + tempo).
  function pontosTexto(r) {
    if (!r.aplica || !r.pontosHoje) return '';
    const par = (p, verbo) => `${p.tem} pontos ${verbo} × ${p.exige} exigidos`;
    if (r.jaCumpre) return `${par(r.pontosHoje, 'atingidos')} em ${r.pontosHoje.ano}`;
    return `Hoje: ${par(r.pontosHoje, 'atingidos')} em ${r.pontosHoje.ano}${r.pontosNaData ? `. Em ${A.fmtBR(r.data)}: ${par(r.pontosNaData, 'previstos')}` : ''}`;
  }
  function valorRegra(r) {
    if (r.valor != null) return `<p class="apo-val">${brl(r.valor)} <small>por mês, em valores de hoje</small></p><small>${esc(r.rotuloCoef)}</small>`;
    if (r.valorSemFator != null) return `<p class="apo-val">${brl(r.valorSemFator)} <small>antes do fator previdenciário</small></p><small>${esc(r.rotuloCoef)}. Informe o fator no passo do salário para ver o valor final.</small>`;
    return '';
  }
  function cardRegra(r, m, melhor) {
    const conf = (r.conferir || []).map((c) => `<p><span class="apo-tag">Conferir</span> ${esc(c)}</p>`).join('');
    return `<li class="apo-card${melhor ? ' is-best' : ''}${!r.aplica || r.data == null ? ' is-off' : ''}"><h4>${esc(r.nome)}</h4><small>${esc(r.art)}</small><p>${statusRegra(r, m)}</p>${pontosTexto(r) ? `<p><b>${esc(pontosTexto(r))}</b></p>` : ''}${r.motivo ? `<p>${esc(r.motivo)}</p>` : ''}<ul>${r.requisitos.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>${r.data != null ? valorRegra(r) : ''}${conf}${r.data != null && r.acimaDe100 ? conf100 : ''}</li>`;
  }

  function tabelaTempo(m) {
    const c = m.cons;
    const linhas = Object.keys(c.dias).map((k) => `<tr><td data-l="Tipo">${esc(A.TIPOS[k].split(' (')[0])}</td><td data-l="Até 13/11/2019">${esc(A.tempoTexto(c.dias[k].pre))}</td><td data-l="Depois">${esc(A.tempoTexto(c.dias[k].pos))}</td></tr>`).join('');
    return `<div class="apo-tablewrap"><table class="apo-res"><thead><tr><th>Tipo</th><th>Até 13/11/2019</th><th>Depois da reforma</th></tr></thead><tbody>${linhas}</tbody><tfoot><tr><th colspan="2">Total de dias de contribuição (sem repetir dias)</th><th>${esc(A.tempoTexto(c.bruto))}</th></tr>${c.bonus ? `<tr><th colspan="2">Acréscimo da conversão de tempo especial (até 13/11/2019)</th><th>${esc(A.tempoTexto(c.bonus))}</th></tr><tr><th colspan="2">Tempo total para as regras comuns</th><th>${esc(A.tempoTexto(c.totalEq))}</th></tr>` : ''}</tfoot></table></div>`;
  }

  function tabelaRegras(m, comMemoria) {
    const linhas = m.regras.filter((r) => r.aplica).map((r) => {
      const ok = r.data != null;
      return `<tr><td data-l="Regra">${esc(r.nome)}<br><small>${esc(r.art)}</small></td><td data-l="Data prevista">${ok ? (r.jaCumpre ? 'Já cumpre' : A.fmtBR(r.data)) : 'Não alcançada'}${pontosTexto(r) ? `<br><small>${esc(pontosTexto(r))}</small>` : ''}</td><td data-l="Idade nessa data">${ok ? esc(idadeTxt(r.idadeNaData)) : '—'}</td><td data-l="Tempo nessa data">${ok ? esc(A.tempoTexto(r.tempoNaData)) : '—'}</td><td data-l="Valor estimado">${r.valor != null ? brl(r.valor) : (r.valorSemFator != null ? brl(r.valorSemFator) + ' (antes do fator)' : '—')}</td></tr>`;
    }).join('');
    let h = `<div class="apo-tablewrap"><table class="apo-res"><thead><tr><th>Regra</th><th>Data prevista</th><th>Idade nessa data</th><th>Tempo nessa data</th><th>Valor estimado</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
    if (comMemoria) {
      const mem = m.regras.filter((r) => r.aplica && r.data != null).map((r) => {
        const base = r.media != null ? `média ${brl(r.media)} × ${pct(r.coef)}${r.fatorUsado ? ` × fator ${String(r.fatorUsado).replace('.', ',')}` : ''} = ${brl(r.media * r.coef * (r.fatorUsado || 1))}${r.valorSemFator != null ? ' (ainda falta multiplicar pelo fator previdenciário)' : ''}` : 'sem média informada';
        const lim = r.valor != null && r.media != null && Math.abs(r.valor - r.media * r.coef * (r.fatorUsado || 1)) > 0.005 ? `; limitado ao ${r.valor >= m.valores.teto ? 'teto' : 'salário mínimo'}: ${brl(r.valor)}` : '';
        return `<li><b>${esc(r.nome)}:</b> ${esc(r.rotuloCoef)}. Cálculo: ${esc(r.media != null ? base : (r.valor != null ? `piso de ${brl(r.valor)}` : base))}${esc(lim)}.</li>`;
      }).join('');
      h += `<h3>Memória de cálculo</h3><ul>${mem}</ul>`;
    }
    return h;
  }

  // ---------- passos ----------
  const radio = (name, valor, titulo, desc, marcado) => `<label class="apo-opt"><input type="radio" name="${name}" value="${esc(valor)}"${marcado ? ' checked' : ''}><span><b>${esc(titulo)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
  const campo = (id, rotulo, valor, extra) => `<label class="apo-field"><span>${esc(rotulo)}</span><input id="${id}" ${extra || ''} value="${esc(valor)}"></label>`;

  function listaSteps() {
    return ['inicio', 'perfil', 'nasc', 'periodos', 'conferencia', 'futuro', 'salario', 'res-tempo', 'res-regras', 'proximos', 'relatorio'];
  }
  function lerDraft() {
    if (!$('#p-tipo')) return;
    S.draft = { tipo: $('#p-tipo').value, ini: $('#p-ini').value, fim: $('#p-fim').value, andamento: $('#p-and').checked };
  }
  const draftPreenchido = () => !!(S.draft.ini || S.draft.fim || S.draft.andamento);
  function salvarDraft() {
    lerDraft();
    if (!draftPreenchido()) return null;
    const p = { tipo: S.draft.tipo, ini: S.draft.ini, fim: S.draft.andamento ? '' : S.draft.fim };
    if (!S.draft.andamento && !p.fim) return 'Informe a data de fim ou marque que ainda está contribuindo neste período.';
    const e = A.validarPeriodo(p, A.dayOf(...Object.values(A.parseISO(hojeISO()))), A.parseISO(S.nascimento));
    if (e) return e;
    S.periodos.push(p);
    S.periodos.sort((a, b) => (a.ini < b.ini ? -1 : 1));
    S.draft = novoDraft();
    return null;
  }

  const PASSOS = {
    inicio() {
      return { titulo: 'Vamos descobrir quando e com quanto você pode se aposentar pelo INSS.', lead: 'Em poucos minutos você vê quais regras da reforma da Previdência (EC 103/2019) valem para o seu caso, a data estimada de cada uma e uma estimativa do valor do benefício. No fim, recebe um relatório com a memória de cálculo e os próximos passos.',
        corpo: '<ul class="apo-checks"><li>Tempo de contribuição, com tempo especial, magistério e rural</li><li>Pontos, idade mínima progressiva, pedágios de 50% e 100% e regra por idade</li><li>Valor estimado com o teto e o salário mínimo de 2026</li><li>Relatório para imprimir, salvar em PDF ou baixar em Word</li></ul><p class="apo-warn-box"><b>Esta é uma estimativa e não substitui o Meu INSS.</b> As regras de transição mudam todo ano e o INSS usa os dados do seu CNIS. Confira em meu.inss.gov.br antes de decidir.</p><p class="apo-note">Nada do que você digita é enviado ou guardado: tudo fica só nesta janela. Tenha à mão o seu CNIS (extrato do Meu INSS), que traz seus vínculos e salários.</p>', proximo: 'Começar' };
    },
    perfil() {
      return { titulo: 'Qual é o seu perfil de trabalho?', lead: 'Cada perfil tem regras próprias. Se você tem mais de um tipo de atividade, escolha o principal: os outros períodos você marca depois.',
        corpo: radio('perfil', 'urbano', 'Trabalhador urbano', 'CLT, autônomo, MEI, contribuinte individual ou facultativo. Você pode lançar períodos de atividade especial mais adiante.', S.perfil === 'urbano') + radio('perfil', 'professor', 'Professor da educação básica', 'Educação infantil, ensino fundamental ou médio, com tempo em sala de aula, direção, coordenação ou assessoria pedagógica.', S.perfil === 'professor') + radio('perfil', 'rural', 'Trabalhador rural', 'Atividade rural comprovada (segurado especial, empregado rural ou diarista).', S.perfil === 'rural'),
        validar() { const r = root.querySelector('input[name=perfil]:checked'); if (!r) return 'Escolha o seu perfil para continuar.'; const novo = r.value; if (novo !== S.perfil) { S.perfil = novo; S.draft = novoDraft(); } return null; } };
    },
    nasc() {
      return { titulo: 'Qual é a sua data de nascimento e o seu sexo?', lead: 'As regras de idade e de tempo mudam entre mulheres e homens.',
        corpo: campo('f-nasc', 'Data de nascimento', S.nascimento, 'type="date" max="' + hojeISO() + '" autocomplete="bday"') + radio('sexo', 'F', 'Mulher', '', S.sexo === 'F') + radio('sexo', 'M', 'Homem', '', S.sexo === 'M'),
        validar() { S.nascimento = $('#f-nasc').value; const r = root.querySelector('input[name=sexo]:checked'); S.sexo = r ? r.value : ''; const o = A.parseISO(S.nascimento); if (!o) return 'Informe uma data válida.'; if (S.nascimento >= hojeISO()) return 'A data de nascimento deve ser anterior a hoje.'; if (o.y < 1930) return 'Confira o ano de nascimento.'; if (!r) return 'Escolha mulher ou homem: as regras são diferentes.'; return null; } };
    },
    periodos() {
      const dr = S.draft;
      const tipos = `<option value=""${dr.tipo === '' ? ' selected' : ''}>Escolha…</option>` + Object.keys(A.TIPOS).filter((k) => (S.perfil === 'rural' ? true : k !== 'rural' || true)).map((k) => `<option value="${k}"${dr.tipo === k ? ' selected' : ''}>${esc(A.TIPOS[k])}</option>`).join('');
      const lista = S.periodos.length ? `<ul class="apo-per">${S.periodos.map((p, i) => `<li><span>${periodosTexto(p)} <b>(${esc(tempoDoPeriodo(p))})</b></span><button type="button" class="apo-link" data-act="rm-per" data-i="${i}">Remover</button></li>`).join('')}</ul>` : '';
      return { titulo: S.periodos.length ? 'Quer incluir outro período?' : 'Quais períodos você contribuiu para o INSS?', lead: 'Copie do seu CNIS (Meu INSS, "Extrato de Contribuições") as datas de início e fim de cada vínculo ou período de contribuição. Períodos sobrepostos são contados uma vez só.',
        corpo: `${lista}<div class="apo-form"><label class="apo-field"><span>Tipo do período</span><select id="p-tipo">${tipos}</select></label>${campo('p-ini', 'Início', dr.ini, 'type="date"')}${campo('p-fim', 'Fim', dr.fim, 'type="date"' + (dr.andamento ? ' disabled' : ''))}<label class="apo-check"><input type="checkbox" id="p-and"${dr.andamento ? ' checked' : ''}><span>Ainda estou contribuindo neste período <small>(vale até hoje)</small></span></label></div><p class="apo-note">Dica: períodos de atividade especial (exposição a agentes nocivos) só valem com PPP/LTCAT; o tempo especial até 13/11/2019 pode ser convertido em tempo comum, depois disso não. Períodos em que você não contribuiu, mesmo com vínculo, não entram.</p>`,
        extra: '<button type="button" class="apo-btn apo-sec" data-act="add-per">Salvar e adicionar outro</button>', proximo: 'Salvar e conferir o tempo',
        validar() { const e = salvarDraft(); if (e) return e; return S.periodos.length ? null : 'Informe pelo menos um período.'; },
        aoMudar() { lerDraft(); renderSemPular(); } };
    },
    conferencia() {
      const cons = A.consolidar(S.periodos, hojeDia(), S.sexo);
      const linhas = S.periodos.map((p) => `<tr><td data-l="Período">${periodosTexto(p)}</td><td data-l="Tempo">${esc(tempoDoPeriodo(p))}</td></tr>`).join('');
      const soma = S.periodos.reduce((t, p) => t + A.consolidar([p], hojeDia(), S.sexo).bruto, 0);
      return { titulo: `Confira: ${A.tempoTexto(cons.bruto)} de contribuição.`, lead: 'Compare com o seu CNIS antes de continuar. Se algo estiver errado, volte e corrija o período.',
        corpo: `<div class="apo-tablewrap"><table class="apo-res"><thead><tr><th>Período</th><th>Tempo</th></tr></thead><tbody>${linhas}</tbody></table></div><h3>Tempo apurado</h3>${tabelaTempo({ cons })}${soma > cons.bruto ? '<p class="apo-note">Há períodos no mesmo intervalo de datas. Cada dia conta uma vez só, por isso o total é menor que a soma das linhas.</p>' : ''}`, proximo: 'Está certo, continuar' };
    },
    futuro() {
      return { titulo: 'Você pretende continuar contribuindo?', lead: 'As datas previstas assumem que você contribui todos os meses a partir de hoje, sem parar. Se parar, algumas regras podem nunca ser alcançadas e você ainda pode perder a qualidade de segurado.',
        corpo: radio('cont', 'sim', 'Sim, vou continuar contribuindo', 'Mostro a data prevista de cada regra.', S.continua === true) + radio('cont', 'nao', 'Não, vou parar de contribuir', 'Mostro só o que vale com o tempo que você já tem.', S.continua === false),
        validar() { const r = root.querySelector('input[name=cont]:checked'); if (!r) return 'Escolha uma das opções para continuar.'; S.continua = r.value === 'sim'; return null; } };
    },
    salario() {
      const ehRural = S.perfil === 'rural';
      return { titulo: ehRural ? 'Quer estimar o valor do benefício?' : 'Qual é a sua média de salário de contribuição?', lead: ehRural ? 'Para o segurado especial rural o benefício é de um salário mínimo, então você pode pular este passo.' : 'Informe o salário sobre o qual você contribui hoje e, se souber, a média de todos os seus salários de contribuição desde julho de 1994, corrigidos (está no simulador do Meu INSS). Valores em reais de hoje.',
        corpo: campo('s-sal', 'Salário de contribuição atual (R$)', S.salario, 'inputmode="decimal" placeholder="0,00"') + campo('s-med', 'Média dos salários desde 07/1994 (R$), se souber', S.media, 'inputmode="decimal" placeholder="Deixe vazio para usar o salário atual"') + campo('s-fat', 'Fator previdenciário do simulador do INSS (só para o pedágio de 50%)', S.fator, 'inputmode="decimal" placeholder="Ex.: 0,85"') + '<p class="apo-note">O teto do INSS em 2026 é de R$ 8.475,55 e o salário mínimo, R$ 1.621,00 (Portaria Interministerial MPS/MF 13/2026). Se você não informar a média, uso o salário atual como média, o que pode superestimar ou subestimar o valor: o Meu INSS mostra a média oficial.</p>',
        validar() { S.salario = $('#s-sal').value; S.media = $('#s-med').value; S.fator = $('#s-fat').value.trim(); const e = erroMoeda(S.salario, 'Salário de contribuição atual') || erroMoeda(S.media, 'Média dos salários'); if (e) return e; if (S.fator && !/^\d([.,]\d+)?$/.test(S.fator)) return 'Fator previdenciário: use um número como 0,85.'; S.fator = S.fator.replace('.', ','); const f = parseMoney(S.fator); if (f < 0 || f > 2) return 'O fator previdenciário informado parece inválido.'; if (!ehRural && S.continua && !(parseMoney(S.salario) > 0)) return 'Informe o salário de contribuição atual: ele é usado nas contribuições futuras.'; if (!ehRural && parseMoney(S.salario) <= 0 && parseMoney(S.media) <= 0) return 'Informe o salário atual ou a média, para estimar o valor.'; return null; } };
    },
    'res-tempo'() {
      const m = modelo();
      if (m.erro) return { titulo: 'Confira os dados.', lead: m.erro, corpo: '' };
      return { titulo: `Você tem ${A.tempoTexto(m.tempo.bruto)} de contribuição.`, lead: `Hoje você tem ${idadeTxt(m.idadeHoje)}. ${m.filiadoAntes ? 'Como você já contribuía antes de 13/11/2019, as regras de transição valem para você.' : 'Como o seu primeiro período é posterior a 13/11/2019, vale a regra permanente da reforma.'}`,
        corpo: `<div class="apo-kpis"><div class="apo-kpi"><span>Tempo de contribuição</span><strong>${esc(A.tempoTexto(m.tempo.bruto))}</strong></div><div class="apo-kpi"><span>Tempo em 13/11/2019</span><strong>${esc(A.tempoTexto(m.tempo.reforma))}</strong></div><div class="apo-kpi"><span>Contribuições (aprox.)</span><strong>${m.tempo.carenciaMeses} meses</strong></div></div>${tabelaTempo(m)}${m.direitoAdquirido ? '<p class="apo-note is-ok">Pelos períodos informados, você tinha o tempo mínimo em 13/11/2019 (' + (m.perfil === 'professor' ? '25/30 anos de magistério' : '30/35 anos') + '). A EC 103, art. 3º, garante o direito de se aposentar pelas regras anteriores, sem a idade mínima da reforma. Isso pode render um benefício diferente: peça ao INSS a análise do melhor benefício.</p>' : ''}${avisosHTML(m.avisos)}<p class="apo-note">Carência: são exigidas 180 contribuições mensais. A contagem acima é aproximada (dias ÷ 30), pois o INSS conta as competências com contribuição no CNIS.</p>`, proximo: 'Ver as regras' };
    },
    'res-regras'() {
      const m = modelo();
      const mc = m.maisCedo;
      const titulo = mc ? (mc.jaCumpre ? 'Você já cumpre os requisitos de uma regra.' : `A primeira regra será alcançada em ${A.fmtBR(mc.data)}.`) : 'Nenhuma regra é alcançada com os dados informados.';
      const lead = mc ? `${mc.nome}${m.maiorValor && m.maiorValor !== mc ? `. O maior valor estimado vem de: ${m.maiorValor.nome}, a partir de ${A.fmtBR(m.maiorValor.data)}` : ''}.` : 'Veja abaixo o que falta em cada regra.';
      const cards = m.regras.map((r) => cardRegra(r, m, mc && r === mc)).join('');
      return { titulo, lead, corpo: `<p class="apo-warn-box"><b>Esta é uma estimativa e não substitui o Meu INSS.</b> As regras de transição mudam todo ano e o INSS usa os dados do seu CNIS. Confira em meu.inss.gov.br antes de decidir.</p><p class="apo-note">Valores estimados em reais de hoje, com teto de ${brl(m.valores.teto)} e piso de ${brl(m.valores.salarioMinimo)}. Os valores ficam limitados a esses limites.</p><ul class="apo-cards">${cards}</ul><h3>Resumo</h3>${tabelaRegras(m, true)}${avisosHTML(m.avisos)}`, proximo: 'Continuar' };
    },
    proximos() {
      return { titulo: 'O que fazer agora para confirmar com o INSS.', lead: 'Esta simulação é um ponto de partida. Estes passos tiram as dúvidas e evitam surpresas.',
        corpo: '<ol class="apo-next"><li><b>Acesse o Meu INSS</b> (meu.inss.gov.br ou aplicativo) e baixe o <b>CNIS</b> e o extrato de contribuições. Confira se todos os vínculos e salários aparecem.</li><li><b>Corrija o CNIS</b> se faltar vínculo ou salário: leve carteira de trabalho, contracheques e carnês ao INSS (agendamento pelo Meu INSS ou pelo 135).</li><li><b>Use o simulador do Meu INSS</b> (&quot;Simular aposentadoria&quot;) para comparar com este relatório e obter a média oficial e o fator previdenciário.</li><li><b>Para tempo especial e magistério</b>, reúna o PPP e o LTCAT (especial) ou declarações da escola (magistério).</li><li><b>Peça o benefício</b> no Meu INSS ou pelo 135 só depois de conferir os dados. O INSS deve conceder pela regra mais vantajosa quando cabe mais de uma.</li><li><b>Valide com um especialista</b> (advogado previdenciarista ou contador) se houver tempo especial, rural, vínculos sem registro ou direito adquirido antes de 13/11/2019.</li></ol><p class="apo-note">Fontes oficiais: gov.br/inss e gov.br/previdencia. O INSS conta o tempo em anos de 365 dias e meses de 30 dias; pequenas diferenças de dias podem mudar a data.</p>', proximo: 'Gerar o relatório' };
    },
    relatorio() {
      return { titulo: 'Pronto! Seu relatório está aqui.', lead: 'Imprima, salve em PDF ou baixe em Word para guardar ou levar ao especialista.', raw: true,
        corpo: `<div class="apo-actions"><button type="button" class="apo-btn" data-act="imprimir">Imprimir ou salvar em PDF</button><button type="button" class="apo-btn apo-sec" data-act="word">Baixar em Word</button><button type="button" class="apo-btn apo-sec" data-act="reiniciar">Começar de novo</button></div><div class="apo-report-box">${relatorioHTML()}</div>`, ultimo: true };
    },
  };

  // ---------- relatório ----------
  function relatorioHTML() {
    const m = modelo();
    if (m.erro) return `<p>${esc(m.erro)}</p>`;
    const perfilNome = { urbano: 'Trabalhador urbano', professor: 'Professor da educação básica', rural: 'Trabalhador rural' }[S.perfil];
    let h = `<header class="apo-rhead"><h1>Aposentadoria pelo INSS: simulação e memória de cálculo</h1><p>Gerado em ${dtBR(hojeISO())} em procurandodanfe.com.br. </p><p><b>Esta é uma estimativa e não substitui o Meu INSS.</b> As regras de transição mudam todo ano e o INSS usa os dados do seu CNIS. Confira em meu.inss.gov.br antes de decidir.</p></header>`;
    h += `<section><h2>1. Dados informados</h2><ul><li>Perfil: ${esc(perfilNome)}</li><li>Sexo: ${S.sexo === 'F' ? 'mulher' : 'homem'}; nascimento: ${esc(dtBR(S.nascimento))} (${esc(idadeTxt(m.idadeHoje))} hoje)</li><li>Continua contribuindo: ${S.continua ? 'sim, todos os meses' : 'não'}</li><li>Salário de contribuição atual: ${parseMoney(S.salario) > 0 ? brl(parseMoney(S.salario)) : 'não informado'}; média desde 07/1994 informada: ${parseMoney(S.media) > 0 ? brl(parseMoney(S.media)) : parseMoney(S.salario) > 0 ? 'não informada (usado o salário atual)' : 'não informada'}${parseMoney(S.fator) > 0 ? `; fator previdenciário informado: ${esc(S.fator)}` : ''}</li></ul><h3>Períodos</h3><ul>${S.periodos.map((p) => `<li>${periodosTexto(p)} (${esc(tempoDoPeriodo(p))})</li>`).join('')}</ul></section>`;
    h += `<section><h2>2. Tempo de contribuição apurado</h2><p>Total: <b>${esc(A.tempoTexto(m.tempo.bruto))}</b>. Em 13/11/2019 (data da EC 103): <b>${esc(A.tempoTexto(m.tempo.reforma))}</b>. ${m.filiadoAntes ? 'Filiado antes da reforma: regras de transição aplicáveis.' : 'Filiado depois da reforma: regra permanente.'}</p>${tabelaTempo(m)}${m.direitoAdquirido ? '<p><b>Direito adquirido:</b> pelos períodos informados havia tempo suficiente em 13/11/2019 para a aposentadoria pelas regras anteriores (EC 103, art. 3º). Conferir com o INSS.</p>' : ''}${avisosHTML(m.avisos)}</section>`;
    h += `<section><h2>3. Regras e datas previstas</h2>${tabelaRegras(m, true)}${m.maisCedo ? `<p><b>Primeira data possível:</b> ${m.maisCedo.jaCumpre ? 'já cumpre os requisitos' : A.fmtBR(m.maisCedo.data)} (${esc(m.maisCedo.nome)}).</p>` : ''}${m.maiorValor ? `<p><b>Maior valor estimado:</b> ${brl(m.maiorValor.valor)} (${esc(m.maiorValor.nome)}, a partir de ${m.maiorValor.jaCumpre ? 'hoje' : A.fmtBR(m.maiorValor.data)}).</p>` : ''}</section>`;
    h += `<section><h2>4. Requisitos de cada regra</h2>${m.regras.map((r) => `<h3>${esc(r.nome)} (${esc(r.art)})</h3><p>${r.aplica ? statusRegra(r, m).replace(/<[^>]+>/g, '') : esc(r.motivo || 'Não se aplica ao seu caso.')}</p><ul>${r.requisitos.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>${(r.conferir || []).map((c) => `<p><span class="apo-tag">Conferir</span> ${esc(c)}</p>`).join('')}${r.data != null && r.acimaDe100 ? conf100 : ''}`).join('')}</section>`;
    h += `<section><h2>5. Como o valor foi estimado</h2><ul><li>Média dos salários de contribuição desde julho de 1994 (100% do período, sem descartar os menores: EC 103/2019, art. 26), em reais de hoje. ${S.continua && parseMoney(S.salario) > 0 ? `As contribuições futuras foram supostas iguais ao salário atual (${brl(Math.min(parseMoney(S.salario), m.valores.teto))}).` : 'Sem contribuições futuras na conta.'}</li><li>Coeficiente: 60% da média + 2 pontos por ano de contribuição acima de 20 anos (homem) ou de 15 anos (mulher), conforme o art. 26, §§ 2º e 5º. Pode passar de 100% da média; o valor final respeita o teto do INSS. O pedágio de 100% paga 100% da média. O de 50% multiplica a média pelo fator previdenciário.</li><li>Limites: teto de ${brl(m.valores.teto)} e piso de ${brl(m.valores.salarioMinimo)} (${esc(m.valores.fonte)}).</li><li>Não foram considerados: reajustes futuros, 13º benefício, desconto de IR, pensão ou outros benefícios.</li></ul></section>`;
    h += `<section><h2>6. Próximos passos</h2><ol><li>Baixe o CNIS no Meu INSS e confira todos os vínculos e salários.</li><li>Use o simulador do Meu INSS para obter a média oficial e o fator previdenciário.</li><li>Reúna PPP/LTCAT (tempo especial) ou declarações (magistério, rural).</li><li>Peça o benefício somente depois de conferir os dados; valide com um especialista se necessário.</li></ol></section>`;
    h += `<section><h2>7. O que um especialista deve validar</h2><ul><li>Contagem em anos de 365 dias e meses de 30 dias, e o cálculo da pontuação com meses e dias.</li><li>Carência de 180 contribuições (contada aqui por dias ÷ 30, aproximadamente).</li><li>Conversão de tempo especial e a prova da exposição (PPP/LTCAT); a idade mínima da regra permanente do especial (ADI 6309).</li><li>Fator previdenciário (depende da tábua do IBGE vigente) e o direito adquirido em 13/11/2019.</li><li>Tempo rural sem contribuição, que conta como tempo mas não como carência.</li><li>Teto e salário mínimo de anos futuros e o reajuste anual; as regras de pontos e idade sobem todo 1º de janeiro.</li></ul></section>`;
    h += `<section><h2>8. Fontes</h2><ul><li>Emenda Constitucional 103/2019 (arts. 3º, 15 a 21 e 26), planalto.gov.br.</li><li>Lei 9.876/1999 (fator previdenciário) e Lei 8.213/1991.</li><li>Decreto 3.048/1999, art. 70 (conversão de tempo especial).</li><li>Ministério da Previdência Social, guia de regras de transição de 2026 (gov.br).</li><li>Portaria Interministerial MPS/MF 13/2026 (teto) e salário mínimo de 2026 (R$ 1.621,00).</li></ul></section>`;
    return h;
  }

  // ---------- engine (animações e navegação, adaptadas do assistente do espólio) ----------
  function stepAtual() {
    const ids = listaSteps();
    if (S.step >= ids.length) S.step = ids.length - 1;
    if (S.step < 0) S.step = 0;
    const id = ids[S.step];
    return { id, nome: id, def: PASSOS[id](), total: ids.length };
  }
  // ---- animação: só a barra de progresso anima entre os passos; o texto nunca muda de opacidade nem de posição ----
  const reduz = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let pctAnterior = 0;
  const trocar = (delta) => { S.step += delta; render(true, delta); };

  function render(foco, dir) {
    const { nome, def, total } = stepAtual();
    const p = Math.round(((S.step + 1) / total) * 100);
    const animar = foco !== false && !reduz();
    const larguraInicial = animar ? pctAnterior : p;
    pctAnterior = p;
    const ultimo = !!def.ultimo;
    const primeiro = S.step === 0;
    root.innerHTML = `<div class="apo-top"><div class="apo-topbar"><span>Passo ${S.step + 1} de ${total}</span><button type="button" class="apo-close" data-act="fechar" aria-label="Fechar assistente">✕ Fechar</button></div><div class="apo-progwrap"><div class="apo-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="Passo ${S.step + 1} de ${total}"><i style="width:${larguraInicial}%"></i></div></div></div>
<main class="apo-stage"><div class="apo-inner"><h2 id="apo-h" tabindex="-1">${def.raw ? def.titulo : esc(def.titulo)}</h2><p class="apo-lead">${esc(def.lead)}</p>${def.corpo || ''}<p id="apo-erro" class="apo-erro" role="alert"></p></div></main>
<footer class="apo-foot"><div class="apo-footin">${primeiro ? '<span></span>' : '<button type="button" class="apo-btn apo-sec" data-act="voltar">Voltar</button>'}<span class="apo-extra">${def.extra || ''}</span>${ultimo ? '<span></span>' : `<button type="button" class="apo-btn" data-act="continuar">${esc(def.proximo || 'Continuar')}</button>`}</div></footer>`;
    const stage = root.querySelector('.apo-stage');
    if (foco !== false) { stage.scrollTop = 0; const h = $('#apo-h'); if (h) h.focus({ preventScroll: true }); }
    root.dataset.nome = nome;
    if (animar) {
      const barra = root.querySelector('.apo-prog i');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (barra) barra.style.width = p + '%'; }));
    }
  }
  function renderSemPular() {
    const st = root.querySelector('.apo-stage'); const y = st ? st.scrollTop : 0;
    render(false);
    const st2 = root.querySelector('.apo-stage'); if (st2) st2.scrollTop = y;
  }
  function erro(msg) { const el = $('#apo-erro'); if (el) el.textContent = msg || ''; }
  function continuar() {
    const { def } = stepAtual();
    if (def.validar) { const e = def.validar(); if (e) { erro(e); return; } }
    trocar(1);
  }
  function voltar() { if (S.step > 0) { lerDraftSeguro(); trocar(-1); } }
  function lerDraftSeguro() { try { lerDraft(); } catch (e) { /* ignora */ } }

  function baixarWord() {
    const css = 'body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111}h1{font-size:18pt}h2{font-size:14pt;color:#0d5c46;margin-top:16pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4pt;vertical-align:top;font-size:9.5pt;text-align:left}';
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Aposentadoria INSS</title><style>${css}</style></head><body>${relatorioHTML()}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'aposentadoria-inss-relatorio.doc';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function imprimir() {
    let alvo = document.getElementById('apo-print');
    if (!alvo) { alvo = document.createElement('div'); alvo.id = 'apo-print'; alvo.className = 'apo-report'; document.body.appendChild(alvo); }
    alvo.innerHTML = relatorioHTML();
    document.body.classList.add('apo-printing');
    const fim = () => { document.body.classList.remove('apo-printing'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }

  function abrir() { root.hidden = false; document.documentElement.classList.add('apo-lock'); render(); }
  function fechar() { root.hidden = true; document.documentElement.classList.remove('apo-lock'); const b = document.getElementById('apo-start'); if (b) b.focus(); }
  function reiniciar() {
    Object.assign(S, { step: 0, perfil: '', sexo: '', nascimento: '', periodos: [], continua: null, salario: '', media: '', fator: '' });
    S.draft = novoDraft(); pctAnterior = 0; render();
  }

  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'continuar') continuar();
    else if (a === 'voltar') voltar();
    else if (a === 'fechar') fechar();
    else if (a === 'imprimir') imprimir();
    else if (a === 'word') baixarWord();
    else if (a === 'reiniciar') reiniciar();
    else if (a === 'add-per') { lerDraft(); if (!draftPreenchido()) { erro('Preencha o início e o fim do período antes de adicionar outro.'); return; } const e = salvarDraft(); if (e) erro(e); else renderSemPular(); }
    else if (a === 'rm-per') { lerDraft(); S.periodos.splice(+b.dataset.i, 1); renderSemPular(); }
  });
  root.addEventListener('change', (ev) => {
    if (root.dataset.nome === 'periodos' && ev.target.id === 'p-and') { lerDraft(); renderSemPular(); }
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'radio' && ev.target.type !== 'checkbox') { ev.preventDefault(); continuar(); }
    if (ev.key === 'Escape') fechar();
  });

  const start = document.getElementById('apo-start');
  if (start) start.addEventListener('click', abrir);
  document.querySelectorAll('[data-apo-open]').forEach((el) => el.addEventListener('click', abrir));
  window.AposentadoriaWizard = { abrir, fechar, estado: S, modelo, relatorioHTML };
})();
