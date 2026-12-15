/*
 * Ponte com a extensão "NFS-e em Lote" (futura versão com NF-e).
 *
 * Só a extensão consegue falar com a SEFAZ: o navegador escolhe o
 * certificado instalado no computador (A1 ou token A3) para o TLS mútuo, e
 * os webservices não liberam CORS para páginas. A página manda o XML já
 * montado (e assinado, no caso de eventos); a extensão só repassa para uma
 * lista fixa de endereços da SEFAZ e devolve o texto da resposta.
 *
 * Protocolo (window.postMessage, mesma janela):
 *   página  -> { canal: CANAL, tipo: "ping", id }
 *   extensão-> { canal: CANAL, tipo: "pong", id, versao }
 *   página  -> { canal: CANAL, tipo: "soap", id, servico: "dist"|"evento", ambiente: 1|2, corpo }
 *   extensão-> { canal: CANAL, tipo: "resposta", id, ok, status, texto, erro }
 */

export const CANAL = "procurandonfe-manifesto-v1";
const respostaDe = "extensao";
const pendentes = new Map();
let contador = 0;

window.addEventListener("message", (evento) => {
  if (evento.source !== window || evento.origin !== window.location.origin) return;
  const dados = evento.data;
  if (!dados || dados.canal !== CANAL || dados.de !== respostaDe) return;
  const pendente = pendentes.get(dados.id);
  if (!pendente) return;
  pendentes.delete(dados.id);
  clearTimeout(pendente.timer);
  pendente.resolve(dados);
});

function enviar(mensagem, tempoMs) {
  const id = `m${Date.now()}-${++contador}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendentes.delete(id);
      reject(new Error("tempo_esgotado"));
    }, tempoMs);
    pendentes.set(id, { resolve, timer });
    window.postMessage({ ...mensagem, canal: CANAL, de: "pagina", id }, window.location.origin);
  });
}

/** Devolve a versão da extensão ou null se ela não estiver instalada/compatível. */
export async function detectarExtensao() {
  try {
    const resposta = await enviar({ tipo: "ping" }, 1200);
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
