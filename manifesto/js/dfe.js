/*
 * Distribuição DF-e (NT 2014.002) e eventos de manifestação do destinatário.
 * Só monta e lê XML: quem conversa com a SEFAZ (com o certificado instalado
 * no computador, via TLS mútuo) é a extensão. Nada daqui envia dados.
 */

export const NS_NFE = "http://www.portalfiscal.inf.br/nfe";

export const SERVICOS = {
  dist: {
    acao: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse",
    url: {
      1: "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
      2: "https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
    },
  },
  evento: {
    acao: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento",
    url: {
      1: "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
      2: "https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
    },
  },
};

export const EVENTOS = {
  210210: { nome: "Ciência da operação", desc: "Ciencia da Operacao" },
  210200: { nome: "Confirmação da operação", desc: "Confirmacao da Operacao" },
  210220: { nome: "Desconhecimento da operação", desc: "Desconhecimento da Operacao" },
  210240: { nome: "Operação não realizada", desc: "Operacao nao Realizada", justificativa: true },
};

export const UFS = {
  RO: 11, AC: 12, AM: 13, RR: 14, PA: 15, AP: 16, TO: 17, MA: 21, PI: 22, CE: 23, RN: 24,
  PB: 25, PE: 26, AL: 27, SE: 28, BA: 29, MG: 31, ES: 32, RJ: 33, SP: 35, PR: 41, SC: 42,
  RS: 43, MS: 50, MT: 51, GO: 52, DF: 53,
};

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r/g, "&#xD;");
}

function soap12(corpo) {
  return '<?xml version="1.0" encoding="utf-8"?>'
    + '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">'
    + `<soap12:Body>${corpo}</soap12:Body></soap12:Envelope>`;
}

/** Pedido de distribuição: por último NSU (padrão) ou por chave de acesso. */
export function montarDistDFeInt({ tpAmb = 1, cUFAutor, cnpj, ultNSU = "0", chNFe = "" }) {
  const filtro = chNFe
    ? `<consChNFe><chNFe>${chNFe}</chNFe></consChNFe>`
    : `<distNSU><ultNSU>${String(ultNSU).padStart(15, "0")}</ultNSU></distNSU>`;
  const dist = `<distDFeInt xmlns="${NS_NFE}" versao="1.01"><tpAmb>${tpAmb}</tpAmb>`
    + `<cUFAutor>${cUFAutor}</cUFAutor><CNPJ>${cnpj}</CNPJ>${filtro}</distDFeInt>`;
  return soap12(
    '<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">'
    + `<nfeDadosMsg>${dist}</nfeDadosMsg></nfeDistDFeInteresse>`,
  );
}

export function montarEnvelopeEvento(envEventoXml) {
  return soap12(
    `<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">${envEventoXml}</nfeDadosMsg>`,
  );
}

/* ---------- leitura ---------- */

