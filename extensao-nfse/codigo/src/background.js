/*
 * Busca o XML da NFS-e pelas APIs oficiais do Sistema Nacional (SEFIN / ADN),
 * que se autenticam com o certificado digital do usuário (TLS mútuo) e não usam captcha.
 * Roda no service worker para poder chamar hosts diferentes do portal.
 */
'use strict';

importScripts('adn.js');

const FONTES = [
  (chave) => `https://sefin.nfse.gov.br/SefinNacional/nfse/${chave}`,
];

async function gunzipBase64(b64) {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

/** Extrai o XML da resposta, qualquer que seja o formato devolvido. */
async function extrairXml(resp) {
  const texto = await resp.text();
  const inicio = texto.replace(/^﻿/, '').trimStart();
  if (inicio.startsWith('<')) {
    if (/^<!doctype html|^<html/i.test(inicio)) throw new Error('a API devolveu uma página HTML');
    return inicio;
  }
  let json;
  try {
    json = JSON.parse(texto);
  } catch (_) {
    throw new Error('resposta da API em formato desconhecido');
  }
  const b64 = json.nfseXmlGZipB64 || json.NfseXmlGZipB64 ||
    (Array.isArray(json.LoteDFe) && json.LoteDFe.find((d) => d && d.ArquivoXml && (!d.TipoDocumento || /NFSE/i.test(d.TipoDocumento)))?.ArquivoXml);
  if (b64) return await gunzipBase64(b64);
  const erros = json.erros || json.Erros || json.mensagem || json.message;
  const msg = Array.isArray(erros) ? erros.map((e) => e.Descricao || e.descricao || e.Mensagem || e.mensagem || JSON.stringify(e)).join('; ') : erros;
  throw new Error(msg ? `a API respondeu: ${String(msg).slice(0, 160)}` : 'a API não devolveu o XML');
}

const dormir = (ms) => new Promise((res) => setTimeout(res, ms));

// Busca com tempo limite: sem isso, uma API travada segura o lote inteiro.
async function fetchComTimeout(url, timeoutMs = 25000) {
  const ctrl = new AbortController();
  let estourou = false;
  const timer = setTimeout(() => { estourou = true; ctrl.abort(); }, timeoutMs);
  try {
    return await fetch(url, { credentials: 'include', headers: { Accept: 'application/json, application/xml' }, signal: ctrl.signal });
  } catch (e) {
    if (estourou) {
      const erro = new Error(`tempo esgotado esperando a API (${Math.round(timeoutMs / 1000)}s)`);
      erro.transitorio = true;
      throw erro;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function esperaApi(tentativa, resposta) {
  const ra = resposta && resposta.headers && resposta.headers.get('retry-after');
  const seg = ra ? Number(ra) : NaN;
  if (Number.isFinite(seg) && seg > 0) return Math.min(seg * 1000, 15000);
  return Math.min(1500 * Math.pow(2, tentativa), 8000) + Math.floor(Math.random() * 400);
}

/**
 * Busca o XML na SEFIN e, se não vier, no ADN já sincronizado.
 * O resultado diz o tipo da falha para o painel decidir o que fazer:
 * - semCertificado: pausa e pede o certificado;
 * - naoEncontrada: a nota não está na API (ex.: sistema próprio da prefeitura),
 *   então o caminho é o portal;
 * - transitorio: rede/tempo esgotado/HTTP 429 ou 5xx — vale tentar de novo
 *   mais tarde, sem jogar a nota no captcha do portal.
 * Erros temporários são repetidos aqui mesmo, com espera crescente.
 */
async function baixarXmlApi(chave) {
  const tentativas = [];
  let semCertificado = false;
  let naoEncontrada = false;
  let transitorio = false;

  for (const url of FONTES.map((f) => f(chave))) {
    const host = new URL(url).host;
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      let r;
      try {
        r = await fetchComTimeout(url);
      } catch (e) {
        if (e && e.transitorio) {
          transitorio = true;
          tentativas.push(`${host}: ${e.message}`);
          if (tentativa < 2) { await dormir(esperaApi(tentativa)); continue; }
          break;
        }
        // "Failed to fetch" aqui quase sempre significa que o Chrome não
        // apresentou o certificado; repetir na hora não resolve.
        semCertificado = true;
        tentativas.push(`${host}: ${e && e.message === 'Failed to fetch' ? 'certificado não apresentado' : (e && e.message) || e}`);
        break;
      }

      if (r.status === 401 || r.status === 403 || r.status === 495 || r.status === 496) {
        semCertificado = true;
        tentativas.push(`${host}: sem certificado (HTTP ${r.status})`);
        break;
      }
      if (r.status === 404) {
        naoEncontrada = true;
        tentativas.push(`${host}: nota não encontrada (HTTP 404)`);
        break;
      }
      if (!r.ok) {
        let det = '';
        try {
          const j = await r.clone().json();
          const e = j.erros || j.Erros || j.erro || j.mensagem || j.message;
          const lista = Array.isArray(e) ? e : e ? [e] : [];
          det = lista.map((x) => (typeof x === 'string' ? x : x.Descricao || x.descricao || x.Mensagem || x.mensagem || x.Codigo || x.codigo || JSON.stringify(x))).join('; ');
        } catch (_) { /* sem corpo JSON */ }
        tentativas.push(`${host}: HTTP ${r.status}${det ? ` (${det.slice(0, 160)})` : ''}`);
        if (r.status === 429 || r.status >= 500) {
          transitorio = true;
          if (tentativa < 2) { await dormir(esperaApi(tentativa, r)); continue; }
        }
        break;
      }
      try {
        return { ok: true, xml: await extrairXml(r), fonte: url };
      } catch (e) {
        // Resposta 200 fora do formato (página de erro, corpo cortado):
        // costuma ser instabilidade, então repete antes de desistir.
        transitorio = true;
        tentativas.push(`${host}: ${e.message || e}`);
        if (tentativa < 2) { await dormir(esperaApi(tentativa)); continue; }
        break;
      }
    }
  }

  // Reserva: XML já sincronizado do ADN (distribuição por NSU). Sem
  // certificado não adianta sincronizar de novo (o ADN pede o mesmo), e uma
  // sincronização que acabou de falhar não é repetida a cada nota do lote.
  let doAdn = await adnXml(chave);
  let adnSemCertificado = false;
  if (!doAdn && !semCertificado) {
    try {
      const ultima = Date.parse((await metaGet('ultimaSincronizacao')) || 0) || 0;
      const ultimaTentativa = Date.parse((await metaGet('ultimaTentativaSincronizacao')) || 0) || 0;
      if (Date.now() - ultima > 60000 && Date.now() - ultimaTentativa > 60000) {
        await metaSet('ultimaTentativaSincronizacao', new Date().toISOString());
        await adnSincronizar();
        doAdn = await adnXml(chave);
      }
    } catch (e) {
      tentativas.push(`adn.nfse.gov.br: ${e.message || e}`);
      // Sem certificado para o ADN: a nota não pode cair no captcha por isso.
      // O painel pede o certificado (o Chrome pergunta uma vez por servidor).
      if (/certificado não apresentado/i.test(e.message || '')) adnSemCertificado = true;
      if (/HTTP (429|5\d\d)|tempo esgotado|indisponível/i.test(e.message || '')) transitorio = true;
    }
    if (!doAdn && !adnSemCertificado) {
      try {
        const st = await adnStatus();
        tentativas.push(`adn.nfse.gov.br: ${st.notas} nota(s) sincronizada(s) até o NSU ${st.ultimoNSU}, e esta não está entre elas`);
      } catch (_) { /* sem diagnóstico do ADN */ }
    }
  }
  if (doAdn) return { ok: true, xml: doAdn, fonte: 'adn' };
  return {
    ok: false,
    erro: tentativas.join(' | '),
    url: adnSemCertificado && !semCertificado ? 'https://adn.nfse.gov.br/contribuintes/DFe/0' : undefined,
    semCertificado: semCertificado || adnSemCertificado,
    naoEncontrada: naoEncontrada && !transitorio,
    transitorio: transitorio && !semCertificado,
  };
}

// ---------- Nome dos arquivos baixados direto no portal ----------
// O portal salva o PDF/XML como "<chave>.pdf". Quando a chave é conhecida (veio de uma
// listagem), o Chrome salva como "Fornecedor - NFSe 123.pdf".
const MAX_NOMES = 5000;

async function salvarNomes(itens) {
  const { nomesDownload = {} } = await chrome.storage.local.get('nomesDownload');
  for (const [chave, nome] of itens) {
    if (/^\d{50}$/.test(chave) && typeof nome === 'string' && nome) {
      delete nomesDownload[chave];
      nomesDownload[chave] = nome.slice(0, 120);
    }
  }
  const chaves = Object.keys(nomesDownload);
  for (const k of chaves.slice(0, Math.max(0, chaves.length - MAX_NOMES))) delete nomesDownload[k];
  await chrome.storage.local.set({ nomesDownload });
}

function numeroDaChave(chave) {
  const m = String(chave).match(/^\d{23}(\d{13})/);
  return m ? String(Number(m[1])) : '';
}

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  const origem = `${item.finalUrl || ''} ${item.url || ''} ${item.referrer || ''}`;
  const base = (item.filename || '').split(/[\\/]/).pop();
  const m = base.match(/^(\d{50})\.(pdf|xml)$/i);
  if (!m || !/nfse\.gov\.br/i.test(origem)) return false;
  const [, chave, ext] = m;
  chrome.storage.local.get(['nomesDownload', 'aguardandoPortal']).then(({ nomesDownload = {}, aguardandoPortal }) => {
    const nome = nomesDownload[chave] || `NFSe ${numeroDaChave(chave)}`;
    chrome.storage.local.set({ ultimoDownloadPortal: { chave, ext: ext.toLowerCase(), t: Date.now() } });
    suggest({ filename: `${nome}.${ext.toLowerCase()}`, conflictAction: 'uniquify' });
    // Se o download veio da aba que a extensão abriu para o captcha, fecha
    // aquela aba e devolve o foco para a aba do painel.
    if (aguardandoPortal && aguardandoPortal.chave === chave &&
        aguardandoPortal.tabId != null && item.tabId === aguardandoPortal.tabId) {
      chrome.storage.local.remove('aguardandoPortal');
      setTimeout(() => {
        try { chrome.tabs.remove(aguardandoPortal.tabId, () => void chrome.runtime.lastError); } catch (_) { /* aba já fechada */ }
        if (aguardandoPortal.origemTabId != null) {
          try { chrome.tabs.update(aguardandoPortal.origemTabId, { active: true }, () => void chrome.runtime.lastError); } catch (_) { /* ignora */ }
        }
        if (aguardandoPortal.origemWindowId != null) {
          try { chrome.windows.update(aguardandoPortal.origemWindowId, { focused: true }, () => void chrome.runtime.lastError); } catch (_) { /* ignora */ }
        }
      }, 1500);
    }
  }, () => suggest());
  return true; // sugestão assíncrona
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && msg.tipo === 'abrir-portal' && typeof msg.url === 'string' &&
      /^https:\/\/www\.nfse\.gov\.br\/EmissorNacional\//.test(msg.url)) {
    chrome.tabs.create({ url: msg.url, active: true }, (tab) => {
      if (chrome.runtime.lastError || !tab) { reply({ ok: false }); return; }
      chrome.storage.local.set({
        aguardandoPortal: {
          chave: typeof msg.chave === 'string' ? msg.chave : '',
          tabId: tab.id,
          origemTabId: sender && sender.tab ? sender.tab.id : null,
          origemWindowId: sender && sender.tab ? sender.tab.windowId : null,
          t: Date.now(),
        },
      });
      reply({ ok: true });
    });
    return true;
  }
  if (msg && msg.tipo === 'adn-listar') {
    adnListar({ inicio: msg.inicio, fim: msg.fim, tipo: msg.tipoNotas, outros: msg.outros }).then(reply, (e) => reply({ ok: false, erro: String(e && e.message || e) }));
    return true;
  }
  if (msg && msg.tipo === 'adn-xml' && typeof msg.chave === 'string') {
    adnXml(msg.chave).then((xml) => reply(xml ? { ok: true, xml } : { ok: false }), () => reply({ ok: false }));
    return true;
  }
  if (msg && msg.tipo === 'nomes-download' && Array.isArray(msg.itens)) {
    salvarNomes(msg.itens.slice(0, 2000)).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  if (msg && msg.tipo === 'xml-api' && typeof msg.chave === 'string' && /^[0-9A-Z]{50}$/.test(msg.chave)) {
    baixarXmlApi(msg.chave).then(reply, (e) => reply({ ok: false, erro: String(e && e.message || e) }));
    return true; // resposta assíncrona
  }
  return false;
});
