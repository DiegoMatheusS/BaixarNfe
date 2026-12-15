/*
 * Modo demonstração: fabrica uma resposta no mesmo formato da SEFAZ
 * (retDistDFeInt com docZip em gzip+base64) para exercitar a leitura real.
 * Empresas e valores são fictícios.
 */

import { NS_NFE } from "./dfe.js";

export const CNPJ_DEMO = "11222333000181";

const FORNECEDORES = [
  ["Distribuidora Aurora de Alimentos Ltda", "04252011000110"],
  ["Papelaria Central Comércio de Papéis Ltda", "19131243000197"],
  ["Transportes Rápido Sul S.A.", "60746948000112"],
  ["Metalúrgica Boa Vista Ltda", "33000167000101"],
  ["Tech Peças e Componentes Eireli", "07526557000100"],
  ["Atacadão Limpeza Total Ltda", "45543915000181"],
  ["Gráfica Impressão Fácil Ltda", "27865757000102"],
];

function dvChave(base43) {
  let soma = 0;
  let peso = 2;
  for (let i = base43.length - 1; i >= 0; i -= 1) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

function chave(uf, data, cnpj, serie, numero, codigo) {
  const aamm = `${String(data.getFullYear()).slice(2)}${String(data.getMonth() + 1).padStart(2, "0")}`;
  const base = `${uf}${aamm}${cnpj}55${String(serie).padStart(3, "0")}${String(numero).padStart(9, "0")}1${String(codigo).padStart(8, "0")}`;
  return base + dvChave(base);
}

function iso(data) {
  const p = (n) => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}T${p(data.getHours())}:${p(data.getMinutes())}:00-03:00`;
}

async function gzipBase64(texto) {
  const stream = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function resNFe(n) {
  return `<resNFe xmlns="${NS_NFE}" versao="1.01"><chNFe>${n.chave}</chNFe><CNPJ>${n.cnpj}</CNPJ>`
    + `<xNome>${n.nome}</xNome><IE>123456789</IE><dhEmi>${n.dhEmi}</dhEmi><tpNF>1</tpNF>`
    + `<vNF>${n.valor.toFixed(2)}</vNF><digVal>ZGVtbw==</digVal><dhRecbto>${n.dhEmi}</dhRecbto>`
    + `<nProt>1352600000${String(n.numero).padStart(5, "0")}</nProt><cSitNFe>${n.cancelada ? 3 : 1}</cSitNFe></resNFe>`;
}

function nfeProc(n) {
  const v = n.valor.toFixed(2);
  const end = (rua) => `<xLgr>${rua}</xLgr><nro>100</nro><xBairro>Centro</xBairro><cMun>3550308</cMun>`
    + "<xMun>SAO PAULO</xMun><UF>SP</UF><CEP>01001000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais>";
  return `<nfeProc xmlns="${NS_NFE}" versao="4.00"><NFe><infNFe Id="NFe${n.chave}" versao="4.00">`
    + `<ide><cUF>35</cUF><cNF>${n.chave.slice(35, 43)}</cNF><natOp>Venda de mercadoria</natOp><mod>55</mod><serie>${n.serie}</serie><nNF>${n.numero}</nNF>`
    + `<dhEmi>${n.dhEmi}</dhEmi><tpNF>1</tpNF><idDest>1</idDest><cMunFG>3550308</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis>`
    + `<cDV>${n.chave.slice(-1)}</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>1</indPres><procEmi>0</procEmi><verProc>DEMO</verProc></ide>`
    + `<emit><CNPJ>${n.cnpj}</CNPJ><xNome>${n.nome}</xNome><enderEmit>${end("RUA DAS FLORES")}</enderEmit><IE>123456789110</IE><CRT>3</CRT></emit>`
    + `<dest><CNPJ>${n.dest}</CNPJ><xNome>EMPRESA DEMONSTRACAO LTDA</xNome><enderDest>${end("AVENIDA PAULISTA")}</enderDest><indIEDest>1</indIEDest><IE>987654321000</IE></dest>`
    + `<det nItem="1"><prod><cProd>DEMO-01</cProd><cEAN>SEM GTIN</cEAN><xProd>PRODUTO DE DEMONSTRACAO</xProd><NCM>84713012</NCM><CFOP>5102</CFOP>`
    + `<uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>${v}</vUnCom><vProd>${v}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib><qTrib>1.0000</qTrib><vUnTrib>${v}</vUnTrib><indTot>1</indTot></prod>`
    + `<imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>${v}</vBC><pICMS>18.00</pICMS><vICMS>${(n.valor * 0.18).toFixed(2)}</vICMS></ICMS00></ICMS></imposto></det>`
    + `<total><ICMSTot><vBC>${v}</vBC><vICMS>${(n.valor * 0.18).toFixed(2)}</vICMS><vProd>${v}</vProd><vFrete>0.00</vFrete><vDesc>0.00</vDesc><vNF>${v}</vNF></ICMSTot></total>`
    + "<transp><modFrete>9</modFrete></transp><pag><detPag><tPag>15</tPag><vPag>" + v + "</vPag></detPag></pag>"
    + "<infAdic><infCpl>DOCUMENTO DE DEMONSTRACAO - SEM VALOR FISCAL</infCpl></infAdic></infNFe></NFe>"
    + `<protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><chNFe>${n.chave}</chNFe><dhRecbto>${n.dhEmi}</dhRecbto><nProt>1352600000${String(n.numero).padStart(5, "0")}</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>`;
}

function resEvento(chaveNota, tpEvento, autor, dh, descricao) {
  return `<resEvento xmlns="${NS_NFE}" versao="1.01"><cOrgao>91</cOrgao><CNPJ>${autor}</CNPJ><chNFe>${chaveNota}</chNFe>`
    + `<dhEvento>${dh}</dhEvento><tpEvento>${tpEvento}</tpEvento><nSeqEvento>1</nSeqEvento>`
    + `<xEvento>${descricao}</xEvento><dhRecbto>${dh}</dhRecbto><nProt>891260000000001</nProt></resEvento>`;
}

/** Gera uma resposta SOAP completa, como a extensão devolveria. */
export async function respostaDemonstracao(cnpjTitular = CNPJ_DEMO) {
  const hoje = new Date();
  const notas = [];
  for (let i = 0; i < 18; i += 1) {
    const [nome, cnpj] = FORNECEDORES[i % FORNECEDORES.length];
    const data = new Date(hoje.getTime() - (i * 4 + (i % 3)) * 86_400_000);
    data.setHours(8 + (i % 9), (i * 7) % 60);
    const numero = 1200 + i * 37;
    notas.push({
      nome,
      cnpj,
      numero,
      serie: 1 + (i % 2),
      dhEmi: iso(data),
      valor: Math.round((380 + ((i * 7919) % 24000) + (i % 5) * 0.37) * 100) / 100,
      chave: chave("35", data, cnpj, 1 + (i % 2), numero, 10000000 + i * 1373),
      dest: cnpjTitular,
      completa: i % 3 === 0,
      cancelada: i === 7,
    });
  }

  const documentos = [];
  for (const n of notas) {
    documentos.push(n.completa
      ? { schema: "procNFe_v4.00.xsd", xml: nfeProc(n) }
      : { schema: "resNFe_v1.01.xsd", xml: resNFe(n) });
  }
  documentos.push({
    schema: "resEvento_v1.01.xsd",
    xml: resEvento(notas[0].chave, 210210, cnpjTitular, notas[0].dhEmi, "Ciencia da Operacao"),
  });
  documentos.push({
    schema: "resEvento_v1.01.xsd",
    xml: resEvento(notas[3].chave, 210200, cnpjTitular, notas[3].dhEmi, "Confirmacao da Operacao"),
  });

  return embrulharDist(documentos, 1000);
}

function embrulharDist(documentos, nsuInicial) {
  const hoje = new Date();
  let nsu = nsuInicial;
  return Promise.all(documentos.map((d) => gzipBase64(d.xml))).then((zipados) => {
    let zips = "";
    zipados.forEach((b64, i) => {
      nsu += 1;
      zips += `<docZip NSU="${String(nsu).padStart(15, "0")}" schema="${documentos[i].schema}">${b64}</docZip>`;
    });
    const ult = String(nsu).padStart(15, "0");
    return '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>'
      + '<nfeDistDFeInteresseResponse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDistDFeInteresseResult>'
      + `<retDistDFeInt xmlns="${NS_NFE}" versao="1.01"><tpAmb>1</tpAmb><verAplic>DEMO</verAplic><cStat>138</cStat>`
      + `<xMotivo>Documento(s) localizado(s)</xMotivo><dhResp>${iso(hoje)}</dhResp><ultNSU>${ult}</ultNSU><maxNSU>${ult}</maxNSU>`
      + `<loteDistDFeInt>${zips}</loteDistDFeInt></retDistDFeInt>`
      + "</nfeDistDFeInteresseResult></nfeDistDFeInteresseResponse></soap:Body></soap:Envelope>";
  });
}

/** Simula a consulta por chave depois da ciência: devolve a nota completa. */
export function respostaChaveDemonstracao(nota, cnpjTitular = CNPJ_DEMO) {
  const c = nota.chave;
  const n = {
    chave: c,
    cnpj: nota.emitenteDoc,
    nome: nota.emitenteNome,
    numero: Number(c.slice(25, 34)),
    serie: Number(c.slice(22, 25)),
    dhEmi: nota.emissao,
    valor: Number(nota.valor || 0),
    dest: cnpjTitular,
  };
  return embrulharDist([{ schema: "procNFe_v4.00.xsd", xml: nfeProc(n) }], 5000);
}

/** Resposta simulada do RecepcaoEvento: tudo vinculado (cStat 135). */
export function respostaEventoDemonstracao(chaves) {
  const infs = chaves.map((c, i) => `<retEvento versao="1.00"><infEvento><tpAmb>1</tpAmb><cOrgao>91</cOrgao><cStat>135</cStat>`
    + `<xMotivo>Evento registrado e vinculado a NF-e</xMotivo><chNFe>${c}</chNFe><nProt>89126000000${String(100 + i).padStart(4, "0")}</nProt></infEvento></retEvento>`).join("");
  return `<retEnvEvento xmlns="${NS_NFE}" versao="1.00"><idLote>1</idLote><tpAmb>1</tpAmb><cOrgao>91</cOrgao><cStat>128</cStat><xMotivo>Lote de evento processado</xMotivo>${infs}</retEnvEvento>`;
}
