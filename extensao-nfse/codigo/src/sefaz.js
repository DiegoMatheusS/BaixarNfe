/*
 * Ponte com o site (página /manifesto/) para consultar a SEFAZ.
 *
 * - Só aceita mensagens vindas de https://procurandodanfe.com.br/manifesto/ (externally_connectable).
 * - Só envia SOAP para os dois endereços oficiais abaixo (nada de URL vinda da página).
 * - O certificado é o que o Chrome apresenta ao servidor (TLS mútuo); a extensão
 *   nunca lê, copia nem guarda certificado ou senha.
 * - A permissão para falar com a SEFAZ é opcional: quem só usa a NFS-e nunca a vê.
 */
'use strict';

const SEFAZ_ORIGENS = ['https://www1.nfe.fazenda.gov.br/*', 'https://www.nfe.fazenda.gov.br/*'];
const SEFAZ_SERVICOS = {
  dist: {
    url: 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    acao: 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse',
  },
  evento: {
    url: 'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
    acao: 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento',
  },
};
const SEFAZ_TAMANHO_MAX = 2 * 1024 * 1024; // corpo do pedido
const SEFAZ_TEMPO_MAX = 60000;

function origemPermitida(sender) {
  try {
    const u = new URL(sender && sender.url);
    return u.origin === 'https://procurandodanfe.com.br' && u.pathname.startsWith('/manifesto/');
  } catch (_) {
    return false;
  }
}

async function sefazChamar(msg) {
  const servico = SEFAZ_SERVICOS[msg.servico];
  if (!servico) return { ok: false, erro: 'serviço desconhecido' };
  if (msg.ambiente !== 1) return { ok: false, erro: 'só o ambiente de produção é aceito' };
  if (typeof msg.corpo !== 'string' || !msg.corpo || msg.corpo.length > SEFAZ_TAMANHO_MAX) {
    return { ok: false, erro: 'pedido inválido' };
  }
  const temPermissao = await chrome.permissions.contains({ origins: SEFAZ_ORIGENS });
  if (!temPermissao) {
    // O Chrome só permite pedir a permissão a partir de um clique numa página da extensão.
    chrome.tabs.create({ url: chrome.runtime.getURL('autorizar/autorizar.html') });
    return { ok: false, precisaPermissao: true, erro: 'Autorize o acesso à SEFAZ na aba que a extensão abriu e tente de novo.' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SEFAZ_TEMPO_MAX);
  try {
    const r = await fetch(servico.url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': `application/soap+xml; charset=utf-8; action="${servico.acao}"` },
      body: msg.corpo,
      signal: ctrl.signal,
    });
    const texto = await r.text();
    return { ok: r.ok, status: r.status, texto, erro: r.ok ? undefined : `A SEFAZ respondeu HTTP ${r.status}.` };
  } catch (e) {
    const aborto = e && e.name === 'AbortError';
    return {
      ok: false,
      erro: aborto
        ? 'A SEFAZ demorou demais para responder. Tente de novo em instantes.'
        : 'Não consegui falar com a SEFAZ. Confira se escolheu o certificado quando o Chrome perguntou (token A3: use TLS 1.2).',
    };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  if (!origemPermitida(sender) || !msg || typeof msg !== 'object') return false;
  if (msg.tipo === 'ping') {
    reply({ ok: true, versao: chrome.runtime.getManifest().version });
    return false;
  }
  if (msg.tipo === 'soap') {
    sefazChamar(msg).then(reply, (e) => reply({ ok: false, erro: String((e && e.message) || e) }));
    return true;
  }
  return false;
});
