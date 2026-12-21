(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  /* ---------- Constantes ---------- */
  const FORMATS = {
    jxl: { label: 'JXL', ext: 'jxl', mime: 'image/jxl' },
    avif: { label: 'AVIF', ext: 'avif', mime: 'image/avif' },
    webp: { label: 'WebP', ext: 'webp', mime: 'image/webp' },
    jpg: { label: 'JPG', ext: 'jpg', mime: 'image/jpeg' },
    png: { label: 'PNG', ext: 'png', mime: 'image/png' },
  };
  const MAX_INPUT_BYTES = 150 * 1048576;
  const MAX_PIXELS_NATIVE = 100e6; // WebP/AVIF nativos
  const MAX_PIXELS_WASM = 60e6; // JXL, AVIF e WebP em WebAssembly (memória do navegador)
  const PRESETS = {
    'ig-feed': { w: 1080, h: 1350, label: 'Instagram feed (1080 × 1350)' },
    'ig-story': { w: 1080, h: 1920, label: 'Stories e Reels (1080 × 1920)' },
    'fb-link': { w: 1200, h: 630, label: 'Facebook e LinkedIn, link (1200 × 630)' },
    x: { w: 1600, h: 900, label: 'X (Twitter), post (1600 × 900)' },
    yt: { w: 1280, h: 720, label: 'Miniatura do YouTube (1280 × 720)' },
    whatsapp: { w: 1600, h: 1600, label: 'WhatsApp, envio leve (até 1600 px)' },
    fullhd: { w: 1920, h: 1080, label: 'Full HD (1920 × 1080)' },
    '4k': { w: 3840, h: 2160, label: '4K (3840 × 2160)' },
  };

  /* ---------- Utilidades ---------- */
  const formatBytes = (bytes) => {
    if (bytes >= 1048576) return `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`;
    return `${bytes} B`;
  };
  const percent = (value) => `${Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;
  const baseName = (name) => String(name || 'imagem').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'imagem';
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  let uid = 0;

  const status = $('#ci-status');
  const setStatus = (text, type = '') => {
    status.textContent = text || '';
    status.className = `tool-status${type ? ` is-${type}` : ''}`;
  };

  /* ---------- Worker ---------- */
  let worker = null;
  const pending = new Map();
  let workerBroken = null;
  const getWorker = () => {
    if (workerBroken) throw workerBroken;
    if (worker) return worker;
    try {
      worker = new Worker('/conversor-imagens-worker.js?v=1', { type: 'module' });
    } catch (error) {
      workerBroken = new Error('Este navegador não consegue executar o conversor (Web Worker de módulo indisponível). Atualize o navegador.');
      throw workerBroken;
    }
    worker.addEventListener('message', (event) => {
      const data = event.data;
      if (data.ready) return;
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      if (data.ok) entry.resolve(data);
      else entry.reject(new Error(data.error || 'Falha ao processar a imagem.'));
    });
    worker.addEventListener('error', (event) => {
      const error = new Error('Não foi possível carregar o motor de conversão. Verifique a conexão e recarregue a página.');
      console.error(event);
      pending.forEach((entry) => entry.reject(error));
      pending.clear();
      try { worker.terminate(); } catch (e) { /* ignorar */ }
      worker = null;
    });
    return worker;
  };
  const callWorker = (op, payload, transfer = []) => new Promise((resolve, reject) => {
    const id = ++uid;
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ id, op, ...payload }, transfer);
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });

  /* ---------- Detecção do navegador ---------- */
  const caps = { webp: false, avif: false, jxlView: false };
  const canvasEncodes = (mime) => new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 2;
      canvas.toBlob((blob) => resolve(!!blob && blob.type === mime), mime, 0.8);
    } catch (error) {
      resolve(false);
    }
  });
  const detectJxlView = () => new Promise((resolve) => {
    // JXL mínimo (1×1 px) gerado com o próprio codificador desta página.
    const img = new Image();
    const timer = setTimeout(() => resolve(false), 1500);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0); };
    img.onerror = () => { clearTimeout(timer); resolve(false); };
    img.src = 'data:image/jxl;base64,/woAEBAJCAABADQASxLFgoUkUpfuByA2HA==';
  });
  const compatReady = (async () => {
    [caps.webp, caps.avif, caps.jxlView] = await Promise.all([canvasEncodes('image/webp'), canvasEncodes('image/avif'), detectJxlView()]);
    const note = $('#ci-compat');
    if (note) {
      const parts = [];
      parts.push(caps.jxlView
        ? 'Este navegador abre arquivos JXL diretamente.'
        : 'Este navegador ainda não abre JXL diretamente, mas a prévia desta página funciona e o arquivo abre em Safari, no Chrome atual e em visualizadores como XnView, IrfanView, GIMP e Photopea.');
      note.textContent = parts.join(' ');
    }
  })();

  /* ---------- Leitura dos arquivos ---------- */
  const sniff = async (file) => {
    const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const ascii = (from, to) => String.fromCharCode(...head.slice(from, to));
    if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
    if (head[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
    if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
    if (ascii(0, 3) === 'GIF') return 'gif';
    if (ascii(0, 2) === 'BM') return 'bmp';
    if (head[0] === 0xff && head[1] === 0x0a) return 'jxl';
    if (ascii(4, 8) === 'JXL ') return 'jxl';
    if (ascii(4, 8) === 'ftyp') {
      const brand = ascii(8, 12);
      if (brand === 'avif' || brand === 'avis') return 'avif';
      if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'heif'].includes(brand)) return 'heic';
    }
    return 'unknown';
  };
  const KIND_LABEL = { jpeg: 'JPG', png: 'PNG', webp: 'WebP', gif: 'GIF', bmp: 'BMP', avif: 'AVIF', heic: 'HEIC' };

  const bitmapFromImageData = async (pixels, width, height) => {
    const imageData = new ImageData(new Uint8ClampedArray(pixels), width, height);
    return createImageBitmap(imageData);
  };

  const openSource = async (item) => {
    const { file, kind } = item;
    if (kind === 'heic') {
      try {
        return await createImageBitmap(file); // Safari decodifica HEIC nativamente
      } catch (error) { /* usa o decodificador local */ }
      const buf = await file.arrayBuffer();
      const out = await callWorker('heic-decode', { buf }, [buf]);
      return bitmapFromImageData(out.pixels, out.width, out.height);
    }
    try {
      return await createImageBitmap(file);
    } catch (error) {
      throw new Error('Não foi possível abrir esta imagem. O arquivo pode estar corrompido ou usar um formato não suportado.');
    }
  };

  /* ---------- Opções ---------- */
  const el = {
    zone: $('#ci-zone'),
    input: $('#ci-input'),
    format: $('#ci-format'),
    mode: $('#ci-mode'),
    quality: $('#ci-quality'),
    qualityOut: $('#ci-quality-out'),
    qualityField: $('#ci-quality-field'),
    modeHint: $('#ci-mode-hint'),
    resizeMode: $('#ci-resize-mode'),
    resizeValue: $('#ci-resize-value'),
    resizeValueField: $('#ci-resize-value-field'),
    resizeValueLabel: $('#ci-resize-value-label'),
    resizePreset: $('#ci-resize-preset'),
    resizePresetField: $('#ci-resize-preset-field'),
    stripMeta: $('#ci-strip'),
    targetOn: $('#ci-target-on'),
    targetKb: $('#ci-target-kb'),
    targetField: $('#ci-target-field'),
    convert: $('#ci-convert'),
    zip: $('#ci-zip'),
    clear: $('#ci-clear'),
    list: $('#ci-list'),
    summary: $('#ci-summary'),
    compare: $('#ci-compare'),
  };

  const readOptions = () => {
    const resizeMode = el.resizeMode.value;
    const resizeValue = Number(String(el.resizeValue.value).replace(',', '.'));
    return {
      format: el.format.value,
      mode: el.mode.value, // 'lossless' | 'quality'
      quality: Number(el.quality.value),
      resizeMode,
      resizeValue,
      preset: PRESETS[el.resizePreset.value],
      stripMeta: el.stripMeta.checked,
      targetBytes: el.targetOn.checked ? Math.round(Number(String(el.targetKb.value).replace(',', '.')) * 1024) : 0,
    };
  };

  const syncOptions = () => {
    const format = el.format.value;
    const jxl = format === 'jxl';
    const png = format === 'png';
    if (png && el.targetOn.checked) el.targetOn.checked = false;
    el.targetOn.disabled = png;
    el.mode.disabled = png;
    const losslessOption = el.mode.querySelector('option[value="lossless"]');
    losslessOption.disabled = !jxl;
    if (!jxl && el.mode.value === 'lossless') el.mode.value = 'quality';
    const targetOn = el.targetOn.checked;
    if (targetOn && el.mode.value === 'lossless') el.mode.value = 'quality';
    const lossless = el.mode.value === 'lossless';
    el.qualityField.hidden = lossless || targetOn || png;
    el.targetField.hidden = !targetOn;
    el.modeHint.textContent = png
      ? 'PNG não perde qualidade e preserva transparência, mas gera arquivos maiores. Bom para logos, capturas de tela e artes.'
      : lossless
      ? 'JPG vira JXL sem nenhuma perda: o arquivo fica cerca de 20% menor e o JPG original pode ser recuperado bit a bit. Para PNG, WebP e HEIC, os pixels são preservados exatamente.'
      : targetOn
        ? 'A qualidade é ajustada automaticamente para ficar no tamanho informado.'
        : format === 'jxl'
          ? 'Qualidade 90 é visualmente idêntica na maioria das fotos. Valores menores reduzem mais o tamanho.'
          : format === 'jpg'
            ? 'JPG é aceito em qualquer lugar. Qualidade 85 a 90 costuma ser um bom equilíbrio. Áreas transparentes ficam com fundo branco.'
            : format === 'avif'
            ? 'AVIF costuma gerar os menores arquivos. Qualidade 60 a 80 é um bom ponto de partida.'
            : 'Qualidade 75 a 85 é um bom equilíbrio para o WebP.';
    el.qualityOut.value = `${el.quality.value}`;
    const mode = el.resizeMode.value;
    el.resizeValueField.hidden = !(mode === 'width' || mode === 'percent');
    el.resizePresetField.hidden = mode !== 'preset';
    if (mode === 'width') {
      el.resizeValueLabel.textContent = 'Largura máxima (px)';
      el.resizeValue.placeholder = 'Ex.: 1600';
    } else if (mode === 'percent') {
      el.resizeValueLabel.textContent = 'Porcentagem do tamanho original';
      el.resizeValue.placeholder = 'Ex.: 50';
    }
    // Avisos de capacidade do navegador
    const notes = [];
    if (format === 'avif' && !caps.avif) notes.push('Este navegador não codifica AVIF sozinho; será usado o codificador próprio da página (3,5 MB, baixado uma vez e mais lento).');
    if (format === 'webp' && !caps.webp) notes.push('Este navegador não codifica WebP sozinho; será usado o codificador próprio da página (0,3 MB).');
    $('#ci-format-note').textContent = notes.join(' ');
    markStale();
  };

  /* ---------- Cálculo de tamanho ---------- */
  const targetSize = (w, h, o) => {
    let scale = 1;
    if (o.resizeMode === 'width' && o.resizeValue > 0) scale = Math.min(1, o.resizeValue / w);
    else if (o.resizeMode === 'percent' && o.resizeValue > 0) scale = Math.min(1, o.resizeValue / 100);
    else if (o.resizeMode === 'preset' && o.preset) scale = Math.min(1, o.preset.w / w, o.preset.h / h);
    // Presets: a imagem cabe no quadro sem ser ampliada. Para paisagem em quadro retrato, vale o menor fator.
    return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), resized: scale < 1 };
  };

  const validateOptions = (o) => {
    if ((o.resizeMode === 'width') && !(o.resizeValue >= 16 && o.resizeValue <= 20000)) return 'Informe uma largura entre 16 e 20.000 px.';
    if (o.resizeMode === 'percent' && !(o.resizeValue >= 1 && o.resizeValue <= 100)) return 'Informe uma porcentagem entre 1 e 100.';
    if (el.targetOn.checked && !(o.targetBytes >= 5 * 1024)) return 'Informe um tamanho alvo de pelo menos 5 KB.';
    return '';
  };

  /* ---------- Conversão ---------- */
  const jxlDistance = (quality) => (quality >= 30 ? 0.1 + (100 - quality) * 0.09 : 6.4 + (30 - quality) * 0.4);

  const pixelsOf = (bitmap, width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    return { canvas, imageData: ctx.getImageData(0, 0, width, height) };
  };

  const hasTransparency = (data) => {
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
    return false;
  };

  const canvasBlob = (canvas, mime, quality) => new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob && blob.type === mime ? resolve(blob) : reject(new Error('O navegador não conseguiu gerar este formato.'))), mime, quality);
  });

  // Codifica uma vez com a qualidade (30–100) pedida e devolve um Blob.
  const encodeOnce = async (ctx, quality, fast) => {
    const { format, canvas, imageData, alpha } = ctx;
    if (format === 'png') return canvasBlob(canvas, 'image/png');
    if (format === 'jpg') {
      if (!ctx.flat) {
        // JPG não tem transparência: achata a imagem sobre fundo branco.
        ctx.flat = document.createElement('canvas');
        ctx.flat.width = canvas.width;
        ctx.flat.height = canvas.height;
        const fctx = ctx.flat.getContext('2d');
        fctx.fillStyle = '#fff';
        fctx.fillRect(0, 0, canvas.width, canvas.height);
        fctx.drawImage(canvas, 0, 0);
      }
      return canvasBlob(ctx.flat, 'image/jpeg', quality / 100);
    }
    if (format === 'webp' && caps.webp) return canvasBlob(canvas, 'image/webp', quality / 100);
    if (format === 'avif' && caps.avif) return canvasBlob(canvas, 'image/avif', quality / 100);
    // Na busca de tamanho alvo os pixels são reaproveitados (cópia); numa conversão única o buffer é transferido sem cópia.
    const pixels = ctx.keep ? imageData.data.buffer.slice(0) : imageData.data.buffer;
    if (format === 'webp') {
      const out = await callWorker('webp-encode', { pixels, width: imageData.width, height: imageData.height, quality, alpha }, [pixels]);
      return new Blob([out.buf], { type: 'image/webp' });
    }
    if (format === 'avif') {
      const out = await callWorker('avif-encode', { pixels, width: imageData.width, height: imageData.height, quality, alpha, speed: fast ? 9 : 7 }, [pixels]);
      return new Blob([out.buf], { type: 'image/avif' });
    }
    const out = await callWorker('jxl-encode', {
      pixels, width: imageData.width, height: imageData.height, distance: quality === 'lossless' ? 0 : jxlDistance(quality), effort: fast ? 3 : 6, alpha,
    }, [pixels]);
    return new Blob([out.buf], { type: 'image/jxl' });
  };

  const encodeToTarget = async (ctx, targetBytes, onStep) => {
    let lo = 5;
    let hi = 100;
    let step = 0;
    const total = 7;
    const tick = () => onStep(`Ajustando a qualidade para ${formatBytes(targetBytes)} (${Math.min(++step, total)}/${total})…`);
    tick();
    const top = await encodeOnce(ctx, hi, true);
    if (top.size <= targetBytes) return { blob: await encodeOnce(ctx, hi, false), quality: hi, reached: true };
    tick();
    const bottom = await encodeOnce(ctx, lo, true);
    if (bottom.size > targetBytes) return { blob: await encodeOnce(ctx, lo, false), quality: lo, reached: false };
    let best = lo;
    while (hi - lo > 1) {
      const mid = Math.round((lo + hi) / 2);
      tick();
      const probe = await encodeOnce(ctx, mid, true);
      if (probe.size <= targetBytes) { best = mid; lo = mid; } else hi = mid;
    }
    let blob = await encodeOnce(ctx, best, false);
    // O esforço normal comprime melhor que a busca rápida: sobe a qualidade enquanto ainda couber.
    for (let up = 0; up < 3 && blob.size <= targetBytes && best < 100; up += 1) {
      const trial = await encodeOnce(ctx, best + 1, false);
      if (trial.size > targetBytes) break;
      best += 1;
      blob = trial;
    }
    // A busca usa esforço baixo; no final, o esforço normal costuma gerar arquivo menor. Se estourou, desce um pouco.
    let quality = best;
    while (blob.size > targetBytes && quality > lo - 12 && quality > 5) {
      quality -= 3;
      blob = await encodeOnce(ctx, quality, false);
    }
    return { blob, quality, reached: blob.size <= targetBytes };
  };

  const sameBytes = (a, b) => {
    if (a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a);
    const y = new Uint8Array(b);
    for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return false;
    return true;
  };

  const convertItem = async (item, o, onStep) => {
    const started = performance.now();
    const note = [];
    const format = o.format;
    // 1) Recompressão sem perdas de JPG para JXL (rápida e reversível)
    const canTranscode = format === 'jxl' && item.kind === 'jpeg' && o.mode === 'lossless' && o.resizeMode === 'none' && !o.targetBytes;
    if (canTranscode) {
      onStep('Recomprimindo o JPG sem perdas…');
      const original = await item.file.arrayBuffer();
      const copy = original.slice(0);
      const out = await callWorker('jxl-transcode', { buf: copy, effort: 7, keepMeta: !o.stripMeta }, [copy]);
      let verified = false;
      if (!o.stripMeta) {
        onStep('Verificando se o JPG original é recuperável…');
        const jxlCopy = out.buf.slice(0);
        const back = await callWorker('jxl-reconstruct', { buf: jxlCopy }, [jxlCopy]);
        if (!sameBytes(back.buf, original)) throw new Error('A verificação bit a bit falhou. Use o modo "Qualidade ajustável" para este arquivo.');
        verified = true;
      }
      const blob = new Blob([out.buf], { type: 'image/jxl' });
      const bitmap = await openSource(item).catch(() => null);
      const dims = bitmap ? { width: bitmap.width, height: bitmap.height } : { width: item.width, height: item.height };
      bitmap?.close?.();
      return { blob, width: dims.width, height: dims.height, info: verified ? 'Sem perdas · JPG original recuperável' : 'Sem perdas · metadados removidos', ms: performance.now() - started };
    }

    // 2) Caminho por pixels (todas as outras combinações)
    onStep('Abrindo a imagem…');
    const bitmap = await openSource(item);
    try {
      const size = targetSize(bitmap.width, bitmap.height, o);
      const pixelCount = size.width * size.height;
      const wasm = format === 'jxl' || (format === 'avif' && !caps.avif) || (format === 'webp' && !caps.webp);
      if (pixelCount > (wasm ? MAX_PIXELS_WASM : MAX_PIXELS_NATIVE)) {
        const mp = Math.round(pixelCount / 1e6);
        throw new Error(`A imagem tem ${mp} megapixels, mais do que este conversor consegue processar no navegador (${Math.round((wasm ? MAX_PIXELS_WASM : MAX_PIXELS_NATIVE) / 1e6)} MP). Use "Redimensionar" nas opções avançadas.`);
      }
      onStep(size.resized ? `Redimensionando para ${size.width} × ${size.height}…` : 'Lendo os pixels…');
      await nextFrame();
      const { canvas, imageData } = pixelsOf(bitmap, size.width, size.height);
      const alpha = item.kind !== 'jpeg' && hasTransparency(imageData.data);
      const ctx = { format, canvas, imageData, alpha, keep: !!o.targetBytes };
      let blob;
      let infoText = '';
      if (format === 'jxl' && o.mode === 'lossless') {
        onStep('Codificando em JXL sem perdas de pixels…');
        blob = await encodeOnce(ctx, 'lossless', false);
        infoText = 'Sem perdas de pixels';
        if (item.kind === 'jpeg') note.push('Com redimensionamento, o resultado é sem perdas em relação à imagem já reduzida.');
      } else if (o.targetBytes) {
        const res = await encodeToTarget(ctx, o.targetBytes, onStep);
        blob = res.blob;
        infoText = res.reached ? `Qualidade ajustada para ${res.quality}` : `Não chegou a ${formatBytes(o.targetBytes)}; este é o menor tamanho possível sem reduzir a imagem`;
        if (!res.reached) note.push('Para ficar menor, reduza a largura em "Redimensionar".');
      } else {
        onStep(`Codificando em ${FORMATS[format].label}…`);
        blob = await encodeOnce(ctx, o.quality, false);
        infoText = `Qualidade ${o.quality}`;
      }
      return { blob, width: size.width, height: size.height, info: infoText, note: note.join(' '), alpha, ms: performance.now() - started };
    } finally {
      bitmap.close?.();
    }
  };

  /* ---------- Lista de arquivos ---------- */
  const items = [];
  let busy = false;
  let cancelRequested = false;

  const mkThumb = async (item) => {
    try {
      const bitmap = await openSource(item);
      const scale = Math.min(1, 96 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      item.width = bitmap.width;
      item.height = bitmap.height;
      bitmap.close?.();
      item.thumb = canvas;
    } catch (error) {
      item.thumb = null;
      item.thumbFailed = error.message;
    }
  };

  const el$ = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  const render = () => {
    el.list.textContent = '';
    items.forEach((item) => {
      const row = el$('li', `ci-row${item.state === 'error' ? ' is-error' : ''}${item.state === 'done' ? ' is-done' : ''}`);
      row.dataset.id = item.id;
      const thumb = el$('div', 'ci-thumb');
      if (item.thumb) thumb.append(item.thumb);
      else thumb.textContent = KIND_LABEL[item.kind] || '?';
      const main = el$('div', 'ci-main');
      main.append(el$('strong', 'ci-name', item.file.name));
      const dims = item.width ? ` · ${item.width} × ${item.height} px` : '';
      main.append(el$('span', 'ci-meta', `${KIND_LABEL[item.kind] || 'Imagem'}${dims} · ${formatBytes(item.file.size)}`));
      const result = el$('div', 'ci-result');
      if (item.state === 'working') {
        result.append(el$('span', 'ci-progress', item.step || 'Convertendo…'));
        result.setAttribute('aria-live', 'polite');
      } else if (item.state === 'done') {
        const delta = (1 - item.blob.size / item.file.size) * 100;
        const out = el$('strong', 'ci-out', `${FORMATS[item.format].label} · ${formatBytes(item.blob.size)}`);
        const badge = el$('span', `ci-badge ${delta >= 0 ? 'is-good' : 'is-bad'}`, delta >= 0 ? `−${percent(delta)}` : `+${percent(delta)}`);
        result.append(out, badge);
        const detail = [item.outInfo, item.outWidth && item.outWidth !== item.width ? `${item.outWidth} × ${item.outHeight} px` : ''].filter(Boolean).join(' · ');
        if (detail) result.append(el$('span', 'ci-detail', detail));
        if (item.outNote) result.append(el$('span', 'ci-detail ci-warn', item.outNote));
      } else if (item.state === 'error') {
        result.append(el$('span', 'ci-error', item.error));
      } else {
        result.append(el$('span', 'ci-queued', item.stale ? 'Opções alteradas: clique em Converter' : 'Pronto para converter'));
      }
      const actions = el$('div', 'ci-actions');
      if (item.state === 'done') {
        const compare = el$('button', 'tool-secondary ci-btn', 'Comparar');
        compare.type = 'button';
        compare.dataset.action = 'compare';
        const download = el$('button', 'tool-secondary ci-btn', 'Baixar');
        download.type = 'button';
        download.dataset.action = 'download';
        actions.append(compare, download);
      }
      const remove = el$('button', 'ci-remove', '×');
      remove.type = 'button';
      remove.dataset.action = 'remove';
      remove.setAttribute('aria-label', `Remover ${item.file.name}`);
      remove.disabled = busy && item.state === 'working';
      actions.append(remove);
      row.append(thumb, main, result, actions);
      el.list.append(row);
    });
    const done = items.filter((i) => i.state === 'done');
    el.convert.disabled = busy || !items.length;
    el.convert.textContent = busy ? 'Convertendo…' : (done.length && !items.some((i) => i.stale || i.state !== 'done') ? 'Converter de novo' : 'Converter');
    el.zip.disabled = busy || done.length < 2;
    el.clear.disabled = busy || !items.length;
    el.list.hidden = !items.length;
    el.summary.hidden = !done.length;
    if (done.length) {
      const before = done.reduce((sum, i) => sum + i.file.size, 0);
      const after = done.reduce((sum, i) => sum + i.blob.size, 0);
      const delta = (1 - after / before) * 100;
      el.summary.textContent = `${done.length} ${done.length === 1 ? 'imagem convertida' : 'imagens convertidas'}: ${formatBytes(before)} → ${formatBytes(after)} (${delta >= 0 ? 'economia de' : 'aumento de'} ${percent(delta)}).`;
    }
  };

  const markStale = () => {
    if (busy) return;
    let changed = false;
    items.forEach((item) => {
      if (item.state === 'done' && !item.stale) { item.stale = true; changed = true; }
      if (item.state === 'queued' && !item.stale) { item.stale = false; }
    });
    if (changed) {
      $('#ci-stale').hidden = false;
    }
  };

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const rejected = [];
    const added = [];
    for (const file of files) {
      if (file.size > MAX_INPUT_BYTES) { rejected.push(`${file.name}: arquivo maior que ${formatBytes(MAX_INPUT_BYTES)}`); continue; }
      if (file.size === 0) { rejected.push(`${file.name}: arquivo vazio`); continue; }
      const kind = await sniff(file);
      if (kind === 'unknown') { rejected.push(`${file.name}: formato não reconhecido (use JPG, PNG, WebP, HEIC, AVIF, GIF ou BMP)`); continue; }
      if (kind === 'jxl') { rejected.push(`${file.name}: já é um arquivo JXL`); continue; }
      if (items.some((i) => i.file.name === file.name && i.file.size === file.size && i.file.lastModified === file.lastModified)) continue;
      const item = { id: ++uid, file, kind, state: 'queued', stale: false };
      items.push(item);
      added.push(item);
    }
    if (rejected.length) setStatus(`${rejected.length === 1 ? 'Arquivo ignorado' : 'Arquivos ignorados'}: ${rejected.join('; ')}.`, 'error');
    else if (added.length) setStatus(`${added.length} ${added.length === 1 ? 'imagem adicionada' : 'imagens adicionadas'}. Ajuste as opções e clique em Converter.`);
    render();
    for (const item of added) {
      await mkThumb(item);
      if (item.thumbFailed && item.kind === 'heic') {
        // O HEIC é decodificado no momento da conversão; a miniatura é só estética.
        item.thumbFailed = null;
      }
      render();
    }
  };

  const convertAll = async () => {
    if (busy || !items.length) return;
    const o = readOptions();
    const problem = validateOptions(o);
    if (problem) { setStatus(problem, 'error'); return; }
    busy = true;
    cancelRequested = false;
    $('#ci-stale').hidden = true;
    items.forEach((item) => { item.stale = false; if (item.state !== 'working') { item.state = 'queued'; delete item.error; } });
    render();
    let ok = 0;
    let failed = 0;
    for (const item of items.slice()) {
      if (cancelRequested) break;
      if (!items.includes(item)) continue;
      item.state = 'working';
      item.step = 'Na fila…';
      render();
      await nextFrame();
      try {
        const res = await convertItem(item, o, (text) => { item.step = text; const node = $(`[data-id="${item.id}"] .ci-progress`); if (node) node.textContent = text; });
        item.blob = res.blob;
        item.format = o.format;
        item.outWidth = res.width;
        item.outHeight = res.height;
        item.outInfo = res.info;
        item.outNote = res.note || '';
        if (res.blob.size >= item.file.size) item.outNote = `${item.outNote} O arquivo ficou maior que o original. Use "Qualidade ajustável" ou o tamanho máximo para reduzir.`.trim();
        item.state = 'done';
        ok += 1;
      } catch (error) {
        console.error(error);
        item.state = 'error';
        item.error = error?.message || 'Falha ao converter esta imagem.';
        failed += 1;
      }
      render();
    }
    busy = false;
    render();
    if (failed && ok) setStatus(`${ok} convertidas, ${failed} com erro. Veja os detalhes em cada arquivo.`, 'error');
    else if (failed) setStatus('Não foi possível converter. Veja o motivo em cada arquivo.', 'error');
    else if (ok) setStatus(`Pronto: ${ok} ${ok === 1 ? 'imagem convertida' : 'imagens convertidas'}. Tudo foi feito no seu navegador.`, 'success');
  };

  const outName = (item) => `${baseName(item.file.name)}.${FORMATS[item.format].ext}`;
  const saveBlob = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  let jszipPromise = null;
  const loadJsZip = () => (jszipPromise ||= new Promise((resolve, reject) => {
    if (window.JSZip) { resolve(window.JSZip); return; }
    const script = document.createElement('script');
    script.src = '/vendor/jszip.min.js';
    script.onload = () => resolve(window.JSZip);
    script.onerror = () => { jszipPromise = null; reject(new Error('Não foi possível carregar o gerador de ZIP.')); };
    document.head.append(script);
  }));

  const downloadZip = async () => {
    const done = items.filter((i) => i.state === 'done');
    if (!done.length) return;
    el.zip.disabled = true;
    try {
      const JSZip = await loadJsZip();
      const zip = new JSZip();
      const used = new Set();
      done.forEach((item) => {
        let name = outName(item);
        let n = 1;
        while (used.has(name.toLowerCase())) { n += 1; name = `${baseName(item.file.name)} (${n}).${FORMATS[item.format].ext}`; }
        used.add(name.toLowerCase());
        zip.file(name, item.blob);
      });
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      saveBlob(blob, `imagens-${FORMATS[done[0].format].ext}.zip`);
    } catch (error) {
      console.error(error);
      setStatus(error.message || 'Não foi possível gerar o ZIP.', 'error');
    } finally {
      render();
    }
  };

  /* ---------- Comparador ---------- */
  const comparePreview = async (item) => {
    const box = el.compare;
    box.hidden = false;
    box.textContent = '';
    box.append(el$('p', 'tool-hint', 'Carregando a comparação…'));
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    try {
      const [before, after] = await Promise.all([
        openSource(item),
        (async () => {
          if (item.format === 'jxl') {
            const buf = await item.blob.arrayBuffer();
            const out = await callWorker('jxl-decode', { buf }, [buf]);
            return bitmapFromImageData(out.pixels, out.width, out.height);
          }
          try { return await createImageBitmap(item.blob); } catch (error) { return null; }
        })(),
      ]);
      if (!after) {
        box.textContent = '';
        box.append(el$('p', 'tool-hint', `Este navegador não consegue exibir ${FORMATS[item.format].label} para a comparação. Baixe o arquivo e abra em outro visualizador.`));
        before.close?.();
        return;
      }
      const maxW = 1200;
      const ratio = after.width / after.height;
      const width = Math.min(maxW, after.width);
      const height = Math.round(width / ratio);
      const draw = (bitmap) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, width, height);
        return canvas;
      };
      const cBefore = draw(before);
      const cAfter = draw(after);
      before.close?.();
      after.close?.();
      cBefore.className = 'ci-cmp-layer ci-cmp-before';
      cAfter.className = 'ci-cmp-layer ci-cmp-after';
      const stage = el$('div', 'ci-cmp-stage');
      stage.style.aspectRatio = `${width} / ${height}`;
      stage.style.setProperty('--pos', '50%');
      const slider = el$('input', 'ci-cmp-range');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      slider.value = '50';
      slider.setAttribute('aria-label', 'Arraste para comparar o original e a imagem convertida');
      slider.addEventListener('input', () => stage.style.setProperty('--pos', `${slider.value}%`));
      const handle = el$('span', 'ci-cmp-handle');
      handle.setAttribute('aria-hidden', 'true');
      const tagB = el$('span', 'ci-cmp-tag is-left', `Original · ${KIND_LABEL[item.kind]} · ${formatBytes(item.file.size)}`);
      const tagA = el$('span', 'ci-cmp-tag is-right', `${FORMATS[item.format].label} · ${formatBytes(item.blob.size)}`);
      stage.append(cAfter, cBefore, handle, tagB, tagA, slider);
      const delta = (1 - item.blob.size / item.file.size) * 100;
      const head = el$('div', 'ci-cmp-head');
      head.append(el$('strong', '', item.file.name));
      head.append(el$('span', `ci-badge ${delta >= 0 ? 'is-good' : 'is-bad'}`, delta >= 0 ? `Economia de ${percent(delta)}` : `${percent(delta)} maior`));
      const close = el$('button', 'tool-secondary ci-btn', 'Fechar');
      close.type = 'button';
      close.addEventListener('click', () => { box.hidden = true; box.textContent = ''; });
      head.append(close);
      box.textContent = '';
      box.append(head, stage, el$('p', 'tool-hint', 'Arraste a barra para ver o original à esquerda e o resultado à direita. A comparação usa uma versão reduzida para caber na tela.'));
    } catch (error) {
      console.error(error);
      box.textContent = '';
      box.append(el$('p', 'tool-status is-error', error.message || 'Não foi possível montar a comparação.'));
    }
  };

  /* ---------- Eventos ---------- */
  el.list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const id = Number(button.closest('[data-id]').dataset.id);
    const item = items.find((i) => i.id === id);
    if (!item) return;
    if (button.dataset.action === 'remove') {
      items.splice(items.indexOf(item), 1);
      if (!items.length) { el.compare.hidden = true; el.compare.textContent = ''; $('#ci-stale').hidden = true; }
      render();
    } else if (button.dataset.action === 'download') saveBlob(item.blob, outName(item));
    else if (button.dataset.action === 'compare') comparePreview(item);
  });

  el.input.addEventListener('change', () => { addFiles(el.input.files); el.input.value = ''; });
  ['dragenter', 'dragover'].forEach((type) => el.zone.addEventListener(type, (event) => { event.preventDefault(); el.zone.classList.add('is-dragging'); }));
  ['dragleave', 'dragend', 'drop'].forEach((type) => el.zone.addEventListener(type, () => el.zone.classList.remove('is-dragging')));
  el.zone.addEventListener('drop', (event) => { event.preventDefault(); addFiles(event.dataTransfer?.files); });
  document.addEventListener('paste', (event) => {
    const files = Array.from(event.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) addFiles(files);
  });
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => { if (!el.zone.contains(event.target)) event.preventDefault(); });

  [el.format, el.mode, el.quality, el.resizeMode, el.resizeValue, el.resizePreset, el.stripMeta, el.targetOn, el.targetKb].forEach((node) => {
    node.addEventListener('input', syncOptions);
    node.addEventListener('change', syncOptions);
  });
  el.convert.addEventListener('click', convertAll);
  el.zip.addEventListener('click', downloadZip);
  el.clear.addEventListener('click', () => {
    items.length = 0;
    el.compare.hidden = true;
    el.compare.textContent = '';
    $('#ci-stale').hidden = true;
    setStatus('');
    render();
  });
  window.addEventListener('beforeunload', (event) => { if (busy) { event.preventDefault(); event.returnValue = ''; } });

  // Pré-seleciona o formato pelo hash (#jxl, #avif, #webp) ou pela querystring.
  const wanted = (location.hash || '').replace('#', '');
  if (FORMATS[wanted]) el.format.value = wanted;

  compatReady.then(syncOptions);
  syncOptions();
  render();
  window.__ci = { items, convertAll, callWorker, readOptions }; // útil para depuração e testes
})();
