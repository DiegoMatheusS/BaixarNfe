/* Pensão alimentícia: assistente em tela cheia (um passo por vez). Lógica em pensao.js (window.PensaoAlimenticia).
 * Adaptado do assistente do espólio (espolio-ui.js). Nada é enviado nem salvo: o estado fica só na memória da página.
 * Única rede: índices do Banco Central (SGS), só quando você calcula parcelas atrasadas ou pede o reajuste por índice. */
(function () {
  'use strict';
  const P = window.PensaoAlimenticia;
  const CM = window.CorrecaoMonetaria;
  const root = document.getElementById('pen-wizard');
  if (!P || !CM || !root) return;

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
  const num2 = (n) => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2).replace('.', ',');
  const pctf = (n, d) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 2 : d }) + '%';
  const pad = (n) => String(n).padStart(2, '0');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parseMoney = (s) => {
    const t = String(s == null ? '' : s).replace(/[^\d,.-]/g, '');
    if (!t) return 0;
    const v = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const nomeYM = (ym) => { const o = P.parseYM(ym); return o ? `${MESES[o.m - 1]}/${o.y}` : ''; };
  const ANO = new Date().getFullYear();

  const DESPESAS = [
    ['moradia', 'Moradia (parte da criança: aluguel, condomínio, contas)'],
    ['alimentacao', 'Alimentação'],
    ['saude', 'Saúde (plano, consultas, remédios)'],
    ['educacao', 'Educação (escola, material, transporte escolar)'],
    ['vestuario', 'Vestuário e calçados'],
    ['lazer', 'Lazer, cultura e esportes'],
    ['transporte', 'Transporte'],
    ['outras', 'Outras despesas'],
  ];

  const S = {
    step: 0, papel: 'pagador', tipo: 'liquido', pct: '', valorFixo: '', valorPor: 'total', alimentandos: '1',
    salario: '', extras: '', dependentes: '', outros: '', trezeModo: 'nao', feriasIncide: false,
    quer_binomio: false, despesas: {}, rendaAlim: '', rendaOutro: '', pagoDireto: '',
    reaj: { modo: 'indice', valor: '', pct: '', smAnt: '1518', smNovo: '1621', msg: '' },
    atr: { quer: false, valor: '', ini: '', fim: '', dia: '10', mudou: false, mudaDesde: '', mudaValor: '', pago: '', base: hojeISO(), ajuiz: '', indice: 'ipca', taxaMan: '', juros: 'simples1', jurosMes: '1', multa: false, honor: false, res: null, estado: 'idle' },
    folha: { ganhos: '', debito: '' },
    ir: { rend: '', inss: '', pensao: '', saude: '', instr: '', dep: '' },
    erro: '',
  };

  // ---------- modelo ----------
  const nAlim = () => Math.max(1, Math.floor(parseMoney(S.alimentandos)) || 1);
  const ehPct = () => S.tipo === 'liquido' || S.tipo === 'bruto' || S.tipo === 'sm';
  const temRenda = () => S.tipo !== 'indefinido' && (S.papel !== 'recebedor' || S.tipo === 'liquido' || S.tipo === 'bruto');
  function entradaCalc() {
    return {
      salario: parseMoney(S.salario), extras: parseMoney(S.extras), dependentes: parseMoney(S.dependentes), outros: parseMoney(S.outros),
      tipo: S.tipo, pct: parseMoney(S.pct), valorFixo: parseMoney(S.valorFixo), valorPor: S.valorPor, alimentandos: nAlim(),
      trezeModo: S.trezeModo, feriasIncide: S.feriasIncide, salarioMinimo: P.SALARIO_MINIMO[2026],
    };
  }
  const calcDespesas = () => { const o = {}; DESPESAS.forEach(([k]) => { o[k] = parseMoney(S.despesas[k]); }); return o; };
  const entradaBinomio = () => ({ despesas: calcDespesas(), rendaAlimentante: parseMoney(S.rendaAlim), rendaOutro: parseMoney(S.rendaOutro), pagoDireto: parseMoney(S.pagoDireto) });
  const binomio = () => P.calcBinomio(entradaBinomio());
  function modelo() {
    const m = {};
    if (S.tipo !== 'indefinido') { m.anual = P.calcAnual(entradaCalc()); m.mensal = m.anual.mensal; }
    if (S.tipo === 'indefinido' || S.quer_binomio) { m.binomio = binomio(); }
    m.pensaoMensal = S.tipo === 'indefinido' ? (m.binomio && !m.binomio.erro ? m.binomio.pensao : 0) : m.mensal.pensaoTotal;
    m.liquidoAlim = S.tipo !== 'indefinido' && temRenda() && m.mensal.bruto > 0 ? round2(m.mensal.bruto - m.mensal.inss - m.mensal.ir.valor) : parseMoney(S.rendaAlim);
    return m;
  }
  const round2 = P.round2;

  // ---------- fontes de rede (SGS) ----------
  const cacheSerie = new Map();
  async function baixarSerie(chave, ini, fim) {
    const info = CM.INDICES[chave];
    const dd = (y, m, d) => `${pad(d)}/${pad(m)}/${y}`;
    const ultimo = new Date(Date.UTC(fim.y, fim.m, 0)).getUTCDate();
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${info.serie}/dados?formato=json&dataInicial=${dd(ini.y, ini.m, 1)}&dataFinal=${dd(fim.y, fim.m, ultimo)}`;
    if (cacheSerie.has(url)) return cacheSerie.get(url);
    let ultimoErro;
    for (let t = 0; t < 2; t += 1) {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000);
      try {
        const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctl.signal });
        let mapa;
        if (res.status === 404) mapa = new Map();
        else if (!res.ok) throw new Error('HTTP ' + res.status);
        else mapa = CM.parseSgs(await res.json());
        cacheSerie.set(url, mapa); return mapa;
      } catch (e) { ultimoErro = e; } finally { clearTimeout(timer); }
    }
    throw ultimoErro;
  }

  async function executarAtrasos() {
    const a = S.atr;
    const ger = P.gerarParcelas({ inicio: a.ini, fim: a.fim, dia: parseMoney(a.dia), valor: parseMoney(a.valor), mudanca: a.mudou && a.mudaDesde ? { desde: a.mudaDesde, valor: parseMoney(a.mudaValor) } : null });
    if (ger.erro) return { erro: ger.erro };
    const base = CM.parseISO(a.base);
    if (!base) return { erro: 'Informe a data do cálculo.' };
    const primeira = CM.parseISO(ger.parcelas[0].vencimento);
    const args = {
      parcelas: ger.parcelas, dataBase: a.base, jurosModo: a.juros, jurosMes: parseMoney(a.jurosMes),
      multaPct: a.multa ? 10 : 0, honorariosPct: a.honor ? 10 : 0, jaPago: parseMoney(a.pago), dataAjuizamento: a.ajuiz || null,
    };
    try {
      if (a.indice === 'manual') args.taxaManualMes = parseMoney(a.taxaMan);
      else args.indiceMapa = await baixarSerie(a.indice, primeira, base);
      if (a.juros === 'legal') { args.selicMapa = await baixarSerie('selic', primeira, base); args.ipcaMapa = await baixarSerie('ipca', primeira, base); }
    } catch (e) {
      return { erro: 'Não foi possível buscar os índices no Banco Central agora. Nada foi estimado. Volte e use o índice manual (taxa mensal digitada) ou tente de novo mais tarde.', rede: true };
    }
    return P.calcAtrasos(args);
  }

  // ---------- tabelas e blocos ----------
  const avisosHTML = (arr) => (arr && arr.length ? `<ul class="pen-warn">${arr.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '');
  const tag = '<span class="pen-tag">Conferir</span> ';
  function memoriaHTML(passos) {
    if (!passos || !passos.length) return '';
    return `<div class="pen-tablewrap"><table class="pen-res pen-small-table"><thead><tr><th>Item</th><th>Como foi calculado</th><th>Valor</th></tr></thead><tbody>${passos.map((p) => `<tr><td data-l="Item">${esc(p.rotulo)}</td><td data-l="Como foi calculado">${esc(p.formula)}</td><td data-l="Valor"><b>${brl(p.valor)}</b></td></tr>`).join('')}</tbody></table></div>`;
  }
  const radio = (name, valor, titulo, desc, marcado, live) => `<label class="pen-opt"><input type="radio" name="${name}" value="${esc(valor)}"${marcado ? ' checked' : ''}${live ? ' data-live' : ''}><span><b>${esc(titulo)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
  const check = (id, titulo, desc, marcado, live) => `<label class="pen-check"><input type="checkbox" id="${id}"${marcado ? ' checked' : ''}${live ? ' data-live' : ''}><span>${esc(titulo)}${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
  const campo = (id, rotulo, valor, extra, dica) => `<label class="pen-field"><span>${esc(rotulo)}</span><input id="${id}" ${extra || ''} value="${esc(valor)}">${dica ? `<small class="pen-hint">${esc(dica)}</small>` : ''}</label>`;
  const dinheiro = (id, rotulo, valor, dica, live) => campo(id, rotulo, valor, `inputmode="decimal" placeholder="0,00" autocomplete="off"${live ? ' data-live' : ''}`, dica);
  function campoMes(id, rotulo, ym) {
    const o = P.parseYM(ym) || { y: '', m: '' };
    const ms = `<option value="">Mês</option>${MESES.map((n, i) => `<option value="${i + 1}"${o.m === i + 1 ? ' selected' : ''}>${n}</option>`).join('')}`;
    let anos = '<option value="">Ano</option>';
    for (let y = ANO + 1; y >= 1995; y -= 1) anos += `<option value="${y}"${o.y === y ? ' selected' : ''}>${y}</option>`;
    return `<div class="pen-field"><span>${esc(rotulo)}</span><div class="pen-ym"><select id="${id}-m" aria-label="${esc(rotulo)}: mês">${ms}</select><select id="${id}-a" aria-label="${esc(rotulo)}: ano">${anos}</select></div></div>`;
  }
  const lerMes = (id) => { const m = $('#' + id + '-m'); const a = $('#' + id + '-a'); return m && a && m.value && a.value ? `${a.value}-${pad(m.value)}` : ''; };

  // ---------- lista de passos ----------
  function listaSteps() {
    const s = ['inicio', 'papel', 'tipo', 'alimentandos'];
    if (S.tipo === 'indefinido') s.push('binomio-despesas', 'binomio-renda', 'res-binomio');
    else {
      s.push('valor');
      if (temRenda()) s.push('renda');
      s.push('verbas', 'res-mensal', 'quer-binomio');
      if (S.quer_binomio) s.push('binomio-despesas', 'binomio-renda', 'res-binomio');
    }
    s.push('reajuste', 'quer-atrasos');
    if (S.atr.quer) s.push('atrasos-dados', 'atrasos-regras', 'res-atrasos');
    s.push('folha', 'irpf', 'relatorio');
    return s;
  }

  // ---------- passos ----------
  const PASSOS = {
    inicio() {
      return { titulo: 'Vamos calcular a pensão alimentícia, um passo por vez.', lead: 'Calcule a pensão a partir do que a decisão ou o acordo diz, estime a divisão entre os genitores, projete o reajuste, atualize parcelas atrasadas e veja o efeito no Imposto de Renda. No fim, você recebe um relatório com a memória de cálculo, para imprimir, salvar em PDF ou baixar em Word.',
        corpo: '<ul class="pen-checks"><li>Pensão como percentual da renda líquida, da renda bruta ou do salário mínimo, ou valor fixo</li><li>13º, férias, desconto de INSS e IRRF e o que entra e não entra na base</li><li>Divisão entre os genitores pelo binômio necessidade e possibilidade</li><li>Reajuste anual, parcelas atrasadas com correção e juros, desconto em folha</li><li>Dedução da pensão paga no Imposto de Renda</li></ul><p class="pen-note"><b>Importante:</b> não existe percentual fixo de pensão em lei. O valor é decidido caso a caso pelo juiz, ou combinado em acordo, ponderando a necessidade de quem recebe e a possibilidade de quem paga (Código Civil, art. 1.694, § 1º). Esta ferramenta calcula e simula, mas não decide, e não substitui advogado, Defensoria ou decisão judicial.</p><p class="pen-note">Nada do que você digita é enviado ou guardado: tudo fica só nesta janela. A única consulta externa são os índices do Banco Central, nas parcelas atrasadas e no reajuste por índice.</p>', proximo: 'Começar' };
    },
    papel() {
      return { titulo: 'Qual é a sua situação?', lead: 'Isso ajusta os textos e a parte do Imposto de Renda.',
        corpo: radio('papel', 'pagador', 'Eu pago, ou vou pagar, a pensão', 'Alimentante: quem tem a obrigação de pagar.', S.papel === 'pagador') + radio('papel', 'recebedor', 'Eu recebo a pensão pelo alimentando', 'Responsável pelo filho, ou o próprio alimentando.', S.papel === 'recebedor') + radio('papel', 'estudo', 'Estou só simulando', 'Advogado, contador, ou quem quer entender os números.', S.papel === 'estudo'),
        validar() { const r = root.querySelector('input[name=papel]:checked'); S.papel = r ? r.value : 'pagador'; return null; } };
    },
    tipo() {
      return { titulo: 'Como a pensão foi, ou será, fixada?', lead: 'Use o que está na decisão, na sentença, no acordo homologado ou na escritura. Se ainda não existe valor definido, escolha a última opção para estimar.',
        corpo: radio('tipo', 'liquido', 'Percentual da renda líquida', 'Ex.: “30% dos rendimentos líquidos”. A base é a renda depois de descontar INSS e Imposto de Renda.', S.tipo === 'liquido')
          + radio('tipo', 'bruto', 'Percentual da renda bruta', 'A base é a remuneração antes dos descontos.', S.tipo === 'bruto')
          + radio('tipo', 'sm', 'Percentual do salário mínimo', 'Ex.: “1 salário mínimo” (100%) ou “50% do salário mínimo”. Acompanha o reajuste do mínimo.', S.tipo === 'sm')
          + radio('tipo', 'fixo', 'Valor fixo em reais', 'Ex.: “R$ 1.200,00 por mês”.', S.tipo === 'fixo')
          + radio('tipo', 'indefinido', 'Ainda não está definida: quero estimar', 'Estima pelo binômio necessidade e possibilidade, dividindo as despesas da criança pela renda de cada genitor.', S.tipo === 'indefinido'),
        validar() { const r = root.querySelector('input[name=tipo]:checked'); S.tipo = r ? r.value : 'liquido'; return null; } };
    },
    alimentandos() {
      const mostrar = S.tipo !== 'indefinido';
      return { titulo: 'Quantos filhos ou alimentandos recebem a pensão?', lead: 'Conte todos os que constam na mesma decisão.',
        corpo: campo('f-n', 'Número de alimentandos', S.alimentandos, 'inputmode="numeric" autocomplete="off"') + (mostrar ? `<div id="pen-por" ${nAlim() > 1 ? '' : 'hidden'}><p class="pen-sub">Quando há mais de um, a decisão pode dizer o percentual (ou valor) para todos juntos ou para cada um.</p>${radio('por', 'total', 'Vale para todos juntos', 'Ex.: “30% para os dois filhos”.', S.valorPor === 'total')}${radio('por', 'cada', 'Vale para cada alimentando', 'Ex.: “15% para cada filho”: o total é o valor vezes o número de filhos.', S.valorPor === 'cada')}</div>` : ''),
        aoMudar() { S.alimentandos = $('#f-n').value; const b = $('#pen-por'); if (b) b.hidden = nAlim() <= 1; },
        validar() { const n = Math.floor(parseMoney($('#f-n').value)); S.alimentandos = String(n); if (!(n >= 1 && n <= 20)) return 'Informe de 1 a 20 alimentandos.'; const r = root.querySelector('input[name=por]:checked'); S.valorPor = n > 1 && r ? r.value : (n > 1 ? S.valorPor : 'total'); return null; } };
    },
    valor() {
      const pct = ehPct();
      const nomes = { liquido: 'da renda líquida', bruto: 'da renda bruta', sm: 'do salário mínimo' };
      return { titulo: pct ? `Qual é o percentual ${nomes[S.tipo]}?` : 'Qual é o valor mensal fixado?', lead: pct ? 'Digite o número que consta na decisão ou no acordo. A ferramenta não sugere percentual: a lei não fixa nenhum.' : 'Digite o valor em reais que consta na decisão ou no acordo.',
        corpo: pct ? campo('f-pct', 'Percentual (%)', S.pct, 'inputmode="decimal" placeholder="Ex.: 30" autocomplete="off"', S.tipo === 'sm' ? 'Para “1 salário mínimo”, digite 100. Salário mínimo de 2026: R$ 1.621,00 (Decreto 12.797/2025).' : '') : dinheiro('f-fixo', 'Valor mensal (R$)', S.valorFixo, nAlim() > 1 && S.valorPor === 'cada' ? 'Valor para cada alimentando.' : ''),
        validar() {
          if (pct) { S.pct = $('#f-pct').value; const v = parseMoney(S.pct); if (!(v > 0)) return 'Informe o percentual da decisão.'; if (S.tipo !== 'sm' && v > 100) return 'O percentual da renda não pode passar de 100%.'; if (S.tipo === 'sm' && v > 1000) return 'Percentual muito alto para o salário mínimo: confira.'; }
          else { S.valorFixo = $('#f-fixo').value; if (!(parseMoney(S.valorFixo) > 0)) return 'Informe o valor da pensão.'; }
          return null;
        } };
    },
    renda() {
      const quemRecebe = S.papel === 'recebedor';
      return { titulo: quemRecebe ? 'Qual é a remuneração de quem paga a pensão?' : 'Qual é a sua remuneração mensal?', lead: 'Use a remuneração bruta, a do contracheque. A ferramenta calcula INSS e Imposto de Renda pelas tabelas de 2026.',
        corpo: dinheiro('f-sal', 'Salário bruto mensal (R$)', S.salario) + dinheiro('f-ext', 'Horas extras, comissões e adicionais habituais, média mensal (R$)', S.extras, 'Deixe em branco se não houver. Só os valores que a decisão inclui na base.') + campo('f-dep', 'Dependentes para o Imposto de Renda (sem contar os alimentandos)', S.dependentes, 'inputmode="numeric" placeholder="0"', 'Quem paga pensão por decisão judicial não pode usar o filho alimentando como dependente (Receita, P&R 346).') + (S.tipo === 'liquido' ? dinheiro('f-out', 'Outros descontos que a decisão manda abater da base (R$, opcional)', S.outros, 'Só preencha se a decisão disser. Por padrão, só INSS e Imposto de Renda saem da base.') : ''),
        validar() { S.salario = $('#f-sal').value; S.extras = $('#f-ext').value; S.dependentes = $('#f-dep').value; if ($('#f-out')) S.outros = $('#f-out').value; if (!(parseMoney(S.salario) > 0)) return 'Informe o salário bruto.'; return null; } };
    },
    verbas() {
      const pctRend = S.tipo === 'liquido' || S.tipo === 'bruto';
      const lista = `<div class="pen-inc"><div><h4>Costuma entrar na base</h4><ul><li>Salário e horas extras habituais</li><li>Comissões e adicionais habituais</li><li>13º salário e terço de férias, quando a pensão é percentual sobre rendimentos</li></ul></div><div class="is-no"><h4>Em regra fica de fora</h4><ul><li>FGTS e multa do FGTS</li><li>Verbas rescisórias de natureza indenizatória</li><li>Diárias e ajuda de custo</li><li>Valor fixo: não acompanha 13º e férias, salvo se a decisão disser</li></ul></div></div><p class="pen-note">${tag}Esse é o entendimento mais comum nos tribunais, inclusive no STJ, mas depende do que está escrito na decisão. Se ela mencionar 13º, férias ou “rendimentos” de forma específica, valem as palavras dela.</p>`;
      let corpo = lista;
      if (pctRend) corpo += '<h3>A pensão incide sobre o 13º?</h3>' + radio('treze', 'percentual', 'Sim, o mesmo percentual incide sobre o 13º', '', S.trezeModo === 'percentual') + radio('treze', 'nao', 'Não, só o salário do mês', '', S.trezeModo !== 'percentual') + '<h3>E sobre as férias?</h3>' + check('f-fer', 'Sim, o percentual incide sobre as férias com o terço', 'Inclui a pensão calculada sobre o valor das férias.', S.feriasIncide);
      else corpo += '<h3>A decisão manda pagar uma 13ª parcela?</h3>' + radio('treze', 'parcela', 'Sim, uma parcela extra em dezembro', 'Uma pensão a mais por ano, igual à mensal.', S.trezeModo === 'parcela') + radio('treze', 'nao', 'Não', '', S.trezeModo !== 'parcela');
      return { titulo: 'O que entra na base da pensão?', lead: 'Marque o que a sua decisão prevê. Se não souber, deixe como está e confira com o advogado.', raw: true, corpo,
        validar() { const r = root.querySelector('input[name=treze]:checked'); S.trezeModo = r ? r.value : 'nao'; const f = $('#f-fer'); S.feriasIncide = !!(f && f.checked); return null; } };
    },
    'res-mensal'() {
      const m = modelo(); const a = m.anual; const mm = a.mensal;
      const sem = S.papel === 'recebedor' && !temRenda();
      const hero = `<div class="pen-hero"><span>Pensão mensal${mm.n > 1 ? ' (total)' : ''}</span><strong>${brl(mm.pensaoTotal)}</strong><small>${mm.n > 1 ? `${brl(mm.porAlimentando)} por alimentando (divisão igual). ` : ''}${P.TIPOS[mm.tipo].charAt(0).toUpperCase() + P.TIPOS[mm.tipo].slice(1)}${ehPct() ? ': ' + pctf(parseMoney(S.pct)) : ''}.</small></div>`;
      const anual = `<h3>Em um ano</h3><dl class="pen-dl"><div><dt>12 pensões mensais</dt><dd>${brl(a.mensais)}</dd></div>${a.treze.modo !== 'nao' ? `<div><dt>Pensão sobre o 13º${a.treze.modo === 'parcela' ? ' (13ª parcela)' : ''}</dt><dd>${brl(a.treze.pensao)}</dd></div>` : ''}${a.ferias.incide ? `<div><dt>Pensão sobre as férias com 1/3</dt><dd>${brl(a.ferias.pensao)}</dd></div>` : ''}<div><dt><b>Total no ano</b></dt><dd>${brl(a.total)}</dd></div><div><dt>Média por mês</dt><dd>${brl(a.media)}</dd></div></dl>`;
      const folha = sem ? '' : `<dl class="pen-dl"><div><dt>Renda líquida antes da pensão</dt><dd>${brl(m.liquidoAlim)}</dd></div><div><dt>Fica com quem paga, depois da pensão</dt><dd>${brl(mm.liquidoApos)}</dd></div><div><dt>Pensão como parte da renda líquida</dt><dd>${pctf(mm.comprometimento * 100, 1)}</dd></div></dl>`;
      const base13 = a.treze.modo !== 'nao' && a.treze.ir ? `<p class="pen-note">13º: bruto ${brl(a.treze.bruto13)}, INSS ${brl(a.treze.inss)}, IRRF ${brl(a.treze.ir.valor)}, pensão ${brl(a.treze.pensao)}, líquido ${brl(a.treze.liquido)}. O 13º tem tributação exclusiva na fonte, e a pensão descontada dele já reduz o imposto dele (Receita, P&R 362). ${tag}${esc(a.treze.avisos[0])}</p>` : '';
      return { titulo: `A pensão fica em ${brl(mm.pensaoTotal)} por mês.`, lead: 'Este é o resultado da conta, com a memória de cálculo abaixo. Se o valor não bater com o contracheque, confira os itens.', raw: false,
        corpo: `${hero}${folha}${avisosHTML(mm.avisos)}<h3>Memória de cálculo</h3>${memoriaHTML(mm.passos)}${anual}${base13}${S.tipo === 'liquido' ? '<p class="pen-note">A pensão é dedução legal do Imposto de Renda de quem paga, e o imposto, por sua vez, reduz a base da pensão. A ferramenta resolve essa dependência mútua por aproximações sucessivas, no espírito da fórmula citada pela Receita (P&R 361).</p>' : ''}`, proximo: 'Continuar' };
    },
    'quer-binomio'() {
      return { titulo: 'Quer comparar com a divisão entre os genitores?', lead: 'O binômio necessidade e possibilidade parte das despesas da criança e divide a conta entre os dois genitores, na proporção da renda de cada um (Código Civil, art. 1.703). É um modelo para conversar, não uma regra de lei.',
        corpo: radio('qb', 'sim', 'Sim, quero comparar', 'Informo as despesas da criança e a renda dos dois genitores.', S.quer_binomio) + radio('qb', 'nao', 'Não, pular', '', !S.quer_binomio),
        validar() { const r = root.querySelector('input[name=qb]:checked'); S.quer_binomio = !!(r && r.value === 'sim'); return null; } };
    },
    'binomio-despesas'() {
      const campos = DESPESAS.map(([k, rot]) => dinheiro('d-' + k, rot, S.despesas[k] || '')).join('');
      return { titulo: 'Quanto custa, por mês, manter a criança?', lead: 'Some as despesas de todos os alimentandos. Para moradia e contas da casa, conte só a parte que cabe à criança. Valores aproximados servem, mas o juiz pede comprovação.',
        corpo: `<div class="pen-grid">${campos}</div><p class="pen-note">Se preferir, informe só o total em “Outras despesas”. Despesas extraordinárias (cirurgia, viagem escolar) costumam ser tratadas à parte.</p>`,
        validar() { DESPESAS.forEach(([k]) => { S.despesas[k] = $('#d-' + k).value; }); const t = Object.values(calcDespesas()).reduce((a, b) => a + b, 0); return t > 0 ? null : 'Informe pelo menos uma despesa.'; } };
    },
    'binomio-renda'() {
      const pre = S.rendaAlim || (S.tipo !== 'indefinido' && temRenda() ? num2(modelo().liquidoAlim) : '');
      return { titulo: 'Qual é a renda líquida de cada genitor?', lead: 'Use o que cada um recebe por mês, já depois de INSS e Imposto de Renda.',
        corpo: dinheiro('r-a', 'Renda líquida de quem paga a pensão (R$)', pre) + dinheiro('r-b', 'Renda líquida do outro genitor, que cuida da criança (R$)', S.rendaOutro) + dinheiro('r-p', 'O que quem paga já paga diretamente, por mês (R$, opcional)', S.pagoDireto, 'Plano de saúde, mensalidade escolar e outras contas pagas direto reduzem a pensão em dinheiro.'),
        validar() { S.rendaAlim = $('#r-a').value; S.rendaOutro = $('#r-b').value; S.pagoDireto = $('#r-p').value; const r = binomio(); return r.erro || null; } };
    },
    'res-binomio'() {
      const b = binomio();
      const barra = (nome, v, p, extra) => `<div class="pen-bar ${extra || ''}"><b><span>${esc(nome)}</span><span>${brl(v)} (${pctf(p * 100, 1)})</span></b><i><u style="width:${(p * 100).toFixed(1)}%"></u></i></div>`;
      const comp = S.tipo !== 'indefinido' && modelo().mensal ? `<p class="pen-note">Comparação: pelo critério da decisão, a pensão é de ${brl(modelo().mensal.pensaoTotal)}; por este modelo, ${brl(b.pensao)}. ${b.pensao > modelo().mensal.pensaoTotal ? 'O modelo indica um valor maior que o da decisão: isso pode embasar um pedido de revisão (Lei 5.478/1968, art. 15).' : b.pensao < modelo().mensal.pensaoTotal ? 'O modelo indica um valor menor que o da decisão: isso pode embasar um pedido de revisão (Lei 5.478/1968, art. 15).' : 'Os valores coincidem.'}</p>` : '';
      const exemplo = '<h3>Como ler este resultado</h3><p class="pen-note">Exemplo: despesas de R$ 3.000, renda de R$ 6.000 de um genitor e R$ 4.000 do outro. O primeiro responde por 60% (R$ 1.800) e o segundo por 40% (R$ 1.200). O genitor que mora com a criança já cumpre a parte dele em casa, cuidando e pagando contas do dia a dia. O juiz também pesa o tempo de convivência, o padrão de vida e as circunstâncias de cada caso.</p>';
      return { titulo: `Pelo binômio, a pensão estimada é ${brl(b.pensao)} por mês.`, lead: 'Estimativa a partir das despesas informadas e da renda de cada genitor. Quem decide é o juiz, ou o acordo entre os pais.',
        corpo: `<div class="pen-hero"><span>Pensão em dinheiro, pelo modelo</span><strong>${brl(b.pensao)}</strong><small>${b.comprometimento ? 'Equivale a ' + pctf(b.comprometimento * 100, 1) + ' da renda líquida de quem paga.' : ''}</small></div><div class="pen-bars">${barra('Quem paga a pensão', b.cotaAlimentante, b.propAlimentante)}${barra('Outro genitor', b.cotaOutro, b.propOutro, 'is-b')}</div><dl class="pen-dl"><div><dt>Despesas mensais da criança</dt><dd>${brl(b.total)}</dd></div><div><dt>Cota de quem paga (${pctf(b.propAlimentante * 100, 1)})</dt><dd>${brl(b.cotaAlimentante)}</dd></div><div><dt>Já pago diretamente</dt><dd>${brl(b.pagoDireto)}</dd></div><div><dt><b>Pensão em dinheiro</b></dt><dd>${brl(b.pensao)}</dd></div></dl>${avisosHTML(b.avisos)}${comp}${exemplo}`, proximo: 'Continuar' };
    },
    reajuste() {
      const r = S.reaj; const m = modelo();
      const valor0 = r.valor !== '' ? r.valor : num2(m.pensaoMensal);
      const res = P.calcReajuste({ valor: parseMoney(valor0), modo: r.modo, smAnterior: parseMoney(r.smAnt), smNovo: parseMoney(r.smNovo), pct: parseMoney(r.pct) });
      const modoSM = r.modo === 'sm';
      const campos = modoSM ? `<div class="pen-grid">${dinheiro('rj-sa', 'Salário mínimo anterior (R$)', r.smAnt, '2025: R$ 1.518,00', true)}${dinheiro('rj-sn', 'Salário mínimo novo (R$)', r.smNovo, '2026: R$ 1.621,00 (Decreto 12.797/2025)', true)}</div>` : `${campo('rj-p', 'Reajuste (%)', r.pct, 'inputmode="decimal" placeholder="Ex.: 4,5" data-live', 'Use o acumulado dos últimos 12 meses do índice que a decisão manda.')}<button type="button" class="pen-btn pen-sec" data-act="buscar12">Buscar IPCA dos últimos 12 meses</button><button type="button" class="pen-btn pen-sec" data-act="buscar12inpc">Buscar INPC</button>${r.msg ? `<p class="pen-note">${esc(r.msg)}</p>` : ''}`;
      const saida = res.erro ? `<p class="pen-erro">${esc(res.erro)}</p>` : `<div class="pen-hero"><span>Pensão reajustada</span><strong>${brl(res.novo)}</strong><small>Reajuste de ${pctf(res.taxa, 3)}: ${res.diferenca >= 0 ? '+' : '−'}${brl(Math.abs(res.diferenca))} por mês.</small></div>`;
      return { titulo: 'Como fica a pensão com o reajuste anual?', lead: 'A decisão costuma dizer se o valor acompanha o salário mínimo ou algum índice. Se for percentual do salário mínimo, ou da renda, o reajuste vem sozinho.',
        corpo: `${S.tipo === 'sm' ? '<p class="pen-note is-ok">Como a sua pensão é percentual do salário mínimo, ela já sobe junto com o mínimo. A simulação abaixo, no modo “Salário mínimo”, mostra quanto.</p>' : ''}${radio('rmodo', 'indice', 'Por índice (IPCA, INPC, IGP-M)', 'Você digita o reajuste, ou busca o acumulado de 12 meses.', r.modo === 'indice', true)}${radio('rmodo', 'sm', 'Pela variação do salário mínimo', 'Mínimo novo dividido pelo anterior.', r.modo === 'sm', true)}${radio('rmodo', 'manual', 'Outro percentual combinado', 'O que consta no acordo ou na decisão.', r.modo === 'manual', true)}${dinheiro('rj-v', 'Valor atual da pensão (R$)', valor0, '', true)}${campos}<div id="pen-rj-res">${saida}</div><p class="pen-note">${tag}Sem cláusula de reajuste, a pensão em valor fixo não sobe sozinha: costuma-se pedir o reajuste na decisão ou em ação revisional (Lei 5.478/1968, art. 15 e Código Civil, art. 1.710 sobre a atualização das prestações).</p>`,
        aoMudar() { lerReajuste(); renderSemPular(); }, validar() { lerReajuste(); return null; }, proximo: 'Continuar' };
    },
    'quer-atrasos'() {
      return { titulo: 'Há parcelas de pensão em atraso?', lead: 'Se houver, calculo a correção monetária e os juros de cada parcela, e separo o que pode ser cobrado pelo rito da prisão do que só pode ser cobrado por penhora.',
        corpo: radio('qa', 'sim', 'Sim, quero calcular as atrasadas', 'Consulta os índices do Banco Central.', S.atr.quer) + radio('qa', 'nao', 'Não, pular', '', !S.atr.quer),
        validar() { const r = root.querySelector('input[name=qa]:checked'); S.atr.quer = !!(r && r.value === 'sim'); return null; } };
    },
    'atrasos-dados'() {
      const a = S.atr; const m = modelo();
      const v = a.valor !== '' ? a.valor : (m.pensaoMensal ? num2(m.pensaoMensal) : '');
      return { titulo: 'Quais parcelas estão em atraso?', lead: 'Informe o valor devido por mês e o período. A ferramenta gera uma parcela por mês, cada uma com o seu vencimento.',
        corpo: `<div class="pen-grid">${dinheiro('a-v', 'Valor devido por mês (R$)', v)}${campo('a-d', 'Dia do vencimento', a.dia, 'inputmode="numeric"', 'Dia combinado no acordo ou na decisão.')}</div><div class="pen-grid">${campoMes('a-ini', 'Primeiro mês em atraso', a.ini)}${campoMes('a-fim', 'Último mês em atraso', a.fim)}</div>${check('a-mud', 'O valor da pensão mudou durante o atraso', '', a.mudou, true)}<div id="a-mud-box" ${a.mudou ? '' : 'hidden'}><div class="pen-grid">${campoMes('a-md', 'Novo valor a partir de', a.mudaDesde)}${dinheiro('a-mv', 'Novo valor mensal (R$)', a.mudaValor)}</div></div><div class="pen-grid">${dinheiro('a-pg', 'Já pago nesse período (R$, opcional)', a.pago, 'Soma dos pagamentos parciais.')}${campo('a-base', 'Data do cálculo', a.base, 'type="date"')}</div>${campo('a-aj', 'Data do pedido de execução (opcional)', a.ajuiz, 'type="date"', 'Serve para separar as 3 últimas parcelas, que autorizam a prisão (CPC, art. 528, § 7º).')}<p class="pen-note">O 13º atrasado e eventuais parcelas extraordinárias não entram aqui: some à parte.</p>`,
        aoMudar() { const c = $('#a-mud'); const b = $('#a-mud-box'); if (c && b) b.hidden = !c.checked; },
        validar() {
          const a2 = S.atr; a2.valor = $('#a-v').value; a2.dia = $('#a-d').value; a2.ini = lerMes('a-ini'); a2.fim = lerMes('a-fim'); a2.mudou = $('#a-mud').checked; a2.mudaDesde = lerMes('a-md'); a2.mudaValor = $('#a-mv').value; a2.pago = $('#a-pg').value; a2.base = $('#a-base').value; a2.ajuiz = $('#a-aj').value;
          if (!(parseMoney(a2.valor) > 0)) return 'Informe o valor devido por mês.';
          if (!a2.ini || !a2.fim) return 'Escolha o primeiro e o último mês em atraso.';
          if (!CM.parseISO(a2.base)) return 'Informe a data do cálculo.';
          if (a2.mudou && (!a2.mudaDesde || !(parseMoney(a2.mudaValor) > 0))) return 'Informe a partir de quando e o novo valor.';
          const g = P.gerarParcelas({ inicio: a2.ini, fim: a2.fim, dia: parseMoney(a2.dia), valor: parseMoney(a2.valor) });
          return g.erro || null;
        } };
    },
    'atrasos-regras'() {
      const a = S.atr;
      return { titulo: 'Qual correção e quais juros a decisão manda aplicar?', lead: 'Use o que está na decisão, no acordo ou na planilha do juízo. Se nada foi dito, os padrões abaixo são os mais usados, mas confirme com o advogado.',
        corpo: `<h3>Correção monetária</h3>${radio('ind', 'ipca', 'IPCA', 'Índice padrão do Código Civil (art. 389, parágrafo único, pela Lei 14.905/2024).', a.indice === 'ipca', true)}${radio('ind', 'inpc', 'INPC', 'Muito usado em decisões de família.', a.indice === 'inpc', true)}${radio('ind', 'igpm', 'IGP-M', '', a.indice === 'igpm', true)}${radio('ind', 'manual', 'Taxa mensal digitada', 'Se a decisão fixa um índice que não está na lista.', a.indice === 'manual', true)}<div id="a-man" ${a.indice === 'manual' ? '' : 'hidden'}>${campo('a-tm', 'Correção por mês (%)', a.taxaMan, 'inputmode="decimal" placeholder="Ex.: 0,4"')}</div><h3>Juros de mora</h3>${radio('jur', 'simples1', 'Juros de 1% ao mês, simples', 'Critério tradicional na Justiça. Desde a vigência da Lei 14.905/2024 a regra geral é outra: veja a taxa legal.', a.juros === 'simples1', true)}${radio('jur', 'legal', 'Taxa legal (Selic menos IPCA)', 'Código Civil, art. 406, com piso de zero. Calculada mês a mês com dados do Banco Central.', a.juros === 'legal', true)}${radio('jur', 'custom', 'Outra taxa ao mês', 'Juros simples.', a.juros === 'custom', true)}${radio('jur', 'nenhum', 'Sem juros', '', a.juros === 'nenhum', true)}<div id="a-jm" ${a.juros === 'custom' ? '' : 'hidden'}>${campo('a-jmv', 'Juros por mês (%)', a.jurosMes, 'inputmode="decimal"')}</div><h3>Acréscimos do cumprimento de sentença</h3>${check('a-mu', 'Multa de 10%', 'CPC, art. 523, § 1º: aplica-se ao rito da penhora, não ao da prisão. Confira com o advogado.', a.multa)}${check('a-ho', 'Honorários de 10%', 'Também do art. 523, § 1º do CPC.', a.honor)}<p class="pen-note">${tag}Os pontos acima mudam o resultado. Se a decisão ou a planilha do juízo trouxer índice, termo inicial dos juros ou critério diferente, prevalece o dela.</p>`,
        aoMudar() { const m = root.querySelector('input[name=ind]:checked'); const j = root.querySelector('input[name=jur]:checked'); if (m) $('#a-man').hidden = m.value !== 'manual'; if (j) $('#a-jm').hidden = j.value !== 'custom'; },
        validar() {
          const a2 = S.atr; const i = root.querySelector('input[name=ind]:checked'); const j = root.querySelector('input[name=jur]:checked');
          a2.indice = i ? i.value : 'ipca'; a2.juros = j ? j.value : 'simples1'; a2.taxaMan = $('#a-tm').value; a2.jurosMes = $('#a-jmv').value; a2.multa = $('#a-mu').checked; a2.honor = $('#a-ho').checked;
          if (a2.indice === 'manual' && !(parseMoney(a2.taxaMan) >= 0 && String(a2.taxaMan).trim() !== '')) return 'Informe a correção mensal.';
          if (a2.juros === 'legal' && a2.indice === 'manual') return 'A taxa legal precisa de índices do Banco Central: escolha outro índice de correção, ou outro critério de juros.';
          return null;
        }, proximo: 'Calcular' };
    },
    'res-atrasos'() {
      const a = S.atr;
      return { titulo: 'Valor atualizado das parcelas em atraso.', lead: 'Cada parcela é corrigida e recebe juros desde o seu vencimento até a data do cálculo.', corpo: '<div id="pen-atr-box" aria-live="polite"></div>', aoEntrar: calcularEMostrarAtrasos, proximo: 'Continuar' };
    },
    folha() {
      const m = modelo(); const f = S.folha;
      const liqSug = m.liquidoAlim ? num2(m.liquidoAlim) : '';
      const deb = f.debito !== '' ? f.debito : (S.atr.res && !S.atr.res.erro ? num2(S.atr.res.total) : '');
      const g = f.ganhos !== '' ? f.ganhos : liqSug;
      const r = P.calcFolha({ ganhosLiquidos: parseMoney(g), pensaoMensal: m.pensaoMensal, debito: parseMoney(deb) });
      const saida = r.ganhosLiquidos > 0 ? `<dl class="pen-dl"><div><dt>Limite de desconto (50% dos ganhos líquidos)</dt><dd>${brl(r.teto)}</dd></div><div><dt>Pensão mensal que já será descontada</dt><dd>${brl(r.pensaoMensal)}</dd></div><div><dt><b>Margem para descontar parcelas atrasadas</b></dt><dd>${brl(r.margem)}</dd></div>${r.debito > 0 ? `<div><dt>Débito informado</dt><dd>${brl(r.debito)}</dd></div><div><dt>Tempo para quitar só com essa margem</dt><dd>${r.meses ? r.meses + (r.meses === 1 ? ' mês' : ' meses') : 'Sem margem no limite'}</dd></div>` : ''}</dl>${r.excedeu ? '<p class="pen-warn-box">A pensão sozinha já passa de 50% dos ganhos líquidos informados: confira os valores.</p>' : ''}` : '<p class="pen-note">Informe os ganhos líquidos para ver a margem.</p>';
      return { titulo: 'Quanto pode ser descontado em folha?', lead: 'O desconto em folha de pagamento é uma forma de cobrar a pensão, a pedido de quem recebe, quando o devedor é empregado, servidor ou militar (CPC, art. 529). O débito atrasado pode ser descontado em parcelas, somado à pensão do mês, até 50% dos ganhos líquidos (art. 529, § 3º).',
        corpo: `${dinheiro('fo-g', 'Ganhos líquidos mensais de quem paga (R$)', g, 'Depois de INSS e Imposto de Renda.', true)}${dinheiro('fo-d', 'Débito a descontar (R$, opcional)', deb, S.atr.res && !S.atr.res.erro ? 'Preenchido com o total das parcelas atrasadas calculado.' : '', true)}<div id="pen-fo-res">${saida}</div><p class="pen-note">${tag}O limite de 50% vem do § 3º do art. 529 do CPC e é aplicado pela jurisprudência (por exemplo, TJDFT). O juiz pode ajustar ao caso. O desconto também pode ser pedido para pensão regular, mesmo sem atraso, e a recusa do empregador em cumprir a ordem é crime (Lei 5.478/1968, art. 22, parágrafo único).</p>`,
        aoMudar() { S.folha.ganhos = $('#fo-g').value; S.folha.debito = $('#fo-d').value; renderSemPular(); }, validar() { S.folha.ganhos = $('#fo-g').value; S.folha.debito = $('#fo-d').value; return null; }, proximo: 'Continuar' };
    },
    irpf() {
      const ir = S.ir; const m = modelo();
      if (S.papel === 'recebedor') {
        return { titulo: 'E o Imposto de Renda de quem recebe a pensão?', lead: 'Boa notícia: pensão alimentícia recebida não é tributada.',
          corpo: '<div class="pen-hero"><span>Pensão alimentícia recebida</span><strong>Não paga Imposto de Renda</strong><small>Nem carnê-leão, nem declaração anual.</small></div><p>Por decisão do Supremo Tribunal Federal na ADI 5.422, transitada em julgado em 5/11/2022, o valor recebido como pensão alimentícia não está sujeito ao recolhimento mensal (carnê-leão) nem à tributação na Declaração de Ajuste Anual (Receita, Perguntas e Respostas IRPF 2026, pergunta 223).</p><p>Na declaração, quem tem a guarda pode incluir o filho como dependente, e a pensão recebida deve ser informada como rendimento isento, tipo “26 – outros”, quando for o caso (P&R 223 e 346). O pai ou a mãe que paga pensão pelo filho não pode também incluí-lo como dependente, salvo no ano da separação judicial (P&R 346).</p><p class="pen-note">Pensão paga em bens e direitos também não é tributada para quem recebe, e quem entrega o bem apura ganho de capital, se houver (P&R 224).</p>', proximo: 'Ver o relatório' };
      }
      const a = m.anual;
      const rendSug = a ? num2(a.mensal.bruto * 12 + a.treze.bruto13) : '';
      const inssSug = a ? num2(a.mensal.inss * 12 + a.treze.inss) : '';
      const penSug = a ? num2(a.mensais + a.ferias.pensao) : num2(m.pensaoMensal * 12);
      const v = (k, sug) => (ir[k] !== '' ? ir[k] : sug);
      const r = P.calcIrpfPensao({ rendimentos: parseMoney(v('rend', rendSug)), inss: parseMoney(v('inss', inssSug)), pensaoPaga: parseMoney(v('pensao', penSug)), saude: parseMoney(ir.saude), instrucao: parseMoney(ir.instr), dependentes: Math.floor(parseMoney(ir.dep !== '' ? ir.dep : S.dependentes)) });
      const saida = `<dl class="pen-dl"><div><dt>Imposto anual estimado sem a dedução da pensão</dt><dd>${brl(r.sem.devido)}</dd></div><div><dt>Imposto anual estimado com a dedução</dt><dd>${brl(r.com.devido)}</dd></div><div><dt><b>Economia estimada</b></dt><dd>${brl(r.economia)}</dd></div></dl>${r.economia === 0 && r.sem.devido === 0 ? '<p class="pen-note">Com esses rendimentos o imposto estimado já é zero (pela redução da Lei 15.270/2025), então a dedução não muda o resultado.</p>' : ''}`;
      return { titulo: 'Quanto a pensão paga reduz o seu Imposto de Renda?', lead: 'A pensão paga por decisão judicial, acordo homologado ou escritura pública é dedutível na base de cálculo, mensal e anual, sem limite de valor (Lei 9.250/1995, art. 4º, II e art. 8º, II, “f”; Receita, P&R 358).',
        corpo: `<div class="pen-grid">${dinheiro('i-r', 'Rendimentos tributáveis do ano (R$)', v('rend', rendSug), '12 salários + 13º, já preenchido.', true)}${dinheiro('i-i', 'INSS pago no ano (R$)', v('inss', inssSug), '', true)}</div><div class="pen-grid">${dinheiro('i-p', 'Pensão paga no ano e dedutível (R$)', v('pensao', penSug), 'Sem a parte descontada do 13º: ela já foi deduzida na fonte (P&R 362).', true)}${campo('i-d', 'Dependentes (sem os alimentandos)', ir.dep !== '' ? ir.dep : S.dependentes, 'inputmode="numeric" data-live')}</div><div class="pen-grid">${dinheiro('i-s', 'Despesas médicas do ano, se pagas em nome do alimentando (R$)', ir.saude, 'Entram na ficha própria, e não como pensão (P&R 358).', true)}${dinheiro('i-e', 'Instrução paga em nome do alimentando (R$)', ir.instr, 'Limite anual de R$ 3.561,50 (P&R 358).', true)}</div><div id="pen-ir-res">${saida}</div><ul class="pen-warn"><li>É estimativa: usa a tabela anual de 2026 e a redução da Lei 15.270/2025 de forma proporcional, e não considera o desconto simplificado, outras deduções nem outros rendimentos. O programa da Receita é a referência.</li><li>Na ficha “Pagamentos Efetuados”, informe nome e CPF de todos os beneficiários e o valor total pago no ano (P&R 358).</li><li>Pensão paga por mera liberalidade, sem decisão, acordo homologado ou escritura, não é dedutível (P&R 363). Pensão por sentença arbitral também não (P&R 358).</li><li>Despesas que a decisão manda pagar além da pensão (aluguel, condomínio, transporte) não são dedutíveis; saúde e instrução entram nos campos próprios (P&R 360).</li></ul>`,
        aoMudar() { lerIR(); renderSemPular(); }, validar() { lerIR(); return null; }, proximo: 'Ver o relatório' };
    },
    relatorio() {
      return { titulo: 'Pronto! Seu relatório está aqui.', lead: 'Imprima, salve em PDF ou baixe em Word para levar ao advogado.', raw: true,
        corpo: `<div class="pen-actions"><button type="button" class="pen-btn" data-act="imprimir">Imprimir ou salvar em PDF</button><button type="button" class="pen-btn pen-sec" data-act="word">Baixar em Word</button><button type="button" class="pen-btn pen-sec" data-act="reiniciar">Começar de novo</button></div><div class="pen-report-box">${relatorioHTML()}</div>`, ultimo: true };
    },
  };

  function lerReajuste() {
    const r = S.reaj; const m = root.querySelector('input[name=rmodo]:checked'); if (m) r.modo = m.value;
    if ($('#rj-v')) r.valor = $('#rj-v').value; if ($('#rj-p')) r.pct = $('#rj-p').value; if ($('#rj-sa')) r.smAnt = $('#rj-sa').value; if ($('#rj-sn')) r.smNovo = $('#rj-sn').value;
  }
  function lerIR() {
    const ir = S.ir; const m = { rend: 'i-r', inss: 'i-i', pensao: 'i-p', saude: 'i-s', instr: 'i-e', dep: 'i-d' };
    Object.keys(m).forEach((k) => { const el = $('#' + m[k]); if (el) ir[k] = el.value; });
  }

  async function calcularEMostrarAtrasos() {
    const box = $('#pen-atr-box'); if (!box) return;
    S.atr.estado = 'carregando'; S.atr.res = null;
    box.innerHTML = '<p class="pen-load">Buscando os índices no Banco Central…</p>';
    const res = await executarAtrasos();
    S.atr.res = res; S.atr.estado = 'pronto';
    const atual = $('#pen-atr-box'); if (!atual || root.dataset.nome !== 'res-atrasos') return;
    atual.innerHTML = res.erro ? `<p class="pen-warn-box">${esc(res.erro)}</p>` : atrasosHTML(res, true);
  }

  function atrasosHTML(res, tela) {
    const linhas = res.linhas.filter((l) => !l.aVencer).map((l) => `<tr><td data-l="Competência">${esc(nomeYM(l.competencia))}</td><td data-l="Vencimento">${esc(P.fmtBR(l.vencimento))}</td><td data-l="Valor">${brl(l.valor)}</td><td data-l="Fator">${l.fator.toFixed(6).replace('.', ',')}</td><td data-l="Corrigido">${brl(l.corrigido)}</td><td data-l="Juros (${esc(pctf(l.taxaJuros, 2))})">${brl(l.juros)}</td><td data-l="Total">${brl(l.total)}</td></tr>`).join('');
    const rito = res.rito ? `<h3>Rito da cobrança</h3><dl class="pen-dl"><div><dt>Rito da prisão: as 3 últimas parcelas antes do pedido e as que vencerem depois (${res.rito.qtdPrisao} parcelas)</dt><dd>${brl(res.rito.prisao)}</dd></div><div><dt>Rito da penhora: parcelas mais antigas (${res.rito.qtdPenhora})</dt><dd>${brl(res.rito.penhora)}</dd></div></dl><p class="pen-note">CPC, art. 528, § 7º: só o débito das 3 últimas prestações anteriores ao pedido, mais as que vencerem no curso do processo, autoriza a prisão civil. As anteriores se cobram por penhora. A prisão não exime de pagar (art. 528, § 5º).</p>` : '';
    return `<div class="pen-hero"><span>Total atualizado${res.multa || res.honorarios ? ', com acréscimos' : ''}</span><strong>${brl(res.total)}</strong><small>${res.qtd} ${res.qtd === 1 ? 'parcela' : 'parcelas'} em atraso.</small></div><dl class="pen-dl"><div><dt>Principal (parcelas sem correção)</dt><dd>${brl(res.principal)}</dd></div><div><dt>Correção monetária</dt><dd>${brl(res.correcao)}</dd></div><div><dt>Juros de mora</dt><dd>${brl(res.juros)}</dd></div>${res.multa ? `<div><dt>Multa de 10%</dt><dd>${brl(res.multa)}</dd></div>` : ''}${res.honorarios ? `<div><dt>Honorários de 10%</dt><dd>${brl(res.honorarios)}</dd></div>` : ''}${res.jaPago ? `<div><dt>Já pago (abatido)</dt><dd>− ${brl(res.jaPago)}</dd></div>` : ''}<div><dt><b>Total</b></dt><dd>${brl(res.total)}</dd></div></dl>${avisosHTML(res.avisos)}${rito}<h3>Memória de cálculo, parcela por parcela</h3><div class="pen-tablewrap"><table class="pen-res pen-small-table"><thead><tr><th>Competência</th><th>Vencimento</th><th>Valor</th><th>Fator de correção</th><th>Corrigido</th><th>Juros</th><th>Total</th></tr></thead><tbody>${linhas}</tbody><tfoot><tr><th colspan="6">Total das parcelas</th><th>${brl(res.atualizado)}</th></tr></tfoot></table></div><p class="pen-note">Convenção de correção: entram os índices do mês do vencimento até o mês anterior ao da data do cálculo, em meses cheios. Os juros contam meses inteiros mais dias divididos por 30. A planilha do juízo pode usar outra convenção e chegar a valores um pouco diferentes.</p>`;
  }

  // ---------- relatório ----------
  function relatorioHTML() {
    const m = modelo(); const hoje = P.fmtBR(hojeISO());
    let h = `<header class="pen-rhead"><h1>Pensão alimentícia: relatório e memória de cálculo</h1><p>Gerado em ${hoje} em procurandodanfe.com.br. Simulação informativa: não substitui advogado nem decisão judicial.</p></header>`;
    const papel = { pagador: 'quem paga a pensão', recebedor: 'quem recebe a pensão', estudo: 'simulação' }[S.papel];
    const basics = [`Situação: ${papel}`, `Critério da pensão: ${S.tipo === 'indefinido' ? 'ainda não definido, estimado pelo binômio' : P.TIPOS[S.tipo]}${ehPct() ? ' (' + pctf(parseMoney(S.pct)) + ')' : S.tipo === 'fixo' ? ' (' + brl(parseMoney(S.valorFixo)) + ')' : ''}`, `Alimentandos: ${nAlim()}${nAlim() > 1 && S.tipo !== 'indefinido' ? (S.valorPor === 'cada' ? ' (valor para cada um)' : ' (valor para todos juntos)') : ''}`];
    if (m.mensal && temRenda()) basics.push(`Remuneração bruta: ${brl(m.mensal.bruto)}; dependentes para o IRRF: ${Math.floor(parseMoney(S.dependentes))}`);
    h += `<section><h2>1. Dados informados</h2><ul>${basics.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></section>`;
    if (m.mensal) {
      const a = m.anual; const mm = m.mensal;
      h += `<section><h2>2. Pensão mensal e memória de cálculo</h2><p><b>Pensão mensal: ${brl(mm.pensaoTotal)}</b>${mm.n > 1 ? ` (${brl(mm.porAlimentando)} por alimentando)` : ''}.</p>${memoriaHTML(mm.passos)}${avisosHTML(mm.avisos)}<p>Em um ano: ${brl(a.mensais)} em 12 mensais${a.treze.modo !== 'nao' ? `, ${brl(a.treze.pensao)} sobre o 13º` : ''}${a.ferias.incide ? `, ${brl(a.ferias.pensao)} sobre as férias` : ''}. Total: <b>${brl(a.total)}</b>.</p></section>`;
    }
    if (m.binomio && !m.binomio.erro) {
      const b = m.binomio;
      h += `<section><h2>3. Divisão entre os genitores (binômio necessidade e possibilidade)</h2><ul>${b.itens.map((i) => `<li>${esc((DESPESAS.find((d) => d[0] === i.categoria) || [0, i.categoria])[1])}: ${brl(i.valor)}</li>`).join('')}</ul><p>Despesas mensais: ${brl(b.total)}. Cota de quem paga: ${pctf(b.propAlimentante * 100, 1)} (${brl(b.cotaAlimentante)}); do outro genitor: ${brl(b.cotaOutro)}. Pago diretamente: ${brl(b.pagoDireto)}. <b>Pensão em dinheiro estimada: ${brl(b.pensao)}.</b></p><p>Modelo de referência (despesas divididas na proporção da renda líquida); o juiz pondera também o tempo de convivência, o padrão de vida e as circunstâncias do caso.</p>${avisosHTML(b.avisos)}</section>`;
    }
    const rj = S.reaj; const rres = P.calcReajuste({ valor: parseMoney(rj.valor !== '' ? rj.valor : num2(m.pensaoMensal)), modo: rj.modo, smAnterior: parseMoney(rj.smAnt), smNovo: parseMoney(rj.smNovo), pct: parseMoney(rj.pct) });
    if (!rres.erro && (rj.modo === 'sm' || parseMoney(rj.pct) > 0)) h += `<section><h2>4. Reajuste anual</h2><p>Pensão de ${brl(rres.valor)} reajustada em ${pctf(rres.taxa, 3)}: <b>${brl(rres.novo)}</b> (${rres.diferenca >= 0 ? '+' : '−'}${brl(Math.abs(rres.diferenca))} por mês). Critério: ${rj.modo === 'sm' ? 'variação do salário mínimo' : rj.modo === 'indice' ? 'índice' : 'percentual combinado'}.</p></section>`;
    if (S.atr.quer && S.atr.res) {
      h += `<section><h2>5. Parcelas atrasadas</h2>${S.atr.res.erro ? `<p>${esc(S.atr.res.erro)}</p>` : `<p>Correção: ${esc(S.atr.indice === 'manual' ? 'taxa mensal de ' + S.atr.taxaMan + '%' : S.atr.indice.toUpperCase())}. Juros: ${esc({ simples1: '1% ao mês, simples', legal: 'taxa legal (Selic menos IPCA, mínimo zero)', custom: S.atr.jurosMes + '% ao mês, simples', nenhum: 'sem juros' }[S.atr.juros])}. Data do cálculo: ${esc(P.fmtBR(S.atr.base))}.</p>${atrasosHTML(S.atr.res, false)}`}</section>`;
    }
    const f = S.folha; const g = parseMoney(f.ganhos !== '' ? f.ganhos : (m.liquidoAlim ? num2(m.liquidoAlim) : ''));
    if (g > 0) { const fr = P.calcFolha({ ganhosLiquidos: g, pensaoMensal: m.pensaoMensal, debito: parseMoney(f.debito !== '' ? f.debito : (S.atr.res && !S.atr.res.erro ? num2(S.atr.res.total) : '')) }); h += `<section><h2>6. Desconto em folha</h2><p>Limite de 50% dos ganhos líquidos (${brl(fr.ganhosLiquidos)}): ${brl(fr.teto)}. Pensão mensal: ${brl(fr.pensaoMensal)}. Margem para descontar parcelas atrasadas: <b>${brl(fr.margem)}</b>${fr.meses ? `; para quitar ${brl(fr.debito)} seriam cerca de ${fr.meses} ${fr.meses === 1 ? 'mês' : 'meses'}` : ''}. Base: CPC, art. 529, § 3º.</p></section>`; }
    h += `<section><h2>7. Imposto de Renda</h2>${irHTML(m)}</section>`;
    h += `<section><h2>8. Base legal e fontes</h2><ul>${FONTES.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
    h += `<section><h2>9. Pontos a conferir</h2><ul>${CONFERIR.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
    h += `<section><h2>10. O que o advogado deve validar</h2><ul>${ADVOGADO.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
    h += '<p><b>Aviso:</b> esta ferramenta é informativa. Não existe percentual fixo de pensão em lei: o valor é decidido pelo juiz, ou combinado em acordo homologado, conforme a necessidade de quem recebe e a possibilidade de quem paga. O relatório não substitui advogado, Defensoria Pública ou decisão judicial.</p>';
    return h;
  }
  function irHTML(m) {
    if (S.papel === 'recebedor') return '<p>Pensão alimentícia recebida não é tributada: nem carnê-leão, nem declaração anual (STF, ADI 5.422; Receita, P&R 223). Informe como rendimento isento, tipo “26 – outros”, quando for o caso.</p>';
    const a = m.anual; const ir = S.ir;
    const sug = { rend: a ? num2(a.mensal.bruto * 12 + a.treze.bruto13) : '', inss: a ? num2(a.mensal.inss * 12 + a.treze.inss) : '', pensao: a ? num2(a.mensais + a.ferias.pensao) : num2(m.pensaoMensal * 12) };
    const v = (k) => (ir[k] !== '' ? ir[k] : sug[k]);
    const r = P.calcIrpfPensao({ rendimentos: parseMoney(v('rend')), inss: parseMoney(v('inss')), pensaoPaga: parseMoney(v('pensao')), saude: parseMoney(ir.saude), instrucao: parseMoney(ir.instr), dependentes: Math.floor(parseMoney(ir.dep !== '' ? ir.dep : S.dependentes)) });
    return `<p>Pensão dedutível no ano: ${brl(parseMoney(v('pensao')))}. Imposto anual estimado sem a dedução: ${brl(r.sem.devido)}; com a dedução: ${brl(r.com.devido)}. <b>Economia estimada: ${brl(r.economia)}.</b> É estimativa; o programa da Receita é a referência. Dedutível só a pensão paga por decisão judicial, acordo homologado ou escritura pública (Lei 9.250/1995, art. 4º, II; P&R 358). A pensão descontada do 13º não se deduz de novo na declaração (P&R 362).</p>`;
  }

  const FONTES = [
    'Código Civil (Lei 10.406/2002), arts. 1.694 a 1.710 (alimentos), 206, § 2º (prescrição) e 198, I.',
    'Lei 5.478/1968 (Lei de Alimentos), arts. 13, 15 e 22; Lei 14.905/2024 (correção e juros, arts. 389 e 406 do Código Civil).',
    'Código de Processo Civil (Lei 13.105/2015), arts. 528 e 529 (cumprimento de sentença de alimentos, prisão e desconto em folha), 523 e 733.',
    'Lei 9.250/1995, arts. 4º, II e 8º, II, “f” (dedução da pensão paga). Receita Federal, Perguntas e Respostas IRPF 2026, perguntas 223, 224, 346 e 358 a 364.',
    'STF, ADI 5.422 (transitada em julgado em 05/11/2022): pensão recebida não é tributada. STJ, Súmulas 309, 358, 596 e 621 (consulte o texto no site do STJ).',
    'Decreto 12.797/2025 (salário mínimo de 2026: R$ 1.621,00); Portaria Interministerial MPS/MF 13/2026 (INSS); Lei 15.270/2025 (tabela e redução do IRRF).',
    'Banco Central do Brasil, Sistema Gerenciador de Séries Temporais (IPCA 433, INPC 188, IGP-M 189, Selic acumulada no mês 4390).',
  ];
  const CONFERIR = [
    'Percentual: a lei não fixa nenhum. Os valores usados são os que você digitou da decisão ou do acordo.',
    'Se 13º, férias, horas extras e PLR entram na base depende do texto da decisão; o entendimento mais comum não é regra de lei.',
    'IRRF do 13º e das férias: a aplicação da redução da Lei 15.270/2025 não foi confirmada em fonte oficial; o valor é estimativa.',
    'Correção e juros das parcelas atrasadas: critério, índice e termo inicial dos juros variam por decisão e por tribunal; a taxa legal (Selic menos IPCA, mínimo zero) segue a leitura do art. 406 do Código Civil, e a metodologia oficial é a do CMN e do Banco Central.',
    'Multa e honorários de 10% (CPC, art. 523, § 1º) só se aplicam ao rito da penhora; confira o rito do seu caso.',
    'Limite de 50% dos ganhos líquidos no desconto em folha (CPC, art. 529, § 3º): o juiz pode ajustar ao caso concreto.',
    'IRPF: a economia usa a tabela anual proporcional (12 vezes a mensal) e a redução proporcional; o programa da Receita, com o desconto simplificado e as demais deduções, é a referência.',
    'Prescrição das parcelas (2 anos, CC art. 206, § 2º) e sua suspensão contra incapazes (CC art. 198, I): confirme o prazo no seu caso.',
    'Súmulas do STJ citadas (309, 358, 596, 621): confirme o texto vigente no site do STJ.',
  ];
  const ADVOGADO = [
    'Se a base de cálculo da decisão inclui ou não 13º, férias, horas extras, PLR, bônus e outras verbas variáveis.',
    'Se o percentual incide sobre a renda líquida de que modo (só INSS e IRRF, ou outros descontos) e se o valor tem piso, teto ou reajuste.',
    'Índice de correção, termo inicial e taxa dos juros aplicáveis ao período, inclusive a transição para a Lei 14.905/2024.',
    'Qual rito de cobrança usar (prisão nas 3 últimas parcelas e as vincendas, ou penhora), se cabe multa e honorários e se há prescrição.',
    'Se cabe pedido de revisão ou de exoneração (Lei 5.478/1968, art. 15), considerando mudança na situação de quem paga ou de quem recebe, e se a maioridade exige decisão (Súmula 358 do STJ).',
    'Se a pensão tem fundamento válido para a dedução do IRPF (decisão, acordo homologado ou escritura) e a forma de informar na declaração.',
    'Se a divisão entre os genitores pelo binômio reflete o tempo de convivência, o padrão de vida e as despesas comprovadas.',
  ];

  // ---------- engine ----------
  let emTransicao = false;
  function stepAtual() {
    const ids = listaSteps();
    if (S.step >= ids.length) S.step = ids.length - 1;
    if (S.step < 0) S.step = 0;
    const nome = ids[S.step];
    const def = PASSOS[nome]();
    return { nome, def, total: ids.length };
  }
  const reduz = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let pctAnterior = 0, digitando = null, ocupado = false;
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
        const sp = document.createElement('span'); sp.className = 'pen-ch'; sp.textContent = ch; frag.appendChild(sp); chars.push(sp);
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
    if (ocupado) return;
    const inner = root.querySelector('.pen-inner');
    pararDigitacao(true);
    if (reduz() || !inner) { S.step += delta; render(true, delta); return; }
    ocupado = true;
    inner.classList.add(delta > 0 ? 'is-out' : 'is-out-back');
    setTimeout(() => { ocupado = false; S.step += delta; render(true, delta); }, 160);
  }
  function render(foco, dir) {
    pararDigitacao(false);
    const { nome, def, total } = stepAtual();
    const pct = Math.round(((S.step + 1) / total) * 100);
    const animar = foco !== false && !reduz();
    const larguraInicial = animar ? pctAnterior : pct;
    pctAnterior = pct;
    const ultimo = !!def.ultimo; const primeiro = S.step === 0;
    root.innerHTML = `<div class="pen-top"><div class="pen-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Progresso"><i style="width:${larguraInicial}%"></i></div><div class="pen-topbar"><span>Passo ${S.step + 1} de ${total}</span><button type="button" class="pen-close" data-act="fechar" aria-label="Fechar assistente">✕ Fechar</button></div></div>
<main class="pen-stage"><div class="pen-inner"><h2 id="pen-h" tabindex="-1">${def.raw ? def.titulo : esc(def.titulo)}</h2><p class="pen-lead">${esc(def.lead)}</p>${def.corpo || ''}<p id="pen-erro" class="pen-erro" role="alert"></p></div></main>
<footer class="pen-foot"><div class="pen-footin">${primeiro ? '<span></span>' : '<button type="button" class="pen-btn pen-sec" data-act="voltar">Voltar</button>'}<span class="pen-extra">${def.extra || ''}</span>${ultimo ? '<span></span>' : `<button type="button" class="pen-btn" data-act="continuar">${esc(def.proximo || 'Continuar')}</button>`}</div></footer>`;
    const stage = root.querySelector('.pen-stage');
    if (foco !== false) { stage.scrollTop = 0; const h = $('#pen-h'); if (h) h.focus({ preventScroll: true }); }
    root.dataset.nome = nome;
    if (animar) {
      const inner = root.querySelector('.pen-inner');
      inner.classList.add(dir < 0 ? 'in-back' : 'in-next');
      const barra = root.querySelector('.pen-prog i');
      requestAnimationFrame(() => requestAnimationFrame(() => { if (barra) barra.style.width = pct + '%'; }));
      prepararDigitacao([$('#pen-h'), root.querySelector('.pen-lead')]);
    }
    if (def.aoEntrar && foco !== false) def.aoEntrar();
  }
  function renderSemPular() {
    const st = root.querySelector('.pen-stage'); const y = st ? st.scrollTop : 0;
    const ativo = document.activeElement && document.activeElement.id;
    const pos = document.activeElement && document.activeElement.selectionStart;
    render(false);
    const st2 = root.querySelector('.pen-stage'); if (st2) st2.scrollTop = y;
    if (ativo) { const el = document.getElementById(ativo); if (el) { el.focus({ preventScroll: true }); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) { /* tipos sem seleção */ } } }
  }
  function erro(msg) { const el = $('#pen-erro'); if (el) el.textContent = msg || ''; }
  function continuar() {
    const { def } = stepAtual();
    if (def.validar) { const e = def.validar(); if (e) { erro(e); return; } }
    trocar(1);
  }
  function voltar() { if (S.step > 0) trocar(-1); }

  async function buscar12(chave) {
    const hoje = new Date(); let y = hoje.getFullYear(); let mo = hoje.getMonth(); // mês anterior
    if (mo === 0) { mo = 12; y -= 1; }
    const fim = { y, m: mo, d: 1 };
    let iy = y; let im = mo - 11; if (im < 1) { im += 12; iy -= 1; }
    const ini = { y: iy, m: im, d: 1 };
    S.reaj.msg = 'Buscando no Banco Central…'; renderSemPular();
    try {
      const mapa = await baixarSerie(chave, ini, fim);
      const comps = CM.competencias(ini, { y: fim.y, m: fim.m, d: 28 }, true);
      const r = CM.fatorAcumulado(comps, mapa);
      if (r.faltantes.length) { S.reaj.msg = 'O Banco Central ainda não publicou todos os meses (' + r.faltantes.join(', ') + '). Digite o percentual manualmente.'; }
      else { S.reaj.pct = ((r.fator - 1) * 100).toFixed(3).replace('.', ','); S.reaj.modo = 'indice'; S.reaj.msg = `${CM.INDICES[chave].nome} acumulado de ${nomeYM(comps[0].key)} a ${nomeYM(comps[comps.length - 1].key)}: ${pctf((r.fator - 1) * 100, 3)}.`; }
    } catch (e) { S.reaj.msg = 'Não foi possível consultar o Banco Central agora. Digite o percentual manualmente.'; }
    renderSemPular();
  }

  function baixarWord() {
    const css = 'body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111}h1{font-size:18pt}h2{font-size:14pt;color:#0d5c46;margin-top:16pt}h3{font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4pt;vertical-align:top;font-size:9.5pt;text-align:left}';
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Pensão alimentícia</title><style>${css}</style></head><body>${relatorioHTML()}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'pensao-alimenticia-relatorio.doc';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function imprimir() {
    let alvo = document.getElementById('pen-print');
    if (!alvo) { alvo = document.createElement('div'); alvo.id = 'pen-print'; alvo.className = 'pen-report'; document.body.appendChild(alvo); }
    alvo.innerHTML = relatorioHTML();
    document.body.classList.add('pen-printing');
    const fim = () => { document.body.classList.remove('pen-printing'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }
  function abrir() { root.hidden = false; document.documentElement.classList.add('pen-lock'); render(); }
  function fechar() { root.hidden = true; document.documentElement.classList.remove('pen-lock'); const b = document.getElementById('pen-start'); if (b) b.focus(); }
  function reiniciar() {
    Object.assign(S, { step: 0, papel: 'pagador', tipo: 'liquido', pct: '', valorFixo: '', valorPor: 'total', alimentandos: '1', salario: '', extras: '', dependentes: '', outros: '', trezeModo: 'nao', feriasIncide: false, quer_binomio: false, despesas: {}, rendaAlim: '', rendaOutro: '', pagoDireto: '' });
    S.reaj = { modo: 'indice', valor: '', pct: '', smAnt: '1518', smNovo: '1621', msg: '' };
    S.atr = { quer: false, valor: '', ini: '', fim: '', dia: '10', mudou: false, mudaDesde: '', mudaValor: '', pago: '', base: hojeISO(), ajuiz: '', indice: 'ipca', taxaMan: '', juros: 'simples1', jurosMes: '1', multa: false, honor: false, res: null, estado: 'idle' };
    S.folha = { ganhos: '', debito: '' }; S.ir = { rend: '', inss: '', pensao: '', saude: '', instr: '', dep: '' };
    render();
  }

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
    else if (a === 'buscar12') { lerReajuste(); buscar12('ipca'); }
    else if (a === 'buscar12inpc') { lerReajuste(); buscar12('inpc'); }
  });
  // Passos com resultado ao vivo: re-renderiza ao mudar uma opção marcada com data-live; o resto só reage à troca.
  root.addEventListener('change', (ev) => {
    const { def } = stepAtual();
    if (!def.aoMudar) return;
    if (ev.target.matches('[data-live], #f-n, input[name=ind], input[name=jur], #a-mud')) def.aoMudar();
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'radio' && ev.target.type !== 'checkbox') { ev.preventDefault(); continuar(); }
    if (ev.key === 'Escape') fechar();
  });

  const start = document.getElementById('pen-start');
  if (start) start.addEventListener('click', abrir);
  document.querySelectorAll('[data-pen-open]').forEach((el) => el.addEventListener('click', abrir));
  window.PensaoWizard = { abrir, fechar, estado: S, modelo };
})();
