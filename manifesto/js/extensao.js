/*
 * Ponte com a extensão "NFS-e em Lote" (versão 1.5.0 ou mais nova).
 *
 * Só a extensão consegue falar com a SEFAZ: o Chrome usa o certificado
 * instalado no computador (A1 ou token A3) no TLS mútuo, e os webservices
 * não liberam CORS para páginas. A página manda o XML já montado (e assinado,
 * no caso de eventos); a extensão só repassa para os dois endereços oficiais
 * de produção e devolve o texto da resposta.
 *
 * Canal: chrome.runtime.sendMessage(ID_EXTENSAO, ...) (externally_connectable,
 * sem aviso de permissão para o usuário).
 *   { tipo: "ping" }                                   -> { ok, versao }
 *   { tipo: "soap", servico: "dist"|"evento", ambiente: 1, corpo }
 *                                                      -> { ok, status, texto, erro, precisaPermissao }
 */

/** ID da extensão publicada na Chrome Web Store. */
export const ID_EXTENSAO = "onpcndmlppmmmidojoignmiccgcjeddo";

function enviar(mensagem, tempoMs) {
  return new Promise((resolve, reject) => {
    const rt = window.chrome?.runtime;
    if (!rt?.sendMessage) return reject(new Error("sem_extensao"));
    const timer = setTimeout(() => reject(new Error("tempo_esgotado")), tempoMs);
    try {
      rt.sendMessage(ID_EXTENSAO, mensagem, (resposta) => {
        clearTimeout(timer);
        if (window.chrome.runtime.lastError || !resposta) return reject(new Error("sem_extensao"));
        resolve(resposta);
      });
    } catch {
      clearTimeout(timer);
      reject(new Error("sem_extensao"));
    }
  });
}

/** Devolve a versão da extensão ou null se ela não estiver instalada/compatível. */
export async function detectarExtensao() {
  try {
    const resposta = await enviar({ tipo: "ping" }, 1500);
    return resposta.versao || "?";
  } catch {
    return null;
  }
}

/*
 * Por que a página "toca" a SEFAZ antes de chamar a extensão:
 * o pedido da extensão sai do service worker, que não tem aba. Sem aba o Chrome
 * não tem onde mostrar a janela "Selecione um certificado" e a conexão falha
 * (ERR_SSL_CLIENT_AUTH_CERT_NEEDED, visto como "Failed to fetch"). Um pedido
 * no-cors feito AQUI, com credentials "include", faz o Chrome mostrar a janela
 * nesta aba; a escolha fica guardada por servidor até fechar o navegador e o
 * service worker passa a usá-la. A resposta é opaca e é ignorada.
 */
const HOSTS = {
  dist: "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx?wsdl",
  evento: "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx?wsdl",
};
const certificadoPedido = {};

/** Resolve true se o Chrome conseguiu abrir conexão com certificado com a SEFAZ a partir desta aba. */
export function pedirCertificado(servico, forcar = false) {
  if (!certificadoPedido[servico] || forcar) {
    certificadoPedido[servico] = fetch(HOSTS[servico], { mode: "no-cors", credentials: "include", cache: "no-store" })
      .then(() => ({ ok: true }), (e) => ({ ok: false, detalhe: String((e && e.message) || e) }));
  }
  return certificadoPedido[servico];
}

function mensagemDeFalha(resposta, toque) {
  const base = resposta.erro || `A SEFAZ respondeu HTTP ${resposta.status || "?"}.`;
  if (resposta.precisaPermissao || resposta.status) return base;
  const host = new URL(HOSTS[resposta.servico] || HOSTS.dist).host;
  if (!toque.ok) {
    return `O Chrome não conseguiu abrir conexão segura com ${host} (${toque.detalhe}). `
      + "Causas comuns: a janela de certificado foi fechada sem escolher; o certificado A1 não está instalado no Windows "
      + "(escolher o .pfx nesta página não basta: dê dois cliques no arquivo e instale); token A3 desconectado ou sem driver; "
      + "ou bloqueio de antivírus/proxy. Feche e abra o Chrome e tente de novo.";
  }
  return `A página falou com ${host}, mas a extensão não (${base.replace(/\.$/, "")}). `
    + "Feche todas as janelas do Chrome, abra de novo, clique em Buscar e escolha o certificado quando o Chrome perguntar.";
}

export async function chamarSefaz(servico, ambiente, corpo) {
  const toque = await pedirCertificado(servico);
  let resposta = await enviar({ tipo: "soap", servico, ambiente, corpo }, 90_000);
  // Falha de rede sem status: tenta uma vez, pedindo o certificado de novo nesta aba.
  if (!resposta.ok && !resposta.status && !resposta.precisaPermissao && toque.ok) {
    await pedirCertificado(servico, true);
    resposta = await enviar({ tipo: "soap", servico, ambiente, corpo }, 90_000);
  }
  if (!resposta.ok) {
    const segundo = await pedirCertificado(servico);
    const erro = new Error(mensagemDeFalha({ ...resposta, servico }, segundo));
    erro.diagnostico = { servico, status: resposta.status, extensao: resposta.erro, pagina: segundo };
    console.warn("[manifesto] falha ao falar com a SEFAZ", erro.diagnostico, resposta.texto?.slice(0, 500));
    throw erro;
  }
  return resposta.texto;
}
