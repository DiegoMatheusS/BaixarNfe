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

async function baixarXmlApi(chave) {
  const tentativas = [];
  for (const url of FONTES.map((f) => f(chave))) {
    try {
      const r = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json, application/xml' } });
      if (r.status === 401 || r.status === 403 || r.status === 495 || r.status === 496) {
        tentativas.push(`${new URL(url).host}: sem certificado (HTTP ${r.status})`);
        continue;
      }
      if (r.status === 404) {
        tentativas.push(`${new URL(url).host}: nota não encontrada (HTTP 404)`);
        continue;
      }
      if (!r.ok) {
        let det = '';
        try {
          const j = await r.json();
          const e = j.erros || j.Erros || j.erro || j.mensagem || j.message;
          const lista = Array.isArray(e) ? e : e ? [e] : [];
          det = lista.map((x) => (typeof x === 'string' ? x : x.Descricao || x.descricao || x.Mensagem || x.mensagem || x.Codigo || x.codigo || JSON.stringify(x))).join('; ');
        } catch (_) { /* sem corpo JSON */ }
        tentativas.push(`${new URL(url).host}: HTTP ${r.status}${det ? ` (${det.slice(0, 160)})` : ''}`);
        continue;
      }
      return { ok: true, xml: await extrairXml(r), fonte: url };
    } catch (e) {
      // "Failed to fetch" aqui quase sempre significa que o Chrome não apresentou o certificado
      tentativas.push(`${new URL(url).host}: ${e && e.message === 'Failed to fetch' ? 'certificado não apresentado' : (e && e.message) || e}`);
    }
  }
  // Reserva: XML já sincronizado do ADN (distribuição por NSU)
  let doAdn = await adnXml(chave);
  if (!doAdn) {
    try {
      const ultima = Date.parse((await metaGet('ultimaSincronizacao')) || 0) || 0;
      if (Date.now() - ultima > 60000) { await adnSincronizar(); doAdn = await adnXml(chave); }
    } catch (e) { tentativas.push(`adn.nfse.gov.br: ${e.message || e}`); }
  }
  if (doAdn) return { ok: true, xml: doAdn, fonte: 'adn' };
  return { ok: false, erro: tentativas.join(' | '), semCertificado: tentativas.length > 0 && tentativas.every((t) => /certificado não apresentado|sem certificado/.test(t)) };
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
  chrome.storage.local.get('nomesDownload').then(({ nomesDownload = {} }) => {
    const nome = nomesDownload[chave] || `NFSe ${numeroDaChave(chave)}`;
    chrome.storage.local.set({ ultimoDownloadPortal: { chave, ext: ext.toLowerCase(), t: Date.now() } });
    suggest({ filename: `${nome}.${ext.toLowerCase()}`, conflictAction: 'uniquify' });
  }, () => suggest());
  return true; // sugestão assíncrona
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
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
