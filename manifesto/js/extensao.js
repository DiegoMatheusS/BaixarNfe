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

export async function chamarSefaz(servico, ambiente, corpo) {
  const resposta = await enviar({ tipo: "soap", servico, ambiente, corpo }, 90_000);
  if (!resposta.ok) throw new Error(resposta.erro || `A SEFAZ respondeu HTTP ${resposta.status || "?"}.`);
  return resposta.texto;
}
