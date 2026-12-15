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
    const download = $('#qr-download');
    const counter = $('#qr-count');
    const updateCount = () => {
      if (counter) counter.textContent = `${text.value.length}/${text.maxLength > 0 ? text.maxLength : 1800}`;
    };

    const draw = () => {
      const value = text.value.trim();
      updateCount();
      download.disabled = true;
      if (!value) {
        setStatus('Digite um texto ou endereço para gerar o QR Code.', 'error');
        return;
      }
      if (!window.QRCodeMatrix || !window.QRErrorCorrectLevel) {
        setStatus('O gerador de QR Code não carregou corretamente.', 'error');
        return;
      }
      try {
        const qr = new window.QRCodeMatrix(0, window.QRErrorCorrectLevel.M);
        qr.addData(value);
        qr.make();
        const count = qr.getModuleCount();
        const quiet = 4;
        const px = Number(size.value) || 320;
        const total = count + quiet * 2;
        const scale = Math.max(1, Math.floor(px / total));
        const actual = total * scale;
        canvas.width = actual;
        canvas.height = actual;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, actual, actual);
        ctx.fillStyle = '#000';
        for (let row = 0; row < count; row += 1) {
          for (let col = 0; col < count; col += 1) {
            if (qr.isDark(row, col)) {
              ctx.fillRect((col + quiet) * scale, (row + quiet) * scale, scale, scale);
            }
          }
        }
        download.disabled = false;
        setStatus('QR Code gerado no seu navegador.', 'success');
      } catch (error) {
        console.error(error);
        setStatus('O conteúdo é grande demais para este QR Code. Reduza o texto e tente novamente.', 'error');
      }
    };

    form.addEventListener('submit', (event) => { event.preventDefault(); draw(); });
    let timer = 0;
    text.addEventListener('input', () => {
      updateCount();
      clearTimeout(timer);
      timer = setTimeout(draw, 300);
    });
    size.addEventListener('change', draw);
    download.addEventListener('click', () => downloadCanvas(canvas, 'qrcode.png'));
    draw();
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

  const tool = document.body.dataset.tool;
  if (tool === 'currency') setupCurrency();
  if (tool === 'qr') setupQr();
  if (tool === 'convert-image') setupImageConverter();
  if (tool === 'remove-bg') setupBackgroundRemoval();
})();
