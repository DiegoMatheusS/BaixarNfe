/* Interface da calculadora financeira: teclado desenhado em HTML/CSS e visor LCD de 7 segmentos em SVG. */
(function () {
  'use strict';
  const mount = document.getElementById('fin-calc');
  if (!mount || !window.FinCalc) return;

  const calc = window.FinCalc.create();

  // id, rótulo, f (dourado, em cima), g (azul, na face inferior da tecla), linha, coluna
  const KEYS = [
    ['n', 'n', 'AMORT', '12×', 1, 1], ['i', 'i', 'INT', '12÷', 1, 2], ['pv', 'PV', 'NPV', 'CF₀', 1, 3],
    ['pmt', 'PMT', 'RND', 'CFj', 1, 4], ['fv', 'FV', 'IRR', 'Nj', 1, 5], ['chs', 'CHS', '', 'DATE', 1, 6],
    ['7', '7', '', 'BEG', 1, 7], ['8', '8', '', 'END', 1, 8], ['9', '9', '', 'MEM', 1, 9], ['div', '÷', '', '', 1, 10],
    ['pow', 'yˣ', 'PRICE', '√x', 2, 1], ['inv', '1/x', 'YTM', 'eˣ', 2, 2], ['pctt', '%T', 'SL', 'LN', 2, 3],
    ['delta', 'Δ%', 'SOYD', 'FRAC', 2, 4], ['pct', '%', 'DB', 'INTG', 2, 5], ['eex', 'EEX', '', 'ΔDYS', 2, 6],
    ['4', '4', '', 'D.MY', 2, 7], ['5', '5', '', 'M.DY', 2, 8], ['6', '6', '', 'x̄w', 2, 9], ['mul', '×', '', '', 2, 10],
    ['rs', 'R/S', 'P/R', 'PSE', 3, 1], ['sst', 'SST', 'CLΣ', 'BST', 3, 2], ['rdn', 'R↓', 'PRGM', 'GTO', 3, 3],
    ['xy', 'x≷y', 'FIN', 'x≤y', 3, 4], ['clx', 'CLx', 'REG', 'x=0', 3, 5], ['enter', 'ENTER', 'PREFIX', 'LSTx', 3, 6],
    ['1', '1', '', 'ŷ,r', 3, 7], ['2', '2', '', 'x̂,r', 3, 8], ['3', '3', '', 'n!', 3, 9], ['sub', '−', '', '', 3, 10],
    ['on', 'ON', '', '', 4, 1], ['f', 'f', '', '', 4, 2], ['g', 'g', '', '', 4, 3], ['sto', 'STO', '', '', 4, 4], ['rcl', 'RCL', '', '', 4, 5],
    ['0', '0', '', 'x̄', 4, 7], ['dot', '•', '', 's', 4, 8], ['sigma', 'Σ+', '', 'Σ−', 4, 9], ['add', '+', '', '', 4, 10],
  ];
  const NAMES = {
    n: 'n, número de períodos', i: 'i, taxa por período', pv: 'PV, valor presente', pmt: 'PMT, prestação', fv: 'FV, valor futuro',
    chs: 'CHS, trocar sinal', div: 'dividir', mul: 'multiplicar', sub: 'subtrair', add: 'somar', pow: 'y elevado a x', inv: 'inverso',
    pctt: 'porcentagem do total', delta: 'variação percentual', pct: 'porcentagem', eex: 'EEX', rs: 'R/S', sst: 'SST', rdn: 'rolar pilha para baixo',
    xy: 'trocar x e y', clx: 'limpar x', enter: 'ENTER', on: 'ON', f: 'tecla f, funções douradas', g: 'tecla g, funções azuis',
    sto: 'STO, guardar', rcl: 'RCL, chamar', dot: 'ponto decimal', sigma: 'Σ+, acumular estatística',
  };

  /* ---------- Teclado ---------- */
  const keyboard = mount.querySelector('.fin-keys');
  const frag = document.createDocumentFragment();
  for (const [id, label, gold, blue, row, col] of KEYS) {
    const cell = document.createElement('div');
    cell.className = 'fin-cell' + (id === 'enter' ? ' is-enter' : '');
    cell.style.gridColumn = String(col);
    cell.style.gridRow = id === 'enter' ? '3 / span 2' : String(row);
    if (gold) { const g = document.createElement('span'); g.className = 'fin-gold'; g.textContent = gold; cell.appendChild(g); }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fin-key fin-key-' + id + (/^[0-9]$/.test(id) || id === 'dot' ? ' is-num' : '') + (id === 'f' ? ' is-f' : id === 'g' ? ' is-g' : '');
    btn.dataset.key = id;
    let name = NAMES[id] || label;
    if (gold) name += ', com f: ' + gold;
    if (blue) name += ', com g: ' + blue;
    btn.setAttribute('aria-label', name);
    const face = document.createElement('span'); face.className = 'fin-face'; face.textContent = label; btn.appendChild(face);
    if (blue) { const b = document.createElement('span'); b.className = 'fin-blue'; b.textContent = blue; btn.appendChild(b); }
    cell.appendChild(btn);
    frag.appendChild(cell);
  }
  keyboard.appendChild(frag);

  /* ---------- Visor de 7 segmentos ---------- */
  const SEG_POLY = {
    a: '4,2 20,2 17,5.5 7,5.5', b: '21,3 21,16 18,14 18,6.5', c: '21,19 21,32 18,28 18,21',
    d: '4,32 20,32 17,28.5 7,28.5', e: '3,19 3,32 6,28 6,21', f: '3,3 3,16 6,14 6,6.5',
    g: '4.5,17.5 7,15 17,15 19.5,17.5 17,20 7,20',
  };
  const GLYPH = {
    0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
    '-': 'g', E: 'adefg', r: 'eg', o: 'cdeg', P: 'abefg', ' ': '',
  };
  const CELLS = 11;
  const lcd = mount.querySelector('.fin-digits');
  const cells = [];
  for (let k = 0; k < CELLS; k++) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 30 36');
    svg.setAttribute('class', 'fin-cell-svg');
    svg.setAttribute('aria-hidden', 'true');
    const segs = {};
    for (const [name, pts] of Object.entries(SEG_POLY)) {
      const p = document.createElementNS(NS, 'polygon');
      p.setAttribute('points', pts); p.setAttribute('class', 'sg'); svg.appendChild(p); segs[name] = p;
    }
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', '25.5'); dot.setAttribute('cy', '31.5'); dot.setAttribute('r', '2.1'); dot.setAttribute('class', 'mk');
    const tail = document.createElementNS(NS, 'polygon');
    tail.setAttribute('points', '24,33 27,33 24.5,36 22.5,36'); tail.setAttribute('class', 'mk');
    svg.appendChild(dot); svg.appendChild(tail);
    lcd.appendChild(svg);
    cells.push({ segs, dot, tail });
  }

  function layout(d) {
    const out = Array.from({ length: CELLS }, () => ({ ch: ' ', mark: '' }));
    const parse = (text) => {
      const digits = []; let neg = false;
      for (const ch of text) {
        if (ch === '-') neg = true;
        else if (ch === '.' || ch === ',') { if (digits.length) digits[digits.length - 1].mark = ch; }
        else digits.push({ ch, mark: '' });
      }
      return { digits, neg };
    };
    if (d.kind === 'error') {
      'Error '.split('').forEach((ch, k) => { out[1 + k] = { ch: ch === 'E' ? 'E' : ch === 'r' ? 'r' : ch === 'o' ? 'o' : ' ', mark: '' }; });
      out[7] = { ch: d.text.slice(-1), mark: '' };
      return out;
    }
    if (d.kind === 'prog') {
      out[1].ch = d.line[0]; out[2].ch = d.line[1]; out[3].ch = '-';
      const code = d.code.split('');
      code.forEach((ch, k) => { out[CELLS - code.length + k] = { ch, mark: '' }; });
      return out;
    }
    if (d.kind === 'text') {
      d.text.split('').forEach((ch, k) => { if (1 + k < CELLS) out[1 + k] = { ch: ch === 'p' ? 'P' : ch, mark: '' }; });
      return out;
    }
    const { digits, neg } = parse(d.text);
    if (neg) out[0].ch = '-';
    if (d.kind === 'sci') {
      digits.forEach((x, k) => { out[1 + k] = x; });
      out[8].ch = d.exp[0] === '-' ? '-' : ' ';
      out[9].ch = d.exp[1]; out[10].ch = d.exp[2];
    } else if (d.kind === 'date') {
      digits.forEach((x, k) => { out[1 + k] = x; });
      out[10].ch = String(d.weekday);
    } else {
      const start = CELLS - digits.length;
      digits.forEach((x, k) => { out[Math.max(1, start) + k] = x; });
    }
    return out;
  }

  const ind = {
    f: mount.querySelector('[data-ind="f"]'), g: mount.querySelector('[data-ind="g"]'),
    beg: mount.querySelector('[data-ind="beg"]'), dmy: mount.querySelector('[data-ind="dmy"]'),
    sto: mount.querySelector('[data-ind="sto"]'), prgm: mount.querySelector('[data-ind="prgm"]'),
  };
  const statusNode = mount.querySelector('.fin-status');
  const readout = mount.querySelector('.fin-readout');

  function render() {
    const d = calc.getDisplay();
    const slots = layout(d);
    slots.forEach((slot, k) => {
      const on = GLYPH[slot.ch] || '';
      const c = cells[k];
      for (const name of Object.keys(c.segs)) c.segs[name].classList.toggle('on', on.includes(name));
      c.dot.classList.toggle('on', slot.mark === '.' || slot.mark === ',');
      c.tail.classList.toggle('on', slot.mark === ',');
    });
    const s = calc.state;
    ind.f.classList.toggle('on', s.prefix === 'f');
    ind.g.classList.toggle('on', s.prefix === 'g');
    ind.beg.classList.toggle('on', s.begin);
    ind.dmy.classList.toggle('on', s.dateFmt === 'DMY');
    if (ind.prgm) ind.prgm.classList.toggle('on', s.mode === 'prgm');
    ind.sto.classList.toggle('on', !!s.pending);
    if (ind.sto.firstChild) ind.sto.firstChild.nodeValue = s.pending ? s.pending.kind.toUpperCase() : 'STO';
    readout.textContent = d.kind === 'error' ? 'Erro ' + d.text.slice(-1) : d.kind === 'prog' ? 'Linha ' + d.line + (d.code ? ', código ' + d.code : '') : d.kind === 'text' ? d.text : d.text + (d.exp ? ' e' + d.exp.trim() : '') + (d.weekday ? ', dia da semana ' + d.weekday : '');
    statusNode.textContent = s.msg || (s.mode === 'prgm' && d.kind === 'prog' ? 'Modo programação (PRGM): as teclas são gravadas, não executadas. f P/R sai.' : '') || (d.kind === 'error' ? ERRORS[s.error] || 'Erro. Aperte qualquer tecla para continuar.' : '');
  }

  const ERRORS = {
    0: 'Erro 0: operação matemática impossível (divisão por zero, raiz ou logaritmo inválidos). Aperte qualquer tecla.',
    2: 'Erro 2: faltam dados estatísticos. Aperte qualquer tecla.',
    3: 'Erro 3: esse registrador não existe mais, porque o programa ocupou a memória dele. Aperte qualquer tecla.',
    4: 'Erro 4: linha de programa que não existe, ou memória de programa cheia (99 linhas). Aperte qualquer tecla.',
    5: 'Erro 5: os valores informados não têm solução para essa conta. Aperte qualquer tecla.',
    6: 'Erro 6: limite de fluxos de caixa (20) ou Nj inválido. Aperte qualquer tecla.',
    7: 'Erro 7: a TIR (IRR) não existe: o fluxo precisa ter entradas e saídas. Aperte qualquer tecla.',
    8: 'Erro 8: data inválida (use o formato do indicador D.MY/M.DY, anos de 1582 a 4046). Aperte qualquer tecla.',
  };

  let playing = 0;
  function press(id) {
    playing++; // interrompe uma pausa (PSE) em andamento
    calc.press(id);
    const trace = calc.state.trace; calc.state.trace = [];
    render();
    if (trace.length) {
      // PSE: mostra cada pausa por cerca de 1 segundo e termina no resultado final
      const token = playing;
      let k = 0;
      const step = () => {
        if (token !== playing) return;
        if (k < trace.length) { calc.state.show = trace[k++]; render(); setTimeout(step, 1000); }
        else { calc.state.show = null; render(); }
      };
      step();
    }
  }

  keyboard.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-key]');
    if (btn) press(btn.dataset.key);
  });

  /* ---------- Teclado do computador ---------- */
  const MAP = {
    Enter: 'enter', '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '.': 'dot', ',': 'dot', Delete: 'clx',
    n: 'n', i: 'i', v: 'pv', p: 'pmt', F: 'fv', c: 'chs', s: 'sto', r: 'rcl', x: 'xy', d: 'rdn', f: 'f', g: 'g', e: 'eex', S: 'sigma', '%': 'pct',
    '^': 'pow', Escape: 'on', R: 'rs', t: 'sst',
  };
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.matches('input, textarea, select, [contenteditable]') || (t.closest && t.closest('details, summary')))) return;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.matches('button')) return;
    let id = null;
    if (/^[0-9]$/.test(e.key)) id = e.key;
    else if (e.key === 'Backspace') id = 'bsp';
    else id = MAP[e.key] || null;
    if (!id) return;
    e.preventDefault();
    press(id);
    const btn = keyboard.querySelector('[data-key="' + id + '"]');
    if (btn) { btn.classList.add('is-hit'); setTimeout(() => btn.classList.remove('is-hit'), 110); }
  }
  document.addEventListener('keydown', onKey);

  /* ---------- Abrir Calculadora: janela separada (ou Picture-in-Picture, quando existir) ---------- */
  const openBtn = document.getElementById('fin-open');
  if (openBtn) {
    openBtn.addEventListener('click', async () => {
      const wrap = mount.closest('.fin-wrap');
      if (window.documentPictureInPicture && wrap) {
        try {
          const pip = await window.documentPictureInPicture.requestWindow({ width: 440, height: 560 });
          const home = wrap.parentNode, marker = document.createComment('calc');
          home.insertBefore(marker, wrap);
          document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
            const n = pip.document.createElement('link'); n.rel = 'stylesheet'; n.href = l.href; pip.document.head.appendChild(n);
          });
          pip.document.title = 'Calculadora financeira';
          pip.document.body.className = 'fin-popped';
          pip.document.body.style.margin = '0';
          pip.document.body.appendChild(wrap);
          pip.document.addEventListener('keydown', onKey);
          const note = document.createElement('p');
          note.className = 'fin-hint'; note.textContent = 'A calculadora está na janela flutuante. Feche-a para trazê-la de volta aqui.';
          home.insertBefore(note, marker);
          pip.addEventListener('pagehide', () => { note.remove(); marker.replaceWith(wrap); });
          return;
        } catch (err) { /* sem PiP: cai no popup */ }
      }
      const w = window.open(openBtn.dataset.janela, 'calculadora-financeira', 'popup=yes,width=460,height=600,resizable=yes,scrollbars=no');
      if (w) w.focus(); else location.href = openBtn.dataset.janela;
    });
  }

  /* ---------- Exemplos que preenchem a calculadora ---------- */
  document.querySelectorAll('[data-fin-demo]').forEach((node) => {
    node.addEventListener('click', () => {
      playing++;
      if (calc.state.mode === 'prgm') { calc.press('f'); calc.press('rs'); }
      calc.press('f'); calc.press('clx');
      for (const tok of node.dataset.finDemo.trim().split(/\s+/)) {
        if (/^[0-9.]+$/.test(tok)) { for (const ch of tok) calc.press(ch === '.' ? 'dot' : ch); }
        else calc.press(tok);
      }
      render();
      mount.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  render();
})();
