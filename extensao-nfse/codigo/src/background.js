/*
 * Busca o XML da NFS-e pelas APIs oficiais do Sistema Nacional (SEFIN / ADN),
 * que se autenticam com o certificado digital do usuário (TLS mútuo) e não usam captcha.
 * Roda no service worker para poder chamar hosts diferentes do portal.
 */
'use strict';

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
  return { ok: false, erro: tentativas.join(' | '), semCertificado: tentativas.length > 0 && tentativas.every((t) => /certificado não apresentado|sem certificado/.test(t)) };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.tipo === 'xml-api' && typeof msg.chave === 'string' && /^[0-9A-Z]{50}$/.test(msg.chave)) {
    baixarXmlApi(msg.chave).then(reply, (e) => reply({ ok: false, erro: String(e && e.message || e) }));
    return true; // resposta assíncrona
  }
  return false;
});
