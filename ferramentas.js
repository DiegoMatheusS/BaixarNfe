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

    const render = (qr, px) => {
      const count = qr.getModuleCount();
      const scale = px / (count + quiet * 2);
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = '#000';
      // Bordas arredondadas por módulo para a imagem ter exatamente o tamanho escolhido sem frestas.
      const edge = (i) => Math.round((i + quiet) * scale);
      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (qr.isDark(row, col)) {
            const x = edge(col);
            const y = edge(row);
            ctx.fillRect(x, y, edge(col + 1) - x, edge(row + 1) - y);
          }
        }
      }
      showSize(px);
    };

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
      try {
        const qr = new window.QRCodeMatrix(0, window.QRErrorCorrectLevel.M);
        qr.addData(value);
        qr.make();
        const px = Number(size.value) || 320;
        render(qr, px);
        generated = { qr, value, px };
        preview?.classList.remove('is-empty', 'is-stale');
        if (hint) hint.textContent = 'Leia com o celular antes de imprimir ou compartilhar.';
        setActions(true);
        setStatus('QR Code gerado no seu navegador. Agora você pode baixar ou imprimir.', 'success');
      } catch (error) {
        console.error(error);
        setActions(false);
        setStatus('O conteúdo é grande demais para este QR Code. Reduza o texto e tente novamente.', 'error');
      }
    };

    const svgMarkup = () => {
      const { qr, px } = generated;
      const count = qr.getModuleCount();
      const total = count + quiet * 2;
      let path = '';
      for (let row = 0; row < count; row += 1) {
        for (let col = 0; col < count; col += 1) {
          if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
    };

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
    text.addEventListener('input', () => {
      updateCount();
      if (!generated) return;
      const changed = text.value.trim() !== generated.value;
      preview?.classList.toggle('is-stale', changed);
      setActions(!changed);
      setStatus(changed ? '' : 'QR Code gerado no seu navegador. Agora você pode baixar ou imprimir.', changed ? '' : 'success');
      if (hint) hint.textContent = changed
        ? 'O texto mudou. Clique em Gerar QR Code para atualizar.'
        : 'Leia com o celular antes de imprimir ou compartilhar.';
    });
    size.addEventListener('change', () => {
      const px = Number(size.value) || 320;
      if (!generated) {
        showSize(px);
        return;
      }
      // Mesmo conteúdo, só muda o tamanho: a prévia acompanha na hora.
      generated.px = px;
      render(generated.qr, px);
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

  // Abas (role=tablist) compartilhadas pelas calculadoras com vários painéis.
  function setupTabs() {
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
  }

  function setupTaxes() {
    setupTabs();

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

  // ---------- Simulador de financiamento (Price e SAC) e juros compostos ----------
  // Tudo é calculado no navegador. Sem TR, inflação, IOF ou seguros obrigatórios além do que o usuário informar.
  const taxaMensal = (valor, tipo) => {
    if (tipo === 'ano') return Math.pow(1 + valor / 100, 1 / 12) - 1; // taxa efetiva anual convertida
    if (tipo === 'ano-nominal') return valor / 100 / 12; // taxa nominal anual dividida por 12
    return valor / 100;
  };

  const calcFinanciamento = ({ valor, meses, taxa, sistema, custoMensal = 0 }) => {
    // O saldo corre sem arredondar e só a exibição arredonda, para a última parcela não acumular diferença.
    const rows = [];
    let saldo = valor;
    const parcelaPrice = taxa === 0 ? valor / meses : valor * taxa / (1 - Math.pow(1 + taxa, -meses));
    let totalPrestacoes = 0;
    for (let n = 1; n <= meses; n += 1) {
      const juros = saldo * taxa;
      let amort = sistema === 'sac' ? valor / meses : parcelaPrice - juros;
      if (n === meses) amort = saldo; // a última parcela zera o saldo
      saldo = n === meses ? 0 : saldo - amort;
      const prestacao = round2(amort + juros);
      totalPrestacoes = round2(totalPrestacoes + prestacao);
      rows.push({ n, prestacao, juros: round2(juros), amort: round2(amort), custo: custoMensal, parcela: round2(prestacao + custoMensal), saldo: round2(saldo) });
    }
    return {
      rows, totalJuros: round2(totalPrestacoes - valor), totalPago: round2(totalPrestacoes + custoMensal * meses),
      totalCustos: round2(custoMensal * meses), primeira: rows[0].parcela, ultima: rows[rows.length - 1].parcela,
    };
  };

  const calcJurosCompostos = ({ inicial, aporte, taxa, meses, inicioDoMes = false }) => {
    const rows = [];
    let montante = inicial;
    let investido = inicial;
    for (let n = 1; n <= meses; n += 1) {
      if (inicioDoMes) montante += aporte;
      const juros = montante * taxa;
      montante += juros;
      if (!inicioDoMes) montante += aporte;
      investido += aporte;
      rows.push({ n, juros: round2(juros), aporte, investido: round2(investido), montante: round2(montante) });
    }
    const final = round2(montante);
    return { rows, montante: final, investido: round2(investido), juros: round2(final - investido) };
  };

  // CSV para Excel em português: separador ";", decimal com vírgula e BOM UTF-8.
  const csvNumero = (n) => n.toFixed(2).replace('.', ',');
  const baixarCsv = (nome, cabecalho, linhas) => {
    const texto = [cabecalho, ...linhas].map((l) => l.join(';')).join('\r\n');
    const blob = new Blob(['\ufeff', texto], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function setupFinanciamento() {
    const form = $('#fin-form');
    const formJuros = $('#jc-form');
    if (!form || !formJuros) return;
    const num = (id, vazio = 0) => { const raw = $(`#${id}`).value.trim(); return raw ? parseAmount(raw) : vazio; };
    const pctBr = (n) => `${(n * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;
    ['fin-valor', 'fin-entrada', 'fin-custo', 'jc-inicial', 'jc-aporte'].forEach((id) => $(`#${id}`).addEventListener('blur', (e) => {
      const n = parseAmount(e.target.value);
      if (e.target.value.trim() && Number.isFinite(n) && n >= 0) e.target.value = n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }));

    const tabela = (container, colunas, linhas) => {
      container.replaceChildren();
      const wrap = el('div', 'fin-table-wrap');
      const table = el('table', 'fin-table');
      const thead = el('thead');
      const tr = el('tr');
      colunas.forEach((c) => tr.append(el('th', '', c)));
      thead.append(tr);
      const tbody = el('tbody');
      linhas.forEach((l) => {
        const row = el('tr');
        l.forEach((c) => row.append(el('td', '', c)));
        tbody.append(row);
      });
      table.append(thead, tbody);
      wrap.append(table);
      container.append(wrap);
    };

    let ultimoFin = null;
    const renderFin = () => {
      const out = $('#fin-result');
      out.innerHTML = '';
      $('#fin-tabela').replaceChildren();
      $('#fin-csv').hidden = true;
      ultimoFin = null;
      const valorBem = num('fin-valor', NaN);
      const entrada = num('fin-entrada');
      const meses = parseInt($('#fin-meses').value, 10);
      const taxaDigitada = num('fin-taxa', NaN);
      const custo = num('fin-custo');
      const sistema = $('#fin-sistema').value;
      if (!$('#fin-valor').value.trim() || !$('#fin-taxa').value.trim() || !meses) { setTaxStatus('fin-status', 'Informe o valor, o prazo e a taxa de juros para simular.'); return; }
      if (![valorBem, entrada, taxaDigitada, custo].every(Number.isFinite) || valorBem <= 0 || entrada < 0 || taxaDigitada < 0 || custo < 0) { setTaxStatus('fin-status', 'Confira os valores: use números em reais, como 250.000,00, e taxa como 1,05.', 'error'); return; }
      if (entrada >= valorBem) { setTaxStatus('fin-status', 'A entrada precisa ser menor que o valor do bem.', 'error'); return; }
      if (meses < 1 || meses > 480) { setTaxStatus('fin-status', 'O prazo deve ficar entre 1 e 480 meses.', 'error'); return; }
      if (taxaDigitada > 100) { setTaxStatus('fin-status', 'A taxa informada parece alta demais. Confira se o período (mês ou ano) está certo.', 'error'); return; }
      setTaxStatus('fin-status', '');
      const taxa = taxaMensal(taxaDigitada, $('#fin-taxa-tipo').value);
      const financiado = round2(valorBem - entrada);
      const r = calcFinanciamento({ valor: financiado, meses, taxa, sistema, custoMensal: custo });
      const outro = calcFinanciamento({ valor: financiado, meses, taxa, sistema: sistema === 'sac' ? 'price' : 'sac', custoMensal: custo });
      const nome = (x) => (x === 'sac' ? 'SAC' : 'Price');
      const rows = [
        ['Valor financiado', money(financiado)],
        ['Taxa mensal equivalente', pctBr(taxa)],
        [sistema === 'sac' ? 'Primeira parcela (a maior)' : 'Parcela fixa', money(r.primeira), true],
      ];
      if (sistema === 'sac') rows.push(['Última parcela (a menor)', money(r.ultima)]);
      rows.push(['Total de juros', money(r.totalJuros), true]);
      if (custo > 0) rows.push(['Tarifas e seguros somados', money(r.totalCustos)]);
      rows.push(['Total pago ao fim do prazo', money(r.totalPago), true]);
      rows.push([`Comparação: ${nome(sistema === 'sac' ? 'price' : 'sac')}`, `juros ${money(outro.totalJuros)} · parcela ${money(outro.primeira)}${sistema === 'price' ? ' a ' + money(outro.ultima) : ''}`]);
      renderResult('fin-result', money(r.primeira), sistema === 'sac' ? 'Primeira parcela (SAC)' : 'Parcela mensal (Price)', rows,
        `Diferença de juros entre SAC e Price: ${money(Math.abs(outro.totalJuros - r.totalJuros))}. ${sistema === 'sac' ? 'O SAC paga menos juros, mas começa com parcela maior.' : 'A Price tem parcela inicial menor, mas paga mais juros no total.'}`);
      tabela($('#fin-tabela'), ['Parcela', 'Prestação', 'Juros', 'Amortização', ...(custo > 0 ? ['Tarifas'] : []), 'Saldo devedor'],
        r.rows.map((l) => [String(l.n), money(l.prestacao), money(l.juros), money(l.amort), ...(custo > 0 ? [money(l.custo)] : []), money(l.saldo)]));
      ultimoFin = { r, sistema, custo };
      $('#fin-csv').hidden = false;
    };

    $('#fin-csv').addEventListener('click', () => {
      if (!ultimoFin) return;
      const { r, sistema, custo } = ultimoFin;
      baixarCsv(`financiamento-${sistema}.csv`, ['Parcela', 'Prestacao', 'Juros', 'Amortizacao', 'Tarifas e seguros', 'Valor da parcela', 'Saldo devedor'],
        r.rows.map((l) => [l.n, csvNumero(l.prestacao), csvNumero(l.juros), csvNumero(l.amort), csvNumero(custo), csvNumero(l.parcela), csvNumero(l.saldo)]));
    });

    let ultimoJc = null;
    const renderJc = () => {
      const out = $('#jc-result');
      out.innerHTML = '';
      $('#jc-tabela').replaceChildren();
      $('#jc-csv').hidden = true;
      ultimoJc = null;
      const inicial = num('jc-inicial');
      const aporte = num('jc-aporte');
      const taxaDigitada = num('jc-taxa', NaN);
      const periodo = num('jc-periodo', NaN);
      if (!$('#jc-taxa').value.trim() || !$('#jc-periodo').value.trim()) { setTaxStatus('jc-status', 'Informe a taxa de juros e o período para simular.'); return; }
      if (![inicial, aporte, taxaDigitada, periodo].every(Number.isFinite) || inicial < 0 || aporte < 0 || taxaDigitada < 0 || periodo <= 0) { setTaxStatus('jc-status', 'Confira os valores: use números positivos, como 10.000,00.', 'error'); return; }
      if (inicial === 0 && aporte === 0) { setTaxStatus('jc-status', 'Informe o valor inicial ou o aporte mensal.'); return; }
      const meses = Math.round($('#jc-periodo-tipo').value === 'anos' ? periodo * 12 : periodo);
      if (meses < 1 || meses > 600) { setTaxStatus('jc-status', 'O período deve ficar entre 1 mês e 50 anos.', 'error'); return; }
      if (taxaDigitada > 100) { setTaxStatus('jc-status', 'A taxa informada parece alta demais. Confira se o período (mês ou ano) está certo.', 'error'); return; }
      setTaxStatus('jc-status', '');
      const taxa = taxaMensal(taxaDigitada, $('#jc-taxa-tipo').value);
      const inicioDoMes = $('#jc-inicio').checked;
      const r = calcJurosCompostos({ inicial, aporte, taxa, meses, inicioDoMes });
      renderResult('jc-result', money(r.montante), 'Valor acumulado ao fim do período', [
        ['Total investido (inicial + aportes)', money(r.investido)],
        ['Juros ganhos', money(r.juros), true],
        ['Taxa mensal equivalente', pctBr(taxa)],
        ['Período', `${meses} meses`],
        ['Juros sobre o total investido', `${r.investido > 0 ? ((r.juros / r.investido) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '0'}%`],
      ], 'Valor bruto, antes de imposto de renda, taxas e inflação.');
      tabela($('#jc-tabela'), ['Mês', 'Juros do mês', 'Aporte', 'Total investido', 'Acumulado'],
        r.rows.map((l) => [String(l.n), money(l.juros), money(l.aporte), money(l.investido), money(l.montante)]));
      ultimoJc = r;
      $('#jc-csv').hidden = false;
    };
    $('#jc-csv').addEventListener('click', () => {
      if (!ultimoJc) return;
      baixarCsv('juros-compostos.csv', ['Mes', 'Juros do mes', 'Aporte', 'Total investido', 'Acumulado'],
        ultimoJc.rows.map((l) => [l.n, csvNumero(l.juros), csvNumero(l.aporte), csvNumero(l.investido), csvNumero(l.montante)]));
    });

    [[form, renderFin], [formJuros, renderJc]].forEach(([f, fn]) => {
      f.addEventListener('input', fn);
      f.addEventListener('change', fn);
      f.addEventListener('submit', (e) => { e.preventDefault(); fn(); });
      f.addEventListener('reset', () => setTimeout(fn, 0));
    });
    renderFin();
    renderJc();
  }

  // ---------- Horas extras, adicional noturno e DSR ----------
  // CLT art. 59 (extras, mínimo de 50%), art. 73 (noturno: 20% e hora de 52min30s), Lei 605/1949 art. 7º
  // e Súmula 172 do TST (DSR sobre extras). Usa FERIAS_TABELAS para INSS e IRRF de 2026.
  const HORAS = { extra: 0.5, noturno: 0.2, horaNoturna: 60 / 52.5 };

  // Dias do mês: segunda a sábado são dias úteis para o DSR e domingos são repouso.
  const calendarioDsr = (ano, mes, feriados) => {
    const total = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    let domingos = 0;
    for (let d = 1; d <= total; d += 1) if (new Date(Date.UTC(ano, mes, d)).getUTCDay() === 0) domingos += 1;
    const feriadosUteis = Math.min(feriados, total - domingos);
    return { total, domingos, feriados: feriadosUteis, diasUteis: total - domingos - feriadosUteis, diasDsr: domingos + feriadosUteis };
  };

  const calcHorasExtras = ({ salario, divisor, he50 = 0, he100 = 0, heNoturnas = 0, noturnas = 0, reduzida = true, ano, mes, feriados = 0, dsrNoturno = true, dependentes = 0 }) => {
    const vh = salario / divisor;
    const cal = calendarioDsr(ano, mes, feriados);
    const v50 = round2(he50 * vh * (1 + HORAS.extra));
    const v100 = round2(he100 * vh * 2);
    const vNoturnaExtra = round2(heNoturnas * vh * (1 + HORAS.noturno) * (1 + HORAS.extra));
    const horasComputadas = reduzida ? noturnas * HORAS.horaNoturna : noturnas;
    const adicionalNoturno = round2(horasComputadas * vh * HORAS.noturno);
    // Horas extras pagas em dobro (domingo e feriado) já remuneram o repouso e não geram DSR.
    const baseDsr = round2(v50 + vNoturnaExtra + (dsrNoturno ? adicionalNoturno : 0));
    const dsr = cal.diasUteis > 0 ? round2(baseDsr / cal.diasUteis * cal.diasDsr) : 0;
    const extras = round2(v50 + v100 + vNoturnaExtra);
    const bruto = round2(extras + adicionalNoturno + dsr);
    const inssSem = calcInss(salario);
    const irSem = calcIrrf(salario, inssSem, dependentes);
    const inssCom = calcInss(salario + bruto);
    const irCom = calcIrrf(round2(salario + bruto), inssCom, dependentes);
    const descontos = round2(inssCom - inssSem + irCom.valor - irSem.valor);
    const reflexos = {
      decimo: round2(bruto / 12),
      ferias: round2(bruto / 12 * 4 / 3),
      fgts: round2(bruto * 0.08),
    };
    return {
      vh, cal, v50, v100, vNoturnaExtra, horasComputadas, adicionalNoturno, baseDsr, dsr, extras, bruto,
      inssSem, irSem, inssCom, irCom, descontos, liquidoExtra: round2(bruto - descontos),
      liquidoSem: round2(salario - inssSem - irSem.valor), liquidoCom: round2(salario + bruto - inssCom - irCom.valor), reflexos,
    };
  };

  function setupHoras() {
    const form = $('#he-form');
    if (!form) return;
    const out = $('#he-result');
    const hours = (id) => { const raw = $(`#${id}`).value.trim(); return raw ? parseAmount(raw) : 0; };
    const nBr = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    ['he-salario'].forEach((id) => $(`#${id}`).addEventListener('blur', (e) => {
      const n = parseAmount(e.target.value);
      if (e.target.value.trim() && Number.isFinite(n) && n >= 0) e.target.value = n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }));
    const render = () => {
      out.innerHTML = '';
      const salario = parseAmount($('#he-salario').value);
      const mesRaw = /^(\d{4})-(\d{2})$/.exec($('#he-mes').value);
      const he50 = hours('he-50'); const he100 = hours('he-100'); const heNot = hours('he-not50'); const not = hours('he-noturnas');
      const feriados = Math.max(0, parseInt($('#he-feriados').value, 10) || 0);
      const dep = Math.max(0, parseInt($('#he-dep').value, 10) || 0);
      if (!$('#he-salario').value.trim() || !mesRaw) { setTaxStatus('he-status', 'Informe o salário e o mês para ver o cálculo.'); return; }
      if (!Number.isFinite(salario) || salario <= 0) { setTaxStatus('he-status', 'Informe um salário válido, por exemplo 3.500,00.', 'error'); return; }
      if (![he50, he100, heNot, not].every((n) => Number.isFinite(n) && n >= 0)) { setTaxStatus('he-status', 'As horas precisam ser números positivos, como 20 ou 12,5.', 'error'); return; }
      if (he50 + he100 + heNot + not === 0) { setTaxStatus('he-status', 'Informe ao menos um tipo de hora para calcular.'); return; }
      setTaxStatus('he-status', '');
      const r = calcHorasExtras({
        salario, divisor: parseInt($('#he-divisor').value, 10), he50, he100, heNoturnas: heNot, noturnas: not,
        reduzida: $('#he-reduzida').checked, ano: +mesRaw[1], mes: +mesRaw[2] - 1, feriados, dsrNoturno: $('#he-dsr-not').checked, dependentes: dep,
      });
      const rows = [[`Valor da hora normal (salário ÷ ${$('#he-divisor').value})`, money(r.vh)]];
      if (he50) rows.push([`${nBr(he50)} h extras a 50%`, money(r.v50)]);
      if (he100) rows.push([`${nBr(he100)} h extras a 100% (domingo ou feriado)`, money(r.v100)]);
      if (heNot) rows.push([`${nBr(heNot)} h extras noturnas (hora + 20% + 50%)`, money(r.vNoturnaExtra)]);
      if (not) rows.push([`Adicional noturno de 20% (${nBr(r.horasComputadas)} h computadas)`, money(r.adicionalNoturno)]);
      rows.push([`DSR (${money(r.baseDsr)} ÷ ${r.cal.diasUteis} dias úteis × ${r.cal.diasDsr} de repouso)`, money(r.dsr)]);
      rows.push(['Total bruto de extras, adicional e DSR', money(r.bruto), true]);
      rows.push(['Mais INSS e IRRF por causa deles', `− ${money(r.descontos)}`]);
      rows.push(['Quanto entra a mais no líquido', money(r.liquidoExtra), true]);
      rows.push([`Líquido do mês sem extras → com extras`, `${money(r.liquidoSem)} → ${money(r.liquidoCom)}`]);
      renderResult('he-result', money(r.bruto), 'Total bruto no mês (estimativa)', rows,
        `Reflexos médios por mês, se as extras forem habituais: 13º ${money(r.reflexos.decimo)} · férias com 1/3 ${money(r.reflexos.ferias)} · FGTS ${money(r.reflexos.fgts)}`);
      const ul = el('ul', 'ferias-notes');
      [
        `Mês com ${r.cal.total} dias: ${r.cal.domingos} domingos${r.cal.feriados ? ` e ${r.cal.feriados} feriado(s) em dia de semana` : ''}, ${r.cal.diasUteis} dias úteis (segunda a sábado).`,
        r.cal.feriados === 0 && r.cal.diasDsr > 0 ? 'Se houve feriado em dia de semana no mês, informe no campo de feriados: ele aumenta o DSR.' : null,
        'Horas extras a 100% (domingo ou feriado) já pagam o repouso e por isso ficam fora da base do DSR.',
        'O INSS e o IRRF mostrados são a diferença entre o contracheque com e sem as horas, pelas tabelas de 2026.',
      ].filter(Boolean).forEach((t) => ul.append(el('li', '', t)));
      out.append(ul);
      out.hidden = false;
    };
    form.addEventListener('input', render);
    form.addEventListener('change', render);
    form.addEventListener('submit', (e) => { e.preventDefault(); render(); });
    form.addEventListener('reset', () => setTimeout(render, 0));
    render();
  }

  // ---------- Rescisão CLT e 13º salário ----------
  // Reaproveita FERIAS_TABELAS (INSS e IRRF de 2026). Base legal: CLT arts. 146 a 147, 477 e 484-A,
  // Lei 4.090/1962 (13º), Lei 12.506/2011 (aviso proporcional), Lei 8.036/1990 art. 18 (multa do FGTS)
  // e Lei 15.270/2025 art. 3º-A §3º (redução do IR também no 13º).
  const DIA_MS = 86400000;
  const utcDate = (y, m, d) => new Date(Date.UTC(y, m, d));
  const parseIsoDate = (text) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
    if (!m) return null;
    const d = utcDate(+m[1], +m[2] - 1, +m[3]);
    return d.getUTCMonth() === +m[2] - 1 ? d : null;
  };
  const addDaysUtc = (d, n) => new Date(d.getTime() + n * DIA_MS);
  const diasDoMes = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const addMonthsUtc = (d, n) => {
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + n;
    return utcDate(y, m, Math.min(d.getUTCDate(), diasDoMes(y, m)));
  };

  // Anos completos de serviço entre a admissão e a data (aniversário do contrato).
  const anosCompletos = (adm, fim) => {
    let n = fim.getUTCFullYear() - adm.getUTCFullYear();
    if (fim < addMonthsUtc(adm, 12 * n)) n -= 1;
    return Math.max(0, n);
  };

  // Meses entre dois dias (fim incluído): meses fechados mais 1 se sobrarem 15 dias ou mais (CLT art. 146).
  const mesesComFracao = (ini, fim, teto = Infinity) => {
    const limite = addDaysUtc(fim, 1);
    let m = 0;
    while (m < teto && addMonthsUtc(ini, m + 1) <= limite) m += 1;
    const resto = Math.round((limite - addMonthsUtc(ini, m)) / DIA_MS);
    return resto >= 15 && m < teto ? m + 1 : m;
  };

  // 13º: cada mês do ano com 15 dias ou mais de trabalho conta 1/12 (Lei 4.090/1962, art. 1º §2º).
  const meses13 = (adm, fim) => {
    const ano = fim.getUTCFullYear();
    let total = 0;
    for (let m = 0; m <= fim.getUTCMonth(); m += 1) {
      if (adm.getUTCFullYear() === ano && adm.getUTCMonth() > m) continue;
      const primeiro = adm.getUTCFullYear() === ano && adm.getUTCMonth() === m ? adm.getUTCDate() : 1;
      const ultimo = m === fim.getUTCMonth() ? fim.getUTCDate() : diasDoMes(ano, m);
      if (ultimo - primeiro + 1 >= 15) total += 1;
    }
    return total;
  };

  const RESCISAO = { fgtsAliquota: 0.08, multa: { 'sem-justa': 0.4, acordo: 0.2 }, saque: { 'sem-justa': 1, acordo: 0.8 } };

  const calcRescisao = ({ salario, media = 0, adm, saida, modalidade, aviso, feriasVencidas = false, saldoFgts = null, dependentes = 0 }) => {
    const rem = round2(salario + media);
    const anos = anosCompletos(adm, saida);
    const diasAvisoCheio = Math.min(90, 30 + 3 * anos);
    let diasAviso = 0;
    if (modalidade === 'sem-justa' && aviso === 'indenizado') diasAviso = diasAvisoCheio;
    if (modalidade === 'acordo' && aviso === 'indenizado') diasAviso = diasAvisoCheio / 2;
    const avisoValor = round2(rem / 30 * diasAviso);
    const descontoAviso = modalidade === 'pedido' && aviso === 'nao-cumprido' ? rem : 0;
    const fim = diasAviso > 0 ? addDaysUtc(saida, Math.ceil(diasAviso)) : saida;

    // Saldo de salário: mês comercial de 30 dias.
    const mesmoMes = adm.getUTCFullYear() === saida.getUTCFullYear() && adm.getUTCMonth() === saida.getUTCMonth();
    const primeiroDia = mesmoMes ? adm.getUTCDate() : 1;
    const ultimoDia = saida.getUTCDate();
    const diasSaldo = primeiroDia === 1 && ultimoDia === diasDoMes(saida.getUTCFullYear(), saida.getUTCMonth())
      ? 30 : Math.min(30, ultimoDia - primeiroDia + 1);
    const saldo = round2(salario / 30 * diasSaldo);

    const perde = modalidade === 'justa';
    const m13 = perde ? 0 : meses13(adm, fim);
    const decimo = round2(rem / 12 * m13);

    const anosFim = anosCompletos(adm, fim);
    const periodosVencidos = (feriasVencidas ? 1 : 0) + (anosFim - anos);
    const vencidas = round2(rem * periodosVencidos);
    const vencidasTerco = round2(vencidas / 3);
    const inicioPeriodo = addMonthsUtc(adm, 12 * anosFim);
    const mFerias = perde ? 0 : mesesComFracao(inicioPeriodo, fim, 12);
    const proporcionais = round2(rem / 12 * mFerias);
    const proporcionaisTerco = round2(proporcionais / 3);

    const inssSaldo = calcInss(saldo);
    const irSaldo = calcIrrf(saldo, inssSaldo, dependentes);
    const inss13 = calcInss(decimo);
    const ir13 = decimo > 0 ? calcIrrf(decimo, inss13, dependentes) : { valor: 0 };

    const bruto = round2(saldo + avisoValor + decimo + vencidas + vencidasTerco + proporcionais + proporcionaisTerco);
    const descontos = round2(inssSaldo + irSaldo.valor + inss13 + ir13.valor + descontoAviso);
    const liquido = round2(bruto - descontos);

    // FGTS: multa sobre o saldo + depósito de 8% das verbas rescisórias que têm FGTS.
    const mesesServico = mesesComFracao(adm, saida);
    const saldoEstimado = saldoFgts == null;
    const saldoBase = saldoEstimado ? round2(RESCISAO.fgtsAliquota * rem * mesesServico) : saldoFgts;
    const depositoRescisorio = round2(RESCISAO.fgtsAliquota * (saldo + decimo + avisoValor));
    const baseMulta = round2(saldoBase + depositoRescisorio);
    const taxaMulta = RESCISAO.multa[modalidade] || 0;
    const multa = round2(baseMulta * taxaMulta);
    const saque = round2(baseMulta * (RESCISAO.saque[modalidade] || 0));
    return {
      rem, anos, diasAvisoCheio, diasAviso, avisoValor, descontoAviso, fim, diasSaldo, saldo, m13, decimo,
      periodosVencidos, vencidas, vencidasTerco, mFerias, proporcionais, proporcionaisTerco,
      inssSaldo, irSaldo, inss13, ir13, bruto, descontos, liquido,
      mesesServico, saldoEstimado, saldoBase, depositoRescisorio, baseMulta, taxaMulta, multa, saque,
    };
  };

  const calc13 = ({ salario, media = 0, meses = 12, dependentes = 0 }) => {
    const rem = round2(salario + media);
    const bruto = round2(rem / 12 * meses);
    const primeira = round2(bruto / 2);
    const inss = calcInss(bruto);
    const ir = calcIrrf(bruto, inss, dependentes);
    const segunda = round2(bruto - primeira - inss - ir.valor);
    return { rem, bruto, primeira, inss, ir, segunda, liquido: round2(bruto - inss - ir.valor), fgts: round2(bruto * RESCISAO.fgtsAliquota) };
  };

  function setupRescisao() {
    setupTabs();
    const form = $('#resc-form');
    const form13 = $('#d13-form');
    if (!form || !form13) return;
    const fmtData = (d) => d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
    const numBr = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    const blurMoney = (input) => input.addEventListener('blur', () => {
      const n = parseAmount(input.value);
      if (input.value.trim() && Number.isFinite(n) && n >= 0) input.value = n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    });
    ['resc-salario', 'resc-media', 'resc-fgts', 'd13-salario', 'd13-media'].forEach((id) => blurMoney($(`#${id}`)));

    const modalidade = $('#resc-modalidade');
    const aviso = $('#resc-aviso');
    const avisoOpcoes = {
      'sem-justa': [['indenizado', 'Indenizado (a empresa dispensa de trabalhar e paga)'], ['trabalhado', 'Trabalhado (você cumpre o aviso)']],
      acordo: [['indenizado', 'Indenizado (paga metade do aviso)'], ['trabalhado', 'Trabalhado (cumpre o aviso)']],
      pedido: [['cumprido', 'Cumprido (você trabalha o aviso)'], ['dispensado', 'Dispensado pela empresa'], ['nao-cumprido', 'Não cumprido (a empresa pode descontar)']],
      justa: [['nenhum', 'Não há aviso prévio']],
    };
    const syncAviso = () => {
      const atual = aviso.value;
      aviso.replaceChildren(...avisoOpcoes[modalidade.value].map(([v, t]) => {
        const o = document.createElement('option');
        o.value = v; o.textContent = t;
        return o;
      }));
      if (avisoOpcoes[modalidade.value].some(([v]) => v === atual)) aviso.value = atual;
      aviso.disabled = modalidade.value === 'justa';
    };

    const notes = (out, list) => {
      const ul = el('ul', 'ferias-notes');
      list.forEach((t) => ul.append(el('li', '', t)));
      out.append(ul);
    };

    const renderResc = () => {
      const out = $('#resc-result');
      const salario = parseAmount($('#resc-salario').value);
      const mediaRaw = $('#resc-media').value.trim();
      const media = mediaRaw ? parseAmount(mediaRaw) : 0;
      const fgtsRaw = $('#resc-fgts').value.trim();
      const saldoFgts = fgtsRaw ? parseAmount(fgtsRaw) : null;
      const adm = parseIsoDate($('#resc-adm').value);
      const saida = parseIsoDate($('#resc-saida').value);
      const dep = Math.max(0, parseInt($('#resc-dep').value, 10) || 0);
      const status = (t, type) => setTaxStatus('resc-status', t, type);
      out.innerHTML = '';
      if (!$('#resc-salario').value.trim() || !adm || !saida) { status('Informe o salário, a data de admissão e a data de saída para ver o cálculo.'); return; }
      if (!Number.isFinite(salario) || salario <= 0) { status('Informe um salário válido, por exemplo 3.500,00.', 'error'); return; }
      if (!Number.isFinite(media) || media < 0 || (saldoFgts != null && (!Number.isFinite(saldoFgts) || saldoFgts < 0))) { status('Confira os campos de valor: use números em reais, como 1.250,90.', 'error'); return; }
      if (saida < adm) { status('A data de saída não pode ser anterior à admissão.', 'error'); return; }
      status('');
      const r = calcRescisao({ salario, media, adm, saida, modalidade: modalidade.value, aviso: aviso.value, feriasVencidas: $('#resc-vencidas').checked, saldoFgts, dependentes: dep });
      const rows = [[`Saldo de salário (${r.diasSaldo} dias)`, money(r.saldo)]];
      if (r.diasAviso) rows.push([`Aviso prévio indenizado (${numBr(r.diasAviso)} dias)`, money(r.avisoValor)]);
      if (modalidade.value !== 'justa') rows.push([`13º salário proporcional (${r.m13}/12)`, money(r.decimo)]);
      if (r.periodosVencidos > 0) rows.push([`Férias vencidas (${r.periodosVencidos} período${r.periodosVencidos > 1 ? 's' : ''})`, money(r.vencidas)], ['1/3 das férias vencidas', money(r.vencidasTerco)]);
      if (modalidade.value !== 'justa') rows.push([`Férias proporcionais (${r.mFerias}/12)`, money(r.proporcionais)], ['1/3 das férias proporcionais', money(r.proporcionaisTerco)]);
      rows.push(['Total bruto', money(r.bruto), true]);
      rows.push(['INSS sobre o saldo de salário', `− ${money(r.inssSaldo)}`], ['IRRF sobre o saldo de salário', `− ${money(r.irSaldo.valor)}`]);
      if (r.decimo > 0) rows.push(['INSS sobre o 13º', `− ${money(r.inss13)}`], ['IRRF sobre o 13º (exclusivo na fonte)', `− ${money(r.ir13.valor)}`]);
      if (r.descontoAviso > 0) rows.push(['Desconto do aviso não cumprido', `− ${money(r.descontoAviso)}`]);
      rows.push(['Líquido das verbas rescisórias', money(r.liquido), true]);
      if (r.taxaMulta > 0) rows.push([`Multa de ${r.taxaMulta * 100}% do FGTS (paga pela empresa)`, money(r.multa), true]);
      if (r.saque > 0) rows.push([`FGTS liberado para saque (${modalidade.value === 'acordo' ? '80%' : '100%'})`, money(r.saque)]);
      const total = round2(r.liquido + r.multa + r.saque);
      renderResult('resc-result', money(r.liquido), 'Verbas rescisórias líquidas (estimativa)', rows,
        r.taxaMulta > 0 ? `Em mãos, somando multa e saque do FGTS: ${money(total)}` : '');
      const list = [`Tempo de serviço: ${r.anos} ano(s) completo(s). Remuneração usada nas férias, 13º e aviso: ${money(r.rem)}.`];
      if (r.diasAviso) list.push(`Aviso prévio: 30 dias + 3 por ano completo, no máximo 90 (Lei 12.506/2011): ${r.diasAvisoCheio} dias${modalidade.value === 'acordo' ? ', pagos pela metade no acordo' : ''}. O aviso indenizado conta como tempo de serviço, então o contrato é projetado até ${fmtData(r.fim)} para 13º e férias.`);
      if (r.periodosVencidos > (($('#resc-vencidas').checked) ? 1 : 0)) list.push('A projeção do aviso completou mais um ano de serviço, e por isso o período aquisitivo anterior entrou como férias vencidas.');
      if (modalidade.value === 'justa') list.push('Na justa causa não há aviso, 13º proporcional, férias proporcionais, multa nem saque do FGTS. As férias vencidas continuam devidas.');
      if (modalidade.value === 'pedido') list.push('No pedido de demissão não há multa nem saque do FGTS. O saldo fica na conta e só sai nas hipóteses comuns do FGTS.');
      if (r.taxaMulta > 0) list.push(`Multa sobre ${money(r.baseMulta)}: saldo do FGTS ${r.saldoEstimado ? '(estimado em 8% da remuneração por mês trabalhado, sem correção; informe o saldo do extrato para ser exato) ' : ''}${money(r.saldoBase)} mais depósito de 8% sobre saldo de salário, 13º e aviso (${money(r.depositoRescisorio)}).`);
      list.push('Férias indenizadas com 1/3 e aviso indenizado não têm INSS nem Imposto de Renda. O 13º é tributado à parte, e a redução da Lei 15.270/2025 vale no saldo de salário e no 13º.');
      notes(out, list);
      out.hidden = false;
    };

    const render13 = () => {
      const out = $('#d13-result');
      const salario = parseAmount($('#d13-salario').value);
      const mediaRaw = $('#d13-media').value.trim();
      const media = mediaRaw ? parseAmount(mediaRaw) : 0;
      const dep = Math.max(0, parseInt($('#d13-dep').value, 10) || 0);
      const meses = parseInt($('#d13-meses').value, 10);
      out.innerHTML = '';
      if (!$('#d13-salario').value.trim()) { setTaxStatus('d13-status', 'Informe o salário para calcular o 13º.'); return; }
      if (!Number.isFinite(salario) || salario <= 0 || !Number.isFinite(media) || media < 0) { setTaxStatus('d13-status', 'Informe valores válidos em reais, como 3.500,00.', 'error'); return; }
      setTaxStatus('d13-status', '');
      const r = calc13({ salario, media, meses, dependentes: dep });
      renderResult('d13-result', money(r.liquido), '13º salário líquido (estimativa)', [
        [`13º bruto (${meses}/12 de ${money(r.rem)})`, money(r.bruto), true],
        ['1ª parcela (50%, sem descontos, até 30/11)', money(r.primeira)],
        ['INSS sobre o 13º', `− ${money(r.inss)}`],
        ['IRRF sobre o 13º', `− ${money(r.ir.valor)}`],
        ['2ª parcela líquida (até 20/12)', money(r.segunda), true],
        ['FGTS depositado pela empresa (8%, não é descontado)', money(r.fgts)],
      ], `2ª parcela = ${money(r.bruto)} − ${money(r.primeira)} − INSS ${money(r.inss)} − IR ${money(r.ir.valor)} = ${money(r.segunda)}`);
      notes(out, ['O INSS e o IR do 13º são descontados todos na 2ª parcela. A 1ª parcela é paga sem desconto.', 'O 13º é tributado separado do salário do mês, e a redução da Lei 15.270/2025 usa o valor bruto do próprio 13º como referência.']);
      out.hidden = false;
    };

    modalidade.addEventListener('change', syncAviso);
    [[form, renderResc], [form13, render13]].forEach(([f, fn]) => {
      f.addEventListener('input', fn);
      f.addEventListener('change', fn);
      f.addEventListener('submit', (e) => { e.preventDefault(); fn(); });
    });
    form.addEventListener('reset', () => setTimeout(() => { syncAviso(); renderResc(); }, 0));
    form13.addEventListener('reset', () => setTimeout(render13, 0));
    syncAviso();
    renderResc();
    render13();
  }

  const tool = document.body.dataset.tool;
  if (tool === 'currency') { setupPtax(); setupCurrency(); }
  if (tool === 'qr') setupQr();
  if (tool === 'convert-image') setupImageConverter();
  if (tool === 'remove-bg') setupBackgroundRemoval();
  if (tool === 'cnpj') setupCnpj();
  if (tool === 'ferias') setupFerias();
  if (tool === 'taxes') setupTaxes();
  if (tool === 'financiamento') setupFinanciamento();
  if (tool === 'horas') setupHoras();
  if (tool === 'rescisao') setupRescisao();
})();
