// Worker do conversor de imagens: roda os codecs WebAssembly fora da thread da página.
// - JXL (libjxl, BSD-3-Clause): /vendor/jxl/
// - AVIF (libaom via jSquash, Apache-2.0): /vendor/avif/ (só quando o navegador não codifica AVIF)
// - WebP (libwebp via jSquash, Apache-2.0): /vendor/webp/ (só quando o navegador não codifica WebP)
// - HEIC (libheif-js, LGPL-3.0): /vendor/heif/ (só quando o usuário envia HEIC)
// Tudo é carregado sob demanda e nada sai do dispositivo.

let jxlPromise = null;
let avifPromise = null;
let heifPromise = null;
let webpPromise = null;

const loadJxl = () => (jxlPromise ||= import('/vendor/jxl/jxl.js?v=1').then((m) => m.default()));
const loadAvif = () => (avifPromise ||= import('/vendor/avif/avif_enc.js?v=1').then((m) => m.default({ noInitialRun: true })));
const loadWebp = () => (webpPromise ||= import('/vendor/webp/webp_enc_simd.js?v=1').then((m) => m.default())
  .catch(() => import('/vendor/webp/webp_enc.js?v=1').then((m) => m.default())));
const loadHeif = () => (heifPromise ||= import('/vendor/heif/libheif-bundle.mjs?v=1').then((m) => m.default()));

const JXL_ERRORS = {
  10: 'Falha ao iniciar o codificador JXL.',
  11: 'Configuração de esforço inválida.',
  12: 'Não foi possível guardar os metadados do JPEG.',
  13: 'O arquivo JPEG não pôde ser recomprimido (pode estar corrompido ou ser um JPEG progressivo incomum).',
  14: 'Dimensões de imagem não aceitas pelo JXL.',
  15: 'Falha ao definir o espaço de cor.',
  16: 'Falha ao definir o canal de transparência.',
  17: 'Falha ao definir a qualidade.',
  18: 'Falha ao enviar os pixels ao codificador.',
  20: 'Memória insuficiente para esta imagem. Reduza o tamanho (opções avançadas) e tente de novo.',
  21: 'Falha ao gerar o arquivo JXL.',
  30: 'Falha ao iniciar o decodificador JXL.',
  35: 'O arquivo JXL está corrompido ou incompleto.',
  36: 'Este JXL não contém um JPEG reconstruível.',
};

const copyOut = (M) => {
  const ptr = M._jw_out();
  const len = M._jw_out_len();
  const out = M.HEAPU8.slice(ptr, ptr + len);
  M._jw_release();
  return out;
};

const withInput = (M, bytes, fn) => {
  const ptr = M._jw_alloc(bytes.length);
  if (!ptr) throw new Error(JXL_ERRORS[20]);
  M.HEAPU8.set(bytes, ptr);
  try {
    return fn(ptr);
  } finally {
    M._jw_free(ptr);
  }
};

const jxlCheck = (rc) => {
  if (rc !== 0) throw new Error(JXL_ERRORS[rc] || `Erro do codificador JXL (${rc}).`);
};

