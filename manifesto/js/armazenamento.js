/*
 * Histórico das notas guardado só neste navegador (IndexedDB).
 * A SEFAZ mantém os documentos para distribuição por cerca de 3 meses;
 * aqui eles ficam até o usuário apagar.
 */

const BANCO = "procurandonfe-manifesto";
const VERSAO = 1;
let conexao = null;

function abrir() {
  conexao ||= new Promise((resolve, reject) => {
    const pedido = indexedDB.open(BANCO, VERSAO);
    pedido.onupgradeneeded = () => {
      const db = pedido.result;
      const notas = db.createObjectStore("notas", { keyPath: ["titular", "chave"] });
      notas.createIndex("titular", "titular");
      db.createObjectStore("estado", { keyPath: "titular" });
      // Entrega temporária de XMLs para o gerador de DANFE da página inicial.
      db.createObjectStore("entrega");
    };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
  return conexao;
}

function req(pedido) {
  return new Promise((resolve, reject) => {
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

async function loja(nome, modo = "readonly") {
  const db = await abrir();
  return db.transaction(nome, modo).objectStore(nome);
}

export async function listarNotas(titular) {
  return req((await loja("notas")).index("titular").getAll(titular));
}

export async function lerNota(titular, chave) {
  return req((await loja("notas")).get([titular, chave]));
}

/** Mescla sem perder o XML completo nem a manifestação já conhecida. */
export async function salvarNotas(titular, notas) {
  const db = await abrir();
  const tx = db.transaction("notas", "readwrite");
  const store = tx.objectStore("notas");
  for (const nova of notas) {
    const atual = await req(store.get([titular, nova.chave]));
    const final = { ...(atual || {}), ...limparVazios(nova), titular };
    if (atual?.xml && !nova.xml) final.xml = atual.xml;
    if (atual?.completa) final.completa = true;
    if (atual?.manifestacao && !nova.manifestacao) final.manifestacao = atual.manifestacao;
    if (atual?.situacao === "cancelada") final.situacao = "cancelada";
    final.atualizadoEm = Date.now();
    store.put(final);
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function limparVazios(objeto) {
  return Object.fromEntries(Object.entries(objeto).filter(([, v]) => v !== "" && v !== undefined && v !== null));
}

export async function lerEstado(titular) {
  return (await req((await loja("estado")).get(titular))) || { titular, ultNSU: "0", maxNSU: "0" };
}

export async function salvarEstado(estado) {
  return req((await loja("estado", "readwrite")).put(estado));
}

export async function apagarTudo(titular) {
  const db = await abrir();
  const tx = db.transaction(["notas", "estado"], "readwrite");
  const notas = tx.objectStore("notas");
  const chaves = await req(notas.index("titular").getAllKeys(titular));
  for (const k of chaves) notas.delete(k);
  // O estado (ultNSU, bloqueios) fica: recomeçar do NSU 0 é motivo de bloqueio na SEFAZ.
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Deixa os XMLs para a página inicial gerar os DANFEs (mesma origem, mesmo
 * navegador). A página inicial lê e apaga em seguida.
 */
export async function entregarParaDanfe(arquivos) {
  const store = await loja("entrega", "readwrite");
  await req(store.put({ criadoEm: Date.now(), arquivos }, "danfe"));
}
