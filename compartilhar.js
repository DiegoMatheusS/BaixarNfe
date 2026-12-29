/* Botões "Copiar resultado", "Baixar PDF" e "Enviar no WhatsApp" das ferramentas.
   Só lê o resultado que a ferramenta já mostrou na tela: não calcula nada.
   Também cuida da posição do anúncio (sempre depois da ferramenta). */
(() => {
  'use strict';

  // Preencha com o código do bloco de anúncio do AdSense quando a conta for aprovada.
  // Vazio = nenhum espaço reservado na página.
  const ANUNCIO = { cliente: 'ca-pub-5674140399014280', bloco: '' };

  const LIMITE_WHATSAPP = 1800;
  const pagina = location.pathname.split('/').filter(Boolean).pop() || '';

  // onde: elemento com o resultado. depois: elemento após o qual os botões entram (padrão: o próprio resultado).
  // pronto: condição extra. ler: devolve os blocos quando a leitura padrão não serve.
  const FERRAMENTAS = {
    'calculadora-ferias': { nome: 'Calculadora de férias', resultados: [{ onde: '#ferias-result' }] },
    'calculadora-horas-extras': { nome: 'Calculadora de horas extras e DSR', resultados: [{ onde: '#he-result' }] },
    'calculadora-rescisao': { nome: 'Calculadora de rescisão', guiada: true, resultados: [{ onde: '#d13-result', titulo: '13º salário' }] },
    'calculadora-impostos': { nome: 'Calculadora de impostos', resultados: [
      { onde: '#sn-result', titulo: 'Simples Nacional' }, { onde: '#icms-result', titulo: 'ICMS' },
      { onde: '#pc-result', titulo: 'PIS e COFINS' }, { onde: '#iss-result', titulo: 'ISS' }] },
    'simulador-financiamento': { nome: 'Simulador de financiamento', resultados: [
      { onde: '#fin-result', titulo: 'Financiamento' }, { onde: '#jc-result', titulo: 'Juros compostos' }] },
    'correcao-monetaria': { nome: 'Calculadora de correção monetária', resultados: [
      { onde: '#cm-result', titulo: 'Correção monetária' }, { onde: '#pc-result', titulo: 'Poder de compra de R$ 100' }] },
    'conversor-moedas': { nome: 'Conversor de moedas', resultados: [{ onde: '.currency-result', pronto: () => /\d/.test(texto(document.getElementById('currency-result-value'))), ler: lerMoedas }] },
    'consulta-cnpj': { nome: 'Consulta de CNPJ', resultados: [{ onde: '#cnpj-result' }], link: () => (/[?&]cnpj=/.test(location.search) ? location.search : '') },
    'calendario-fiscal': { nome: 'Calendário fiscal', resultados: [{ onde: '#cal-lista', pronto: (el) => Boolean(el.querySelector('.cal-item')), ler: lerCalendario }] },
    'consulta-ncm-cfop': { nome: 'Consulta de NCM e CFOP', resultados: [{ onde: '#nc-lista', pronto: temCodigos, ler: lerCodigos }] },
    'calculadora-financeira': { nome: 'Calculadora financeira', resultados: [{ onde: '.fin-readout', depois: '.fin-hint', pronto: () => Boolean(texto(document.querySelector('.fin-readout'))), ler: lerFinanceira }] },
    'jpg-para-jxl': { nome: 'Conversor de imagens', resultados: [{ onde: '#ci-summary', depois: '#ci-list', ler: lerImagens }] },
    'gerador-curriculo': { nome: 'Gerador de currículo', resultados: [{ onde: '#cv-print-root', depois: '.cvb-form .tool-actions:last-child', titulo: 'Currículo', pdf: '#cv-pdf' }] },
    'gerador-qr-code': { nome: 'Gerador de QR Code e Pix', resultados: [
      { onde: '#qr-actions', depois: '#qr-actions', ler: lerQr, imagem: '#qr-canvas' },
      { onde: '#pix-actions', depois: '#pix-code-wrap', observar: '#pix-code-wrap', titulo: 'Pix', pronto: () => !document.getElementById('pix-code-wrap').hidden, ler: lerPix, imagem: '#pix-canvas' }] },
    'abrir-mei-empresa': { nome: 'Assistente de abertura de MEI ou empresa', guiada: true },
    'calculadora-aposentadoria': { nome: 'Calculadora de aposentadoria', guiada: true },
    'calculadora-pensao-alimenticia': { nome: 'Calculadora de pensão alimentícia', guiada: true },
    'imposto-renda-espolio': { nome: 'Guia do imposto de renda do espólio', guiada: true },
  };

  const cfg = FERRAMENTAS[pagina];

  /* ---------- Leitura do resultado ---------- */
  function limpo(s) { return String(s || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim(); }
  const IGNORAR = 'button,input,select,textarea,script,style,svg,canvas,form,.pn-share,[hidden],[aria-hidden="true"]';
  const BLOCOS = 'h1,h2,h3,h4,h5,h6,p,div,ul,ol,li,dl,table,section,article,details,header,footer,blockquote,label';

  // Texto de um elemento, com espaço entre partes vizinhas (um <b> seguido de <span>, por exemplo).
  function texto(no) {
    if (!no) return '';
    const partes = [];
    (function ler(n) {
      if (n.nodeType === 3) { partes.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || (n !== no && n.matches(IGNORAR))) return;
      if (n.tagName === 'BR') { partes.push(' '); return; }
      const separa = n !== no && (n.matches(BLOCOS) || n.matches('small,strong,b,span'));
      const antes = partes.length ? partes[partes.length - 1] : '';
      if (separa && antes && !/[\s(“"/]$/.test(antes) && !/^[\s.,;:)%”"]/.test(n.textContent)) partes.push(' ');
      n.childNodes.forEach(ler);
      if (separa && n.matches(BLOCOS)) partes.push(' ');
    }(no));
    return limpo(partes.join(''));
  }

  // Transforma o HTML do resultado em blocos simples: título, par, item, tabela e parágrafo.
  function blocosDe(raiz) {
    const saida = [];
    const por = (tipo, valor) => { if (valor) saida.push({ tipo, valor }); };
    (function andar(no) {
      Array.from(no.children).forEach((el) => {
        if (el.matches(IGNORAR)) return;
        if (/^H[1-6]$/.test(el.tagName) || el.matches('summary,caption')) { por('titulo', texto(el)); return; }
        if (el.tagName === 'TABLE') {
          const linhas = Array.from(el.rows).map((tr) => ({ cab: tr.parentNode.tagName === 'THEAD', cel: Array.from(tr.cells).map(texto) })).filter((l) => l.cel.some(Boolean));
          const legenda = el.caption && texto(el.caption);
          if (legenda) por('titulo', legenda);
          if (linhas.length) saida.push({ tipo: 'tabela', valor: linhas });
          return;
        }
        if (el.tagName === 'DL') {
          let rotulo = '';
          el.querySelectorAll('dt,dd').forEach((d) => { if (d.tagName === 'DT') rotulo = texto(d); else { saida.push({ tipo: 'par', valor: [rotulo, texto(d)] }); rotulo = ''; } });
          return;
        }
        if (el.tagName === 'LI') { por('item', texto(el)); return; }
        if (el.tagName === 'P' || !el.querySelector(BLOCOS)) {
          const filhos = Array.from(el.children).filter((f) => !f.matches(IGNORAR));
          const soTexto = Array.from(el.childNodes).every((n) => n.nodeType !== 3 || !n.nodeValue.trim());
          if (el.tagName !== 'P' && soTexto && filhos.length === 2) { saida.push({ tipo: 'par', valor: [texto(filhos[0]), texto(filhos[1])] }); return; }
          por('texto', texto(el));
          return;
        }
        andar(el);
      });
    }(raiz));
    return saida;
  }

  function emTexto(blocos, whats) {
    const linhas = [];
    blocos.forEach((b) => {
      if (b.tipo === 'titulo') linhas.push('', whats ? `*${b.valor}*` : b.valor);
      else if (b.tipo === 'par') linhas.push(b.valor[0] ? `${b.valor[0].replace(/[:,\s]+$/, '')}: ${b.valor[1]}` : b.valor[1]);
      else if (b.tipo === 'item') linhas.push(`• ${b.valor}`);
      else if (b.tipo === 'tabela') {
        const cab = b.valor.find((l) => l.cab);
        b.valor.filter((l) => !l.cab).forEach((l) => {
          const [primeira, ...todas] = l.cel;
          // No WhatsApp a memória de cálculo fica de fora: vai o resto da linha.
          const resto = todas.map((c, i) => (whats && cab && /^como foi calculado/i.test(cab.cel[i + 1] || '') ? '' : c));
          const partes = resto.map((c, i) => (c && resto.filter(Boolean).length > 1 && cab && cab.cel[i + 1] ? `${cab.cel[i + 1]}: ${c}` : c)).filter(Boolean);
          linhas.push(partes.length ? `${primeira.replace(/:$/, '')}: ${partes.join(' | ')}` : primeira);
        });
      } else linhas.push(b.valor);
    });
    return linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------- Leituras próprias ---------- */
  function lerMoedas() {
    const de = document.getElementById('currency-from').value;
    const valor = document.getElementById('currency-amount').value.trim();
    return [
      { tipo: 'par', valor: [`${valor} ${de}`, texto(document.getElementById('currency-result-value'))] },
      { tipo: 'texto', valor: texto(document.getElementById('currency-result-meta')) },
      { tipo: 'texto', valor: document.getElementById('currency-result-source').hidden ? '' : texto(document.getElementById('currency-result-source')) },
    ].filter((b) => b.valor);
  }
  function lerCalendario(el) {
    const saida = [{ tipo: 'texto', valor: `Prazos de ${texto(document.getElementById('cal-titulo'))}. Regime: ${document.getElementById('cal-perfil').selectedOptions[0].textContent}.` }];
    el.querySelectorAll('.cal-day').forEach((dia) => {
      saida.push({ tipo: 'titulo', valor: texto(dia.querySelector('h3')) });
      dia.querySelectorAll('.cal-item').forEach((i) => saida.push({ tipo: 'item', valor: `${texto(i.querySelector('h4'))} (${texto(i.querySelector('.cal-sub'))})${i.querySelector('.cal-move') ? `. ${texto(i.querySelector('.cal-move'))}` : ''}` }));
    });
    return saida;
  }
  function temCodigos(el) { return Boolean(el.querySelector('.nc-cartao')); }
  function lerCodigos(el) {
    const todos = Array.from(el.querySelectorAll('.nc-cartao'));
    const itens = todos.slice(0, 20).map((c) => ({ tipo: 'par', valor: [texto(c.querySelector('.nc-codigo')), texto(c.querySelector('.nc-desc'))] }));
    const status = texto(document.getElementById('nc-status'));
    return [...(status ? [{ tipo: 'texto', valor: status }] : []), ...itens, ...(todos.length > 20 ? [{ tipo: 'texto', valor: 'Mostrando os 20 primeiros. Veja a lista completa na página.' }] : [])];
  }
  function lerFinanceira() { return [{ tipo: 'par', valor: ['Valor no visor', texto(document.querySelector('.fin-readout'))] }]; }
  function lerImagens(el) { return [{ tipo: 'texto', valor: texto(el) }]; }
  function lerQr() { return [{ tipo: 'par', valor: ['Conteúdo do QR Code', document.getElementById('qr-text').value.trim()] }]; }
  function lerPix() {
    const v = (id) => document.getElementById(id).value.trim();
    return [
      { tipo: 'par', valor: ['Recebedor', v('pix-name')] },
      { tipo: 'par', valor: ['Valor', v('pix-amount') ? `R$ ${v('pix-amount').replace(/^R\$\s*/, '')}` : 'quem paga digita'] },
      { tipo: 'texto', valor: 'Código Pix copia e cola:' },
      { tipo: 'texto', valor: v('pix-code') },
    ];
  }

  /* ---------- Ações ---------- */
  const endereco = () => {
    const canon = document.querySelector('link[rel="canonical"]');
    return (canon ? canon.href : location.origin + location.pathname) + (cfg.link ? cfg.link() : '');
  };
  const cabecalho = (r) => (r.titulo && r.titulo !== cfg.nome ? `${cfg.nome}: ${r.titulo}` : cfg.nome);

  function montarTexto(r, blocos, whats) {
    let corpo = emTexto(blocos, whats);
    if (whats && corpo.length > LIMITE_WHATSAPP) {
      corpo = corpo.slice(0, LIMITE_WHATSAPP);
      corpo = `${corpo.slice(0, Math.max(corpo.lastIndexOf('\n'), LIMITE_WHATSAPP / 2)).trim()}\n(...) Resultado resumido.`;
    }
    const nome = cabecalho(r);
    return `${whats ? `*${nome}*` : nome}\n\n${corpo}\n\nFeito em Procurando DANFE: ${endereco()}`;
  }

  async function copiar(valor) {
    try { await navigator.clipboard.writeText(valor); return true; } catch (e) { /* tenta do jeito antigo */ }
    const area = document.createElement('textarea');
    area.value = valor; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.append(area); area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }

  let jsPdf = null;
  function carregarPdf() {
    if (window.jspdf) return Promise.resolve();
    if (!jsPdf) {
      jsPdf = new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = '/vendor/jspdf-4.2.1.umd.min.js?v=1'; s.onload = ok;
        s.onerror = () => { jsPdf = null; s.remove(); falha(new Error('jspdf')); };
        document.head.append(s);
      });
    }
    return jsPdf;
  }

  // As fontes padrão do PDF só têm os caracteres latinos: troca os símbolos que elas não têm.
  function paraPdf(s) {
    const troca = { '\u2212': '-', '\u2192': '->', '\u2190': '<-', '\u2265': '>=', '\u2264': '<=', '\u2260': '<>', '\u2713': 'OK', '\u2714': 'OK', '\u2715': 'x', '\u2717': 'x', '\u2605': '*', '\u2606': '*' };
    return limpo(s).replace(/[\u2190-\u27ff\u2212]/g, (c) => troca[c] || '').replace(/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g, '');
  }

  function gerarPdf(r, blocos) {
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const M = 16; const L = 210 - 2 * M; const FIM = 278;
    let y = 18;
    const fonte = (tam, negrito, cor) => { pdf.setFont('helvetica', negrito ? 'bold' : 'normal'); pdf.setFontSize(tam); pdf.setTextColor(...(cor || [25, 45, 39])); };
    const espaco = (h) => { if (y + h > FIM) { pdf.addPage(); y = 18; } };
    const paragrafo = (s, tam, negrito, recuo, cor) => {
      fonte(tam, negrito, cor);
      const alt = tam * 0.46;
      pdf.splitTextToSize(paraPdf(s), L - (recuo || 0)).forEach((linha) => { espaco(alt); fonte(tam, negrito, cor); pdf.text(linha, M + (recuo || 0), y); y += alt; });
    };
    const linhaDeCelulas = (celulas, larguras, negrito, fundo) => {
      const tam = 9; const alt = 4.2;
      fonte(tam, negrito);
      const partes = celulas.map((c, i) => pdf.splitTextToSize(paraPdf(c), larguras[i] - 4));
      const total = Math.max(1, ...partes.map((p) => p.length));
      let feito = 0;
      // Uma célula muito comprida pode passar para a página seguinte.
      while (feito < total) {
        espaco(alt + 3.4);
        const cabem = Math.max(1, Math.min(total - feito, Math.floor((FIM - y - 3.4) / alt)));
        const h = cabem * alt + 3.4;
        if (fundo) { pdf.setFillColor(232, 244, 238); pdf.rect(M, y - 4, L, h, 'F'); }
        fonte(tam, negrito);
        let x = M;
        partes.forEach((p, i) => { pdf.text(p.slice(feito, feito + cabem), x + 2, y); x += larguras[i]; });
        pdf.setDrawColor(214, 226, 220); pdf.line(M, y - 4 + h, M + L, y - 4 + h);
        y += h; feito += cabem;
      }
    };

    fonte(10, true, [19, 121, 91]); pdf.text('Procurando DANFE', M, y); y += 8;
    paragrafo(cabecalho(r), 17, true);
    y += 1;
    paragrafo(`Gerado em ${new Date().toLocaleDateString('pt-BR')}. ${endereco()}`, 9, false, 0, [90, 110, 102]);
    y += 4;

    const imagem = r.imagem && document.querySelector(r.imagem);
    if (imagem && imagem.width) {
      const lado = 80; espaco(lado + 6);
      pdf.addImage(imagem.toDataURL('image/png'), 'PNG', M, y, lado, lado * (imagem.height / imagem.width)); y += lado * (imagem.height / imagem.width) + 8;
    }

    blocos.forEach((b) => {
      if (b.tipo === 'titulo') { y += 3; espaco(16); paragrafo(b.valor, 12.5, true, 0, [13, 92, 70]); y += 2; }
      else if (b.tipo === 'par') { y += 1; linhaDeCelulas(b.valor, [L * 0.58, L * 0.42], false); }
      else if (b.tipo === 'item') { paragrafo(`\u2022 ${b.valor}`, 10, false, 2); y += 1; }
      else if (b.tipo === 'tabela') {
        const colunas = Math.max(...b.valor.map((l) => l.cel.length));
        // Largura proporcional ao texto mais longo de cada coluna, com um mínimo.
        const pesos = Array.from({ length: colunas }, (_, i) => Math.min(60, Math.max(10, ...b.valor.map((l) => (l.cel[i] || '').length))));
        const soma = pesos.reduce((a, c) => a + c, 0);
        const larguras = pesos.map((p) => (L * p) / soma);
        y += 3;
        b.valor.forEach((l) => linhaDeCelulas(Array.from({ length: colunas }, (_, i) => l.cel[i] || ''), larguras, l.cab, l.cab));
        y += 3;
      } else { paragrafo(b.valor, 10); y += 1.5; }
    });

    const paginas = pdf.getNumberOfPages();
    for (let i = 1; i <= paginas; i += 1) {
      pdf.setPage(i); fonte(8, false, [110, 128, 121]);
      pdf.text('Resultado informativo. Confira os valores antes de usar.', M, 289);
      pdf.text(`${i} de ${paginas}`, M + L, 289, { align: 'right' });
    }
    pdf.save(`${pagina}.pdf`);
  }

  /* ---------- Botões ---------- */
  function criarBarra(r, obterBlocos) {
    const barra = document.createElement('div');
    barra.className = 'pn-share';
    barra.setAttribute('role', 'group');
    barra.setAttribute('aria-label', 'Guardar ou enviar o resultado');
    const botao = (rotulo, classe) => { const b = document.createElement('button'); b.type = 'button'; b.className = classe; b.textContent = rotulo; return b; };
    const bCopiar = botao('Copiar resultado', 'pn-share-btn');
    const bPdf = botao('Baixar PDF', 'pn-share-btn');
    const bWhats = document.createElement('a');
    bWhats.className = 'pn-share-btn pn-share-whats'; bWhats.textContent = 'Enviar no WhatsApp';
    bWhats.target = '_blank'; bWhats.rel = 'noopener'; bWhats.href = 'https://wa.me/';
    const aviso = document.createElement('p');
    aviso.className = 'pn-share-status'; aviso.setAttribute('role', 'status');
    const padrao = 'O resultado só sai deste aparelho se você copiar, baixar ou enviar.';
    aviso.textContent = padrao;
    let volta = 0;
    const avisar = (m) => { aviso.textContent = m; clearTimeout(volta); volta = setTimeout(() => { aviso.textContent = padrao; }, 4000); };

    bCopiar.addEventListener('click', async () => {
      avisar(await copiar(montarTexto(r, obterBlocos(), false)) ? 'Resultado copiado.' : 'Não foi possível copiar. Selecione o texto e copie manualmente.');
    });
    bPdf.addEventListener('click', async () => {
      const proprio = r.pdf && document.querySelector(r.pdf);
      if (proprio) { proprio.click(); return; }
      bPdf.disabled = true; avisar('Preparando o PDF…');
      try { await carregarPdf(); gerarPdf(r, obterBlocos()); avisar('PDF baixado.'); }
      catch (e) { console.error(e); avisar('Não foi possível gerar o PDF. Confira a conexão e tente de novo.'); }
      finally { bPdf.disabled = false; }
    });
    bWhats.addEventListener('click', () => { bWhats.href = `https://wa.me/?text=${encodeURIComponent(montarTexto(r, obterBlocos(), true))}`; });
    barra.append(bCopiar, bPdf, bWhats, aviso);
    return barra;
  }

  function ligarResultado(r) {
    const alvo = document.querySelector(r.onde);
    const ancora = r.depois ? document.querySelector(r.depois) : alvo;
    if (!alvo || !ancora) return;
    const ler = () => (r.ler ? r.ler(alvo) : blocosDe(alvo));
    const barra = criarBarra(r, ler);
    ancora.after(barra);
    const atualizar = () => {
      const tem = !alvo.hidden && Boolean(texto(alvo) || r.imagem) && (!r.pronto || r.pronto(alvo));
      if (barra.hidden === tem) barra.hidden = !tem;
    };
    const vigia = new MutationObserver(atualizar);
    [alvo, r.observar && document.querySelector(r.observar)].filter(Boolean).forEach((el) => vigia.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] }));
    atualizar();
  }

  // Assistentes em tela cheia: os botões entram na última etapa, junto do relatório.
  function ligarGuiada() {
    const r = { titulo: '' };
    const por = () => {
      const caixa = document.querySelector('[id$="-wizard"] [class$="-report-box"]');
      if (!caixa || caixa.previousElementSibling?.classList.contains('pn-share')) return;
      caixa.before(criarBarra(r, () => blocosDe(caixa)));
    };
    const raiz = document.querySelector('[id$="-wizard"]');
    if (!raiz) return;
    new MutationObserver(por).observe(raiz, { childList: true, subtree: true });
    por();
  }

  /* ---------- Anúncio: só depois da ferramenta, sem espaço vazio ---------- */
  function ligarAnuncio() {
    if (!ANUNCIO.bloco) return;
    const areas = document.querySelectorAll('.tools-body > .tool-workspace, .tools-body > [class$="-landing"]');
    const ultima = areas[areas.length - 1];
    if (!ultima) return;
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle pn-anuncio';
    ins.dataset.adClient = ANUNCIO.cliente; ins.dataset.adSlot = ANUNCIO.bloco;
    ins.dataset.adFormat = 'auto'; ins.dataset.fullWidthResponsive = 'true';
    ultima.after(ins);
    const s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ANUNCIO.cliente}`;
    document.head.append(s);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }

  const iniciar = () => {
    if (cfg) { (cfg.resultados || []).forEach(ligarResultado); if (cfg.guiada) ligarGuiada(); }
    ligarAnuncio();
  };
  if (document.readyState === 'complete') iniciar(); else window.addEventListener('load', iniciar);
})();
