/*
 * Certificado A1 (.pfx/.p12) aberto só neste navegador, com node-forge.
 * A chave privada fica apenas na memória da aba: não é gravada nem enviada.
 * Serve para (1) saber o CNPJ/CPF do titular e (2) assinar os eventos de
 * manifestação (XML-DSig, RSA-SHA1, C14N), exigidos pela SEFAZ.
 */

import { EVENTOS, NS_NFE, escapeXml } from "./dfe.js";

const FORGE_URL = "/vendor/forge-1.4.5.min.js";
let carregandoForge = null;

export function carregarForge() {
  if (window.forge) return Promise.resolve(window.forge);
  carregandoForge ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = FORGE_URL;
    script.onload = () => (window.forge ? resolve(window.forge) : reject(new Error("node-forge não carregou.")));
    script.onerror = () => reject(new Error("Não foi possível carregar o leitor de certificado."));
    document.head.append(script);
  });
  return carregandoForge;
}

/* OIDs ICP-Brasil no subjectAltName (otherName). */
const OID_CNPJ = "2.16.76.1.3.3";
const OID_CPF_PF = "2.16.76.1.3.1";

function documentosDoSan(forge, cert) {
  const resultado = {};
  const ext = cert.getExtension("subjectAltName");
  if (!ext?.value) return resultado;
  try {
    const asn1 = forge.asn1.fromDer(ext.value);
    for (const nome of asn1.value || []) {
      // otherName: [0] { OID, [0] { valor } }
      if (nome.tagClass !== forge.asn1.Class.CONTEXT_SPECIFIC || nome.type !== 0) continue;
      const oid = forge.asn1.derToOid(nome.value[0].value);
      let valor = nome.value[1];
      while (valor && Array.isArray(valor.value)) valor = valor.value[0];
      const texto = String(valor?.value || "");
      if (oid === OID_CNPJ) resultado.cnpj = texto.replace(/\D/g, "").slice(0, 14);
      if (oid === OID_CPF_PF) resultado.cpf = texto.replace(/\D/g, "").slice(8, 19);
    }
  } catch {
    /* SAN fora do padrão: cai no nome do titular. */
  }
  return resultado;
}

function arrayBufferParaBinario(buffer) {
  const bytes = new Uint8Array(buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

/** Abre o .pfx. Lança Error com mensagem amigável se a senha estiver errada. */
export async function abrirPfx(buffer, senha) {
  const forge = await carregarForge();
  let p12;
  try {
    const asn1 = forge.asn1.fromDer(arrayBufferParaBinario(buffer));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, senha);
  } catch (erro) {
    const msg = String(erro?.message || "");
    if (/mac|password|invalid/i.test(msg)) throw new Error("Senha incorreta ou arquivo de certificado inválido.");
    throw new Error("Não foi possível ler este arquivo. Use o certificado A1 (.pfx ou .p12).");
  }

  const chaves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || []),
  ];
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  const chave = chaves.find((b) => b.key)?.key;
  if (!chave) throw new Error("O arquivo não tem chave privada. Exporte o certificado com a chave (A1).");

  // O certificado do titular é o que combina com a chave privada.
  const titular = certs.map((b) => b.cert).find((c) => c?.publicKey?.n?.equals?.(chave.n)) || certs[0]?.cert;
  if (!titular) throw new Error("Certificado do titular não encontrado no arquivo.");

  const cn = titular.subject.getField("CN")?.value || "";
  const [nomeCn, docCn = ""] = cn.split(":");
  const docs = documentosDoSan(forge, titular);
  const cnpj = docs.cnpj || (docCn.replace(/\D/g, "").length === 14 ? docCn.replace(/\D/g, "") : "");
  const cpf = docs.cpf || (docCn.replace(/\D/g, "").length === 11 ? docCn.replace(/\D/g, "") : "");

  return {
    nome: nomeCn.trim() || cn,
    cnpj,
    cpf,
    emissor: titular.issuer.getField("CN")?.value || titular.issuer.getField("O")?.value || "",
    validoDe: titular.validity.notBefore,
    validoAte: titular.validity.notAfter,
    certificadoB64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(titular)).getBytes()),
    chavePrivada: chave,
  };
}