function parseXml(texto) {
  const doc = new DOMParser().parseFromString(texto, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML inválido.");
  return doc;
}

function primeiro(no, nome) {
  return no?.getElementsByTagNameNS("*", nome)[0] || null;
}

function txt(no, nome) {
  return primeiro(no, nome)?.textContent?.trim() || "";
}

function filhoDireto(no, nome) {
  if (!no) return null;
  for (const filho of no.children) if (filho.localName === nome) return filho;
  return null;
}

function txtDireto(no, nome) {
  return filhoDireto(no, nome)?.textContent?.trim() || "";
}

async function gunzipBase64(base64) {
  const bytes = Uint8Array.from(atob(base64.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/** Lê a resposta SOAP do NFeDistribuicaoDFe e descompacta cada docZip. */
export async function lerRespostaDist(texto) {
  const doc = parseXml(texto);
  const ret = primeiro(doc, "retDistDFeInt");
  if (!ret) throw new Error("Resposta da SEFAZ sem retDistDFeInt.");
  const docs = [];
  for (const zip of ret.getElementsByTagNameNS("*", "docZip")) {
    docs.push({
      nsu: zip.getAttribute("NSU") || "",
      schema: zip.getAttribute("schema") || "",
      xml: await gunzipBase64(zip.textContent || ""),
    });
  }
  return {
    cStat: txtDireto(ret, "cStat"),
    xMotivo: txtDireto(ret, "xMotivo"),
    dhResp: txtDireto(ret, "dhResp"),
    ultNSU: txtDireto(ret, "ultNSU"),
    maxNSU: txtDireto(ret, "maxNSU"),
    docs,
  };
}

const SITUACAO = { 1: "autorizada", 2: "denegada", 3: "cancelada" };

/**
 * Converte um documento (resumo, nota completa ou evento) em um "fato" para a
 * lista. Notas viram { tipo: "nota" }, eventos viram { tipo: "evento" }.
 */
export function interpretarDocumento(xml, origem = "sefaz") {
  const doc = parseXml(xml);
  const raiz = doc.documentElement;
  const nome = raiz.localName;

  if (nome === "resNFe") {
    return {
      tipo: "nota",
      nota: {
        chave: txt(raiz, "chNFe"),
        emitenteDoc: txt(raiz, "CNPJ") || txt(raiz, "CPF"),
        emitenteNome: txt(raiz, "xNome"),
        emissao: txt(raiz, "dhEmi"),
        valor: Number(txt(raiz, "vNF") || 0),
        tpNF: txt(raiz, "tpNF"),
        protocolo: txt(raiz, "nProt"),
        situacao: SITUACAO[txt(raiz, "cSitNFe")] || "autorizada",
        completa: false,
        origem,
      },
    };
  }

  if (nome === "nfeProc" || nome === "NFe") {
    const inf = primeiro(raiz, "infNFe");
    if (!inf) throw new Error("XML sem infNFe.");
    const ide = filhoDireto(inf, "ide");
    const emit = filhoDireto(inf, "emit");
    const dest = filhoDireto(inf, "dest");
    const total = primeiro(filhoDireto(inf, "total"), "ICMSTot");
    return {
      tipo: "nota",
      nota: {
        chave: (inf.getAttribute("Id") || "").replace(/^NFe/, "") || txt(raiz, "chNFe"),
        emitenteDoc: txtDireto(emit, "CNPJ") || txtDireto(emit, "CPF"),
        emitenteNome: txtDireto(emit, "xNome"),
        destinatarioDoc: txtDireto(dest, "CNPJ") || txtDireto(dest, "CPF"),
        emissao: txtDireto(ide, "dhEmi") || txtDireto(ide, "dEmi"),
        numero: txtDireto(ide, "nNF"),
        serie: txtDireto(ide, "serie"),
        valor: Number(txtDireto(total, "vNF") || 0),
        tpNF: txtDireto(ide, "tpNF"),
        protocolo: txt(primeiro(raiz, "infProt"), "nProt"),
        situacao: "autorizada",
        completa: nome === "nfeProc",
        xml,
        origem,
      },
    };
  }

  if (nome === "resEvento" || nome === "procEventoNFe" || nome === "evento") {
    const tpEvento = txt(raiz, "tpEvento");
    return {
      tipo: "evento",
      evento: {
        chave: txt(raiz, "chNFe"),
        tpEvento,
        autorDoc: txt(raiz, "CNPJ") || txt(raiz, "CPF"),
        data: txt(raiz, "dhEvento"),
        descricao: txt(raiz, "xEvento") || txt(raiz, "descEvento"),
      },
    };
  }

  return { tipo: "ignorado", raiz: nome };
}

/** Número e série saem da própria chave (posições 23-25 e 26-34). */
export function dadosDaChave(chave) {
  const c = String(chave || "").replace(/\D/g, "");
  if (c.length !== 44) return {};
  return {
    uf: c.slice(0, 2),
    serie: String(Number(c.slice(22, 25))),
    numero: String(Number(c.slice(25, 34))),
    modelo: c.slice(20, 22),
  };
}

/** Aplica um evento a uma nota já guardada. */
export function aplicarEvento(nota, evento, cnpjInteressado) {
  const tp = Number(evento.tpEvento);
  if (tp === 110111) nota.situacao = "cancelada";
  if (EVENTOS[tp] && (!evento.autorDoc || evento.autorDoc === cnpjInteressado)) {
    nota.manifestacao = tp;
    nota.manifestacaoData = evento.data;
  }
  return nota;
}

/** Lê a resposta do RecepcaoEvento: devolve cStat por chave. */
export function lerRespostaEvento(texto) {
  const doc = parseXml(texto);
  const lote = primeiro(doc, "retEnvEvento");
  const resultados = [];
  for (const inf of doc.getElementsByTagNameNS("*", "infEvento")) {
    resultados.push({
      chave: txtDireto(inf, "chNFe"),
      cStat: txtDireto(inf, "cStat"),
      xMotivo: txtDireto(inf, "xMotivo"),
      protocolo: txtDireto(inf, "nProt"),
    });
  }
  return { cStat: txtDireto(lote, "cStat"), xMotivo: txtDireto(lote, "xMotivo"), resultados };
}
