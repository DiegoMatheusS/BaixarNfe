(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const setStatus = (text, type = '') => {
    const node = $('#tool-status');
    if (!node) return;
    node.textContent = text || '';
    node.className = `tool-status${type ? ` is-${type}` : ''}`;
  };

  // Aceita "1.250,90", "1250,90", "1,250.90" e "1250.90".
  const parseAmount = (raw) => {
    let text = String(raw || '').trim().replace(/\s/g, '').replace(/[^\d.,-]/g, '');
    if (!text) return NaN;
    const lastComma = text.lastIndexOf(',');
    const lastDot = text.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
      const decimal = lastComma > lastDot ? ',' : '.';
      const thousands = decimal === ',' ? '.' : ',';
      text = text.split(thousands).join('').replace(decimal, '.');
    } else if (lastComma > -1) {
      text = text.split('.').join('').replace(/,(?=.*,)/g, '').replace(',', '.');
    } else if ((text.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(text)) {
      text = text.split('.').join('');
    }
    return Number(text);
  };

  const formatBytes = (bytes) => (bytes >= 1048576
    ? `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('pt-BR')} KB`);

  const baseName = (file, fallback) => {
    const name = String(file?.name || '').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim();
    return name || fallback;
  };

  // Permite arrastar a imagem para a área de envio e mostra o nome do arquivo escolhido.
  const enhanceUpload = (input, nameNode) => {
    const zone = input.closest('.upload-zone');
    input.addEventListener('change', () => {
      if (nameNode) nameNode.textContent = input.files?.[0]?.name || '';
    });
    if (!zone) return;
    ['dragenter', 'dragover'].forEach((type) => zone.addEventListener(type, (event) => {
      event.preventDefault();
      zone.classList.add('is-dragging');
    }));
    ['dragleave', 'dragend', 'drop'].forEach((type) => zone.addEventListener(type, () => zone.classList.remove('is-dragging')));
    zone.addEventListener('drop', (event) => {
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (error) {
        console.error(error);
        setStatus('Não foi possível usar o arquivo arrastado. Clique para escolher a imagem.', 'error');
      }
    });
  };

  const showPreview = (canvas) => canvas.closest('.image-preview')?.classList.remove('is-empty');

  const downloadCanvas = (canvas, filename, mime = 'image/png', quality, onDone) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        setStatus('Não foi possível gerar o arquivo.', 'error');
        return;
      }
      onDone?.(blob);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
    }, mime, quality);
  };

  function setupCurrency() {
    const form = $('#currency-form');
    if (!form) return;
    const amount = $('#currency-amount');
    const from = $('#currency-from');
    const to = $('#currency-to');
    const result = $('#currency-result-value');
    const meta = $('#currency-result-meta');
    const swap = $('#currency-swap');
    if (from.value === to.value) to.value = from.value === 'USD' ? 'BRL' : 'USD';

    // Duas casas para valores comuns; mais casas só quando o valor é muito pequeno.
    const formatMoney = (value, currency) => new Intl.NumberFormat('pt-BR', {
      style: 'currency', currency, maximumFractionDigits: Math.abs(value) >= 1 ? 2 : 6,
    }).format(value);
    const formatDate = (iso) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
      return m ? `${m[3]}/${m[2]}/${m[1]}` : 'data mais recente';
    };

    let requestId = 0;
    const convert = async () => {
      const current = ++requestId;
      const rawAmount = parseAmount(amount.value);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        requestId += 1;
        result.textContent = '—';
        meta.textContent = 'Informe um valor para converter.';
        setStatus('Informe um valor maior que zero.', 'error');
        return;
      }
      if (from.value === to.value) {
        requestId += 1;
        result.textContent = formatMoney(rawAmount, to.value);
        meta.textContent = `1 ${from.value} = 1 ${to.value}`;
        setStatus('Conversão concluída.', 'success');
        return;
      }

      setStatus('Buscando a cotação de referência…');
      try {
        const url = `https://api.frankfurter.dev/v2/rate/${encodeURIComponent(from.value)}/${encodeURIComponent(to.value)}`;
        const response = await fetch(url, { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('cotacao_indisponivel');
        const data = await response.json();
        if (current !== requestId) return;
        const rate = Number(data.rate);
        if (!Number.isFinite(rate)) throw new Error('cotacao_invalida');
        result.textContent = formatMoney(rawAmount * rate, to.value);
        meta.textContent = `1 ${from.value} = ${rate.toLocaleString('pt-BR', { maximumFractionDigits: 6 })} ${to.value} · referência de ${formatDate(data.date)}`;
        setStatus('Cotação carregada.', 'success');
      } catch (error) {
        if (current !== requestId) return;
        console.error(error);
        result.textContent = '—';
        meta.textContent = 'Cotação indisponível no momento.';
        setStatus('Não foi possível consultar a cotação agora. Tente novamente em instantes.', 'error');
      }
    };

    form.addEventListener('submit', (event) => { event.preventDefault(); convert(); });
    from.addEventListener('change', convert);
    to.addEventListener('change', convert);
    form.querySelectorAll('[data-pair]').forEach((button) => button.addEventListener('click', () => {
      const [a, b] = button.dataset.pair.split('-');
      from.value = a;
      to.value = b;
      convert();
    }));
    swap?.addEventListener('click', () => {
      const old = from.value;
      from.value = to.value;
      to.value = old;
      convert();
    });
    convert();
  }

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  // Desenha um QR Code (objeto do motor QRCodeMatrix) num canvas com o tamanho exato em pixels.
  // style: { fg, bg, rounded, logo: { canvas, dataUrl }, logoPct } (tudo opcional).
  const isFinder = (row, col, count) => (row < 7 && col < 7) || (row < 7 && col >= count - 7) || (row >= count - 7 && col < 7);

  const paintQr = (canvas, qr, px, quiet = 4, style = {}) => {
    const count = qr.getModuleCount();
    const scale = px / (count + quiet * 2);
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = style.bg || '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = style.fg || '#000000';
    // Bordas arredondadas por módulo para a imagem ter exatamente o tamanho escolhido sem frestas.
    const edge = (i) => Math.round((i + quiet) * scale);
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (!qr.isDark(row, col)) continue;
        const x = edge(col);
        const y = edge(row);
        const w = edge(col + 1) - x;
        const h = edge(row + 1) - y;
        if (style.rounded && ctx.roundRect && !isFinder(row, col, count)) {
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.38);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, w, h);
        }
      }
    }
    if (style.logo) {
      const plate = Math.round(scale * count * (style.logoPct || 20) / 100);
      const pad = Math.max(2, Math.round(plate * 0.08));
      const x = Math.round((px - plate) / 2);
      ctx.fillStyle = style.bg || '#ffffff';
      ctx.fillRect(x, x, plate, plate);
      ctx.drawImage(style.logo.canvas, x + pad, x + pad, plate - pad * 2, plate - pad * 2);
    }
  };

  const qrSvg = (qr, px, quiet = 4, style = {}) => {
    const count = qr.getModuleCount();
    const total = count + quiet * 2;
    const fg = style.fg || '#000000';
    const bg = style.bg || '#ffffff';
    let body = '';
    if (style.rounded) {
      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (!qr.isDark(row, col)) continue;
          body += isFinder(row, col, count)
            ? `<rect x="${col + quiet}" y="${row + quiet}" width="1" height="1"/>`
            : `<rect x="${col + quiet}" y="${row + quiet}" width="1" height="1" rx="0.38"/>`;
        }
      }
    } else {
      let path = '';
      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
        }
      }
      body = `<path d="${path}"/>`;
    }
    let logo = '';
    if (style.logo) {
      const plate = count * (style.logoPct || 20) / 100;
      const pad = plate * 0.08;
      const x = (total - plate) / 2;
      logo = `<rect x="${x}" y="${x}" width="${plate}" height="${plate}" fill="${bg}"/><image href="${style.logo.dataUrl}" x="${x + pad}" y="${x + pad}" width="${plate - pad * 2}" height="${plate - pad * 2}"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg}"/><g fill="${fg}">${body}</g>${logo}</svg>`;
  };

  // ---------- Cores e logo (usado pelo QR comum e pelo Pix) ----------
  const hexToRgb = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    const n = m ? parseInt(m[1], 16) : 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const luminance = (hex) => {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // Razão de contraste (1 a 21) entre a cor do QR e a do fundo, mais a checagem de inversão.
  const qrContrast = (fg, bg) => {
    const lf = luminance(fg);
    const lb = luminance(bg);
    return { ratio: (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05), inverted: lf > lb };
  };

  let logoCounter = 0;
  // Monta o bloco "Personalizar" dentro de host. Devolve { get, key, check }.
  function createStyleControls(host, idPrefix, onChange) {
    const details = el('details', 'qr-style');
    details.append(el('summary', '', 'Personalizar cores e logo'));
    const grid = el('div', 'qr-style-grid');
    const mkField = (label, input) => {
      const wrap = el('label', 'tool-field');
      wrap.append(el('span', '', label), input);
      return wrap;
    };
    const fgInput = el('input');
    fgInput.type = 'color';
    fgInput.value = '#000000';
    fgInput.id = `${idPrefix}-fg`;
    const bgInput = el('input');
    bgInput.type = 'color';
    bgInput.value = '#ffffff';
    bgInput.id = `${idPrefix}-bg`;
    grid.append(mkField('Cor do QR Code', fgInput), mkField('Cor do fundo', bgInput));
    const roundedLabel = el('label', 'tool-check');
    const rounded = el('input');
    rounded.type = 'checkbox';
    rounded.id = `${idPrefix}-rounded`;
    const roundedText = el('span');
    roundedText.append(el('b', '', 'Módulos arredondados'), document.createTextNode('Os quadradinhos ficam com cantos suaves. Os três quadrados de canto continuam retos para facilitar a leitura.'));
    roundedLabel.append(rounded, roundedText);
    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/jpeg,image/svg+xml';
    fileInput.id = `${idPrefix}-logo`;
    const logoField = mkField('Logo no centro (PNG, JPG ou SVG)', fileInput);
    const logoName = el('small', 'tool-hint');
    const clearLogo = el('button', 'tool-secondary qr-style-clear', 'Remover logo');
    clearLogo.type = 'button';
    clearLogo.hidden = true;
    const range = el('input');
    range.type = 'range';
    range.min = '10';
    range.max = '25';
    range.value = '20';
    range.id = `${idPrefix}-logo-size`;
    const rangeOut = el('output', '', '20%');
    const rangeRow = el('div', 'range-row');
    rangeRow.append(range, rangeOut);
    const sizeField = el('div', 'tool-field');
    sizeField.append(el('span', '', 'Tamanho do logo (% do QR Code)'), rangeRow);
    sizeField.hidden = true;
    const note = el('p', 'tool-hint qr-style-note');
    note.setAttribute('role', 'status');
    grid.append(logoField);
    details.append(grid, roundedLabel, logoName, clearLogo, sizeField, note);
    host.append(details);

    let logo = null;
    let logoId = 0;
    const refreshNote = () => {
      const { ratio, inverted } = qrContrast(fgInput.value, bgInput.value);
      let text = `Contraste ${ratio.toFixed(1).replace('.', ',')}:1. `;
      let cls = 'qr-style-note';
      if (inverted) {
        text += 'O QR Code precisa ser mais escuro que o fundo; QR claro em fundo escuro não é lido por vários aplicativos.';
        cls += ' is-bad';
      } else if (ratio < 3) {
        text += 'Contraste baixo demais para ler com segurança. Escolha uma cor mais escura para o QR ou mais clara para o fundo.';
        cls += ' is-bad';
      } else if (ratio < 4.5) {
        text += 'Dá para ler, mas teste com mais de um celular. Cores mais escuras leem melhor.';
        cls += ' is-warn';
      } else {
        text += 'Bom contraste.';
        cls += ' is-ok';
      }
      if (logo) text += ' Com logo, a correção de erros sobe automaticamente para o nível alto (H); logos acima de 25% não são permitidos.';
      note.textContent = text;
      note.className = `tool-hint ${cls}`;
    };
    const changed = () => { refreshNote(); onChange?.(); };
    [fgInput, bgInput, rounded].forEach((node) => node.addEventListener('input', changed));
    range.addEventListener('input', () => { rangeOut.textContent = `${range.value}%`; changed(); });
    clearLogo.addEventListener('click', () => {
      logo = null;
      fileInput.value = '';
      logoName.textContent = '';
      clearLogo.hidden = true;
      sizeField.hidden = true;
      changed();
    });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|svg\+xml)$/.test(file.type)) {
        note.textContent = 'Use um logo em PNG, JPG ou SVG.';
        note.className = 'tool-hint qr-style-note is-bad';
        fileInput.value = '';
        return;
      }
      if (file.size > 5 * 1048576) {
        note.textContent = 'O logo passa de 5 MB. Escolha um arquivo menor.';
        note.className = 'tool-hint qr-style-note is-bad';
        fileInput.value = '';
        return;
      }
      try {
        const img = await loadImageFile(file);
        // Reduz para um quadrado transparente de 256 px; o SVG também vira PNG (nada de código dentro do QR).
        const side = 256;
        const c = document.createElement('canvas');
        c.width = side;
        c.height = side;
        const w = img.naturalWidth || img.width || side;
        const h = img.naturalHeight || img.height || side;
        const k = Math.min(side / w, side / h);
        c.getContext('2d').drawImage(img, (side - w * k) / 2, (side - h * k) / 2, w * k, h * k);
        logoCounter += 1;
        logoId = logoCounter;
        logo = { canvas: c, dataUrl: c.toDataURL('image/png') };
        logoName.textContent = `Logo: ${file.name}`;
        clearLogo.hidden = false;
        sizeField.hidden = false;
        changed();
      } catch (error) {
        console.error(error);
        note.textContent = 'Não foi possível ler esse arquivo de imagem.';
        note.className = 'tool-hint qr-style-note is-bad';
        fileInput.value = '';
      }
    });
    refreshNote();
    return {
      get: () => ({ fg: fgInput.value, bg: bgInput.value, rounded: rounded.checked, logo, logoPct: Number(range.value) || 20 }),
      key: () => [fgInput.value, bgInput.value, rounded.checked, logoId, range.value].join('|'),
      // Texto de erro se o contraste for inseguro; senão ''.
      check: () => {
        const { ratio, inverted } = qrContrast(fgInput.value, bgInput.value);
        if (inverted) return 'Cor do QR mais clara que o fundo: troque as cores para o QR ficar escuro sobre fundo claro.';
        if (ratio < 3) return 'O contraste entre o QR Code e o fundo está baixo demais para ler com segurança. Escolha cores mais distantes.';
        return '';
      },
      level: () => (logo ? window.QRErrorCorrectLevel.H : window.QRErrorCorrectLevel.M),
    };
  }

  function setupQr() {
    const form = $('#qr-form');
    const canvas = $('#qr-canvas');
    if (!form || !canvas) return;
    const text = $('#qr-text');
    const size = $('#qr-size');
    const preview = $('#qr-preview');
    const hint = $('#qr-preview-hint');
    const sizeLabel = $('#qr-size-label');
    const actions = $('#qr-actions');
    const download = $('#qr-download');
    const downloadSvg = $('#qr-download-svg');
    const print = $('#qr-print');
    const counter = $('#qr-count');
    const largest = Math.max(...Array.from(size.options, (option) => Number(option.value) || 0));
    const quiet = 4;
    // O QR só é gerado no clique; guardamos o que foi gerado para baixar/imprimir.
    let generated = null;

    const updateCount = () => {
      if (counter) counter.textContent = `${text.value.length}/${text.maxLength > 0 ? text.maxLength : 1800}`;
    };

    // A prévia cresce junto com o tamanho escolhido (o maior tamanho ocupa toda a caixa).
    const showSize = (px) => {
      canvas.style.width = `${Math.round((px / largest) * 100)}%`;
      if (sizeLabel) sizeLabel.textContent = `${px} × ${px} px`;
    };

    const setActions = (visible) => {
      if (actions) actions.hidden = !visible;
    };

    const render = (qr, px, style) => {
      paintQr(canvas, qr, px, quiet, style);
      showSize(px);
    };

    // Cores e logo: qualquer mudança depois de gerar deixa a prévia "desatualizada", como o texto.
    const styler = createStyleControls($('#qr-style-host'), 'qr', () => syncStale());

    const generate = () => {
      const value = text.value.trim();
      updateCount();
      if (!value) {
        setActions(false);
        setStatus('Digite um texto ou endereço para gerar o QR Code.', 'error');
        return;
      }
      if (!window.QRCodeMatrix || !window.QRErrorCorrectLevel) {
        setActions(false);
        setStatus('O gerador de QR Code não carregou corretamente.', 'error');
        return;
      }
      const styleError = styler.check();
      if (styleError) {
        setActions(false);
        setStatus(styleError, 'error');
        return;
      }
      try {
        const qr = new window.QRCodeMatrix(0, styler.level());
        qr.addData(value);
        qr.make();
        const px = Number(size.value) || 320;
        const style = styler.get();
        render(qr, px, style);
        generated = { qr, value, px, style, styleKey: styler.key() };
        preview?.classList.remove('is-empty', 'is-stale');
        if (hint) hint.textContent = 'Leia com o celular antes de imprimir ou compartilhar.';
        setActions(true);
        setStatus('QR Code gerado no seu navegador. Agora você pode baixar ou imprimir.', 'success');
      } catch (error) {
        console.error(error);
        setActions(false);
        setStatus(styler.get().logo
          ? 'O conteúdo é grande demais para um QR Code com logo (correção de erros alta). Reduza o texto ou remova o logo.'
          : 'O conteúdo é grande demais para este QR Code. Reduza o texto e tente novamente.', 'error');
      }
    };

    const svgMarkup = () => qrSvg(generated.qr, generated.px, quiet, generated.style);

    // Imprime só o QR Code, numa moldura invisível, sem o restante da página.
    const printQr = () => {
      if (!generated) return;
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.append(frame);
      const doc = frame.contentDocument;
      const cssPx = Math.min(generated.px, 680);
      doc.open();
      doc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code</title><style>@page{margin:15mm}html,body{margin:0;background:#fff}body{align-items:center;display:flex;justify-content:center;min-height:90vh}img{height:auto;image-rendering:pixelated;max-width:100%;width:${cssPx}px}</style></head><body><img alt="QR Code" src="${canvas.toDataURL('image/png')}"></body></html>`);
      doc.close();
      const run = () => {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        setTimeout(() => frame.remove(), 1000);
      };
      const img = doc.querySelector('img');
      if (img.complete) run(); else img.addEventListener('load', run, { once: true });
    };

    form.addEventListener('submit', (event) => { event.preventDefault(); generate(); });
    function syncStale() {
      if (!generated) return;
      const changed = text.value.trim() !== generated.value || styler.key() !== generated.styleKey;
      preview?.classList.toggle('is-stale', changed);
      setActions(!changed);
      setStatus(changed ? '' : 'QR Code gerado no seu navegador. Agora você pode baixar ou imprimir.', changed ? '' : 'success');
      if (hint) hint.textContent = changed
        ? 'O conteúdo ou o estilo mudou. Clique em Gerar QR Code para atualizar.'
        : 'Leia com o celular antes de imprimir ou compartilhar.';
    }
    text.addEventListener('input', () => {
      updateCount();
      syncStale();
    });
    size.addEventListener('change', () => {
      const px = Number(size.value) || 320;
      if (!generated) {
        showSize(px);
        return;
      }
      // Mesmo conteúdo, só muda o tamanho: a prévia acompanha na hora.
      generated.px = px;
      render(generated.qr, px, generated.style);
    });
    download.addEventListener('click', () => {
      if (generated) downloadCanvas(canvas, `qrcode-${generated.px}px.png`);
    });
    downloadSvg?.addEventListener('click', () => {
      if (generated) downloadBlob(new Blob([svgMarkup()], { type: 'image/svg+xml' }), `qrcode-${generated.px}px.svg`);
    });
    print?.addEventListener('click', printQr);
    updateCount();
    showSize(Number(size.value) || 320);
    setActions(false);
  }

  // ---------- Pix (BR Code) ----------
  // Bibliotecas de ZIP e PDF só são baixadas quando a pessoa pede o arquivo.
  const scriptLoads = {};
  const loadScript = (src) => {
    if (!scriptLoads[src]) {
      scriptLoads[src] = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => { delete scriptLoads[src]; reject(new Error('script')); };
        document.head.append(script);
      });
    }
    return scriptLoads[src];
  };

  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const KEY_HINTS = {
    cpf: ['CPF', '000.000.000-00'],
    cnpj: ['CNPJ', '00.000.000/0000-00'],
    email: ['E-mail', 'nome@exemplo.com.br'],
    telefone: ['Telefone (com DDD)', '(11) 91234-5678'],
    aleatoria: ['Chave aleatória', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'],
  };
  const KEY_LABELS = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Chave aleatória' };

  function setupPix() {
    const root = $('#pix');
    const Pix = window.PixBR;
    if (!root || !Pix) return;
    const statusNode = $('#pix-status', root);
    const say = (text, type = '') => {
      statusNode.textContent = text || '';
      statusNode.className = `tool-status${type ? ` is-${type}` : ''}`;
    };
    const copyText = async (text, okMessage) => {
      try {
        await navigator.clipboard.writeText(text);
        say(okMessage, 'success');
      } catch (error) {
        // Sem permissão de área de transferência: seleciona o texto para o usuário copiar.
        say('Não foi possível copiar sozinho. Selecione o código e copie com Ctrl+C.', 'error');
      }
    };
    const makeQr = (payload) => {
      const qr = new window.QRCodeMatrix(0, styler.level());
      qr.addData(payload);
      qr.make();
      return qr;
    };

    // ----- Abas -----
    const tabs = Array.from(root.querySelectorAll('[role=tab]'));
    const recipient = $('#pix-recipient', root);
    const selectTab = (name, focus = false) => {
      tabs.forEach((tab) => {
        const on = tab.dataset.tab === name;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
        if (on && focus) tab.focus();
      });
      recipient.hidden = name === 'conferir';
      say('');
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab.dataset.tab));
      tab.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        selectTab(tabs[(index + step + tabs.length) % tabs.length].dataset.tab, true);
      });
    });

    // ----- Dados do recebedor (compartilhados pelas duas primeiras abas) -----
    const keyType = $('#pix-key-type', root);
    const keyInput = $('#pix-key', root);
    const keyLabel = $('#pix-key-label', root);
    const nameInput = $('#pix-name', root);
    const cityInput = $('#pix-city', root);
    const syncKeyType = () => {
      const [label, placeholder] = KEY_HINTS[keyType.value];
      keyLabel.textContent = label;
      keyInput.placeholder = placeholder;
      keyInput.inputMode = keyType.value === 'email' || keyType.value === 'aleatoria' ? 'text' : 'tel';
    };
    keyType.addEventListener('change', syncKeyType);
    keyInput.addEventListener('blur', () => {
      // Se o tipo escolhido não combina com o texto digitado, sugere o tipo certo.
      const guess = Pix.guessKeyType(keyInput.value);
      if (guess && guess !== keyType.value && !Pix.normalizeKey(keyType.value, keyInput.value).ok) {
        keyType.value = guess;
        syncKeyType();
      }
    });
    syncKeyType();

    // Cores e logo valem para as duas abas; o contraste mínimo é o mesmo para os aplicativos de banco lerem.
    const styler = createStyleControls($('#pix-style-host', root), 'pix', () => { setStale(true); staleMonths(); });
    const readStyle = () => {
      const error = styler.check();
      if (error) throw new Error(error);
      return styler.get();
    };

    const readRecipient = () => {
      const key = Pix.normalizeKey(keyType.value, keyInput.value);
      if (!key.ok) { keyInput.focus(); throw new Error(key.error); }
      if (!Pix.plain(nameInput.value)) { nameInput.focus(); throw new Error('Informe o nome do recebedor, como aparece na conta.'); }
      if (!Pix.plain(cityInput.value)) { cityInput.focus(); throw new Error('Informe a cidade do recebedor.'); }
      return { key: key.key, name: nameInput.value, city: cityInput.value };
    };
    const readAmount = (input) => {
      if (!input.value.trim()) return '';
      const amount = parseAmount(input.value);
      if (!Number.isFinite(amount) || amount <= 0) { input.focus(); throw new Error('Valor inválido. Use, por exemplo, 1.250,90 ou deixe em branco.'); }
      if (amount > 9999999999.99) { input.focus(); throw new Error('Valor alto demais.'); }
      return Math.round(amount * 100) / 100;
    };

    // ----- Aba Receber -----
    const form = $('#pix-form', root);
    const amountInput = $('#pix-amount', root);
    const descInput = $('#pix-desc', root);
    const txidInput = $('#pix-txid', root);
    const preview = $('#pix-preview', root);
    const canvas = $('#pix-canvas', root);
    const codeBox = $('#pix-code', root);
    const actions = $('#pix-actions', root);
    const previewHint = $('#pix-preview-hint', root);
    let single = null;

    const setStale = (stale) => {
      if (!single) return;
      preview.classList.toggle('is-stale', stale);
      actions.hidden = stale;
      previewHint.textContent = stale ? 'Os dados mudaram. Clique em Gerar QR Code Pix para atualizar.' : 'Leia com o aplicativo do banco antes de divulgar.';
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      try {
        const rec = readRecipient();
        const payload = Pix.build({ ...rec, amount: readAmount(amountInput), description: descInput.value, txid: txidInput.value });
        const style = readStyle();
        const qr = makeQr(payload);
        paintQr(canvas, qr, 512, 4, style);
        single = { qr, payload, style };
        codeBox.value = payload;
        preview.classList.remove('is-empty', 'is-stale');
        actions.hidden = false;
        previewHint.textContent = 'Leia com o aplicativo do banco antes de divulgar.';
        $('#pix-code-wrap', root).hidden = false;
        say('QR Code Pix gerado no seu navegador. Copie o código ou baixe a imagem.', 'success');
      } catch (error) {
        say(error.message || 'Não foi possível gerar o QR Code Pix.', 'error');
      }
    });
    [keyType, keyInput, nameInput, cityInput, amountInput, descInput, txidInput].forEach((node) => {
      node.addEventListener('input', () => setStale(true));
      node.addEventListener('change', () => setStale(true));
    });
    $('#pix-copy', root).addEventListener('click', () => single && copyText(single.payload, 'Código Pix copiado. Cole no aplicativo do banco em Pix > Copia e Cola.'));
    $('#pix-png', root).addEventListener('click', () => single && downloadCanvas(canvas, 'qrcode-pix.png'));
    $('#pix-svg', root).addEventListener('click', () => single && downloadBlob(new Blob([qrSvg(single.qr, 512, 4, single.style)], { type: 'image/svg+xml' }), 'qrcode-pix.svg'));
    $('#pix-print', root).addEventListener('click', () => {
      if (!single) return;
      printPixPages([{ title: nameInput.value ? Pix.plain(nameInput.value).toUpperCase() : 'Pix', subtitle: amountInput.value ? brl.format(parseAmount(amountInput.value)) : 'Valor livre', img: canvas.toDataURL('image/png'), code: single.payload }], 1);
    });

    // Imprime em moldura invisível. Tudo é montado com createElement (nada do usuário vira HTML).
    const printPixPages = (items, perRow) => {
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.append(frame);
      const doc = frame.contentDocument;
      doc.open();
      doc.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code Pix</title><style>@page{margin:12mm}html,body{margin:0;background:#fff;color:#000;font-family:Arial,sans-serif}.grid{display:grid;gap:8mm;grid-template-columns:repeat(var(--cols),1fr)}.card{border:1px solid #999;break-inside:avoid;padding:5mm;text-align:center}.card h2{font-size:14pt;margin:0 0 1mm}.card p{font-size:10pt;margin:0 0 3mm}.card img{height:auto;image-rendering:pixelated;width:100%}.card code{display:block;font-size:6.5pt;line-height:1.3;margin-top:3mm;overflow-wrap:anywhere;text-align:left}.solo .card{margin:0 auto;max-width:110mm}</style></head><body></body></html>');
      doc.close();
      const grid = doc.createElement('div');
      grid.className = perRow === 1 ? 'grid solo' : 'grid';
      grid.style.setProperty('--cols', String(perRow));
      let pending = items.length;
      const run = () => {
        pending -= 1;
        if (pending > 0) return;
        frame.contentWindow.focus();
        frame.contentWindow.print();
        setTimeout(() => frame.remove(), 1000);
      };
      items.forEach((item) => {
        const card = doc.createElement('div');
        card.className = 'card';
        const h = doc.createElement('h2');
        h.textContent = item.title;
        const p = doc.createElement('p');
        p.textContent = item.subtitle;
        const img = doc.createElement('img');
        img.alt = `QR Code Pix ${item.title}`;
        img.addEventListener('load', run, { once: true });
        img.src = item.img;
        const code = doc.createElement('code');
        code.textContent = item.code;
        card.append(h, p, img, code);
        grid.append(card);
      });
      doc.body.append(grid);
    };

    // ----- Aba cobrança mensal (12 meses) -----
    const monthForm = $('#pix-month-form', root);
    const mAmount = $('#pix-m-amount', root);
    const mDesc = $('#pix-m-desc', root);
    const mTxid = $('#pix-m-txid', root);
    const mStart = $('#pix-m-start', root);
    const mList = $('#pix-months', root);
    const mActions = $('#pix-m-actions', root);
    let months = null;
    const today = new Date();
    mStart.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

    monthForm.addEventListener('submit', (event) => {
      event.preventDefault();
      try {
        const rec = readRecipient();
        const amount = readAmount(mAmount);
        const style = readStyle();
        const match = /^(\d{4})-(\d{2})$/.exec(mStart.value);
        if (!match) { mStart.focus(); throw new Error('Escolha o primeiro mês.'); }
        const baseTxid = mTxid.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 19);
        const baseDesc = Pix.plain(mDesc.value) || 'Cobranca';
        const list = [];
        for (let i = 0; i < 12; i += 1) {
          const date = new Date(Number(match[1]), Number(match[2]) - 1 + i, 1);
          const mm = String(date.getMonth() + 1).padStart(2, '0');
          const yyyy = String(date.getFullYear());
          const label = `${mm}/${yyyy}`;
          const payload = Pix.build({ ...rec, amount, description: `${baseDesc} ${label}`, txid: `${baseTxid}${yyyy}${mm}` });
          list.push({ label, file: `${yyyy}-${mm}`, month: MESES[date.getMonth()], year: yyyy, payload, qr: makeQr(payload) });
        }
        months = { list, amount, style };
        mList.replaceChildren();
        list.forEach((item) => {
          const card = el('div', 'pix-month');
          const title = el('strong', '', `${item.month.charAt(0).toUpperCase()}${item.month.slice(1)}/${item.year}`);
          const sub = el('span', '', amount ? brl.format(amount) : 'Valor livre');
          const cv = document.createElement('canvas');
          cv.setAttribute('aria-label', `QR Code Pix de ${item.label}`);
          paintQr(cv, item.qr, 256, 4, months.style);
          const row = el('div', 'pix-month-actions');
          const copy = el('button', 'tool-secondary', 'Copiar código');
          copy.type = 'button';
          copy.addEventListener('click', () => copyText(item.payload, `Código de ${item.label} copiado.`));
          const png = el('button', 'tool-secondary', 'PNG');
          png.type = 'button';
          png.addEventListener('click', () => {
            const big = document.createElement('canvas');
            paintQr(big, item.qr, 512, 4, months.style);
            downloadCanvas(big, `pix-${item.file}.png`);
          });
          row.append(copy, png);
          card.append(title, sub, cv, row);
          mList.append(card);
        });
        mList.hidden = false;
        mList.classList.remove('is-stale');
        mActions.hidden = false;
        say('12 QR Codes Pix gerados no seu navegador. Baixe o ZIP ou imprima.', 'success');
      } catch (error) {
        say(error.message || 'Não foi possível gerar os QR Codes.', 'error');
      }
    });
    function staleMonths() {
      if (!months) return;
      mList.classList.add('is-stale');
      mActions.hidden = true;
    }
    [keyType, keyInput, nameInput, cityInput, mAmount, mDesc, mTxid, mStart].forEach((node) => {
      node.addEventListener('input', staleMonths);
      node.addEventListener('change', staleMonths);
    });
    const monthPng = (item, px) => {
      const big = document.createElement('canvas');
      paintQr(big, item.qr, px, 4, months.style);
      return big;
    };
    const monthTitle = (item) => `${item.month.charAt(0).toUpperCase()}${item.month.slice(1)}/${item.year}`;
    $('#pix-m-zip', root).addEventListener('click', async () => {
      if (!months) return;
      say('Preparando o ZIP…');
      try {
        await loadScript('/vendor/jszip.min.js?v=1');
        const zip = new window.JSZip();
        months.list.forEach((item) => {
          zip.file(`pix-${item.file}.png`, monthPng(item, 512).toDataURL('image/png').split(',')[1], { base64: true });
        });
        zip.file('copia-e-cola.txt', months.list.map((item) => `${item.label}\r\n${item.payload}\r\n`).join('\r\n'));
        downloadBlob(await zip.generateAsync({ type: 'blob' }), 'pix-12-meses.zip');
        say('ZIP baixado com 12 imagens PNG e o arquivo copia-e-cola.txt.', 'success');
      } catch (error) {
        console.error(error);
        say('Não foi possível montar o ZIP agora. Tente novamente ou baixe os PNG um a um.', 'error');
      }
    });
    $('#pix-m-pdf', root).addEventListener('click', async () => {
      if (!months) return;
      say('Preparando o PDF…');
      try {
        await loadScript('/vendor/jspdf-4.2.1.umd.min.js?v=1');
        const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
        const cellW = 90;
        const cellH = 88;
        months.list.forEach((item, index) => {
          const slot = index % 6;
          if (index > 0 && slot === 0) pdf.addPage();
          const x = 10 + (slot % 2) * (cellW + 10);
          const y = 12 + Math.floor(slot / 2) * (cellH + 6);
          pdf.setDrawColor(150);
          pdf.rect(x, y, cellW, cellH);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(12);
          pdf.text(monthTitle(item), x + cellW / 2, y + 7, { align: 'center' });
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(10);
          pdf.text(months.amount ? brl.format(months.amount).replace(/\u00a0/g, ' ') : 'Valor livre', x + cellW / 2, y + 12.5, { align: 'center' });
          pdf.addImage(monthPng(item, 384).toDataURL('image/png'), 'PNG', x + 24, y + 15, 42, 42);
          pdf.setFont('courier', 'normal');
          pdf.setFontSize(5.4);
          pdf.text(pdf.splitTextToSize(item.payload, cellW - 6), x + 3, y + 61);
        });
        pdf.save('pix-12-meses.pdf');
        say('PDF baixado com os 12 meses.', 'success');
      } catch (error) {
        console.error(error);
        say('Não foi possível montar o PDF agora. Tente "Imprimir" e escolha salvar como PDF.', 'error');
      }
    });
    $('#pix-m-print', root).addEventListener('click', () => {
      if (!months) return;
      printPixPages(months.list.map((item) => {
        const big = monthPng(item, 384);
        return { title: `${item.month.charAt(0).toUpperCase()}${item.month.slice(1)}/${item.year}`, subtitle: months.amount ? brl.format(months.amount) : 'Valor livre', img: big.toDataURL('image/png'), code: item.payload };
      }), 2);
    });

    // ----- Aba conferir código -----
    const readForm = $('#pix-read-form', root);
    const readInput = $('#pix-read-code', root);
    const readResult = $('#pix-read-result', root);
    const row = (list, label, value, extra) => {
      const dt = el('dt', '', label);
      const dd = el('dd', extra || '', value);
      list.append(dt, dd);
    };
    readForm.addEventListener('submit', (event) => {
      event.preventDefault();
      readResult.replaceChildren();
      const info = Pix.parse(readInput.value);
      if (!info.ok) {
        readResult.append(el('div', 'pix-verdict is-bad', info.error));
        return;
      }
      if (!info.crcOk) {
        readResult.append(el('div', 'pix-verdict is-bad', 'Código inválido: o dígito de verificação (CRC) não confere. O código foi alterado ou copiado errado. Não pague com ele.'));
      } else if (!info.isPix) {
        readResult.append(el('div', 'pix-verdict is-warn', 'O código é um BR Code válido, mas não é de um Pix. Confira de onde ele veio antes de pagar.'));
      } else {
        readResult.append(el('div', 'pix-verdict is-ok', 'O código está íntegro (CRC confere). Agora confira se os dados abaixo são de quem você espera pagar.'));
      }
      const dl = el('dl', 'pix-read-list');
      if (info.dynamic) {
        row(dl, 'Tipo', 'Pix com cobrança (dinâmico): valor e recebedor ficam no banco de quem cobra. O aplicativo do seu banco mostrará os dados finais; confira o nome ali.');
        let host = info.url;
        try { host = new URL(/^https?:\/\//i.test(info.url) ? info.url : `https://${info.url}`).host; } catch (error) { /* mostra o texto original */ }
        row(dl, 'Endereço da cobrança', host);
      } else {
        const type = Pix.guessKeyType(info.key);
        row(dl, `Chave Pix${type ? ` (${KEY_LABELS[type].toLowerCase()})` : ''}`, info.key || 'Não informada');
        row(dl, 'Recebedor', info.name || 'Não informado');
        row(dl, 'Cidade', info.city || 'Não informada');
        row(dl, 'Valor', info.amount != null ? brl.format(info.amount) : 'Sem valor definido (quem paga digita o valor)');
        if (info.description) row(dl, 'Descrição', info.description);
        row(dl, 'Identificador (txid)', info.txid && info.txid !== '***' ? info.txid : 'Não informado');
        if (info.currency && info.currency !== '986') row(dl, 'Moeda', `Código ${info.currency} (diferente de real)`, 'is-flag');
        if (info.country && info.country !== 'BR') row(dl, 'País', info.country, 'is-flag');
      }
      readResult.append(dl);
      const tips = el('ul', 'pix-tips');
      ['O nome do recebedor precisa ser o de quem você quer pagar. Se for diferente, não pague.', 'Desconfie de pressa, de desconto grande e de pedido de pagamento por mensagem. Confirme o valor e o nome também no aplicativo do banco antes de autorizar.', 'Esta conferência não consulta o banco: o nome real do titular da chave só aparece no seu aplicativo, no momento de pagar.'].forEach((text) => tips.append(el('li', '', text)));
      readResult.append(tips);
    });
    $('#pix-read-clear', root).addEventListener('click', () => {
      readInput.value = '';
      readResult.replaceChildren();
      readInput.focus();
    });
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) return reject(new Error('arquivo_invalido'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem_invalida')); };
      img.src = url;
    });
  }

  function fitCanvas(canvas, image, maxSide = 2200) {
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    return scale;
  }

  function setupImageConverter() {
    const input = $('#convert-file');
    const canvas = $('#convert-canvas');
    const format = $('#convert-format');
    const quality = $('#convert-quality');
    const qualityOut = $('#convert-quality-out');
    const button = $('#convert-download');
    const info = $('#convert-info');
    if (!input || !canvas) return;
    let sourceImage = null;
    let sourceFile = null;
    enhanceUpload(input, $('#convert-file-name'));
    const syncQuality = () => {
      quality.disabled = format.value === 'image/png';
    };
    syncQuality();

    const redraw = () => {
      if (!sourceImage) return;
      fitCanvas(canvas, sourceImage, 2600);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (format.value === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(sourceImage, 0, 0, canvas.width, canvas.height);
    };

    input.addEventListener('change', async () => {
      try {
        sourceFile = input.files?.[0] || null;
        sourceImage = await loadImageFile(sourceFile);
        redraw();
        showPreview(canvas);
        if (info) info.textContent = '';
        button.disabled = false;
        setStatus(`Imagem carregada: ${sourceImage.naturalWidth} × ${sourceImage.naturalHeight}px.`, 'success');
      } catch (error) {
        console.error(error);
        sourceImage = null;
        button.disabled = true;
        setStatus('Escolha uma imagem JPG, PNG ou WEBP válida.', 'error');
      }
    });
    format.addEventListener('change', () => { syncQuality(); redraw(); });
    quality.addEventListener('input', () => { qualityOut.value = `${quality.value}%`; });
    button.addEventListener('click', () => {
      if (!sourceImage) return;
      redraw();
      const mime = format.value;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      const q = Math.max(.1, Math.min(1, Number(quality.value) / 100));
      downloadCanvas(canvas, `${baseName(sourceFile, 'imagem-convertida')}.${ext}`, mime, q, (blob) => {
        if (!info) return;
        const before = sourceFile?.size ? `${formatBytes(sourceFile.size)} → ` : '';
        const fallback = blob.type && blob.type !== mime ? ' Este navegador não gera esse formato e salvou em PNG.' : '';
        info.textContent = `Arquivo gerado: ${before}${formatBytes(blob.size)} (${canvas.width} × ${canvas.height}px).${fallback}`;
      });
    });
  }

  function setupBackgroundRemoval() {
    const input = $('#bg-file');
    const sourceCanvas = $('#bg-source-canvas');
    const resultCanvas = $('#bg-result-canvas');
    const tolerance = $('#bg-tolerance');
    const toleranceOut = $('#bg-tolerance-out');
    const removeButton = $('#bg-remove');
    const downloadButton = $('#bg-download');
    const edgesOnly = $('#bg-edges');
    if (!input || !sourceCanvas || !resultCanvas) return;
    let sourceImage = null;
    let sourceFile = null;
    enhanceUpload(input, $('#bg-file-name'));

    const drawSource = () => {
      if (!sourceImage) return;
      fitCanvas(sourceCanvas, sourceImage, 1800);
      resultCanvas.width = sourceCanvas.width;
      resultCanvas.height = sourceCanvas.height;
      const ctx = sourceCanvas.getContext('2d');
      ctx.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
      ctx.drawImage(sourceImage, 0, 0, sourceCanvas.width, sourceCanvas.height);
      resultCanvas.getContext('2d').drawImage(sourceCanvas, 0, 0);
    };

    input.addEventListener('change', async () => {
      try {
        sourceFile = input.files?.[0] || null;
        sourceImage = await loadImageFile(sourceFile);
        drawSource();
        showPreview(sourceCanvas);
        showPreview(resultCanvas);
        removeButton.disabled = false;
        downloadButton.disabled = true;
        setStatus('Imagem carregada. Ajuste a tolerância se o fundo não for totalmente uniforme.', 'success');
      } catch (error) {
        console.error(error);
        sourceImage = null;
        removeButton.disabled = true;
        downloadButton.disabled = true;
        setStatus('Escolha uma imagem válida.', 'error');
      }
    });

    tolerance.addEventListener('input', () => { toleranceOut.value = tolerance.value; });

    removeButton.addEventListener('click', () => {
      if (!sourceImage) return;
      drawSource();
      const src = sourceCanvas.getContext('2d');
      const out = resultCanvas.getContext('2d');
      const imageData = src.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
      const d = imageData.data;
      const w = sourceCanvas.width;
      const h = sourceCanvas.height;
      const sampleAt = (x, y) => {
        const i = (y * w + x) * 4;
        return [d[i], d[i + 1], d[i + 2]];
      };
      const padX = Math.max(0, Math.min(w - 1, Math.round(w * .015)));
      const padY = Math.max(0, Math.min(h - 1, Math.round(h * .015)));
      const samples = [sampleAt(padX, padY), sampleAt(w - 1 - padX, padY), sampleAt(padX, h - 1 - padY), sampleAt(w - 1 - padX, h - 1 - padY)];
      const limit = Number(tolerance.value) || 55;
      const feather = 26;
      const distance = (i) => {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        let min = Infinity;
        for (const s of samples) {
          const dr = r - s[0], dg = g - s[1], db = b - s[2];
          min = Math.min(min, Math.sqrt(dr * dr + dg * dg + db * db));
        }
        return min;
      };
      const applyAlpha = (i, min) => {
        if (min <= limit) d[i + 3] = 0;
        else if (min < limit + feather) d[i + 3] = Math.min(d[i + 3], Math.round(255 * ((min - limit) / feather)));
      };
      if (edgesOnly?.checked) {
        // Só apaga o fundo que encosta nas bordas: a mesma cor dentro do objeto fica.
        const seen = new Uint8Array(w * h);
        const stack = [];
        const push = (x, y) => {
          const p = y * w + x;
          if (seen[p]) return;
          seen[p] = 1;
          stack.push(p);
        };
        for (let x = 0; x < w; x += 1) { push(x, 0); push(x, h - 1); }
        for (let y = 0; y < h; y += 1) { push(0, y); push(w - 1, y); }
        while (stack.length) {
          const p = stack.pop();
          const i = p * 4;
          const min = distance(i);
          if (min >= limit + feather) continue;
          applyAlpha(i, min);
          if (min > limit) continue; // borda suave: não avança para dentro do objeto
          const x = p % w;
          const y = (p - x) / w;
          if (x > 0) push(x - 1, y);
          if (x < w - 1) push(x + 1, y);
          if (y > 0) push(x, y - 1);
          if (y < h - 1) push(x, y + 1);
        }
      } else {
        for (let i = 0; i < d.length; i += 4) applyAlpha(i, distance(i));
      }
      out.clearRect(0, 0, resultCanvas.width, resultCanvas.height);
      out.putImageData(imageData, 0, 0);
      downloadButton.disabled = false;
      setStatus('Fundo processado no navegador. Confira a prévia antes de baixar.', 'success');
    });

    edgesOnly?.addEventListener('change', () => { if (!downloadButton.disabled) removeButton.click(); });
    downloadButton.addEventListener('click', () => downloadCanvas(resultCanvas, `${baseName(sourceFile, 'imagem')}-sem-fundo.png`));
  }

  // ---------- Consulta de CNPJ ----------
  // Valida os dois formatos: numérico e alfanumérico (valor de cada caractere = código ASCII - 48).
  const cnpjClean = (raw) => String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const cnpjDigit = (base) => {
    let weight = 2;
    let sum = 0;
    for (let i = base.length - 1; i >= 0; i -= 1) {
      sum += (base.charCodeAt(i) - 48) * weight;
      weight = weight === 9 ? 2 : weight + 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const cnpjIsValid = (value) => {
    if (!/^[0-9A-Z]{12}\d{2}$/.test(value)) return false;
    if (/^(\d)\1{13}$/.test(value)) return false;
    const d1 = cnpjDigit(value.slice(0, 12));
    const d2 = cnpjDigit(value.slice(0, 12) + d1);
    return value.slice(12) === `${d1}${d2}`;
  };
  const cnpjFormat = (value) => {
    const v = cnpjClean(value).slice(0, 14);
    const parts = [v.slice(0, 2), v.slice(2, 5), v.slice(5, 8), v.slice(8, 12), v.slice(12, 14)];
    let out = parts[0];
    if (parts[1]) out += `.${parts[1]}`;
    if (parts[2]) out += `.${parts[2]}`;
    if (parts[3]) out += `/${parts[3]}`;
    if (parts[4]) out += `-${parts[4]}`;
    return out;
  };

  // Converte as respostas das duas fontes para o mesmo formato.
  const fromBrasilApi = (d) => ({
    fonte: 'BrasilAPI',
    cnpj: d.cnpj,
    razao: d.razao_social,
    fantasia: d.nome_fantasia,
    tipo: d.descricao_identificador_matriz_filial || (d.identificador_matriz_filial === 1 ? 'MATRIZ' : d.identificador_matriz_filial === 2 ? 'FILIAL' : ''),
    situacao: d.descricao_situacao_cadastral,
    situacaoData: d.data_situacao_cadastral,
    motivo: d.descricao_motivo_situacao_cadastral,
    abertura: d.data_inicio_atividade,
    natureza: d.natureza_juridica,
    porte: d.porte,
    capital: d.capital_social,
    simples: d.opcao_pelo_simples,
    mei: d.opcao_pelo_mei,
    logradouro: [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(' '),
    numero: d.numero,
    complemento: d.complemento,
    bairro: d.bairro,
    cidade: d.municipio,
    uf: d.uf,
    cep: d.cep,
    telefones: [d.ddd_telefone_1, d.ddd_telefone_2],
    email: d.email,
    cnae: d.cnae_fiscal ? { codigo: d.cnae_fiscal, descricao: d.cnae_fiscal_descricao } : null,
    cnaes: (d.cnaes_secundarios || []).filter((c) => c && Number(c.codigo)).map((c) => ({ codigo: c.codigo, descricao: c.descricao })),
    socios: (d.qsa || []).map((s) => ({ nome: s.nome_socio, qualificacao: s.qualificacao_socio, desde: s.data_entrada_sociedade })),
  });
  const fromCnpjWs = (d) => {
    const e = d.estabelecimento || {};
    const simples = d.simples || {};
    return {
      fonte: 'CNPJ.ws',
      cnpj: e.cnpj,
      razao: d.razao_social,
      fantasia: e.nome_fantasia,
      tipo: e.tipo,
      situacao: e.situacao_cadastral,
      situacaoData: e.data_situacao_cadastral,
      motivo: e.motivo_situacao_cadastral?.descricao,
      abertura: e.data_inicio_atividade,
      natureza: d.natureza_juridica?.descricao,
      porte: d.porte?.descricao,
      capital: d.capital_social,
      simples: simples.simples == null ? null : simples.simples === 'Sim',
      mei: simples.mei == null ? null : simples.mei === 'Sim',
      logradouro: [e.tipo_logradouro, e.logradouro].filter(Boolean).join(' '),
      numero: e.numero,
      complemento: e.complemento,
      bairro: e.bairro,
      cidade: e.cidade?.nome,
      uf: e.estado?.sigla,
      cep: e.cep,
      telefones: [[e.ddd1, e.telefone1].filter(Boolean).join(''), [e.ddd2, e.telefone2].filter(Boolean).join('')],
      email: e.email,
      cnae: e.atividade_principal ? { codigo: e.atividade_principal.id || e.atividade_principal.subclasse, descricao: e.atividade_principal.descricao } : null,
      cnaes: (e.atividades_secundarias || []).map((c) => ({ codigo: c.id || c.subclasse, descricao: c.descricao })),
      socios: (d.socios || []).map((s) => ({ nome: s.nome, qualificacao: s.qualificacao_socio?.descricao, desde: s.data_entrada })),
    };
  };

  const fetchJson = async (url, timeoutMs = 12000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      const data = await response.json().catch(() => null);
      return { status: response.status, ok: response.ok, data };
    } finally {
      clearTimeout(timer);
    }
  };

  // Tenta a BrasilAPI e, se ela falhar ou estiver limitada, o CNPJ.ws.
  const lookupCnpj = async (cnpj) => {
    let notFound = false;
    const sources = [
      [`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, fromBrasilApi],
      [`https://publica.cnpj.ws/cnpj/${cnpj}`, fromCnpjWs],
    ];
    for (const [url, map] of sources) {
      try {
        const res = await fetchJson(url);
        if (res.ok && res.data) return map(res.data);
        if (res.status === 404) notFound = true;
      } catch (error) {
        console.warn('Fonte de CNPJ indisponível:', url, error);
      }
    }
    throw new Error(notFound ? 'nao_encontrado' : 'indisponivel');
  };

  const fmtDate = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  };
  const fmtCep = (value) => {
    const v = String(value || '').replace(/\D/g, '');
    return v.length === 8 ? `${v.slice(0, 5)}-${v.slice(5)}` : v;
  };
  const fmtPhone = (value) => {
    const v = String(value || '').replace(/\D/g, '');
    if (v.length === 10) return `(${v.slice(0, 2)}) ${v.slice(2, 6)}-${v.slice(6)}`;
    if (v.length === 11) return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
    return v;
  };
  const fmtCnae = (code) => {
    const v = String(code || '').replace(/\D/g, '').padStart(7, '0');
    return /^\d{7}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 5)}/${v.slice(5)}` : String(code || '');
  };
  const fmtMoney = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
  };
  const yesNo = (value) => (value === true ? 'Sim' : value === false ? 'Não' : '');

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function setupCnpj() {
    const form = $('#cnpj-form');
    if (!form) return;
    const input = $('#cnpj-input');
    const check = $('#cnpj-check');
    const submit = $('#cnpj-submit');
    const out = $('#cnpj-result');
    let requestId = 0;

    const updateCheck = () => {
      const v = cnpjClean(input.value);
      check.className = 'cnpj-check';
      if (v.length < 14) { check.textContent = v ? `${v.length}/14` : ''; return; }
      const ok = cnpjIsValid(v);
      check.textContent = ok ? '✓ dígitos conferem' : '✕ dígitos não conferem';
      check.classList.add(ok ? 'is-ok' : 'is-bad');
    };

    input.addEventListener('input', () => {
      const start = input.selectionStart;
      const before = input.value.length;
      input.value = cnpjFormat(input.value);
      if (start != null && document.activeElement === input) {
        const pos = Math.max(0, start + (input.value.length - before));
        input.setSelectionRange(pos, pos);
      }
      updateCheck();
    });

    const row = (dl, label, value) => {
      if (!value) return;
      dl.append(el('dt', '', label), el('dd', '', value));
    };

    const summaryText = (d) => [
      `CNPJ: ${cnpjFormat(d.cnpj)}`,
      `Razão social: ${d.razao || ''}`,
      d.fantasia ? `Nome fantasia: ${d.fantasia}` : '',
      `Situação: ${d.situacao || ''}${d.situacaoData ? ` desde ${fmtDate(d.situacaoData)}` : ''}`,
      `Endereço: ${address(d)}`,
      d.cnae ? `Atividade principal: ${fmtCnae(d.cnae.codigo)} ${d.cnae.descricao || ''}` : '',
    ].filter(Boolean).join('\n');

    const address = (d) => {
      const line1 = [d.logradouro, d.numero].filter(Boolean).join(', ');
      return [line1, d.complemento, d.bairro, [d.cidade, d.uf].filter(Boolean).join('/'), fmtCep(d.cep) ? `CEP ${fmtCep(d.cep)}` : '']
        .map((p) => String(p || '').trim()).filter(Boolean).join(' · ');
    };

    const copyButton = (label, getText) => {
      const button = el('button', 'tool-secondary', label);
      button.type = 'button';
      button.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(getText());
          setStatus('Copiado para a área de transferência.', 'success');
        } catch (error) {
          setStatus('Não foi possível copiar. Selecione o texto e copie manualmente.', 'error');
        }
      });
      return button;
    };

    const render = (d) => {
      out.replaceChildren();
      const head = el('div', 'cnpj-head');
      const titles = el('div');
      titles.append(el('small', 'tools-kicker', `${cnpjFormat(d.cnpj)}${d.tipo ? ` · ${String(d.tipo).toLowerCase()}` : ''}`));
      titles.append(el('h3', '', d.razao || 'Razão social não informada'));
      if (d.fantasia) titles.append(el('p', 'cnpj-fantasia', d.fantasia));
      const situacao = String(d.situacao || 'Não informada');
      const badge = el('span', `cnpj-badge ${/ativa/i.test(situacao) ? 'is-ok' : /baixada|nula|inapta/i.test(situacao) ? 'is-bad' : 'is-warn'}`, situacao);
      head.append(titles, badge);
      out.append(head);

      const grid = el('div', 'cnpj-grid');
      const box = (title) => {
        const section = el('section', 'cnpj-box');
        section.append(el('h4', '', title));
        const dl = el('dl');
        section.append(dl);
        grid.append(section);
        return dl;
      };
      const cad = box('Cadastro');
      row(cad, 'Situação', [situacao, d.situacaoData ? `desde ${fmtDate(d.situacaoData)}` : ''].filter(Boolean).join(' '));
      if (d.motivo && !/sem motivo/i.test(d.motivo)) row(cad, 'Motivo', d.motivo);
      row(cad, 'Abertura', fmtDate(d.abertura));
      row(cad, 'Natureza jurídica', d.natureza);
      row(cad, 'Porte', d.porte);
      row(cad, 'Capital social', fmtMoney(d.capital));
      row(cad, 'Simples Nacional', yesNo(d.simples));
      row(cad, 'MEI', yesNo(d.mei));

      const con = box('Endereço e contato');
      row(con, 'Endereço', address(d));
      row(con, 'Telefone', (d.telefones || []).map(fmtPhone).filter(Boolean).join(' · '));
      row(con, 'E-mail', d.email ? String(d.email).toLowerCase() : '');
      out.append(grid);

      if (d.cnae) {
        const act = el('section', 'cnpj-box cnpj-wide');
        act.append(el('h4', '', 'Atividades (CNAE)'));
        const main = el('p', 'cnpj-cnae');
        main.append(el('b', '', fmtCnae(d.cnae.codigo)), document.createTextNode(` ${d.cnae.descricao || ''} `), el('span', 'cnpj-tag', 'principal'));
        act.append(main);
        if (d.cnaes.length) {
          const more = el('details', 'cnpj-more');
          more.append(el('summary', '', `${d.cnaes.length} atividade${d.cnaes.length > 1 ? 's' : ''} secundária${d.cnaes.length > 1 ? 's' : ''}`));
          const list = el('ul');
          d.cnaes.forEach((c) => {
            const li = el('li');
            li.append(el('b', '', fmtCnae(c.codigo)), document.createTextNode(` ${c.descricao || ''}`));
            list.append(li);
          });
          more.append(list);
          act.append(more);
        }
        out.append(act);
      }

      if (d.socios.length) {
        const soc = el('section', 'cnpj-box cnpj-wide');
        soc.append(el('h4', '', `Quadro de sócios (${d.socios.length})`));
        const list = el('ul', 'cnpj-socios');
        d.socios.forEach((s) => {
          const li = el('li');
          li.append(el('b', '', s.nome || 'Nome não informado'));
          const extra = [s.qualificacao, s.desde ? `desde ${fmtDate(s.desde)}` : ''].filter(Boolean).join(' · ');
          if (extra) li.append(el('span', '', extra));
          list.append(li);
        });
        soc.append(list);
        out.append(soc);
      }

      const actions = el('div', 'tool-actions');
      actions.append(
        copyButton('Copiar resumo', () => summaryText(d)),
        copyButton('Copiar endereço', () => address(d)),
      );
      out.append(actions, el('p', 'tool-hint', `Fonte: ${d.fonte}.`));
      out.hidden = false;
    };

    const consult = async () => {
      const v = cnpjClean(input.value);
      updateCheck();
      if (v.length !== 14) {
        setStatus('O CNPJ precisa ter 14 caracteres.', 'error');
        input.focus();
        return;
      }
      if (!cnpjIsValid(v)) {
        setStatus('Os dígitos verificadores não conferem. Confira se o CNPJ foi digitado certo.', 'error');
        input.focus();
        return;
      }
      const current = ++requestId;
      submit.disabled = true;
      out.hidden = true;
      setStatus('Consultando…');
      try {
        const data = await lookupCnpj(v);
        if (current !== requestId) return;
        render(data);
        setStatus('');
        const url = new URL(window.location.href);
        url.searchParams.set('cnpj', v);
        window.history.replaceState(null, '', url);
      } catch (error) {
        if (current !== requestId) return;
        setStatus(error.message === 'nao_encontrado'
          ? 'CNPJ não encontrado na base pública. Se ele foi aberto há poucos dias, tente de novo mais tarde.'
          : 'As fontes de consulta não responderam agora (podem estar com limite de acessos). Tente de novo em um minuto.', 'error');
      } finally {
        if (current === requestId) submit.disabled = false;
      }
    };

    form.addEventListener('submit', (event) => { event.preventDefault(); consult(); });
    const initial = cnpjClean(new URLSearchParams(window.location.search).get('cnpj'));
    if (initial) {
      input.value = cnpjFormat(initial);
      consult();
    }
  }

  // ---------- Cotação do Banco Central (PTAX e boletim do dia) ----------
  // Fonte principal: API Olinda do BCB. Reserva: BrasilAPI (que repassa os mesmos boletins do BCB).
  function setupPtax() {
    const strip = $('#ptax-strip');
    if (!strip) return;
    const updated = $('#ptax-updated');
    const REFRESH_MS = 5 * 60 * 1000;
    const pad = (n) => String(n).padStart(2, '0');
    const fmt4 = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : '—');

    // Data de hoje no horário de Brasília.
    const todayBr = () => {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const [y, m, d] = parts.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d));
    };
    const addDays = (date, days) => new Date(date.getTime() + days * 86400000);
    const mdy = (date) => `${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}-${date.getUTCFullYear()}`;
    const ymd = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

    // Normaliza um boletim: { compra, venda, quando: 'AAAA-MM-DD HH:MM:SS', tipo }
    const norm = (compra, venda, quando, tipo) => ({
      compra: Number(compra), venda: Number(venda), quando: String(quando || '').replace('T', ' '), tipo: String(tipo || ''),
    });

    const fromOlinda = async (moeda) => {
      const end = todayBr();
      const start = addDays(end, -10);
      const url = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/'
        + 'CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)'
        + `?@moeda='${moeda}'&@dataInicial='${mdy(start)}'&@dataFinalCotacao='${mdy(end)}'&$format=json`;
      const res = await fetchJson(url, 10000);
      if (!res.ok || !Array.isArray(res.data?.value)) throw new Error('olinda');
      return res.data.value.map((v) => norm(v.cotacaoCompra, v.cotacaoVenda, v.dataHoraCotacao, v.tipoBoletim));
    };

    const fromBrasilApi = async (moeda) => {
      const today = todayBr();
      const get = async (date) => {
        const res = await fetchJson(`https://brasilapi.com.br/api/cambio/v1/cotacao/${moeda}/${ymd(date)}`, 10000);
        if (!res.ok || !Array.isArray(res.data?.cotacoes)) throw new Error('brasilapi');
        return res.data.cotacoes.map((v) => norm(v.cotacao_compra, v.cotacao_venda, v.data_hora_cotacao, v.tipo_boletim));
      };
      const list = await get(today);
      // Antes das 13h o dia ainda não tem PTAX: busca também a do dia útil anterior.
      if (!list.some((b) => /fechamento/i.test(b.tipo))) {
        const firstDay = list[0]?.quando.slice(0, 10);
        const prevBase = firstDay ? new Date(`${firstDay}T00:00:00Z`) : today;
        list.push(...await get(addDays(prevBase, -1)).catch(() => []));
      }
      return list;
    };

    const pick = (list) => {
      const valid = list.filter((b) => Number.isFinite(b.compra) && Number.isFinite(b.venda) && b.quando)
        .sort((a, b) => a.quando.localeCompare(b.quando));
      const ptax = [...valid].reverse().find((b) => /fechamento/i.test(b.tipo)) || null;
      const boletim = [...valid].reverse().find((b) => !/fechamento/i.test(b.tipo)) || null;
      return { ptax, boletim };
    };

    const dayLabel = (quando) => `${quando.slice(8, 10)}/${quando.slice(5, 7)}`;
    // O BC identifica os boletins pela hora cheia (10:00, 11:00, 12:00, 13:00).
    const hourLabel = (b) => (/abertura|intermedi/i.test(b.tipo) ? `${b.quando.slice(11, 13)}:00` : b.quando.slice(11, 16));

    const fill = (moeda, data) => {
      const table = strip.querySelector(`.ptax-table[data-moeda="${moeda}"]`);
      if (!table) return;
      const set = (rowName, label, b) => {
        const row = table.querySelector(`tr[data-row="${rowName}"]`);
        const cells = row.querySelectorAll('th, td');
        cells[0].textContent = label;
        cells[1].textContent = b ? fmt4(b.compra) : '—';
        cells[2].textContent = b ? fmt4(b.venda) : '—';
        row.hidden = !b;
      };
      set('ptax', data.ptax ? `${dayLabel(data.ptax.quando)} (PTAX)` : 'PTAX', data.ptax);
      // O boletim só aparece se for mais novo que a PTAX mostrada.
      const showBoletim = data.boletim && (!data.ptax || data.boletim.quando.slice(0, 10) >= data.ptax.quando.slice(0, 10));
      set('boletim', showBoletim ? `${dayLabel(data.boletim.quando)}-${hourLabel(data.boletim)}` : '', showBoletim ? data.boletim : null);
    };

    const load = async (moeda) => {
      try {
        return { ...pick(await fromOlinda(moeda)), fonte: 'Banco Central' };
      } catch (error) {
        console.warn('Olinda/BCB indisponível, usando BrasilAPI:', error);
        return { ...pick(await fromBrasilApi(moeda)), fonte: 'Banco Central, via BrasilAPI' };
      }
    };

    let loadedOnce = false;
    const refresh = async () => {
      try {
        const [usd, eur] = await Promise.all([load('USD'), load('EUR')]);
        if (!usd.ptax && !usd.boletim) throw new Error('sem_dados');
        fill('USD', usd);
        fill('EUR', eur);
        loadedOnce = true;
        const now = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date());
        const fonte = usd.fonte === eur.fonte ? usd.fonte : `${usd.fonte} / ${eur.fonte}`;
        updated.textContent = `Atualizado às ${now} (${fonte}) · atualiza sozinho a cada 5 min`;
        strip.classList.remove('is-error');
      } catch (error) {
        console.error(error);
        updated.textContent = loadedOnce
          ? 'Não foi possível atualizar agora. Os valores abaixo são os últimos recebidos do Banco Central, com a data e a hora de cada boletim.'
          : 'Cotação do Banco Central indisponível no momento. Tentando de novo em 30 segundos.';
        strip.classList.toggle('is-error', !loadedOnce);
        if (!loadedOnce) setTimeout(refresh, 30000);
      } finally {
        strip.setAttribute('aria-busy', 'false');
      }
    };

    refresh();
    let timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearInterval(timer);
      } else {
        refresh();
        clearInterval(timer);
        timer = setInterval(refresh, REFRESH_MS);
      }
    });
  }

  // ---------- Calculadora de férias (CLT) ----------
  // Tabelas de 2026. Fontes: Portaria Interministerial MPS/MF nº 13/2026 (INSS) e
  // Lei nº 15.270/2025 + tabela progressiva mensal da Receita Federal (IRRF).
  // Ao virar o ano, troque os valores abaixo e o texto "2026" da página.
  const FERIAS_TABELAS = {
    ano: 2026,
    inss: [ // [limite da faixa, alíquota]
      [1621.00, 0.075],
      [2902.84, 0.09],
      [4354.27, 0.12],
      [8475.55, 0.14],
    ],
    irrf: [ // [limite da faixa, alíquota, parcela a deduzir]
      [2428.80, 0, 0],
      [2826.65, 0.075, 182.16],
      [3751.05, 0.15, 394.16],
      [4664.68, 0.225, 675.49],
      [Infinity, 0.275, 908.73],
    ],
    dependente: 189.59,
    simplificado: 607.20,
    reducao: { ate: 5000, maxima: 312.89, fim: 7350, a: 978.62, b: 0.133145 },
  };

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  // CLT art. 130: faltas injustificadas no período aquisitivo reduzem os dias de direito.
  const feriasDireito = (faltas) => {
    if (faltas <= 5) return 30;
    if (faltas <= 14) return 24;
    if (faltas <= 23) return 18;
    if (faltas <= 32) return 12;
    return 0;
  };

  const calcInss = (base, t = FERIAS_TABELAS) => {
    let total = 0;
    let piso = 0;
    for (const [limite, aliq] of t.inss) {
      if (base <= piso) break;
      total += (Math.min(base, limite) - piso) * aliq;
      piso = limite;
    }
    return round2(total);
  };

  const calcIrrf = (tributavel, inss, dependentes, t = FERIAS_TABELAS) => {
    const legais = inss + dependentes * t.dependente;
    const usaSimplificado = t.simplificado > legais;
    const deducao = usaSimplificado ? t.simplificado : legais;
    const base = Math.max(0, round2(tributavel - deducao));
    const faixa = t.irrf.find(([limite]) => base <= limite);
    const imposto = Math.max(0, round2(base * faixa[1] - faixa[2]));
    const r = t.reducao;
    let reducao = 0;
    if (tributavel <= r.ate) reducao = Math.min(imposto, r.maxima);
    else if (tributavel <= r.fim) reducao = Math.max(0, Math.min(imposto, round2(r.a - r.b * tributavel)));
    return { base, deducao, usaSimplificado, aliquota: faixa[1], imposto, reducao, valor: round2(imposto - reducao) };
  };

  const calcFerias = ({ salario, media = 0, faltas = 0, vender = false, dias = null, dependentes = 0 }) => {
    const direito = feriasDireito(faltas);
    const diasAbono = vender ? Math.floor(direito / 3) : 0;
    const maxGozo = direito - diasAbono;
    const diasGozo = dias == null ? maxGozo : dias;
    const remuneracao = round2(salario + media);
    const ferias = round2(remuneracao / 30 * diasGozo);
    const terco = round2(ferias / 3);
    const abono = round2(remuneracao / 30 * diasAbono);
    const tercoAbono = round2(abono / 3);
    const bruto = round2(ferias + terco + abono + tercoAbono);
    const tributavel = round2(ferias + terco);
    const inss = calcInss(tributavel);
    const ir = calcIrrf(tributavel, inss, dependentes);
    const liquido = round2(bruto - inss - ir.valor);
    return { direito, diasAbono, maxGozo, diasGozo, remuneracao, ferias, terco, abono, tercoAbono, bruto, tributavel, inss, ir, liquido };
  };

  function setupFerias() {
    const form = $('#ferias-form');
    if (!form) return;
    const out = $('#ferias-result');
    const fields = {
      salario: $('#f-salario'), media: $('#f-media'), faltas: $('#f-faltas'),
      vender: $('#f-vender'), dias: $('#f-dias'), dependentes: $('#f-dependentes'), inicio: $('#f-inicio'),
    };
    const diasHint = $('#f-dias-hint');
    const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const pct = (n) => `${(n * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    const fmtDia = (d) => d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
    const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
    const intOf = (input, fallback = 0) => {
      const n = parseInt(String(input.value).replace(/\D/g, ''), 10);
      return Number.isFinite(n) ? n : fallback;
    };

    const row = (tbody, label, value, cls = '') => {
      const tr = el('tr', cls);
      tr.append(el('th', '', label), el('td', '', value));
      tbody.append(tr);
    };

    const render = () => {
      setStatus('');
      out.hidden = true;
      out.replaceChildren();
      const salario = parseAmount(fields.salario.value);
      if (!fields.salario.value.trim()) return;
      if (!Number.isFinite(salario) || salario <= 0) { setStatus('Informe um salário válido, por exemplo 3.500,00.', 'error'); return; }
      const mediaRaw = fields.media.value.trim();
      const media = mediaRaw ? parseAmount(mediaRaw) : 0;
      if (!Number.isFinite(media) || media < 0) { setStatus('A média de variáveis precisa ser um valor em reais, ou fique em branco.', 'error'); return; }
      const faltas = intOf(fields.faltas);
      const dependentes = Math.min(intOf(fields.dependentes), 20);
      const vender = fields.vender.checked;

      const direito = feriasDireito(faltas);
      const maxGozo = direito - (vender ? Math.floor(direito / 3) : 0);
      fields.dias.max = String(maxGozo);
      fields.dias.placeholder = String(maxGozo);
      if (direito === 0) {
        setStatus(`Com ${faltas} faltas injustificadas no período aquisitivo, a CLT (art. 130) tira o direito às férias desse período.`, 'error');
        diasHint.textContent = '';
        return;
      }
      const diasRaw = fields.dias.value.trim();
      const dias = diasRaw ? intOf(fields.dias) : maxGozo;
      if (dias > maxGozo) { setStatus(`Você tem direito a ${maxGozo} dias de descanso neste cálculo. Ajuste os dias de férias.`, 'error'); return; }
      if (dias < 5) { setStatus('Nenhum período de férias pode ter menos de 5 dias corridos (CLT, art. 134).', 'error'); return; }

      const resto = maxGozo - dias;
      let aviso = '';
      if (resto > 0 && resto < 5) aviso = `Sobrariam ${resto} dias, menos que o mínimo de 5 para um período. Prefira ${maxGozo} dias de uma vez ou deixe ao menos 5 para depois.`;
      else if (resto > 0 && dias < 14 && resto < 14) aviso = 'Quando as férias são divididas, um dos períodos precisa ter pelo menos 14 dias. Com essa divisão nenhum período chega a 14.';
      else if (resto > 0) aviso = `Férias fracionadas: este cálculo cobre ${dias} dias. Os ${resto} dias restantes são pagos quando você tirar o próximo período, em até mais dois períodos.`;
      diasHint.textContent = aviso;

      const r = calcFerias({ salario, media, faltas, vender, dias, dependentes });

      const head = el('div', 'ferias-total');
      head.append(el('small', '', 'Valor líquido estimado'), el('strong', '', brl(r.liquido)),
        el('p', 'currency-meta', `Bruto ${brl(r.bruto)} − descontos ${brl(r.inss + r.ir.valor)} · tabelas de ${FERIAS_TABELAS.ano}`));
      out.append(head);

      const grid = el('div', 'ferias-grid');
      const box = (title) => {
        const wrap = el('div', 'ferias-box');
        wrap.append(el('h4', '', title));
        const table = el('table', 'ferias-table');
        const tbody = el('tbody');
        table.append(tbody);
        wrap.append(table);
        grid.append(wrap);
        return tbody;
      };

      const prov = box('Proventos');
      row(prov, `Férias (${r.diasGozo} dias × ${brl(r.remuneracao / 30)})`, brl(r.ferias));
      row(prov, '1/3 constitucional das férias', brl(r.terco));
      if (r.diasAbono) {
        row(prov, `Abono pecuniário (${r.diasAbono} dias vendidos)`, brl(r.abono));
        row(prov, '1/3 sobre o abono', brl(r.tercoAbono));
      }
      row(prov, 'Total bruto', brl(r.bruto), 'is-total');

      const desc = box('Descontos');
      row(desc, `INSS sobre ${brl(r.tributavel)}`, brl(r.inss));
      const irLabel = r.ir.imposto === 0
        ? `IRRF (base ${brl(r.ir.base)}, faixa isenta)`
        : `IRRF (base ${brl(r.ir.base)}, alíquota ${pct(r.ir.aliquota)})`;
      row(desc, irLabel, brl(r.ir.imposto));
      if (r.ir.reducao > 0) row(desc, 'Redução do IR (Lei 15.270/2025)', `− ${brl(r.ir.reducao)}`);
      row(desc, 'Total de descontos', brl(r.inss + r.ir.valor), 'is-total');
      out.append(grid);

      const notes = el('ul', 'ferias-notes');
      const note = (t) => notes.append(el('li', '', t));
      note(`Direito: ${r.direito} dias${faltas > 5 ? ` (reduzido por ${faltas} faltas injustificadas)` : ''}${r.diasAbono ? `, dos quais ${r.diasAbono} vendidos e ${r.maxGozo} de descanso` : ''}.`);
      if (media > 0) note(`Remuneração usada: salário ${brl(salario)} + média de variáveis ${brl(media)} = ${brl(r.remuneracao)}.`);
      note(r.ir.usaSimplificado
        ? `No IR foi usado o desconto simplificado de ${brl(FERIAS_TABELAS.simplificado)}, que neste caso é maior que INSS${dependentes ? ' + dependentes' : ''}.`
        : `No IR foram deduzidos o INSS${dependentes ? ` e ${dependentes} dependente(s) × ${brl(FERIAS_TABELAS.dependente)}` : ''}, total ${brl(r.ir.deducao)}.`);
      if (r.diasAbono) note('O abono pecuniário e o 1/3 sobre ele não têm desconto de INSS nem de Imposto de Renda.');

      const inicioRaw = fields.inicio.value;
      if (inicioRaw) {
        const inicio = new Date(`${inicioRaw}T00:00:00Z`);
        if (!Number.isNaN(inicio.getTime())) {
          note(`Pagamento até ${fmtDia(addDays(inicio, -2))} (2 dias antes do início, CLT art. 145). Último dia de férias: ${fmtDia(addDays(inicio, r.diasGozo - 1))}; volta ao trabalho em ${fmtDia(addDays(inicio, r.diasGozo))}.`);
          const dow = inicio.getUTCDay();
          if (dow === 5 || dow === 6) note('Atenção: as férias não podem começar nos 2 dias que antecedem feriado ou o repouso semanal (CLT art. 134 §3º). Para quem folga no domingo, sexta e sábado não são permitidos.');
        }
      }
      out.append(notes);
      out.hidden = false;
    };

    // Formata o salário como moeda ao sair do campo, sem atrapalhar a digitação.
    [fields.salario, fields.media].forEach((input) => input.addEventListener('blur', () => {
      const n = parseAmount(input.value);
      if (input.value.trim() && Number.isFinite(n) && n >= 0) input.value = n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }));
    form.addEventListener('input', render);
    form.addEventListener('change', render);
    form.addEventListener('submit', (e) => { e.preventDefault(); render(); });
    form.addEventListener('reset', () => setTimeout(() => { diasHint.textContent = ''; render(); }, 0));
    render();
  }

  // Calculadora de impostos: Simples Nacional, ICMS, PIS/COFINS e ISS (tudo local).
  // Faixas: LC 123/2006, Anexos I a V (redação da LC 155/2016; 6ª faixa de 2027 em diante pela LC 214/2025).
  const SIMPLES_LIMITES = [180000, 360000, 720000, 1800000, 3600000, 4800000];
  const SIMPLES_ANEXOS = {
    I: { nome: 'Anexo I (comércio)', aliq: [4, 7.3, 9.5, 10.7, 14.3, 19], ded: [0, 5940, 13860, 22500, 87300, 378000], sexta2027: 18.9 },
    II: { nome: 'Anexo II (indústria)', aliq: [4.5, 7.8, 10, 11.2, 14.7, 30], ded: [0, 5940, 13860, 22500, 85500, 720000], sexta2027: 29.9 },
    III: { nome: 'Anexo III (serviços)', aliq: [6, 11.2, 13.5, 16, 21, 33], ded: [0, 9360, 17640, 35640, 125640, 648000], sexta2027: 32.9 },
    IV: { nome: 'Anexo IV (serviços)', aliq: [4.5, 9, 10.2, 14, 22, 33], ded: [0, 8100, 12420, 39780, 183780, 828000], sexta2027: 32.9 },
    V: { nome: 'Anexo V (serviços)', aliq: [15.5, 18, 19.5, 20.5, 23, 30.5], ded: [0, 4500, 9900, 17100, 62100, 540000], sexta2027: 30.4 }
  };

  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const money = (value) => brl.format(Math.round((value + Number.EPSILON) * 100) / 100);
  const pct = (value, digits = 2) => `${(value * 100).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
  const pctNum = (value) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Lê um campo de valor; vazio vira `empty` (padrão 0). Retorna NaN se inválido.
  const readValue = (id, empty = 0) => {
    const node = document.getElementById(id);
    const raw = node ? node.value.trim() : '';
    if (!raw) return empty;
    const value = parseAmount(raw);
    return Number.isFinite(value) && value >= 0 ? value : NaN;
  };

  const setTaxStatus = (id, text, type = '') => {
    const node = document.getElementById(id);
    if (!node) return;
    node.textContent = text || '';
    node.className = `tool-status${type ? ` is-${type}` : ''}`;
  };

  // rows: [rótulo, valor, destaque?]
  const renderResult = (id, headline, label, rows, formula) => {
    const node = document.getElementById(id);
    if (!node) return;
    if (!rows) { node.innerHTML = ''; return; }
    node.innerHTML = `<div class="tax-headline"><small>${escapeHtml(label)}</small><strong>${escapeHtml(headline)}</strong></div>`
      + `<dl class="tax-rows">${rows.map(([k, v, strong]) => `<div${strong ? ' class="is-strong"' : ''}><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`
      + (formula ? `<p class="tax-formula">${escapeHtml(formula)}</p>` : '');
  };

  const simplesTabela = (anexoKey, ano) => {
    const base = SIMPLES_ANEXOS[anexoKey];
    const aliq = base.aliq.slice();
    if (ano === '2027') aliq[5] = base.sexta2027;
    return { nome: base.nome, aliq, ded: base.ded };
  };

  // Retorna a alíquota efetiva (fração) e a faixa (0 a 5) para uma RBT12.
  const simplesEfetiva = (tabela, rbt12) => {
    let faixa = SIMPLES_LIMITES.findIndex((limite) => rbt12 <= limite);
    if (faixa < 0) faixa = 5;
    const nominal = tabela.aliq[faixa] / 100;
    const efetiva = faixa === 0 ? nominal : (rbt12 * nominal - tabela.ded[faixa]) / rbt12;
    return { faixa, nominal, efetiva };
  };

  function setupTaxes() {
    // Abas
    const tabs = Array.from(document.querySelectorAll('.tax-tabs [role=tab]'));
    const selectTab = (name, focus = false) => {
      tabs.forEach((tab) => {
        const on = tab.dataset.tab === name;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
        if (on && focus) tab.focus();
      });
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => {
        selectTab(tab.dataset.tab);
        history.replaceState(null, '', `#${tab.dataset.tab}`);
      });
      tab.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = tabs[(index + step + tabs.length) % tabs.length];
        selectTab(next.dataset.tab, true);
        history.replaceState(null, '', `#${next.dataset.tab}`);
      });
    });
    const fromHash = () => {
      const name = location.hash.replace('#', '');
      if (tabs.some((tab) => tab.dataset.tab === name)) selectTab(name);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);

    // Simples Nacional
    const snAnexo = $('#sn-anexo');
    const snAno = $('#sn-ano');
    const snFolhaField = $('#sn-folha-field');
    const calcSimples = () => {
      const fatorR = snAnexo.value === 'R';
      snFolhaField.hidden = !fatorR;
      const ano = snAno.value;
      const mes = readValue('sn-mes', NaN);
      let rbt12 = readValue('sn-rbt12', 0);
      const folha = readValue('sn-folha', NaN);
      const notes = [];
      if (!Number.isFinite(mes) || Number.isNaN(rbt12)) {
        setTaxStatus('sn-status', 'Informe o faturamento do mês e a receita dos últimos 12 meses com números, por exemplo 40.000,00.', 'error');
        renderResult('sn-result');
        return;
      }
      if (rbt12 === 0) {
        rbt12 = mes * 12;
        notes.push('Sem RBT12, foi considerado o primeiro mês de atividade (faturamento do mês × 12).');
      }
      if (rbt12 <= 0) {
        setTaxStatus('sn-status', 'Informe um faturamento maior que zero.', 'error');
        renderResult('sn-result');
        return;
      }
      if (rbt12 > 4800000) {
        setTaxStatus('sn-status', 'Com RBT12 acima de R$ 4.800.000,00 a empresa ultrapassa o limite do Simples Nacional e deve ser excluída do regime (LC 123/2006, art. 3º, II).', 'error');
        renderResult('sn-result');
        return;
      }
      let anexoKey = snAnexo.value;
      let r = null;
      if (fatorR) {
        if (!Number.isFinite(folha) || folha <= 0) {
          setTaxStatus('sn-status', 'Para o fator r, informe a folha de salários dos últimos 12 meses (salários, pró-labore, FGTS e INSS patronal).', 'error');
          renderResult('sn-result');
          return;
        }
        r = folha / rbt12;
        anexoKey = r >= 0.28 ? 'III' : 'V';
        notes.push(`Fator r de ${pct(r)}: ${r >= 0.28 ? 'igual ou acima' : 'abaixo'} de 28%, então a atividade vai para o ${anexoKey === 'III' ? 'Anexo III' : 'Anexo V'}.`);
      }
      if (rbt12 > 3600000) notes.push('RBT12 acima do sublimite de R$ 3.600.000,00: o ICMS ou o ISS sai do DAS e é pago à parte. O DAS real fica menor que o valor abaixo.');
      const tabela = simplesTabela(anexoKey, ano);
      const { faixa, nominal, efetiva } = simplesEfetiva(tabela, rbt12);
      const das = mes * efetiva;
      setTaxStatus('sn-status', notes.join(' '));
      renderResult('sn-result', money(das), `DAS estimado · ${tabela.nome}`, [
        ['Faixa', `${faixa + 1}ª faixa`],
        ['Alíquota nominal', pctNum(tabela.aliq[faixa])],
        ['Parcela a deduzir', money(tabela.ded[faixa])],
        ['Alíquota efetiva', pct(efetiva, 4), true],
        ['Faturamento do mês', money(mes)],
        ['Valor do DAS', money(das), true]
      ], faixa === 0
        ? `Na 1ª faixa a alíquota efetiva é a própria nominal: ${money(mes)} × ${pct(efetiva, 4)} = ${money(das)}`
        : `(${money(rbt12)} × ${pctNum(tabela.aliq[faixa])} − ${money(tabela.ded[faixa])}) ÷ ${money(rbt12)} = ${pct(efetiva, 4)}  →  ${money(mes)} × ${pct(efetiva, 4)} = ${money(das)}`);
      const faixas = ['Até R$ 180.000,00', 'De R$ 180.000,01 a R$ 360.000,00', 'De R$ 360.000,01 a R$ 720.000,00', 'De R$ 720.000,01 a R$ 1.800.000,00', 'De R$ 1.800.000,01 a R$ 3.600.000,00', 'De R$ 3.600.000,01 a R$ 4.800.000,00'];
      $('#sn-table').innerHTML = `<table class="tax-table"><caption>${escapeHtml(tabela.nome)} · ${ano === '2027' ? '2027 e 2028' : ano === '2029' ? '2029 em diante' : ano}</caption><thead><tr><th scope="col">Faixa</th><th scope="col">Receita bruta em 12 meses</th><th scope="col">Alíquota</th><th scope="col">Parcela a deduzir</th></tr></thead><tbody>${faixas.map((texto, i) => `<tr${i === faixa ? ' class="is-current"' : ''}><td>${i + 1}ª</td><td>${texto}</td><td>${pctNum(tabela.aliq[i])}</td><td>${i ? money(tabela.ded[i]) : '–'}</td></tr>`).join('')}</tbody></table>`;
    };

    // ICMS
    const calcIcms = () => {
      const valor = readValue('icms-valor', NaN);
      const aliqPct = readValue('icms-aliq', NaN);
      const reducaoPct = readValue('icms-reducao', 0);
      const modo = $('input[name=icms-modo]:checked').value;
      if (!Number.isFinite(valor) || !Number.isFinite(aliqPct) || !Number.isFinite(reducaoPct)) {
        setTaxStatus('icms-status', 'Informe o valor e a alíquota com números, por exemplo 1.000,00 e 18.', 'error');
        renderResult('icms-result');
        return;
      }
      if (aliqPct <= 0 || aliqPct >= 100 || reducaoPct >= 100) {
        setTaxStatus('icms-status', 'A alíquota deve ficar entre 0% e 100%, e a redução da base abaixo de 100%.', 'error');
        renderResult('icms-result');
        return;
      }
      setTaxStatus('icms-status', '');
      const aliq = aliqPct / 100;
      const fatorBase = 1 - reducaoPct / 100;
      const cargaSobrePreco = aliq * fatorBase; // ICMS ÷ preço final
      const reducaoTxt = reducaoPct ? ` × ${pctNum(100 - reducaoPct)} da base` : '';
      if (modo === 'dentro') {
        const base = valor * fatorBase;
        const icms = base * aliq;
        renderResult('icms-result', money(icms), 'ICMS contido no valor', [
          ['Valor da operação (com ICMS)', money(valor)],
          ['Base de cálculo', money(base)],
          ['ICMS', money(icms), true],
          ['Valor sem o ICMS', money(valor - icms)],
          ['Carga sobre o valor sem ICMS', pct(icms / (valor - icms || 1))]
        ], `ICMS = ${money(valor)}${reducaoTxt} × ${pctNum(aliqPct)} = ${money(icms)}`);
      } else {
        const preco = valor / (1 - cargaSobrePreco);
        const base = preco * fatorBase;
        const icms = base * aliq;
        renderResult('icms-result', money(preco), 'Preço com ICMS incluído', [
          ['Valor desejado (sem ICMS)', money(valor)],
          ['Preço de venda', money(preco), true],
          ['Base de cálculo', money(base)],
          ['ICMS', money(icms), true],
          ['Carga sobre o valor sem ICMS', pct(icms / valor)]
        ], `Preço = ${money(valor)} ÷ (1 − ${pct(cargaSobrePreco)}) = ${money(preco)}`);
      }
    };

    // PIS/COFINS
    const pcCreditosField = $('#pc-creditos-field');
    const calcPisCofins = () => {
      const regime = $('input[name=pc-regime]:checked').value;
      const naoCumulativo = regime === 'nao-cumulativo';
      pcCreditosField.hidden = !naoCumulativo;
      const receita = readValue('pc-receita', NaN);
      const icms = readValue('pc-icms', 0);
      const creditos = naoCumulativo ? readValue('pc-creditos', 0) : 0;
      if (!Number.isFinite(receita) || !Number.isFinite(icms) || !Number.isFinite(creditos)) {
        setTaxStatus('pc-status', 'Informe os valores com números, por exemplo 100.000,00.', 'error');
        renderResult('pc-result');
        return;
      }
      if (icms > receita) {
        setTaxStatus('pc-status', 'O ICMS destacado não pode ser maior que a receita.', 'error');
        renderResult('pc-result');
        return;
      }
      const pisAliq = naoCumulativo ? 0.0165 : 0.0065;
      const cofinsAliq = naoCumulativo ? 0.076 : 0.03;
      const base = receita - icms;
      const pisDeb = base * pisAliq;
      const cofinsDeb = base * cofinsAliq;
      const pisCred = creditos * pisAliq;
      const cofinsCred = creditos * cofinsAliq;
      const pis = Math.max(0, pisDeb - pisCred);
      const cofins = Math.max(0, cofinsDeb - cofinsCred);
      const saldo = (pisCred - pisDeb) + (cofinsCred - cofinsDeb);
      setTaxStatus('pc-status', saldo > 0 ? `Os créditos superam os débitos. Sobra ${money(saldo)} de crédito para os próximos meses.` : '');
      const rows = [
        ['Base de cálculo', money(base)],
        [`PIS (${pct(pisAliq)})`, money(pisDeb)],
        [`COFINS (${pct(cofinsAliq)})`, money(cofinsDeb)]
      ];
      if (naoCumulativo) {
        rows.push(['Créditos de PIS', `− ${money(pisCred)}`], ['Créditos de COFINS', `− ${money(cofinsCred)}`]);
      }
      rows.push(['PIS a pagar', money(pis), true], ['COFINS a pagar', money(cofins), true], ['Carga sobre a receita', pct(receita ? (pis + cofins) / receita : 0)]);
      renderResult('pc-result', money(pis + cofins), `PIS + COFINS ${naoCumulativo ? 'não cumulativo' : 'cumulativo'}`, rows,
        naoCumulativo
          ? `(${money(base)} − ${money(creditos)}) × ${pct(pisAliq + cofinsAliq)} = ${money(pis + cofins)}`
          : `${money(base)} × ${pct(pisAliq + cofinsAliq)} = ${money(pis + cofins)}`);
    };

    // ISS
    const calcIss = () => {
      const valor = readValue('iss-valor', NaN);
      const aliqPct = readValue('iss-aliq', NaN);
      const deducoes = readValue('iss-deducoes', 0);
      const retido = $('#iss-retido').checked;
      if (!Number.isFinite(valor) || !Number.isFinite(aliqPct) || !Number.isFinite(deducoes)) {
        setTaxStatus('iss-status', 'Informe o valor do serviço e a alíquota com números, por exemplo 5.000,00 e 5.', 'error');
        renderResult('iss-result');
        return;
      }
      if (deducoes > valor) {
        setTaxStatus('iss-status', 'As deduções não podem ser maiores que o valor do serviço.', 'error');
        renderResult('iss-result');
        return;
      }
      if (aliqPct < 2 || aliqPct > 5) {
        setTaxStatus('iss-status', 'Pela LC 116/2003 a alíquota do ISS fica entre 2% e 5%. Confira a lei do município.', 'error');
        renderResult('iss-result');
        return;
      }
      setTaxStatus('iss-status', '');
      const base = valor - deducoes;
      const iss = base * (aliqPct / 100);
      const rows = [['Valor do serviço', money(valor)]];
      if (deducoes) rows.push(['Deduções', `− ${money(deducoes)}`]);
      rows.push(['Base de cálculo', money(base)], [`ISS (${pctNum(aliqPct)})`, money(iss), true]);
      rows.push(retido
        ? ['Prestador recebe (valor − ISS retido)', money(valor - iss), true]
        : ['Prestador recebe e recolhe o ISS', money(valor)]);
      renderResult('iss-result', money(iss), retido ? 'ISS retido pelo tomador' : 'ISS a recolher', rows,
        `ISS = ${money(base)} × ${pctNum(aliqPct)} = ${money(iss)}`);
    };

    const bind = (formId, fn) => {
      const form = document.getElementById(formId);
      form.addEventListener('input', fn);
      form.addEventListener('change', fn);
      form.addEventListener('submit', (event) => { event.preventDefault(); fn(); });
      fn();
    };
    bind('simples-form', calcSimples);
    bind('icms-form', calcIcms);
    bind('pc-form', calcPisCofins);
    bind('iss-form', calcIss);
  }

  const tool = document.body.dataset.tool;
  if (tool === 'currency') { setupPtax(); setupCurrency(); }
  if (tool === 'qr') { setupQr(); setupPix(); }
  if (tool === 'convert-image') setupImageConverter();
  if (tool === 'remove-bg') setupBackgroundRemoval();
  if (tool === 'cnpj') setupCnpj();
  if (tool === 'ferias') setupFerias();
  if (tool === 'taxes') setupTaxes();
})();
