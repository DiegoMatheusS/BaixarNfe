/* Consulta de NCM e CFOP: interface. A lógica de busca fica em consulta-ncm-cfop.js (NcmCfop). */
(function () {
  'use strict';
  var N = window.NcmCfop;
  var app = document.getElementById('nc-app');
  if (!N || !app) return;

  var BASE = '/ferramentas/consulta-ncm-cfop/dados/';
  var VER = app.getAttribute('data-v') || '1';
  var PASSO = 40;
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    q: $('nc-q'), limpar: $('nc-limpar'), filtros: $('nc-filtros'), atalhos: $('nc-atalhos'), status: $('nc-status'),
    pos: $('nc-posicoes'), lista: $('nc-lista'), mais: $('nc-mais'), versao: $('nc-versao'), toast: $('nc-toast'),
    favCount: $('nc-fav-count'), painel: $('nc-painel'), aviso: $('nc-aviso')
  };
  var tabs = Array.prototype.slice.call(app.querySelectorAll('[role="tab"]'));

  var state = { tab: 'ncm', q: '', nivel: '8', cap: '', prefixo: '', dir: '', abr: '', soNfe: false, atalho: '', mostrar: PASSO };
  var buscas = { ncm: '', cfop: '' };
  var data = { ncm: null, cfop: null };
  var carregando = { ncm: null, cfop: null };
  var erro = { ncm: false, cfop: false };
  var favs = N.lerFavs(safeStorage());
  var ultimo = { chave: '', base: '', quantidade: 0 };
  var debounce = 0;

  function safeStorage() { try { return window.localStorage; } catch (e) { return { getItem: function () { return null; }, setItem: function () { throw e; } }; } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function curto(t) { return String(t).split(';')[0].replace(/[.:,\s]+$/, ''); }
  function encurtar(t, n) { return t.length > n ? t.slice(0, n - 1).replace(/[\s(,]+$/, '') + '…' : t; }
  function plural(n, um, varios) { return n === 1 ? um : varios; }
  function milhar(n) { return n.toLocaleString('pt-BR'); }
  function formatarData(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : iso || ''; }

  // ---------- Dados ----------
  function carregar(tipo) {
    if (data[tipo]) return Promise.resolve(data[tipo]);
    if (carregando[tipo]) return carregando[tipo];
    erro[tipo] = false;
    carregando[tipo] = fetch(BASE + tipo + '.json?v=' + encodeURIComponent(VER), { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (json) {
        data[tipo] = tipo === 'ncm' ? N.criarNcm(json) : N.criarCfop(json);
        if (tipo === 'ncm') montarCapitulos();
        return data[tipo];
      })
      .catch(function (e) { erro[tipo] = true; carregando[tipo] = null; throw e; });
    return carregando[tipo];
  }

  // ---------- Estado e URL ----------
  function lerUrl() {
    var p = new URLSearchParams(window.location.search);
    var q = (p.get('q') || '').slice(0, 120);
    var tipo = p.get('tipo');
    var atalho = p.get('atalho');
    if (atalho && N.atalhoPorId(atalho)) { state.tab = 'cfop'; state.atalho = atalho; }
    else if (tipo === 'cfop' || tipo === 'ncm' || tipo === 'fav') state.tab = tipo;
    else if (q) state.tab = N.tipoPelaConsulta(q);
    state.q = q;
    if (state.tab === 'ncm') {
      var pref = (p.get('posicao') || '').replace(/\D/g, '').slice(0, 8);
      if (pref) state.prefixo = pref;
    }
  }
  function gravarUrl() {
    var p = new URLSearchParams();
    if (state.tab !== 'ncm') p.set('tipo', state.tab);
    if (state.q) p.set('q', state.q);
    if (state.atalho) p.set('atalho', state.atalho);
    if (state.tab === 'ncm' && state.prefixo) p.set('posicao', state.prefixo);
    var qs = p.toString();
    var url = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    try { window.history.replaceState(null, '', url); } catch (e) { /* ignorar */ }
  }

  // ---------- Abas ----------
  function selecionarAba(tab, foco) {
    if (state.tab !== tab && buscas[state.tab] !== undefined) buscas[state.tab] = state.q;
    var mudou = state.tab !== tab;
    state.tab = tab; state.mostrar = PASSO;
    state.atalho = tab === 'cfop' ? state.atalho : '';
    if (mudou) state.q = buscas[tab] !== undefined ? buscas[tab] : '';
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-tab') === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && foco) t.focus();
    });
    els.painel.setAttribute('aria-labelledby', 'nc-tab-' + tab);
    els.q.placeholder = tab === 'cfop' ? 'Ex.: 5102 ou devolução' : tab === 'fav' ? 'Filtrar favoritos' : 'Ex.: 8517 ou cadeira';
    els.q.setAttribute('aria-label', tab === 'cfop' ? 'Buscar CFOP por código ou descrição' : tab === 'fav' ? 'Filtrar favoritos' : 'Buscar NCM por código ou descrição');
    els.q.value = state.q;
    atualizarBotaoLimpar();
    renderizar(true);
  }
  function atualizarBotaoLimpar() { els.limpar.hidden = !els.q.value; }

  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { carregarAba(t.getAttribute('data-tab')); selecionarAba(t.getAttribute('data-tab')); gravarUrl(); });
    t.addEventListener('keydown', function (ev) {
      var d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      ev.preventDefault();
      var alvo = tabs[(i + d + tabs.length) % tabs.length].getAttribute('data-tab');
      carregarAba(alvo); selecionarAba(alvo, true); gravarUrl();
    });
  });
  function carregarAba(tab) {
    var lista = tab === 'fav' ? ['ncm', 'cfop'] : [tab];
    lista.forEach(function (t) { if (!data[t] && !carregando[t]) carregar(t).then(function () { renderizar(false); }, function () { renderizar(false); }); });
  }

  // ---------- Filtros ----------
  var opcoesCapitulos = '';
  function montarCapitulos() {
    var h = '<option value="">Todos os capítulos</option>';
    data.ncm.items.forEach(function (it) {
      if (it.lvl === 'c') h += '<option value="' + it.code + '">' + it.code + ' · ' + esc(it.desc.replace(/\.$/, '').slice(0, 70)) + '</option>';
    });
    opcoesCapitulos = h;
  }
  function renderFiltros() {
    var h = '';
    if (state.tab === 'ncm') {
      h += '<label class="nc-campo"><span>Capítulo</span><select id="nc-f-cap" ' + (data.ncm ? '' : 'disabled') + '>' + (opcoesCapitulos || '<option value="">Todos os capítulos</option>') + '</select></label>';
      h += '<label class="nc-campo"><span>Listar</span><select id="nc-f-nivel"><option value="8"' + (state.nivel === '8' ? ' selected' : '') + '>Só NCM de 8 dígitos</option><option value="todos"' + (state.nivel === 'todos' ? ' selected' : '') + '>Todos os níveis</option></select></label>';
      if (state.prefixo) h += '<div class="nc-pilula" role="group" aria-label="Filtro por código"><span>Só códigos que começam com <b>' + esc(prefixoFmt(state.prefixo)) + '</b></span><button type="button" class="nc-x" id="nc-f-prefixo" aria-label="Remover filtro por código">×</button></div>';
    } else if (state.tab === 'cfop') {
      h += '<label class="nc-campo"><span>Operação</span><select id="nc-f-dir"><option value="">Todas</option><option value="saida' + (state.dir === 'saida' ? '" selected' : '"') + '>Saídas (5, 6, 7)</option><option value="entrada' + (state.dir === 'entrada' ? '" selected' : '"') + '>Entradas (1, 2, 3)</option></select></label>';
      h += '<label class="nc-campo"><span>Destino ou origem</span><select id="nc-f-abr"><option value="">Qualquer</option><option value="estado"' + (state.abr === 'estado' ? ' selected' : '') + '>Dentro do estado</option><option value="fora"' + (state.abr === 'fora' ? ' selected' : '') + '>Fora do estado</option><option value="exterior"' + (state.abr === 'exterior' ? ' selected' : '') + '>Exterior</option></select></label>';
      h += '<label class="nc-marca"><input type="checkbox" id="nc-f-nfe"' + (state.soNfe ? ' checked' : '') + '><span>Só códigos que podem ser usados em NF-e</span></label>';
    }
    els.filtros.innerHTML = h;
    els.filtros.hidden = !h;
    var cap = $('nc-f-cap'); if (cap) cap.value = state.cap;
  }
  function prefixoFmt(p) { return N.fmtNcm(p); }
  els.filtros.addEventListener('change', function (ev) {
    var id = ev.target.id;
    if (id === 'nc-f-cap') state.cap = ev.target.value;
    else if (id === 'nc-f-nivel') state.nivel = ev.target.value;
    else if (id === 'nc-f-dir') state.dir = ev.target.value;
    else if (id === 'nc-f-abr') state.abr = ev.target.value;
    else if (id === 'nc-f-nfe') state.soNfe = ev.target.checked;
    state.mostrar = PASSO;
    renderizar(true);
  });
  els.filtros.addEventListener('click', function (ev) {
    if (ev.target.id === 'nc-f-prefixo') { state.prefixo = ''; state.mostrar = PASSO; gravarUrl(); renderizar(true); }
  });

  // ---------- Cartões ----------
  function botaoCopiar(valor, rotulo, classe) {
    return '<button type="button" class="nc-btn' + (classe ? ' ' + classe : '') + '" data-act="copiar" data-v="' + esc(valor) + '">' + esc(rotulo) + '</button>';
  }
  function botaoFav(chave, nome) {
    var on = favs.indexOf(chave) !== -1;
    return '<button type="button" class="nc-btn nc-fav' + (on ? ' is-on' : '') + '" data-act="fav" data-k="' + esc(chave) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + (on ? 'Remover ' : 'Guardar ') + esc(nome) + (on ? ' dos favoritos' : ' nos favoritos') + '"><span aria-hidden="true">' + (on ? '★' : '☆') + '</span><span class="nc-fav-txt">' + (on ? 'Guardado' : 'Guardar') + '</span></button>';
  }
  function cartaoNcm(idx, i, novo, ordem) {
    var it = idx.items[i], cam = N.caminho(idx, i), chave = N.chaveFav('ncm', it.code);
    var cap = cam[0], pos = cam.filter(function (x) { return x.lvl === 'p'; })[0];
    var sec = N.secaoDe(cap.code);
    var crumbs = '';
    if (it.lvl !== 'c') crumbs += '<span><b>Cap. ' + cap.code + '</b> ' + esc(curto(cap.desc)) + '</span>';
    if (pos && it.lvl !== 'p') crumbs += '<span><b>' + N.fmtNcm(pos.code) + '</b> ' + esc(curto(pos.desc)) + '</span>';
    var texto = it.desc;
    if (it.lvl === 'n' && /^(outros?|outras?)\.?$/i.test(it.desc.trim())) {
      var pai = it.parent >= 0 ? idx.items[it.parent] : null;
      if (pai) texto = it.desc + ' (' + pai.desc.replace(/[:.]$/, '') + ')';
    }
    var h = '<li class="nc-cartao' + (novo ? ' is-novo' : '') + '" style="--i:' + Math.max(0, Math.min(ordem, 10)) + '" data-k="' + chave + '">';
    h += '<div class="nc-topo"><div class="nc-cod"><span class="nc-codigo">' + N.fmtNcm(it.code) + '</span><span class="nc-selo ' + (it.lvl === 'n' ? 'ok' : '') + '">' + N.NIVEIS[it.lvl] + (it.lvl === 'n' ? ' · 8 dígitos' : '') + '</span></div>';
    h += '<div class="nc-acoes">' + botaoCopiar(it.code, it.lvl === 'n' ? 'Copiar código' : 'Copiar') + botaoFav(chave, 'NCM ' + N.fmtNcm(it.code)) + '</div></div>';
    h += '<p class="nc-desc">' + esc(texto) + '</p>';
    if (crumbs) h += '<p class="nc-trilha">' + crumbs + '</p>';
    h += '<details class="nc-detalhe"><summary>Hierarquia e detalhes</summary><div class="nc-detalhe-corpo">';
    h += '<ol class="nc-arvore">';
    if (sec) h += '<li class="nc-sec"><span class="nc-n">Seção ' + sec.num + '</span><span>' + esc(sec.nome) + '</span></li>';
    cam.forEach(function (x, k) {
      h += '<li class="' + (k === cam.length - 1 ? 'is-atual' : '') + '" style="--n:' + k + '"><span class="nc-n">' + N.fmtNcm(x.code) + '</span><span>' + esc(x.desc) + '</span></li>';
    });
    h += '</ol><div class="nc-linha-botoes">';
    h += botaoCopiar(N.fmtNcm(it.code), 'Copiar com pontos', 'nc-btn-sec');
    h += botaoCopiar(window.location.origin + window.location.pathname + '?q=' + it.code, 'Copiar link', 'nc-btn-sec');
    if (it.lvl !== 'n') h += '<button type="button" class="nc-btn nc-btn-sec" data-act="posicao" data-v="' + it.code + '">Ver os NCM de 8 dígitos ' + ({ c: 'deste capítulo', p: 'desta posição', s: 'desta subposição', i: 'deste item' })[it.lvl] + '</button>';
    else if (cam.length > 2) {
      var irmaos = it.parent >= 0 ? idx.items[it.parent].code : '';
      if (irmaos) h += '<button type="button" class="nc-btn nc-btn-sec" data-act="posicao" data-v="' + irmaos + '">Ver outros de ' + N.fmtNcm(irmaos) + '</button>';
    }
    h += '</div><p class="nc-meta">Ato legal: ' + esc(it.ato || 'não informado') + '. Unidade tributável e alíquotas não fazem parte desta tabela.</p></div></details></li>';
    return h;
  }

  function cartaoCfop(idx, i, novo, ordem) {
    var it = idx.items[i], chave = N.chaveFav('cfop', it.code);
    var dirTxt = it.dir === 'entrada' ? 'Entrada' : 'Saída';
    var h = '<li class="nc-cartao' + (novo ? ' is-novo' : '') + '" style="--i:' + Math.max(0, Math.min(ordem, 10)) + '" data-k="' + chave + '">';
    h += '<div class="nc-topo"><div class="nc-cod"><span class="nc-codigo">' + N.fmtCfop(it.code) + '</span><span class="nc-selo ' + (it.dir === 'saida' ? 'ok' : 'azul') + '">' + dirTxt + '</span><span class="nc-selo">' + N.ABR_NOME[it.abr] + '</span></div>';
    h += '<div class="nc-acoes">' + botaoCopiar(it.code, 'Copiar código') + botaoFav(chave, 'CFOP ' + N.fmtCfop(it.code)) + '</div></div>';
    h += '<p class="nc-desc">' + esc(it.titulo) + '</p>';
    var marcas = N.marcasCfop(it);
    if (marcas.length) h += '<p class="nc-marcas">' + marcas.map(function (m) { return '<span class="nc-etq ' + m.k + '">' + esc(m.t) + '</span>'; }).join('') + '</p>';
    var longa = it.descricao.length > 260;
    h += '<details class="nc-detalhe"' + '><summary>' + (longa ? 'Texto completo da tabela, outras abrangências e entrada correspondente' : 'Aplicação e entrada correspondente') + '</summary><div class="nc-detalhe-corpo">';
    h += '<p class="nc-nota">' + esc(it.descricao) + '</p>';
    var irm = N.irmaosCfop(idx, it.code);
    if (irm.length) {
      h += '<p class="nc-linha"><b>Mesma operação em:</b> ' + irm.map(function (j) { var x = idx.items[j]; return '<button type="button" class="nc-chip" data-act="cfop" data-v="' + x.code + '">' + N.fmtCfop(x.code) + ' · ' + N.ABR_NOME[x.abr].toLowerCase() + '</button>'; }).join(' ') + '</p>';
    }
    var esp = N.espelhoCfop(idx, it.code);
    if (esp >= 0) {
      var e = idx.items[esp];
      h += '<p class="nc-linha"><b>' + (it.dir === 'saida' ? 'Quem recebe a nota costuma lançar como' : 'Quem enviou a mercadoria emitiu, em regra, com') + ':</b> <button type="button" class="nc-chip" data-act="cfop" data-v="' + e.code + '">' + N.fmtCfop(e.code) + '</button> ' + esc(e.titulo) + '</p>';
    }
    h += '<div class="nc-linha-botoes">' + botaoCopiar(N.fmtCfop(it.code), 'Copiar com ponto', 'nc-btn-sec') + botaoCopiar(window.location.origin + window.location.pathname + '?tipo=cfop&q=' + it.code, 'Copiar link', 'nc-btn-sec') + '</div>';
    h += '<p class="nc-meta">Na tabela desde ' + formatarData(it.inicio) + '. O CFOP não define a tributação: ela vem do CST ou CSOSN e das regras do produto.</p>';
    h += '</div></details></li>';
    return h;
  }

  // ---------- Resultados ----------
  function mensagemCarregando(tipo) {
    var nome = tipo === 'ncm' ? 'tabela do NCM (cerca de 200 KB)' : 'tabela do CFOP (cerca de 25 KB)';
    return '<li class="nc-aviso-li"><div class="nc-carga" role="status"><span class="nc-barra" aria-hidden="true"></span>Carregando a ' + nome + '…</div></li>';
  }
  function mensagemErro(tipo) {
    return '<li class="nc-aviso-li"><div class="nc-erro" role="alert"><b>Não foi possível carregar a tabela.</b> Verifique a conexão e tente de novo. Nada é inventado: sem a tabela, a consulta fica indisponível. <button type="button" class="nc-btn nc-btn-sec" data-act="tentar" data-v="' + tipo + '">Tentar de novo</button></div></li>';
  }

  var EXEMPLOS_NCM = [['celular', 'celular'], ['cadeira de escritório', 'cadeira de escritório'], ['8517', 'posição 8517'], ['arroz', 'arroz'], ['pneu', 'pneu'], ['notebook', 'notebook'], ['camiseta algodão', 'camiseta de algodão']];
  var EXEMPLOS_CFOP = [['5102', '5.102'], ['6108', '6.108'], ['1202', '1.202'], ['devolução', 'devolução'], ['conserto', 'conserto'], ['consignação', 'consignação']];

  function exemplos(lista, tipo) {
    return '<li class="nc-aviso-li"><div class="nc-vazio"><p><b>' + (tipo === 'ncm' ? 'Busque um NCM por código ou por descrição.' : 'Busque um CFOP por código ou por descrição, ou use um atalho acima.') + '</b> Sem acento, sem maiúscula e com mais de uma palavra.</p><p class="nc-ex">' +
      lista.map(function (e) { return '<button type="button" class="nc-chip" data-act="exemplo" data-v="' + esc(e[0]) + '">' + esc(e[1]) + '</button>'; }).join(' ') + '</p></div></li>';
  }

  function renderAtalhos() {
    if (state.tab !== 'cfop') { els.atalhos.hidden = true; els.atalhos.innerHTML = ''; return; }
    var h = '<p class="nc-rotulo" id="nc-atalhos-rotulo">Atalhos para operações comuns</p><div class="nc-chips" role="group" aria-labelledby="nc-atalhos-rotulo">';
    N.ATALHOS.forEach(function (a) {
      h += '<button type="button" class="nc-chip' + (state.atalho === a.id ? ' is-on' : '') + '" data-act="atalho" data-v="' + a.id + '" aria-pressed="' + (state.atalho === a.id ? 'true' : 'false') + '">' + esc(a.nome) + '</button>';
    });
    h += '</div>';
    var at = state.atalho ? N.atalhoPorId(state.atalho) : null;
    if (at) h += '<div class="nc-dica"><p><b>' + esc(at.nome) + '.</b> ' + esc(at.dica) + '</p><p class="nc-dica-fim">Confira sempre o texto de cada código e a regra do seu estado antes de emitir.</p></div>';
    els.atalhos.innerHTML = h;
    els.atalhos.hidden = false;
  }

  function aplicarBusca() {
    // devolve { linhas: [html], total, status, posicoes, extra }
    var res = { rows: [], total: 0, msg: '', pos: [], tipo: state.tab, idx: null, topo: '' };
    if (state.tab === 'ncm') {
      var idx = data.ncm; res.idx = idx;
      var r = N.buscarNcm(idx, state.q, { nivel: state.nivel, capitulo: state.cap, prefixo: state.prefixo });
      var lista = r.rows.slice();
      if (r.exato >= 0 && r.modo === 'codigo') lista.unshift(r.exato);
      res.rows = lista; res.total = lista.length;
      if (r.modo === 'vazio' && !state.prefixo) { res.msg = ''; res.vazio = true; }
      else if (r.modo === 'codigo') {
        var dg = r.digitos;
        if (dg.length === 8) {
          var c = N.conferirNcm(idx, dg);
          if (c.status === 'valido') res.msg = '<b>NCM ' + N.fmtNcm(dg) + ' consta na tabela vigente.</b> ' + esc(N.NIVEL_LONGO.n) + '.';
          else {
            res.msg = '<b class="nc-alerta">O código ' + esc(dg.slice(0, 4) + '.' + dg.slice(4, 6) + '.' + dg.slice(6)) + ' não consta na tabela vigente.</b> Pode ser um código antigo, de outro nível ou com erro de digitação.' + (c.vizinhos && c.vizinhos.length ? ' Veja os mais parecidos abaixo.' : '');
            res.rows = (c.vizinhos || []).slice(); res.total = res.rows.length;
          }
        } else {
          res.msg = res.total ? '<b>' + milhar(res.total) + '</b> ' + plural(res.total, 'código começa', 'códigos começam') + ' com <b>' + esc(N.fmtNcm(dg)) + '</b>.' : '<b>Nenhum código começa com ' + esc(dg) + '.</b> Confira os dígitos ou busque pela descrição.';
        }
      } else if (r.modo === 'prefixo') {
        res.msg = '<b>' + milhar(res.total) + '</b> ' + plural(res.total, 'código', 'códigos') + ' em <b>' + esc(N.fmtNcm(state.prefixo)) + '</b>.';
      } else {
        res.msg = res.total
          ? (r.relaxado ? 'Nenhum código tem todas as palavras de “' + esc(state.q) + '”. Mostrando <b>' + milhar(res.total) + '</b> com pelo menos uma. Tente menos palavras ou um nome mais genérico.' : '<b>' + milhar(res.total) + '</b> ' + plural(res.total, 'resultado', 'resultados') + ' para “' + esc(state.q) + '”.')
          : '<b>Nada encontrado para “' + esc(state.q) + '”.</b> Tente menos palavras, o nome genérico do produto (“telefone” em vez da marca) ou parte do código.';
      }
      if (!state.prefixo && res.total > 8 && r.modo === 'texto') res.pos = N.posicoes(idx, r.rows, 8);
    } else if (state.tab === 'cfop') {
      var ic = data.cfop; res.idx = ic;
      if (state.atalho) {
        var at = N.atalhoPorId(state.atalho);
        res.rows = N.resolverAtalho(ic, at).filter(function (i) { return passaCfop(ic.items[i]); });
        res.total = res.rows.length;
        res.msg = res.total ? '<b>' + res.total + '</b> ' + plural(res.total, 'código', 'códigos') + ' para “' + esc(at.nome) + '”. Para outro estado, use o código com o mesmo final iniciado em 6 (ou 2, nas entradas); para o exterior, 7 (ou 3).' : 'Nenhum código do atalho passa pelos filtros escolhidos.';
      } else {
        var rc = N.buscarCfop(ic, state.q, { dir: state.dir, abr: state.abr, soNfe: state.soNfe });
        res.rows = rc.rows; res.total = rc.total;
        if (rc.modo === 'vazio') res.msg = '<b>' + milhar(res.total) + '</b> códigos na tabela do CFOP' + (state.dir || state.abr || state.soNfe ? ' com os filtros escolhidos' : '') + '. Use a busca ou um atalho para chegar mais rápido.';
        else if (rc.modo === 'codigo') res.msg = res.total ? '<b>' + milhar(res.total) + '</b> ' + plural(res.total, 'código começa', 'códigos começam') + ' com <b>' + esc(rc.digitos.length > 1 ? N.fmtCfop(rc.digitos) : rc.digitos) + '</b>.' : '<b>O CFOP ' + esc(rc.digitos) + ' não consta na tabela.</b> Confira os dígitos ou busque pela descrição.';
        else res.msg = res.total ? (rc.relaxado ? 'Nenhum código tem todas as palavras de “' + esc(state.q) + '”. Mostrando <b>' + res.total + '</b> com pelo menos uma.' : '<b>' + milhar(res.total) + '</b> ' + plural(res.total, 'resultado', 'resultados') + ' para “' + esc(state.q) + '”.') : '<b>Nada encontrado para “' + esc(state.q) + '”.</b> Tente uma palavra só (“devolução”, “remessa”, “conserto”) ou o código.';
      }
    }
    return res;
  }
  function passaCfop(it) {
    return (!state.dir || it.dir === state.dir) && (!state.abr || it.abr === state.abr) && (!state.soNfe || it.ind.nfe);
  }

  function renderFavoritos() {
    var termo = N.norm(state.q);
    var itens = [];
    favs.forEach(function (k) {
      var partes = k.split(':'), tipo = partes[0], cod = partes[1];
      var idx = data[tipo];
      if (!idx) return;
      var i = idx.byCode.get(cod);
      if (i === undefined) return;
      var it = idx.items[i];
      var texto = tipo === 'ncm' ? it.hay : it.hay;
      if (termo && texto.indexOf(termo) === -1 && it.code.indexOf(termo.replace(/ /g, '')) === -1) return;
      itens.push({ tipo: tipo, idx: idx, i: i });
    });
    return itens;
  }

  function renderizar(reiniciar) {
    renderFiltros();
    renderAtalhos();
    atualizarContagemFav();
    var tipos = state.tab === 'fav' ? ['ncm', 'cfop'] : [state.tab];
    var faltando = tipos.filter(function (t) { return !data[t] && (state.tab !== 'fav' || favsDe(t) > 0); });
    els.pos.hidden = true; els.pos.innerHTML = '';
    els.mais.hidden = true;
    if (faltando.length) {
      els.status.innerHTML = '';
      var t0 = faltando[0];
      var temConsulta = state.tab === 'fav' || state.q || state.atalho || state.prefixo;
      if (erro[t0]) els.lista.innerHTML = mensagemErro(t0);
      else if (!temConsulta) els.lista.innerHTML = exemplos(state.tab === 'ncm' ? EXEMPLOS_NCM : EXEMPLOS_CFOP, state.tab);
      else {
        els.lista.innerHTML = mensagemCarregando(t0);
        if (!carregando[t0]) carregar(t0).then(function () { renderizar(false); }, function () { renderizar(false); });
      }
      els.aviso.hidden = true;
      var ac0 = $('nc-fav-acoes'); if (ac0) ac0.hidden = true;
      atualizarVersao();
      return;
    }
    var itens = [], msg = '', vazio = false;
    if (state.tab === 'fav') {
      itens = renderFavoritos();
      msg = favs.length ? (itens.length ? '<b>' + itens.length + '</b> ' + plural(itens.length, 'item guardado', 'itens guardados') + ' neste navegador.' : 'Nenhum favorito corresponde ao filtro.') : '';
      vazio = !favs.length;
    } else {
      var res = aplicarBusca();
      msg = res.msg; vazio = !!res.vazio;
      itens = res.rows.map(function (i) { return { tipo: state.tab, idx: res.idx, i: i }; });
      if (res.pos && res.pos.length) {
        els.pos.hidden = false;
        els.pos.innerHTML = '<p class="nc-rotulo">Posições com mais resultados (clique para filtrar)</p><div class="nc-chips">' + res.pos.map(function (p) { return '<button type="button" class="nc-chip" data-act="posicao" data-v="' + p.code + '"><b>' + N.fmtNcm(p.code) + '</b> ' + esc(encurtar(curto(p.desc), 58)) + ' <span class="nc-qtd">' + p.count + '</span></button>'; }).join('') + '</div>';
      }
    }
    els.status.innerHTML = msg;
    var base = [state.tab, state.nivel, state.cap, state.prefixo, state.dir, state.abr, state.soNfe, state.atalho, favs.length].join('|');
    var chave = base + '|' + state.q;
    var antes = (!reiniciar && chave === ultimo.chave) ? ultimo.quantidade : 0;
    var animarTudo = base !== ultimo.base;
    var mostrar = Math.min(itens.length, state.mostrar);
    var h = '';
    if (vazio && state.tab === 'ncm') h = exemplos(EXEMPLOS_NCM, 'ncm');
    else if (vazio && state.tab === 'cfop') h = exemplos(EXEMPLOS_CFOP, 'cfop');
    else if (state.tab === 'fav' && !favs.length) h = '<li class="nc-aviso-li"><div class="nc-vazio"><p><b>Você ainda não guardou nenhum código.</b> Use o botão “Guardar” em qualquer resultado para montar sua lista de NCM e CFOP mais usados. Ela fica só neste navegador.</p></div></li>';
    else for (var k = 0; k < mostrar; k++) {
      var e = itens[k];
      var novo = k >= antes && (animarTudo || antes > 0);
      h += e.tipo === 'ncm' ? cartaoNcm(e.idx, e.i, novo, k - antes) : cartaoCfop(e.idx, e.i, novo, k - antes);
    }
    els.lista.innerHTML = h;
    ultimo = { chave: chave, base: base, quantidade: mostrar };
    if (itens.length > mostrar) {
      els.mais.hidden = false;
      els.mais.textContent = 'Mostrar mais ' + Math.min(PASSO, itens.length - mostrar) + ' (faltam ' + milhar(itens.length - mostrar) + ')';
    }
    els.aviso.hidden = state.tab !== 'fav' || !favs.length;
    if (state.tab === 'fav') mostrarAcoesFav(itens);
    else { var ac = $('nc-fav-acoes'); if (ac) ac.hidden = true; }
    atualizarVersao();
  }

  function favsDe(tipo) { return favs.filter(function (k) { return k.indexOf(tipo + ':') === 0; }).length; }
  function atualizarContagemFav() { els.favCount.textContent = String(favs.length); }
  function mostrarAcoesFav(itens) {
    var ac = $('nc-fav-acoes');
    if (!ac) return;
    ac.hidden = !itens.length;
    ac.dataset.n = String(itens.length);
  }
  function atualizarVersao() {
    var partes = [];
    if (state.tab !== 'cfop') {
      var m = data.ncm && data.ncm.meta;
      partes.push('<b>NCM:</b> ' + (m ? esc(m.ato) + ', ' + esc(m.vigencia.charAt(0).toLowerCase() + m.vigencia.slice(1)) + ' · ' + milhar(m.total) + ' códigos (' + milhar(m.total8) + ' NCM de 8 dígitos). Fonte: Portal Único Siscomex.' : app.getAttribute('data-ncm-txt')));
    }
    if (state.tab !== 'ncm') {
      var c = data.cfop && data.cfop.meta;
      partes.push('<b>CFOP:</b> ' + (c ? 'tabela do Portal Nacional da NF-e, ' + esc(c.versao) + ' · ' + milhar(c.total) + ' códigos.' : app.getAttribute('data-cfop-txt')));
    }
    els.versao.innerHTML = partes.join(' ') + ' Dados importados em ' + formatarData((data.ncm && data.ncm.meta.importado) || app.getAttribute('data-importado')) + '. Para consulta: confira a tabela vigente antes de emitir.';
  }

  // ---------- Ações ----------
  function copiar(texto, botao) {
    function ok() {
      toast('Copiado: ' + (texto.length > 60 ? texto.slice(0, 57) + '…' : texto));
      if (botao) {
        var antigo = botao.getAttribute('data-rot') || botao.textContent;
        botao.setAttribute('data-rot', antigo);
        botao.textContent = 'Copiado ✓'; botao.classList.add('is-copiado');
        window.setTimeout(function () { botao.textContent = antigo; botao.classList.remove('is-copiado'); }, 1400);
      }
    }
    function fallback() {
      var t = document.createElement('textarea');
      t.value = texto; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      var certo = false;
      try { certo = document.execCommand('copy'); } catch (e) { certo = false; }
      document.body.removeChild(t);
      if (certo) ok(); else toast('Não foi possível copiar. Selecione e copie manualmente.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(texto).then(ok, fallback);
    else fallback();
  }
  var toastTimer = 0;
  function toast(msg) {
    els.toast.textContent = msg; els.toast.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { els.toast.classList.remove('is-on'); }, 2200);
  }
  function alternarFav(chave) {
    var p = favs.indexOf(chave);
    if (p === -1) favs.push(chave); else favs.splice(p, 1);
    var salvou = N.gravarFavs(safeStorage(), favs);
    if (!salvou) toast('Seu navegador bloqueou o armazenamento: os favoritos valem só até fechar esta página.');
    else toast(p === -1 ? 'Guardado nos favoritos' : 'Removido dos favoritos');
    atualizarContagemFav();
    if (state.tab === 'fav') renderizar(true);
    else {
      var botoes = els.lista.querySelectorAll('[data-act="fav"][data-k="' + chave + '"]');
      Array.prototype.forEach.call(botoes, function (b) {
        var on = favs.indexOf(chave) !== -1;
        b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.firstChild.textContent = on ? '★' : '☆'; b.lastChild.textContent = on ? 'Guardado' : 'Guardar';
      });
    }
  }
  function exportarFavoritos(modo) {
    var linhas = [['tipo', 'codigo', 'descricao']];
    favs.forEach(function (k) {
      var p = k.split(':'), idx = data[p[0]];
      if (!idx) return;
      var i = idx.byCode.get(p[1]);
      if (i === undefined) return;
      var it = idx.items[i];
      linhas.push([p[0].toUpperCase(), p[0] === 'ncm' ? N.fmtNcm(it.code) : N.fmtCfop(it.code), p[0] === 'ncm' ? it.desc : it.titulo]);
    });
    if (modo === 'copiar') {
      copiar(linhas.slice(1).map(function (l) { return l[0] + ' ' + l[1] + ' - ' + l[2]; }).join('\n'));
      return;
    }
    var csv = '\ufeff' + linhas.map(function (l) { return l.map(N.csvEscape).join(';'); }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'favoritos-ncm-cfop.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function definirBusca(texto, tab) {
    if (tab && tab !== state.tab) { carregarAba(tab); selecionarAba(tab); state.q = texto; buscas[tab] = texto; els.q.value = texto; state.atalho = ''; renderizar(true); }
    else { state.q = texto; state.atalho = ''; els.q.value = texto; atualizarBotaoLimpar(); state.mostrar = PASSO; renderizar(true); }
    gravarUrl();
  }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!b || !app.contains(b)) return;
    var act = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    if (act === 'copiar') copiar(v, b);
    else if (act === 'fav') alternarFav(b.getAttribute('data-k'));
    else if (act === 'exemplo') { carregarAba(state.tab); definirBusca(v); els.q.focus(); }
    else if (act === 'atalho') {
      carregarAba('cfop');
      state.atalho = state.atalho === v ? '' : v; state.q = ''; els.q.value = ''; atualizarBotaoLimpar(); state.mostrar = PASSO;
      renderizar(true); gravarUrl();
      if (state.atalho) { var alvo = $('nc-status'); if (alvo && alvo.scrollIntoView && window.innerWidth < 900) alvo.scrollIntoView({ block: 'start', behavior: reduzMovimento() ? 'auto' : 'smooth' }); }
    }
    else if (act === 'posicao') { state.prefixo = v; state.cap = ''; state.q = ''; els.q.value = ''; atualizarBotaoLimpar(); state.nivel = '8'; state.mostrar = PASSO; renderizar(true); gravarUrl(); app.scrollIntoView({ block: 'start', behavior: reduzMovimento() ? 'auto' : 'smooth' }); }
    else if (act === 'cfop') { state.atalho = ''; state.q = v; els.q.value = v; atualizarBotaoLimpar(); state.mostrar = PASSO; renderizar(true); gravarUrl(); }
    else if (act === 'tentar') { erro[v] = false; carregando[v] = null; renderizar(false); carregar(v).then(function () { renderizar(false); }, function () { renderizar(false); }); }
    else if (act === 'fav-csv') exportarFavoritos('csv');
    else if (act === 'fav-copiar') exportarFavoritos('copiar');
    else if (act === 'fav-limpar') { if (window.confirm('Remover todos os favoritos deste navegador?')) { favs = []; N.gravarFavs(safeStorage(), favs); renderizar(true); } }
  });
  function reduzMovimento() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  els.mais.addEventListener('click', function () { state.mostrar += PASSO; renderizar(false); });
  els.q.addEventListener('focus', function () { carregarAba(state.tab); });
  els.q.addEventListener('input', function () {
    atualizarBotaoLimpar();
    window.clearTimeout(debounce);
    debounce = window.setTimeout(function () {
      state.q = els.q.value.slice(0, 120); state.atalho = state.tab === 'cfop' && state.q ? '' : state.atalho; state.mostrar = PASSO;
      if (state.tab !== 'fav' && state.q && !state.prefixo) { /* mantém filtros */ }
      carregarAba(state.tab); renderizar(true); gravarUrl();
    }, 90);
  });
  els.q.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && els.q.value) { ev.preventDefault(); limparBusca(); } });
  els.limpar.addEventListener('click', function () { limparBusca(); els.q.focus(); });
  function limparBusca() { els.q.value = ''; state.q = ''; atualizarBotaoLimpar(); state.mostrar = PASSO; renderizar(true); gravarUrl(); }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var t = ev.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    ev.preventDefault(); els.q.focus();
  });
  var formulario = els.q.form;
  if (formulario) formulario.addEventListener('submit', function (ev) { ev.preventDefault(); });

  // ---------- Início ----------
  lerUrl();
  tabs.forEach(function (t) { t.disabled = false; });
  selecionarAba(state.tab);
  if (state.q || state.atalho || state.prefixo) carregarAba(state.tab);
  app.classList.add('is-pronto');
})();