function sha1Base64(forge, texto) {
  const md = forge.md.sha1.create();
  md.update(texto, "utf8");
  return forge.util.encode64(md.digest().getBytes());
}

/**
 * Data e hora no formato AAAA-MM-DDThh:mm:ssTZD, com o fuso local.
 */
export function dataHoraFiscal(data = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  const off = -data.getTimezoneOffset();
  const sinal = off >= 0 ? "+" : "-";
  const abs = Math.abs(off);
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}T${p(data.getHours())}:${p(data.getMinutes())}:${p(data.getSeconds())}${sinal}${p(Math.floor(abs / 60))}:${p(abs % 60)}`;
}

/**
 * Monta e assina um evento de manifestação. O XML é escrito já em forma
 * canônica (sem espaços, atributos em ordem), então o digest do infEvento
 * é calculado sobre a mesma string que vai no documento, acrescida do
 * xmlns herdado do elemento <evento>, como manda a C14N.
 */
export async function assinarEvento(cert, { chave, tpEvento, tpAmb = 1, justificativa = "", nSeq = 1, data = new Date() }) {
  const forge = await carregarForge();
  const info = EVENTOS[tpEvento];
  if (!info) throw new Error("Evento de manifestação desconhecido.");
  if (!cert.cnpj && !cert.cpf) throw new Error("O certificado não informa CNPJ nem CPF.");
  if (info.justificativa && justificativa.trim().length < 15) {
    throw new Error("A justificativa precisa ter pelo menos 15 caracteres.");
  }

  const id = `ID${tpEvento}${chave}${String(nSeq).padStart(2, "0")}`;
  const autor = cert.cnpj ? `<CNPJ>${cert.cnpj}</CNPJ>` : `<CPF>${cert.cpf}</CPF>`;
  const det = `<detEvento versao="1.00"><descEvento>${info.desc}</descEvento>`
    + (info.justificativa ? `<xJust>${escapeXml(justificativa.trim().slice(0, 255))}</xJust>` : "")
    + "</detEvento>";
  const corpoInf = `<cOrgao>91</cOrgao><tpAmb>${tpAmb}</tpAmb>${autor}<chNFe>${chave}</chNFe>`
    + `<dhEvento>${dataHoraFiscal(data)}</dhEvento><tpEvento>${tpEvento}</tpEvento>`
    + `<nSeqEvento>${nSeq}</nSeqEvento><verEvento>1.00</verEvento>${det}`;

  const infCanonico = `<infEvento xmlns="${NS_NFE}" Id="${id}">${corpoInf}</infEvento>`;
  const digest = sha1Base64(forge, infCanonico);

  const signedInfoCorpo = '<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>'
    + '<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>'
    + `<Reference URI="#${id}"><Transforms>`
    + '<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>'
    + '<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform>'
    + '</Transforms><DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod>'
    + `<DigestValue>${digest}</DigestValue></Reference>`;
  const signedInfo = `<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">${signedInfoCorpo}</SignedInfo>`;

  const md = forge.md.sha1.create();
  md.update(signedInfo, "utf8");
  const assinatura = forge.util.encode64(cert.chavePrivada.sign(md));

  const signature = `<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo>${signedInfoCorpo}</SignedInfo>`
    + `<SignatureValue>${assinatura}</SignatureValue>`
    + `<KeyInfo><X509Data><X509Certificate>${cert.certificadoB64}</X509Certificate></X509Data></KeyInfo></Signature>`;

  return `<evento xmlns="${NS_NFE}" versao="1.00"><infEvento Id="${id}">${corpoInf}</infEvento>${signature}</evento>`;
}

/** Lote de até 20 eventos já assinados. */
export function montarEnvEvento(eventosAssinados, idLote = Date.now()) {
  if (!eventosAssinados.length || eventosAssinados.length > 20) throw new Error("Envie de 1 a 20 eventos por lote.");
  return `<envEvento xmlns="${NS_NFE}" versao="1.00"><idLote>${String(idLote).slice(-15)}</idLote>${eventosAssinados.join("")}</envEvento>`;
}
