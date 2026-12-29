/* Consulta de NCM e CFOP: lógica de busca, sem DOM. Usada por consulta-ncm-cfop-ui.js e testada em Node
   (node tests/consulta-ncm-cfop.test.js). Os dados vêm de /ferramentas/consulta-ncm-cfop/dados/*.json. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NcmCfop = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Texto ----------
  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  var STOP = { de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, o: 1, a: 1, os: 1, as: 1, para: 1, com: 1, em: 1, um: 1, uma: 1, por: 1, sem: 1, no: 1, na: 1 };

  // ---------- Códigos ----------
  function fmtNcm(code) {
    var n = code.length;
    if (n <= 2) return code;
    if (n === 4) return code.slice(0, 2) + '.' + code.slice(2);
    if (n === 5 || n === 6) return code.slice(0, 4) + '.' + code.slice(4);
    if (n === 7) return code.slice(0, 4) + '.' + code.slice(4, 6) + '.' + code.slice(6);
    return code.slice(0, 4) + '.' + code.slice(4, 6) + '.' + code.slice(6);
  }
  function fmtCfop(code) { return code.slice(0, 1) + '.' + code.slice(1); }
  var NIVEIS = { c: 'Capítulo', p: 'Posição', s: 'Subposição', i: 'Item', n: 'NCM' };
  var NIVEL_LONGO = { c: 'Capítulo (2 dígitos)', p: 'Posição (4 dígitos)', s: 'Subposição', i: 'Item', n: 'NCM completo (8 dígitos)' };
  function nivelDe(code) {
    var n = code.length;
    return n === 2 ? 'c' : n === 4 ? 'p' : n === 5 || n === 6 ? 's' : n === 7 ? 'i' : 'n';
  }

  // Seções do Sistema Harmonizado (agrupam os capítulos da NCM). Nomes abreviados.
  var SECOES = [
    ['I', 1, 5, 'Animais vivos e produtos do reino animal'],
    ['II', 6, 14, 'Produtos do reino vegetal'],
    ['III', 15, 15, 'Gorduras e óleos animais ou vegetais; ceras'],
    ['IV', 16, 24, 'Alimentos, bebidas, álcool, vinagres, fumo e sucedâneos'],
    ['V', 25, 27, 'Produtos minerais'],
    ['VI', 28, 38, 'Produtos das indústrias químicas ou conexas'],
    ['VII', 39, 40, 'Plásticos e borracha, e suas obras'],
    ['VIII', 41, 43, 'Peles, couros, peleteria e obras; artigos de viagem'],
    ['IX', 44, 46, 'Madeira, carvão vegetal, cortiça, espartaria e cestaria'],
    ['X', 47, 49, 'Pastas de madeira, papel e suas obras'],
    ['XI', 50, 63, 'Matérias têxteis e suas obras'],
    ['XII', 64, 67, 'Calçados, chapéus, guarda-chuvas, penas e flores artificiais'],
    ['XIII', 68, 70, 'Obras de pedra, gesso, cimento; cerâmica; vidro'],
    ['XIV', 71, 71, 'Pérolas, pedras e metais preciosos; bijuterias; moedas'],
    ['XV', 72, 83, 'Metais comuns e suas obras'],
    ['XVI', 84, 85, 'Máquinas e aparelhos, material elétrico e suas partes'],
    ['XVII', 86, 89, 'Material de transporte'],
    ['XVIII', 90, 92, 'Instrumentos de óptica, medida, médico-cirúrgicos; relojoaria; música'],
    ['XIX', 93, 93, 'Armas e munições'],
    ['XX', 94, 96, 'Mercadorias e produtos diversos (móveis, brinquedos, etc.)'],
    ['XXI', 97, 97, 'Objetos de arte, de coleção e antiguidades']
  ];
  function secaoDe(cap) {
    var c = parseInt(cap, 10);
    for (var i = 0; i < SECOES.length; i++) if (c >= SECOES[i][1] && c <= SECOES[i][2]) return { num: SECOES[i][0], nome: SECOES[i][3] };
    return null;
  }

  // ---------- Termos populares -> como a NCM escreve ----------
  // Cada chave vira uma alternativa de busca (a pesquisa continua só no texto da tabela oficial).
  // Um '=' no começo da lista faz a busca usar só as alternativas (a palavra sozinha traria muito ruído).
  var ALIASES = {
    notebook: ['processamento de dados portateis'], laptop: ['processamento de dados portateis'],
    computador: ['processamento de dados'], desktop: ['processamento de dados'],
    celular: ['telefones celulares', 'telefones inteligentes'], smartphone: ['telefones inteligentes'],
    tv: ['=', 'receptores de televisao'], televisor: ['receptores de televisao'],
    geladeira: ['refrigeradores'], refrigerador: ['refrigeradores'], freezer: ['congeladores'],
    microondas: ['micro ondas'], 'ar condicionado': ['ar condicionado'],
    sapato: ['calcado'], tenis: ['calcado para esporte'],
    sofa: ['assentos exceto os da posicao'], cadeira: ['assentos giratorios', 'assentos exceto os da posicao'],
    'cadeira escritorio': ['assentos giratorios'], 'cadeira gamer': ['assentos giratorios'],
    colchao: ['colchoes'], carregador: ['carregadores de acumuladores', 'conversores estaticos'],
    fone: ['=', 'fones de ouvido'], headset: ['fones de ouvido'],
    pendrive: ['dispositivos de armazenamento de dados nao volateis'], ssd: ['estado solido'],
    mouse: ['unidades de entrada'], teclado: ['unidades de entrada'], roteador: ['aparelhos para comunicacao em rede'],
    led: ['diodos emissores de luz'], pilha: ['pilhas'], bateria: ['acumuladores eletricos', 'pilhas'],
    cabo: ['condutores eletricos'], refrigerante: ['bebidas nao alcoolicas'],
    frango: ['gallus domesticus', 'galos e de galinhas'], pao: ['=', 'paes', 'produtos de padaria'],
    moto: ['=', 'motocicletas'], carro: ['=', 'automoveis'], automovel: ['automoveis'], caminhao: ['veiculos automoveis para transporte de mercadorias'],
    shampoo: ['xampus'], sabonete: ['saboes'], remedio: ['medicamentos'], racao: ['alimentacao de animais'],
    joia: ['joalheria'], sacola: ['sacos']
  };

  // ---------- Consulta ----------
  // Cada termo digitado vira uma lista de alternativas; cada alternativa é uma lista de palavras que precisam aparecer.
  function termoParaAlternativas(t) {
    var a = ALIASES[t], soAlias = a && a[0] === '=', alts = [];
    if (!soAlias) {
      alts.push({ w: [t], peso: 1 });
      if (t.length > 3 && t.slice(-1) === 's') alts.push({ w: [t.slice(0, -1)], peso: 0.9 });
      if (t.length > 4 && t.slice(-2) === 'es') alts.push({ w: [t.slice(0, -2)], peso: 0.8 });
      if (t.length > 4 && t.slice(-3) === 'oes') alts.push({ w: [t.slice(0, -3) + 'ao'], peso: 0.8 });
    }
    if (a) for (var i = soAlias ? 1 : 0; i < a.length; i++) alts.push({ w: [], ph: a[i], peso: 1.2 });
    return alts;
  }

  function casa(hay, w) {
    // ' ' + texto + ' ': a palavra digitada vale como início de palavra (cadeira acha cadeiras); até 2 letras, só inteira
    if (w.length <= 2) return hay.indexOf(' ' + w + ' ') !== -1;
    return hay.indexOf(' ' + w) !== -1;
  }
  function casaAlt(hay, alt) {
    if (alt.ph !== undefined) return hay.indexOf(alt.ph) !== -1;
    for (var i = 0; i < alt.w.length; i++) if (!casa(hay, alt.w[i])) return false;
    return true;
  }

  function interpretar(q) {
    var raw = String(q == null ? '' : q).trim();
    var soCodigo = /^[0-9.\-\/\s]+$/.test(raw) && /[0-9]/.test(raw);
    if (soCodigo) return { modo: 'codigo', digitos: raw.replace(/[^0-9]/g, ''), termos: [] };
    var palavras = norm(raw).split(' ').filter(Boolean);
    var uteis = palavras.filter(function (p) { return !STOP[p]; });
    if (!uteis.length) uteis = palavras;
    // frases com alias de duas palavras ("ar condicionado")
    var textoNorm = uteis.join(' ');
    var termos = [];
    var usadas = {};
    Object.keys(ALIASES).forEach(function (k) {
      if (k.indexOf(' ') !== -1 && (' ' + textoNorm + ' ').indexOf(' ' + k + ' ') !== -1) {
        k.split(' ').forEach(function (p) { usadas[p] = 1; });
        termos.push({ txt: k, alts: [{ w: k.split(' '), peso: 1 }].concat(ALIASES[k].filter(function (a) { return a !== '='; }).map(function (a) { return { w: [], ph: a, peso: 1.2 }; })) });
      }
    });
    uteis.forEach(function (p) { if (!usadas[p]) termos.push({ txt: p, alts: termoParaAlternativas(p) }); });
    return { modo: termos.length ? 'texto' : 'vazio', digitos: '', termos: termos };
  }

  // ---------- Relevância ----------
  // Quanto a descrição de UM nível (posição, subposição, item) fala do termo:
  // começa com ele > traz a palavra inteira (ou plural) > só começa parecido (computador / computadorizado).
  function forcaNoTexto(own, alt) {
    var alvos = alt.ph !== undefined ? [alt.ph] : alt.w, menor = 99;
    for (var i = 0; i < alvos.length; i++) {
      var w = alvos[i], p = own.indexOf(' ' + w);
      if (p === -1) return 0;
      var f = 0;
      while (p !== -1) {
        var resto = own.slice(p + 1 + w.length), inteira = /^(s|es)? /.test(resto) || alt.ph !== undefined;
        f = Math.max(f, inteira ? (p === 0 ? 10 : 6) : (p === 0 ? 4 : 2));
        p = own.indexOf(' ' + w, p + 1);
      }
      if (f < menor) menor = f;
    }
    return menor;
  }
  // Pontos de um termo no item, olhando a própria descrição e as dos níveis acima.
  // -1 = não casa; 0 = só o título do capítulo casa (não descreve o produto).
  function pontuarTermo(it, term, items) {
    var melhor = -1;
    for (var j = 0; j < term.alts.length; j++) {
      var alt = term.alts[j];
      if (!casaAlt(it.hay, alt)) continue;
      var s = 0, no = it, dist = 0;
      while (no) {
        if (no.lvl !== 'c' || no === it) {
          var f = forcaNoTexto(no.own, alt);
          if (f) s = Math.max(s, f - dist * 0.5);
        }
        dist++;
        no = items && no.parent >= 0 ? items[no.parent] : null;
      }
      s *= alt.peso;
      if (s > melhor) melhor = s;
    }
    return melhor;
  }

  // Códigos mais usados no dia a dia para cada busca, em ordem. É uma lista editorial: só muda a ordem
  // de códigos que já casaram com a busca, nunca acrescenta um código que a tabela oficial não relaciona.
  var COMUNS_NCM = {
    notebook: ['84713012', '84713019'], laptop: ['84713012', '84713019'], computador: ['84713012', '84713019', '84715010', '84714100'],
    desktop: ['84715010', '84714100'], celular: ['85171300'], tv: ['85287200'], televisao: ['85287200'], televisor: ['85287200'], monitor: ['85285200'],
    mouse: ['84716053'], teclado: ['84716052'], impressora: ['84433299'], bateria: ['85076000', '85071090', '85071010'], cabo: ['85444200', '85444900'],
    carregador: ['85044010'], pendrive: ['85235190'], fone: ['85183000'], led: ['85395200'], lampada: ['85395200'],
    geladeira: ['84181000', '84182100'], refrigerador: ['84181000', '84182100'],
    cafe: ['09012100', '09011110', '21011110', '09012200'], arroz: ['10063021', '10063011'], feijao: ['07133319', '07133399', '07133590'],
    leite: ['04012010', '04011010', '04022110'], queijo: ['04061010', '04069020', '04069030'], manteiga: ['04051000'], iogurte: ['04032000'], ovo: ['04072100'],
    acucar: ['17019900', '17011400'], sal: ['25010020'], oleo: ['15079011'], 'oleo soja': ['15079011'], milho: ['10059010'], soja: ['12019000', '15079011'],
    farinha: ['11010010'], 'farinha trigo': ['11010010'], chocolate: ['18063210', '18063110', '18069000'], biscoito: ['19053100', '19059020'], bolacha: ['19053100', '19059020'],
    pao: ['19059010', '19059090'], carne: ['02013000', '02023000'], frango: ['02071411', '02071412', '02071300'],
    agua: ['22011000', '22021000'], refrigerante: ['22021000'], cerveja: ['22030000'], vinho: ['22042100'],
    perfume: ['33030010', '33030020'], shampoo: ['33051000'], sabonete: ['34011190'], gasolina: ['27101259'], diesel: ['27101921'],
    camiseta: ['61091000', '61099000'], camisa: ['62052000'], calca: ['62034200', '62046200'], sapato: ['64039990', '64029990'], calcado: ['64039990', '64029990'], tenis: ['64041100', '64021900'],
    pneu: ['40111000', '40112090', '40114000'], carro: ['87032210', '87032310'], automovel: ['87032210', '87032310'], moto: ['87112010', '87112020'], bicicleta: ['87120010'],
    parafuso: ['73181500', '73181200', '73181400'], cimento: ['25232910'], tijolo: ['69041000'],
    cadeira: ['94017100', '94018000', '94013900', '94016100'], sofa: ['94016100'], colchao: ['94042100'], livro: ['49019900'], caderno: ['48202000']
  };
  var COMUNS_CFOP = ['5102', '6102', '5101', '6101', '5405', '6108', '1102', '2102', '1101', '2101', '5202', '6202', '1202', '2202', '5152', '6152', '5910', '6910', '5915', '6915', '5949', '6949', '1556', '2556', '1949', '2949'];

  function comunsDaBusca(p) {
    var chave = p.termos.map(function (t) { return t.txt; }).join(' '), cand = [chave];
    if (/oes$/.test(chave)) cand.push(chave.slice(0, -3) + 'ao');
    if (/ns$/.test(chave)) cand.push(chave.slice(0, -2) + 'm');
    if (/es$/.test(chave)) cand.push(chave.slice(0, -2));
    if (/s$/.test(chave)) cand.push(chave.slice(0, -1));
    for (var i = 0; i < cand.length; i++) if (Object.prototype.hasOwnProperty.call(COMUNS_NCM, cand[i])) return COMUNS_NCM[cand[i]];
    return [];
  }
  function semLigacao(t) { return ' ' + t.trim().split(' ').filter(function (w) { return !STOP[w]; }).join(' ') + ' '; }

  // Ordena: códigos mais comuns da busca, depois relevância da descrição e, em empate, a ordem da tabela.
  function ordenarPorRelevancia(items, passa, p, comuns, todos) {
    var pont = [], frase = p.termos.length > 1 ? ' ' + p.termos.map(function (t) { return t.txt; }).join(' ') : '';
    var minimo = todos ? p.termos.length : Math.max(1, Math.ceil(p.termos.length / 2));
    for (var j = 0; j < items.length; j++) {
      if (!passa(items[j])) continue;
      var n = 0, tot = 0, soCapitulo = false;
      for (var i = 0; i < p.termos.length; i++) {
        var s = pontuarTermo(items[j], p.termos[i], items);
        if (s < 0) { if (todos) break; continue; }
        n++; tot += s;
        if (s === 0) soCapitulo = true;
      }
      if (n < minimo) continue;
      if (frase) {
        // a frase inteira, na ordem digitada: no começo da descrição vale mais que no meio
        var no = items[j], d = 0;
        while (no) {
          var pos = no.lvl === 'c' && no !== items[j] ? -1 : semLigacao(no.own).indexOf(frase);
          if (pos !== -1) { tot += (pos === 0 ? 20 : 8) - d; break; }
          d++; no = no.parent >= 0 ? items[no.parent] : null;
        }
      }
      var c = comuns.indexOf(items[j].code);
      pont.push({ j: j, n: n, s: tot, cap: soCapitulo, c: c === -1 ? 999 : c });
    }
    // Item que só casa pelo título do capítulo sai da lista quando há resultado que descreve o produto.
    var bons = pont.filter(function (e) { return !e.cap; });
    if (bons.length) pont = bons;
    return pont;
  }
  function indices(pont) { return pont.map(function (e) { return e.j; }); }

  // ---------- NCM ----------
  function criarNcm(payload) {
    var d = payload.d, items = new Array(d.length), byCode = new Map();
    var atos = payload.m.atos || [];
    for (var i = 0; i < d.length; i++) {
      var code = d[i][0], own = ' ' + norm(d[i][1]) + ' ';
      var it = { i: i, code: code, desc: d[i][1], ato: atos[d[i][2] || 0] || '', lvl: nivelDe(code), parent: -1, own: own, hay: own, filhos: 0 };
      for (var k = code.length - 1; k >= 2; k--) {
        var pi = byCode.get(code.slice(0, k));
        if (pi !== undefined) { it.parent = pi; break; }
      }
      if (it.parent >= 0) { it.hay = own + items[it.parent].hay; items[it.parent].filhos++; }
      items[i] = it;
      byCode.set(code, i);
    }
    return { items: items, byCode: byCode, meta: payload.m };
  }

  function caminho(idx, i) {
    var out = [], cur = i;
    while (cur >= 0) { out.unshift(idx.items[cur]); cur = idx.items[cur].parent; }
    return out;
  }

  // opts: nivel ('8' | 'todos'), capitulo ('01'..), prefixo (dígitos)
  function buscarNcm(idx, q, opts) {
    opts = opts || {};
    var items = idx.items, p = interpretar(q), out = [], exato = -1;
    var soFolhas = opts.nivel !== 'todos';
    var pref = opts.prefixo || '';
    var cap = opts.capitulo || '';
    function passa(it) {
      if (soFolhas && it.lvl !== 'n') return false;
      if (cap && it.code.slice(0, 2) !== cap) return false;
      if (pref && it.code.indexOf(pref) !== 0) return false;
      return true;
    }
    if (p.modo === 'codigo') {
      var dg = p.digitos;
      if (dg.length > 8) dg = dg.slice(0, 8);
      if (idx.byCode.has(dg)) exato = idx.byCode.get(dg);
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.code.indexOf(dg) !== 0 || !passa(it)) continue;
        if (i === exato) continue;
        out.push(i);
      }
      return { modo: 'codigo', digitos: dg, rows: out, exato: exato, total: out.length + (exato >= 0 ? 1 : 0) };
    }
    if (p.modo === 'vazio') {
      if (pref) {
        for (var a = 0; a < items.length; a++) if (passa(items[a]) && !(a === idx.byCode.get(pref))) out.push(a);
        return { modo: 'prefixo', digitos: pref, rows: out, exato: idx.byCode.has(pref) ? idx.byCode.get(pref) : -1, total: out.length };
      }
      return { modo: 'vazio', rows: [], exato: -1, total: 0 };
    }
    var comuns = comunsDaBusca(p);
    var ord = function (x, y) { return y.n - x.n || x.c - y.c || y.s - x.s || x.j - y.j; };
    out = indices(ordenarPorRelevancia(items, passa, p, comuns, true).sort(ord));
    if (!out.length && p.termos.length > 1) {
      out = indices(ordenarPorRelevancia(items, passa, p, comuns, false).sort(ord));
      return { modo: 'texto', relaxado: true, rows: out, exato: -1, total: out.length };
    }
    return { modo: 'texto', rows: out, exato: -1, total: out.length };
  }

  // Posições (4 dígitos) mais presentes nos resultados, para refinar a busca.
  function posicoes(idx, rows, max) {
    var cont = new Map();
    for (var i = 0; i < rows.length; i++) {
      var c = idx.items[rows[i]].code;
      if (c.length < 4) continue;
      var p4 = c.slice(0, 4);
      cont.set(p4, (cont.get(p4) || 0) + 1);
    }
    var arr = Array.from(cont.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }).slice(0, max || 8);
    return arr.map(function (e) { var ix = idx.byCode.get(e[0]); return { code: e[0], count: e[1], desc: ix === undefined ? '' : idx.items[ix].desc }; });
  }

  // Confere um NCM de 8 dígitos: 'valido' | 'inexistente' | 'formato'
  function conferirNcm(idx, texto) {
    var dg = String(texto || '').replace(/[^0-9]/g, '');
    if (dg.length !== 8) return { status: 'formato', digitos: dg };
    var ix = idx.byCode.get(dg);
    if (ix === undefined) {
      var vizinhos = [];
      for (var k = 7; k >= 4 && !vizinhos.length; k--) {
        var pref = dg.slice(0, k);
        for (var i = 0; i < idx.items.length && vizinhos.length < 6; i++) {
          var it = idx.items[i];
          if (it.lvl === 'n' && it.code.indexOf(pref) === 0) vizinhos.push(i);
        }
      }
      return { status: 'inexistente', digitos: dg, vizinhos: vizinhos };
    }
    return { status: idx.items[ix].lvl === 'n' ? 'valido' : 'formato', digitos: dg, item: ix };
  }

  // ---------- CFOP ----------
  var IND_NOMES = ['nfe', 'comunica', 'transp', 'devol', 'retor', 'anula', 'remes', 'comb', 'exc'];
  var ABR = { 1: 'estado', 5: 'estado', 2: 'fora', 6: 'fora', 3: 'exterior', 7: 'exterior' };
  var ABR_NOME = { estado: 'Dentro do estado', fora: 'Fora do estado', exterior: 'Exterior' };

  function criarCfop(payload) {
    var items = [], byCode = new Map();
    payload.d.forEach(function (r, i) {
      var c = r[0], d1 = parseInt(c[0], 10);
      var ind = {};
      IND_NOMES.forEach(function (n, k) { ind[n] = parseInt(r[3][k], 10) || 0; });
      var it = {
        i: i, code: c, lvl: 'n', parent: -1, titulo: r[1], descricao: r[2], ind: ind, inicio: r[4] || '',
        dir: d1 <= 3 ? 'entrada' : 'saida', abr: ABR[d1] || '',
        tit: ' ' + norm(r[1]) + ' ', hay: ' ' + norm(r[1] + ' ' + r[2]) + ' '
      };
      it.own = it.tit;
      items.push(it);
      byCode.set(c, i);
    });
    return { items: items, byCode: byCode, meta: payload.m };
  }

  var ESPELHO = { 5: '1', 6: '2', 7: '3', 1: '5', 2: '6', 3: '7' };
  function espelhoCfop(idx, code) {
    var c = ESPELHO[code[0]] + code.slice(1);
    return idx.byCode.has(c) ? idx.byCode.get(c) : -1;
  }
  // mesma operação nas outras abrangências (5 -> 6, 7; 1 -> 2, 3)
  function irmaosCfop(idx, code) {
    var d1 = parseInt(code[0], 10), base = d1 <= 3 ? [1, 2, 3] : [5, 6, 7], out = [];
    base.forEach(function (b) {
      if (b === d1) return;
      var c = b + code.slice(1);
      if (idx.byCode.has(c)) out.push(idx.byCode.get(c));
    });
    return out;
  }

  // opts: dir ('entrada'|'saida'), abr ('estado'|'fora'|'exterior'), soNfe (bool)
  function buscarCfop(idx, q, opts) {
    opts = opts || {};
    var items = idx.items, p = interpretar(q), out = [];
    function passa(it) {
      if (opts.dir && it.dir !== opts.dir) return false;
      if (opts.abr && it.abr !== opts.abr) return false;
      if (opts.soNfe && !it.ind.nfe) return false;
      return true;
    }
    if (p.modo === 'codigo') {
      var dg = p.digitos.slice(0, 4), exato = idx.byCode.has(dg) ? idx.byCode.get(dg) : -1;
      for (var i = 0; i < items.length; i++) if (items[i].code.indexOf(dg) === 0 && passa(items[i])) out.push(i);
      return { modo: 'codigo', digitos: dg, rows: out, exato: exato, total: out.length };
    }
    if (p.modo === 'vazio') {
      for (var a = 0; a < items.length; a++) if (passa(items[a])) out.push(a);
      return { modo: 'vazio', rows: out, exato: -1, total: out.length };
    }
    // No CFOP a relevância do título vem antes, e os códigos mais usados desempatam.
    var ord = function (x, y) { return y.n - x.n || y.s - x.s || x.c - y.c || x.j - y.j; };
    out = indices(ordenarPorRelevancia(items, passa, p, COMUNS_CFOP, true).sort(ord));
    if (!out.length && p.termos.length > 1) {
      out = indices(ordenarPorRelevancia(items, passa, p, COMUNS_CFOP, false).sort(ord));
      return { modo: 'texto', relaxado: true, rows: out, exato: -1, total: out.length };
    }
    return { modo: 'texto', rows: out, exato: -1, total: out.length };
  }

  // Marcadores de uso, a partir dos indicadores da tabela oficial.
  function marcasCfop(it) {
    var m = [];
    if (!it.ind.nfe) m.push({ k: 'aviso', t: 'Não é para NF-e' });
    if (it.ind.comunica) m.push({ k: 'info', t: 'Serviço de comunicação' });
    if (it.ind.transp) m.push({ k: 'info', t: 'Serviço de transporte' });
    if (it.ind.devol) m.push({ k: 'info', t: 'Devolução' });
    if (it.ind.retor) m.push({ k: 'info', t: 'Retorno' });
    if (it.ind.remes) m.push({ k: 'info', t: 'Remessa' });
    if (it.ind.anula) m.push({ k: 'info', t: 'Anulação de valores' });
    if (it.ind.comb) m.push({ k: 'info', t: 'Combustíveis e lubrificantes' });
    if (it.ind.exc) m.push({ k: 'info', t: 'Exceção IBS/CBS (indicador da tabela)' });
    return m;
  }

  // Atalhos para operações comuns. Os códigos são os de saída (5) ou de entrada (1) de cada situação.
  var ATALHOS = [
    { id: 'venda', nome: 'Venda', codigos: ['5102', '5101', '5405', '5403', '5401', '5103', '5104'],
      dica: 'O CFOP depende de quem produziu a mercadoria (produção própria ou de terceiros), de onde ela é entregue e de haver substituição tributária. Revenda de mercadoria comprada de terceiros é o 5.102 (dentro do estado) ou 6.102 (outro estado).' },
    { id: 'consumidor', nome: 'Venda a consumidor final de outro estado', codigos: ['6108', '6107', '6102', '6101'],
      dica: 'Para vender a quem não é contribuinte do ICMS em outro estado, a tabela traz códigos próprios (6.107 e 6.108). A tributação do destino (DIFAL) é tratada nos campos de imposto, não no CFOP.' },
    { id: 'devolucao-venda', nome: 'Devolução de venda (cliente devolveu)', codigos: ['1202', '1201', '1411', '1203', '1204'],
      dica: 'Quem recebe a mercadoria de volta registra uma entrada com CFOP de devolução de venda. O cliente que devolve emite a nota de saída com CFOP de devolução de compra (veja o atalho seguinte).' },
    { id: 'devolucao-compra', nome: 'Devolução de compra (devolvo ao fornecedor)', codigos: ['5202', '5201', '5411', '5413', '5208', '5209'],
      dica: 'Quem devolve a mercadoria ao fornecedor emite nota de saída com CFOP de devolução de compra. O fornecedor registra a entrada com o CFOP de devolução de venda.' },
    { id: 'transferencia', nome: 'Transferência entre filiais', codigos: ['5152', '5151', '5409', '5408', '5155', '5156'],
      dica: 'Use quando a mercadoria sai de um estabelecimento da empresa para outro (matriz e filial, por exemplo), sem venda. A entrada na filial usa os códigos 1.151 e 1.152 (ou 2.151 e 2.152 entre estados).' },
    { id: 'bonificacao', nome: 'Bonificação, doação ou brinde', codigos: ['5910', '1910', '5911', '1911'],
      dica: 'Bonificação, doação e brinde têm CFOP próprio (5.910). A amostra grátis tem outro (5.911). Se a bonificação vier junto de uma venda, confira como o contrato e o estado tratam o item na nota.' },
    { id: 'conserto', nome: 'Remessa para conserto', codigos: ['5915', '5916', '1915', '1916'],
      dica: 'Quem envia o bem para conserto emite com 5.915 (6.915 para outro estado). Quem conserta registra a entrada com 1.915 e, na devolução do bem consertado, emite com 5.916. Quem recebeu de volta registra 1.916.' },
    { id: 'demonstracao', nome: 'Demonstração, mostruário ou feira', codigos: ['5912', '5913', '5914', '1912', '1913', '1914'],
      dica: 'A remessa para demonstração, mostruário, treinamento ou feira não é venda: o retorno é feito por nota própria, com o CFOP de retorno correspondente.' },
    { id: 'industrializacao', nome: 'Industrialização por encomenda', codigos: ['5901', '5902', '5903', '1901', '1902', '5124'],
      dica: 'Quem envia matéria-prima para ser industrializada por terceiros usa 5.901. Quem industrializa registra a entrada com 1.901 e emite o serviço com 5.124.' },
    { id: 'consignacao', nome: 'Consignação', codigos: ['5917', '5918', '5113', '5114', '1917', '1918'],
      dica: 'Na remessa em consignação o produto sai sem venda (5.917). A venda só acontece quando o consignatário vende, e a devolução do que sobrou usa 5.918 (nota do consignatário).' },
    { id: 'fora-estabelecimento', nome: 'Venda fora do estabelecimento', codigos: ['5904', '5103', '5104', '1904'],
      dica: 'Para vendas feitas por vendedores externos ou ambulantes, a remessa usa 5.904 e a venda efetiva usa 5.103 ou 5.104.' },
    { id: 'comodato', nome: 'Comodato e locação de bens', codigos: ['5908', '5909', '1908', '1909'],
      dica: 'O envio de bem em comodato ou locação não transfere a propriedade; o retorno usa o CFOP próprio (5.909 quando o bem volta do locatário).' },
    { id: 'deposito', nome: 'Depósito e armazém geral', codigos: ['5905', '5906', '5907', '5934', '1905', '1906'],
      dica: 'Remessa para armazém geral ou depósito fechado, o retorno físico e o retorno simbólico têm códigos distintos. Confira a descrição de cada um.' },
    { id: 'ativo', nome: 'Ativo imobilizado', codigos: ['5551', '5552', '5553', '1551', '1552'],
      dica: 'Venda, transferência ou devolução de bens do imobilizado têm CFOP próprio no grupo 5.55x. Bens de uso e consumo ficam em 5.556 e 5.557.' },
    { id: 'embalagens', nome: 'Embalagens e vasilhames', codigos: ['5920', '5921', '1920', '1921'],
      dica: 'Remessa e devolução de embalagens, bombonas, vasilhames, sacarias e pallets usam CFOP próprio (5.920 e 5.921).' },
    { id: 'entrega-futura', nome: 'Venda para entrega futura', codigos: ['5922', '5116', '5117', '1922'],
      dica: 'Na venda com entrega futura, o faturamento usa 5.922 e a entrega posterior usa 5.116 (produção própria) ou 5.117 (terceiros).' },
    { id: 'baixa', nome: 'Perda, roubo ou baixa de estoque', codigos: ['5927', '5928', '5926', '5949'],
      dica: 'Baixas de estoque por perda, roubo ou deterioração (5.927) e outras situações sem saída física usam códigos de lançamento. Confira se a regra do seu estado exige nota.' },
    { id: 'exportacao', nome: 'Exportação', codigos: ['7101', '7102', '7501', '7127'],
      dica: 'Operações com destinatário no exterior começam com 7. A exportação indireta (empresa comercial exportadora) usa a remessa com fim específico de exportação (5.501 ou 5.502).' },
    { id: 'compra', nome: 'Compra de mercadoria', codigos: ['1102', '1101', '1556', '1551', '2102', '3102'],
      dica: 'O CFOP de compra mostra para que a mercadoria será usada: revenda (1.102), industrialização (1.101), uso e consumo (1.556) ou ativo imobilizado (1.551). Começa com 1 (mesmo estado), 2 (outro estado) ou 3 (exterior).' }
  ];

  function atalhoPorId(id) {
    for (var i = 0; i < ATALHOS.length; i++) if (ATALHOS[i].id === id) return ATALHOS[i];
    return null;
  }
  function resolverAtalho(idx, a) {
    return a.codigos.filter(function (c) { return idx.byCode.has(c); }).map(function (c) { return idx.byCode.get(c); });
  }

  // ---------- Favoritos (chave "ncm:85171300" ou "cfop:5102") ----------
  function chaveFav(tipo, code) { return tipo + ':' + code; }
  function lerFavs(storage) {
    try {
      var v = JSON.parse(storage.getItem('nc-favoritos-v1') || '[]');
      return Array.isArray(v) ? v.filter(function (k) { return typeof k === 'string' && /^(ncm:\d{2,8}|cfop:\d{4})$/.test(k); }) : [];
    } catch (e) { return []; }
  }
  function gravarFavs(storage, lista) {
    try { storage.setItem('nc-favoritos-v1', JSON.stringify(lista)); return true; } catch (e) { return false; }
  }

  // Detecta o tipo pelo texto do link (?q=5.102 sem tipo informado -> CFOP)
  function tipoPelaConsulta(q) { return /^\s*[1-35-7]\.\d{3}\s*$/.test(q || '') ? 'cfop' : 'ncm'; }

  function csvEscape(v) { v = String(v); return /[";\n,]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

  return {
    norm: norm, interpretar: interpretar, fmtNcm: fmtNcm, fmtCfop: fmtCfop, NIVEIS: NIVEIS, NIVEL_LONGO: NIVEL_LONGO, SECOES: SECOES, secaoDe: secaoDe,
    ALIASES: ALIASES, COMUNS_NCM: COMUNS_NCM, COMUNS_CFOP: COMUNS_CFOP, criarNcm: criarNcm, caminho: caminho, buscarNcm: buscarNcm, posicoes: posicoes, conferirNcm: conferirNcm,
    criarCfop: criarCfop, buscarCfop: buscarCfop, espelhoCfop: espelhoCfop, irmaosCfop: irmaosCfop, marcasCfop: marcasCfop,
    ABR_NOME: ABR_NOME, ATALHOS: ATALHOS, atalhoPorId: atalhoPorId, resolverAtalho: resolverAtalho,
    chaveFav: chaveFav, lerFavs: lerFavs, gravarFavs: gravarFavs, tipoPelaConsulta: tipoPelaConsulta, csvEscape: csvEscape
  };
});