const handlers = {
  async 'jxl-transcode'({ buf, effort, keepMeta }) {
    const M = await loadJxl();
    const bytes = new Uint8Array(buf);
    jxlCheck(withInput(M, bytes, (ptr) => M._jw_encode_jpeg(ptr, bytes.length, effort, keepMeta ? 1 : 0)));
    const out = copyOut(M);
    return { result: { buf: out.buffer }, transfer: [out.buffer] };
  },

  async 'jxl-encode'({ pixels, width, height, distance, effort, alpha }) {
    const M = await loadJxl();
    const bytes = new Uint8Array(pixels);
    jxlCheck(withInput(M, bytes, (ptr) => M._jw_encode_rgba(ptr, width, height, distance, effort, alpha ? 1 : 0)));
    const out = copyOut(M);
    return { result: { buf: out.buffer }, transfer: [out.buffer] };
  },

  async 'jxl-decode'({ buf }) {
    const M = await loadJxl();
    const bytes = new Uint8Array(buf);
    jxlCheck(withInput(M, bytes, (ptr) => M._jw_decode_rgba(ptr, bytes.length)));
    const width = M._jw_w();
    const height = M._jw_h();
    const out = copyOut(M);
    return { result: { pixels: out.buffer, width, height }, transfer: [out.buffer] };
  },

  async 'jxl-reconstruct'({ buf }) {
    const M = await loadJxl();
    const bytes = new Uint8Array(buf);
    jxlCheck(withInput(M, bytes, (ptr) => M._jw_reconstruct_jpeg(ptr, bytes.length)));
    const out = copyOut(M);
    return { result: { buf: out.buffer }, transfer: [out.buffer] };
  },

  async 'avif-encode'({ pixels, width, height, quality, alpha, speed }) {
    const M = await loadAvif();
    const out = M.encode(new Uint8Array(pixels), width, height, {
      quality,
      qualityAlpha: alpha ? Math.max(quality, 60) : -1,
      denoiseLevel: 0,
      tileColsLog2: 0,
      tileRowsLog2: 0,
      speed: speed || 6,
      subsample: 1,
      chromaDeltaQ: false,
      sharpness: 0,
      tune: 0,
      enableSharpYUV: false,
      bitDepth: 8,
      lossless: false,
    });
    if (!out) throw new Error('O codificador AVIF não conseguiu gerar o arquivo.');
    const copy = new Uint8Array(out.buffer, out.byteOffset, out.byteLength).slice();
    return { result: { buf: copy.buffer }, transfer: [copy.buffer] };
  },

  async 'webp-encode'({ pixels, width, height, quality, alpha }) {
    const M = await loadWebp();
    const out = M.encode(new Uint8ClampedArray(pixels), width, height, {
      quality, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60,
      filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0,
      preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1,
      alpha_quality: alpha ? 100 : 0, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0,
      thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0,
    });
    if (!out) throw new Error('O codificador WebP não conseguiu gerar o arquivo.');
    const copy = new Uint8Array(out.buffer, out.byteOffset, out.byteLength).slice();
    return { result: { buf: copy.buffer }, transfer: [copy.buffer] };
  },

  async 'heic-decode'({ buf }) {
    const libheif = await loadHeif();
    const decoder = new libheif.HeifDecoder();
    const images = decoder.decode(new Uint8Array(buf));
    if (!images || !images.length) throw new Error('Este HEIC não contém imagens legíveis.');
    const image = images[0];
    const width = image.get_width();
    const height = image.get_height();
    const target = { data: new Uint8ClampedArray(width * height * 4), width, height };
    await new Promise((resolve, reject) => {
      image.display(target, (result) => (result ? resolve() : reject(new Error('Falha ao decodificar o HEIC.'))));
    });
    images.forEach((item) => item.free?.());
    return { result: { pixels: target.data.buffer, width, height }, transfer: [target.data.buffer] };
  },
};

self.addEventListener('message', async (event) => {
  const { id, op, ...payload } = event.data;
  try {
    const handler = handlers[op];
    if (!handler) throw new Error(`Operação desconhecida: ${op}`);
    const { result, transfer } = await handler(payload);
    self.postMessage({ id, ok: true, ...result }, transfer || []);
  } catch (error) {
    const message = error?.message || String(error);
    // Um "Aborted()" do WebAssembly (quase sempre falta de memória) deixa o módulo inutilizável: recarrega na próxima chamada.
    if (/abort|unreachable|out of bounds/i.test(message)) { jxlPromise = null; avifPromise = null; webpPromise = null; heifPromise = null; }
    self.postMessage({ id, ok: false, error: /memory|alloc|out of|abort|unreachable/i.test(message) ? JXL_ERRORS[20] : message });
  }
});

self.postMessage({ ready: true });
