/*
 * Distribuição de documentos do ADN (Ambiente de Dados Nacional) para contribuintes.
 * GET https://adn.nfse.gov.br/contribuintes/DFe/{NSU}?lote=true devolve, com o certificado
 * digital (TLS mútuo), as NFS-e e eventos em que a empresa é emitente, tomadora ou
 * intermediária. Os documentos ficam guardados no IndexedDB do navegador e a consulta
 * seguinte continua do último NSU (sincronização incremental).
 * Roda no service worker (sem DOMParser: os campos são lidos com expressões regulares).
 */
'use strict';

const ADN_BASE = 'https://adn.nfse.gov.br/contribuintes/DFe/';
const ADN_MAX_LOTES = 400; // até ~20 mil documentos por sincronização
const ADN_PAUSA_MS = 350;

// ---------- IndexedDB ----------
let dbPromise = null;
function abrirDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open('nfse-em-lote', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('docs', { keyPath: 'chave' });
      db.createObjectStore('eventos', { keyPath: 'id' });
      db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error); };
  });
  return dbPromise;
}
async function tx(store, modo, fn) {
  const db = await abrirDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, modo);
    const s = t.objectStore(store);
    let resultado;
    Promise.resolve(fn(s)).then((r) => { resultado = r; }, reject);
    t.oncomplete = () => resolve(resultado);
    t.onerror = () => reject(t.error);
  });
}
const pedido = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

const metaGet = (k) => tx('meta', 'readonly', (s) => pedido(s.get(k)));
const metaSet = (k, v) => tx('meta', 'readwrite', (s) => { s.put(v, k); });

// ---------- XML (regex) ----------
function bloco(xml, tag) {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}[\\s>][\\s\\S]*?</(?:\\w+:)?${tag}>`));
  return m ? m[0] : '';
}
function campo(xml, tag) {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}>\\s*([^<]*?)\\s*</(?:\\w+:)?${tag}>`));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'") : '';
}
function resumoNfse(xml, chave) {
  const emit = bloco(xml, 'emit') || bloco(xml, 'prest');
  const toma = bloco(xml, 'toma');
  const dps = bloco(xml, 'infDPS');
  const valoresNf = (xml.match(/<\/(?:\w+:)?emit>\s*<(?:\w+:)?valores>[\s\S]*?<\/(?:\w+:)?valores>/) || [''])[0];
  return {
    chave,
    nNFSe: campo(xml, 'nNFSe'),
    dhProc: campo(xml, 'dhProc') || campo(dps, 'dhEmi'),
    dCompet: campo(dps, 'dCompet'),
    xLocEmi: campo(xml, 'xLocEmi'),
    emitDoc: campo(emit, 'CNPJ') || campo(emit, 'CPF'),
    emitNome: campo(emit, 'xNome'),
    tomaDoc: campo(toma, 'CNPJ') || campo(toma, 'CPF'),
    tomaNome: campo(toma, 'xNome'),
    vServ: campo(dps, 'vServ'),
    vLiq: campo(valoresNf, 'vLiq'),
  };
}

async function gunzipB64(b64) {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

// ---------- Sincronização ----------
let sincronizando = null;

async function adnBuscarLote(nsu) {
  let ultimoErro = null;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    let r;
    // Tempo limite por lote: sem isso, uma resposta travada segura a sincronização.
    const ctrl = new AbortController();
    let estourou = false;
    const timer = setTimeout(() => { estourou = true; ctrl.abort(); }, 30000);
    try {
      r = await fetch(`${ADN_BASE}${nsu}?lote=true`, { credentials: 'include', headers: { Accept: 'application/json' }, signal: ctrl.signal });
    } catch (e) {
      ultimoErro = estourou
        ? new Error('tempo esgotado esperando o ADN (30s)')
        : new Error(e && e.message === 'Failed to fetch' ? 'certificado não apresentado ao ADN (ou ADN fora do ar)' : String(e && e.message || e));
      // Falha de rede/tempo esgotado pode passar; certificado não apresentado
      // também ganha uma segunda chance, caso o Chrome ainda estivesse
      // apresentando o certificado quando a sincronização começou.
      if (tentativa < 3) {
        await new Promise((res) => setTimeout(res, 1500 * (tentativa + 1)));
        continue;
      }
      throw ultimoErro;
    } finally {
      clearTimeout(timer);
    }
    if (r.status === 429 || r.status >= 500) {
      ultimoErro = new Error(`ADN respondeu HTTP ${r.status}`);
      if (tentativa < 3) await new Promise((res) => setTimeout(res, 1500 * (tentativa + 1)));
      continue;
    }
    let j = null;
    try { j = await r.json(); } catch (_) { /* sem JSON */ }
    if (r.status === 404 && j && /NENHUM/i.test(j.StatusProcessamento || '')) return { docs: [], fim: true };
    if (!r.ok) {
      const erros = j && (j.Erros || j.erros);
      const det = Array.isArray(erros) ? erros.map((e) => `${e.Codigo || ''} ${e.Descricao || ''}`.trim()).join('; ') : '';
      if (/E22[234]0/.test(det)) return { docs: [], fim: true };
      throw new Error(`ADN respondeu HTTP ${r.status}${det ? ` (${det.slice(0, 160)})` : ''}`);
    }
    const docs = (j && j.LoteDFe) || [];
    return { docs, fim: !docs.length || /NENHUM/i.test(j.StatusProcessamento || '') };
  }
  throw new Error(`ADN indisponível no momento (${ultimoErro ? ultimoErro.message : 'muitas tentativas'})`);
}

async function adnSincronizar() {
  if (sincronizando) return sincronizando;
  sincronizando = (async () => {
    let ultimo = Number(await metaGet('ultimoNSU')) || 0;
    let novos = 0;
    for (let i = 0; i < ADN_MAX_LOTES; i++) {
      const { docs, fim } = await adnBuscarLote(ultimo + 1);
      const anterior = ultimo;
      let maior = ultimo;
      const nfses = [];
      const eventos = [];
      for (const d of docs) {
        const nsu = Number(d.NSU) || 0;
        if (nsu > maior) maior = nsu;
        if (!d.ArquivoXml || !d.ChaveAcesso) continue;
        let xml;
        try { xml = await gunzipB64(d.ArquivoXml); } catch (_) { continue; }
        if (/NFSE/i.test(d.TipoDocumento || '')) nfses.push({ ...resumoNfse(xml, d.ChaveAcesso), nsu, xml });
        else if (/EVENTO/i.test(d.TipoDocumento || '')) eventos.push({ id: `${d.ChaveAcesso}:${nsu}`, chave: d.ChaveAcesso, tipo: d.TipoEvento || '', nsu });
      }
      if (nfses.length) await tx('docs', 'readwrite', (s) => { nfses.forEach((n) => s.put(n)); });
      if (eventos.length) await tx('eventos', 'readwrite', (s) => { eventos.forEach((e) => s.put(e)); });
      novos += nfses.length;
      if (maior > ultimo) { ultimo = maior; await metaSet('ultimoNSU', ultimo); }
      if (fim || maior <= anterior) break;
      await new Promise((res) => setTimeout(res, ADN_PAUSA_MS));
    }
    await metaSet('ultimaSincronizacao', new Date().toISOString());
    return { ultimoNSU: ultimo, novos };
  })();
  try { return await sincronizando; } finally { sincronizando = null; }
}

const CANCELAMENTOS = /^(CANCELAMENTO|CANCELAMENTO_POR_SUBSTITUICAO|CANCELAMENTO_DEFERIDO_ANALISE_FISCAL|CANCELAMENTO_POR_OFICIO)$/i;

/**
 * Notas do período (data de emissão), já sincronizadas com o ADN.
 * tipo: 'recebidas' (a empresa é tomadora) ou 'emitidas' (a empresa é emitente).
 * A empresa é identificada pelo documento que aparece em todas as notas.
 */
async function adnListar({ inicio, fim, tipo, cnpjProprio, outros }) {
  const sync = await adnSincronizar();
  const docs = await tx('docs', 'readonly', (s) => pedido(s.getAll()));
  const eventos = await tx('eventos', 'readonly', (s) => pedido(s.getAll()));
  const cancelada = new Set(eventos.filter((e) => CANCELAMENTOS.test(e.tipo)).map((e) => e.chave));
  const substituida = new Set(eventos.filter((e) => /SUBSTITUICAO/i.test(e.tipo)).map((e) => e.chave));

  let proprio = String(cnpjProprio || '').replace(/\D/g, '');
  if (!proprio) {
    const cont = new Map();
    for (const d of docs) for (const k of new Set([d.emitDoc, d.tomaDoc].filter(Boolean))) cont.set(k, (cont.get(k) || 0) + 1);
    const excluir = new Set(Array.isArray(outros) ? outros : []);
    // Em empate (um só fornecedor), na lista de recebidas a empresa é a tomadora
    const tomadores = new Set(docs.map((d) => d.tomaDoc));
    const ordem = [...cont.entries()].filter(([k]) => !excluir.has(k))
      .sort((a, b) => b[1] - a[1] || (tomadores.has(b[0]) === (tipo !== 'emitidas')) - (tomadores.has(a[0]) === (tipo !== 'emitidas')));
    proprio = (ordem[0] && ordem[0][0]) || '';
  }
  const ini = String(inicio || '');
  const fi = String(fim || '');
  const notas = docs
    .filter((d) => {
      const dia = String(d.dhProc || '').slice(0, 10);
      if (!dia || dia < ini || dia > fi) return false;
      return tipo === 'emitidas' ? d.emitDoc === proprio : d.tomaDoc === proprio || (d.emitDoc !== proprio && !d.tomaDoc);
    })
    .map((d) => ({
      chave: d.chave,
      numero: d.nNFSe,
      dhProc: d.dhProc,
      dCompet: d.dCompet,
      municipio: d.xLocEmi,
      doc: tipo === 'emitidas' ? d.tomaDoc : d.emitDoc,
      nome: tipo === 'emitidas' ? d.tomaNome : d.emitNome,
      valor: Number(d.vServ || d.vLiq) || null,
      situacao: substituida.has(d.chave) ? 'Substituída' : cancelada.has(d.chave) ? 'Cancelada' : 'Gerada',
    }));
  return { ok: true, notas, proprio, total: docs.length, novos: sync.novos };
}

async function adnStatus() {
  const notas = await tx('docs', 'readonly', (s) => pedido(s.count()));
  return { notas, ultimoNSU: Number(await metaGet('ultimoNSU')) || 0 };
}

async function adnXml(chave) {
  try {
    const d = await tx('docs', 'readonly', (s) => pedido(s.get(chave)));
    return d && d.xml ? d.xml : '';
  } catch (_) {
    return '';
  }
}
