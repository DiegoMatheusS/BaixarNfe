const MODAL_NAMES = {
  "01": "RODOVIÁRIO",
  "02": "AÉREO",
  "03": "AQUAVIÁRIO",
  "04": "FERROVIÁRIO",
  "05": "DUTOVIÁRIO",
  "06": "MULTIMODAL",
};

const CTE_TYPES = {
  "0": "NORMAL",
  "1": "COMPLEMENTO DE VALORES",
  "2": "ANULAÇÃO DE VALORES",
  "3": "SUBSTITUIÇÃO",
};

const SERVICE_TYPES = {
  "0": "NORMAL",
  "1": "SUBCONTRATAÇÃO",
  "2": "REDESPACHO",
  "3": "REDESPACHO INTERMEDIÁRIO",
  "4": "SERVIÇO VINCULADO A MULTIMODAL",
};

const FREIGHT_TYPES = {
  "0": "0 - REMETENTE (CIF)",
  "1": "1 - DESTINATÁRIO (FOB)",
  "2": "2 - TERCEIROS",
  "3": "3 - TRANSPORTE PRÓPRIO/REMETENTE",
  "4": "4 - TRANSPORTE PRÓPRIO/DESTINATÁRIO",
  "9": "9 - SEM FRETE",
};

const CARGO_UNITS = {
  "00": "M³",
  "01": "KG",
  "02": "TON",
  "03": "UN",
  "04": "L",
  "05": "MMBTU",
};

function elements(node, name) {
  if (!node) return [];
  return Array.from(node.getElementsByTagNameNS("*", name)).length
    ? Array.from(node.getElementsByTagNameNS("*", name))
    : Array.from(node.getElementsByTagName(name));
}

function element(node, name) {
  return elements(node, name)[0] || null;
}

function text(node, name) {
  return element(node, name)?.textContent?.trim() || "";
}

function directElement(node, name) {
  if (!node) return null;
  return Array.from(node.children || []).find((child) => child.localName === name || child.nodeName === name) || null;
}

function directText(node, name) {
  return directElement(node, name)?.textContent?.trim() || "";
}

function cleanKey(value) {
  return String(value || "").replace(/\D/g, "");
}

function keyGroups(value) {
  return String(value || "").match(/.{1,4}/g)?.join(" ") || value || "—";
}

function formatDocument(value) {
  const digits = cleanKey(value);
  if (digits.length === 14) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (digits.length === 11) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return value || "—";
}

function formatZip(value) {
  const digits = cleanKey(value);
  return digits.length === 8 ? digits.replace(/^(\d{5})(\d{3})$/, "$1-$2") : value || "—";
}

function formatNumber(value, decimals = 2) {
  const number = Number(String(value || "0").replace(",", "."));
  return Number.isFinite(number)
    ? new Intl.NumberFormat("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(number)
    : "0,00";
}

/* Datas XML são datas de calendário locais, não instantes UTC.
   Evita antecipar dVenc um dia em navegadores de fuso negativo. */
function fiscalDateParts(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatDate(value) {
  if (!value) return "—";
  const xmlDate = fiscalDateParts(value);
  if (xmlDate) return xmlDate;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR").format(date);
}

function formatTime(value) {
  if (!value) return "—";
  const match = String(value).match(/(?:T|^)(\d{2}):(\d{2})/);
  if (match) return `${match[1]}:${match[2]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);
}

function formatDateTime(value) {
  if (!value) return "—";
  const xmlDate = fiscalDateParts(value);
  if (xmlDate) {
    const match = String(value).match(/T(\d{2}):(\d{2})/);
    return match ? `${xmlDate}, ${match[1]}:${match[2]}` : xmlDate;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function address(node, tag) {
  const value = element(node, tag);
  return {
    street: text(value, "xLgr"),
    number: text(value, "nro"),
    complement: text(value, "xCpl"),
    district: text(value, "xBairro"),
    city: text(value, "xMun"),
    state: text(value, "UF"),
    zip: text(value, "CEP"),
    country: text(value, "xPais"),
    phone: text(value, "fone"),
  };
}

function party(node, addressTag) {
  if (!node) return null;
  return {
    name: directText(node, "xNome") || text(node, "xNome") || "NÃO INFORMADO",
    fantasy: directText(node, "xFant") || text(node, "xFant"),
    document: directText(node, "CNPJ") || directText(node, "CPF") || text(node, "idEstrangeiro"),
    ie: directText(node, "IE") || "ISENTO",
    iesT: directText(node, "IEST"),
    im: directText(node, "IM"),
    sufRama: directText(node, "ISUF"),
    address: address(node, addressTag),
  };
}

function fullAddress(value) {
  if (!value) return "NÃO INFORMADO";
  const first = [value.street, value.number].filter(Boolean).join(", ");
  const city = [value.city, value.state].filter(Boolean).join(" - ");
  return [first, value.complement, value.district, city, value.zip ? `CEP ${formatZip(value.zip)}` : ""]
    .filter(Boolean)
    .join(" · ") || "NÃO INFORMADO";
}

/* Referências em ide/NFref/refNFe ou no grupo de cada item. */
function referencedNfeNotes(info, additionalInfo) {
  const keys = [
    ...elements(info, "refNFe").map((node) => node.textContent?.trim() || ""),
    ...elements(info, "DFeReferenciado").map((node) => text(node, "chaveAcesso")),
  ];
  return [...new Set(keys.map(cleanKey).filter((key) => /^\d{44}$/.test(key)))]
    .filter((key) => !String(additionalInfo || "").includes(key))
    .map((key) => {
      const series = String(Number(key.slice(22, 25)));
      const number = String(Number(key.slice(25, 34)));
      return `NF-e referenciada nº ${number} (série ${series}), chave: ${key}`;
    })
    .join(" | ");
}

/* NT 2026.010: dados do item para o DANFE do leiaute novo
   (CST/CFOP, NCM + cClassTrib na descrição, bases, alíquotas e valores). */
function reformRate(group, tag) {
  const reduction = element(group, "gRed");
  return reduction ? text(reduction, "pAliqEfet") : text(group, tag);
}

function reformItem(detail, product, tax, icms, icmsCode, isCsosn) {
  const reformNode = directElement(tax, "IBSCBS");
  const reformGroup = element(reformNode, "gIBSCBS");
  const selectiveNode = directElement(tax, "IS");
  const ipiNode = element(element(tax, "IPI"), "IPITrib");
  const stateGroup = element(reformGroup, "gIBSUF");
  const cityGroup = element(reformGroup, "gIBSMun");
  const federalGroup = element(reformGroup, "gCBS");
  const fiscalIds = [`[NCM ${text(product, "NCM")}]`];
  ["cClassTrib", "cBenef", "cCredPresumido"].forEach((tag) => {
    const code = text(detail, tag);
    if (code) fiscalIds.push(`[${tag} ${code}]`);
  });
  /* Leiaute novo: cada item mostra sempre ICMS e IBS/CBS (e IPI/IS quando o
     grupo existe), com 0,00 quando o campo falta ou é zero. Assim ICMS40/41,
     ICMSSN, IPINT ou item sem gIBSCBS não deixam as colunas em branco. */
  const ipiGroup = element(tax, "IPI");
  const bases = [
    ...(icms ? [["ICMS", text(icms, "vBC")]] : []),
    ["IBS / CBS", directText(reformGroup, "vBC")],
    ...(selectiveNode ? [["IS", text(selectiveNode, "vBCIS")]] : []),
    ...(ipiGroup ? [["IPI", text(ipiNode, "vBC")]] : []),
  ];
  const left = [
    ...(icms ? [["ICMS", text(icms, "pICMS"), text(icms, "vICMS")]] : []),
    ["IBS UF", reformRate(stateGroup, "pIBSUF"), text(stateGroup, "vIBSUF")],
    ["IBS MUN", reformRate(cityGroup, "pIBSMun"), text(cityGroup, "vIBSMun")],
  ];
  const right = [
    ["CBS", reformRate(federalGroup, "pCBS"), text(federalGroup, "vCBS")],
    ...(ipiGroup ? [["IPI", text(ipiNode, "pIPI"), text(ipiNode, "vIPI")]] : []),
    ...(selectiveNode ? [["IS", text(selectiveNode, "pIS"), text(selectiveNode, "vIS")]] : []),
  ];
  return {
    hasIbsCbs: Boolean(reformNode),
    hasIs: Boolean(selectiveNode),
    fiscalIds: fiscalIds.join(" "),
    cstLabel: isCsosn ? "CSOSN" : "CST",
    cst: icmsCode,
    reformCst: text(reformNode, "CST"),
    additional: text(detail, "infAdProd"),
    name: text(product, "xProd"),
    commercialUnit: text(product, "uCom"),
    bases,
    left,
    right,
  };
}

function parseNfe(documentNode) {
  const info = element(documentNode, "infNFe");
  const ide = element(info, "ide");
  const emitterNode = element(info, "emit");
  const recipientNode = element(info, "dest");
  const totalsNode = element(info, "ICMSTot");
  const protocol = element(documentNode, "infProt");
  const transportNode = element(info, "transp");
  const carrierNode = element(transportNode, "transporta");
  const vehicleNode = element(transportNode, "veicTransp");
  const volumeNode = element(transportNode, "vol");
  const invoiceNode = element(info, "fat");
  const additionalNode = element(info, "infAdic");
  const additionalText = text(additionalNode, "infCpl");
  const referencedNotes = referencedNfeNotes(info, additionalText);
  const ibsCbsTotals = element(info, "IBSCBSTot");
  const issqnTotals = element(info, "ISSQNtot");

  if (!info || !ide || !emitterNode) throw new Error("Este XML não possui os dados mínimos de uma NF-e.");
  const model = text(ide, "mod") || "55";
  if (model !== "55") throw new Error(`O modelo ${model} não é uma NF-e modelo 55.`);

  const items = elements(info, "det").map((detail) => {
    const product = element(detail, "prod");
    const tax = element(detail, "imposto");
    /* Não pegar CST de PIS/COFINS nem base de IBS/CBS. */
    const icms = element(tax, "ICMS")?.firstElementChild || null;
    const origin = text(icms, "orig");
    const cst = text(icms, "CST");
    const csosn = text(icms, "CSOSN");
    /* Exibição compacta pedida para a coluna CST: origem+CST quando
       houver CST; caso contrário, apenas o número CSOSN do grupo ICMS,
       sem antepor letras nem concatenar a origem. */
    const icmsCode = origin && /^\d{2}$/.test(cst)
      ? `${origin}${cst}`
      : /^\d{3}$/.test(csosn) ? csosn : "";
    return {
      number: detail.getAttribute("nItem") || "",
      code: text(product, "cProd"),
      description: [text(product, "xProd"), text(detail, "infAdProd")].filter(Boolean).join(" · "),
      ncm: text(product, "NCM"),
      cst: icmsCode,
      cfop: text(product, "CFOP"),
      unit: text(product, "uCom"),
      quantity: text(product, "qCom"),
      unitValue: text(product, "vUnCom"),
      total: text(product, "vProd"),
      taxBase: text(icms, "vBC"),
      icms: text(icms, "vICMS"),
      ipi: text(tax, "vIPI"),
      icmsRate: text(icms, "pICMS"),
      ipiRate: text(tax, "pIPI"),
      reform: reformItem(detail, product, tax, icms, icmsCode, csosn && !/^\d{2}$/.test(cst)),
    };
  });
  const reformLayout = Boolean(ibsCbsTotals) || items.some((item) => item.reform.hasIbsCbs || item.reform.hasIs);

  const duplicates = elements(info, "dup").map((dup) => ({
    number: text(dup, "nDup"),
    dueDate: text(dup, "dVenc"),
    value: text(dup, "vDup"),
  }));

  const accessKey = cleanKey(info.getAttribute("Id")?.replace(/^NFe/i, "") || text(protocol, "chNFe"));
  const issueDate = text(ide, "dhEmi") || text(ide, "dEmi");
  const exitDate = text(ide, "dhSaiEnt") || text(ide, "dSaiEnt");

  return {
    kind: "nfe",
    reformLayout,
    taxRegime: directText(emitterNode, "CRT"),
    accessKey,
    number: text(ide, "nNF") || "—",
    series: text(ide, "serie") || "—",
    model,
    printType: text(ide, "tpImp") || "1",
    issueDate,
    exitDate,
    exitTime: text(ide, "dhSaiEnt") || text(ide, "hSaiEnt"),
    operation: text(ide, "natOp") || "NÃO INFORMADA",
    invoiceType: text(ide, "tpNF") === "0" ? "0 - ENTRADA" : "1 - SAÍDA",
    destinationOperation: text(ide, "idDest"),
    purpose: text(ide, "finNFe"),
    environment: text(ide, "tpAmb") === "2" ? "HOMOLOGAÇÃO" : "PRODUÇÃO",
    issueType: text(ide, "tpEmis") || "1",
    contingencyDate: text(ide, "dhCont"),
    contingencyReason: text(ide, "xJust"),
    protocol: text(protocol, "nProt"),
    protocolDate: text(protocol, "dhRecbto"),
    emitter: party(emitterNode, "enderEmit"),
    recipient: party(recipientNode, "enderDest"),
    items,
    totals: {
      taxBase: text(totalsNode, "vBC"),
      icms: text(totalsNode, "vICMS"),
      icmsDeson: text(totalsNode, "vICMSDeson"),
      fcp: text(totalsNode, "vFCP"),
      stBase: text(totalsNode, "vBCST"),
      st: text(totalsNode, "vST"),
      fcpSt: text(totalsNode, "vFCPST"),
      products: text(totalsNode, "vProd"),
      freight: text(totalsNode, "vFrete"),
      insurance: text(totalsNode, "vSeg"),
      discount: text(totalsNode, "vDesc"),
      importTax: text(totalsNode, "vII"),
      ipi: text(totalsNode, "vIPI"),
      returnedIpi: text(totalsNode, "vIPIDevol"),
      pis: text(totalsNode, "vPIS"),
      cofins: text(totalsNode, "vCOFINS"),
      other: text(totalsNode, "vOutro"),
      estimatedTaxes: text(totalsNode, "vTotTrib"),
      invoice: text(totalsNode, "vNF"),
      /* NT 2026.010 v1.10: com vNFTot no XML, o total impresso é ele. */
      invoiceWithTaxes: text(element(info, "total"), "vNFTot"),
      fcpUfDest: text(totalsNode, "vFCPUFDest"),
      icmsUfDest: text(totalsNode, "vICMSUFDest"),
      icmsMono: text(totalsNode, "vICMSMono"),
      icmsMonoBase: text(totalsNode, "qBCMono"),
      icmsMonoRet: text(totalsNode, "vICMSMonoReten"),
      icmsMonoRetBase: text(totalsNode, "qBCMonoReten"),
      selectiveTax: text(element(info, "ISTot"), "vIS"),
      reformMono: element(ibsCbsTotals, "gMono") ? {
        ibs: text(element(ibsCbsTotals, "gMono"), "vIBSMono"),
        cbs: text(element(ibsCbsTotals, "gMono"), "vCBSMono"),
        ibsRet: text(element(ibsCbsTotals, "gMono"), "vIBSMonoReten"),
        cbsRet: text(element(ibsCbsTotals, "gMono"), "vCBSMonoReten"),
      } : null,
      reform: ibsCbsTotals ? {
        base: directText(ibsCbsTotals, "vBCIBSCBS"),
        ibsState: text(element(ibsCbsTotals, "gIBSUF"), "vIBSUF"),
        ibsCity: text(element(ibsCbsTotals, "gIBSMun"), "vIBSMun"),
        ibs: text(element(ibsCbsTotals, "gIBS"), "vIBS"),
        cbs: text(element(ibsCbsTotals, "gCBS"), "vCBS"),
      } : null,
    },
    serviceTaxes: {
      municipalRegistration: text(emitterNode, "IM"),
      services: text(issqnTotals, "vServ"),
      taxBase: text(issqnTotals, "vBC"),
      issqn: text(issqnTotals, "vISS"),
    },
    transport: {
      freightMode: FREIGHT_TYPES[text(transportNode, "modFrete")] || text(transportNode, "modFrete") || "NÃO INFORMADO",
      carrier: text(carrierNode, "xNome"),
      document: directText(carrierNode, "CNPJ") || directText(carrierNode, "CPF"),
      ie: text(carrierNode, "IE"),
      address: text(carrierNode, "xEnder"),
      city: text(carrierNode, "xMun"),
      state: text(carrierNode, "UF"),
      plate: text(vehicleNode, "placa"),
      plateState: text(vehicleNode, "UF"),
      rntc: text(vehicleNode, "RNTC"),
      quantity: text(volumeNode, "qVol"),
      species: text(volumeNode, "esp"),
      brand: text(volumeNode, "marca"),
      numbering: text(volumeNode, "nVol"),
      grossWeight: text(volumeNode, "pesoB"),
      netWeight: text(volumeNode, "pesoL"),
    },
    billing: {
      number: text(invoiceNode, "nFat"),
      original: text(invoiceNode, "vOrig"),
      discount: text(invoiceNode, "vDesc"),
      net: text(invoiceNode, "vLiq"),
      duplicates,
    },
    additionalInfo: [additionalText, referencedNotes].filter(Boolean).join(" | "),
    fiscalInfo: text(additionalNode, "infAdFisco"),
  };
}

function cteParty(info, tag, addressTag) {
  return party(element(info, tag), addressTag);
}

function modalDetails(info, modalCode) {
  const details = [];
  const push = (label, value) => { if (value) details.push({ label, value }); };

  if (modalCode === "01") {
    const road = element(info, "rodo");
    push("RNTRC", text(road, "RNTRC"));
  } else if (modalCode === "02") {
    const air = element(info, "aereo");
    push("NÚMERO OPERACIONAL", text(air, "nOCA"));
    push("CLASSE DA TARIFA", text(air, "CL"));
    push("CÓDIGO DA TARIFA", text(air, "cTar"));
    push("VALOR DA TARIFA", text(air, "vTar"));
    push("NÚMERO DA MINUTA", text(air, "nMinu"));
    push("RETIRA", text(air, "xDime"));
    push("PREVISÃO AÉREA", formatDate(text(air, "dPrevAereo")));
  } else if (modalCode === "03") {
    const water = element(info, "aquav");
    push("PORTO DE EMBARQUE", text(water, "prtEmb"));
    push("PORTO DE DESTINO", text(water, "prtDest"));
    push("NAVIO / REBOCADOR", text(water, "xNavio"));
    push("AFRMM", text(water, "vAFRMM") ? formatNumber(text(water, "vAFRMM")) : "");
    elements(water, "balsa").forEach((node, index) => push(`BALSA ${index + 1}`, text(node, "xBalsa")));
    elements(water, "detCont").forEach((node, index) => {
      push(`CONTÊINER ${index + 1}`, text(node, "nCont"));
      push(`LACRE ${index + 1}`, elements(node, "nLacre").map((lacre) => lacre.textContent?.trim()).filter(Boolean).join(", "));
    });
  } else if (modalCode === "04") {
    const rail = element(info, "ferrov");
    push("TIPO DE TRÁFEGO", text(rail, "tpTraf"));
    push("FLUXO FERROVIÁRIO", text(rail, "fluxo"));
    push("RESPONSÁVEL PELO FATURAMENTO", text(rail, "respFat"));
    push("EMISSOR DO CT-e", text(rail, "ferrEmi"));
    push("VALOR DO FRETE", text(rail, "vFrete") ? formatNumber(text(rail, "vFrete")) : "");
  } else if (modalCode === "05") {
    const pipe = element(info, "duto");
    push("VALOR DA TARIFA", text(pipe, "vTar"));
    push("DATA INICIAL", formatDate(text(pipe, "dIni")));
    push("DATA FINAL", formatDate(text(pipe, "dFim")));
  } else if (modalCode === "06") {
    const multimodal = element(info, "multimodal");
    push("COTM", text(multimodal, "COTM"));
    push("NEGOCIÁVEL", text(multimodal, "indNegociavel") === "1" ? "SIM" : text(multimodal, "indNegociavel") ? "NÃO" : "");
    const insurance = element(multimodal, "seg");
    push("SEGURADORA", text(insurance, "xSeg"));
    push("CNPJ DA SEGURADORA", formatDocument(text(insurance, "CNPJ")));
    push("APÓLICE", text(insurance, "nApol"));
    push("AVERBAÇÃO", elements(insurance, "nAver").map((node) => node.textContent?.trim()).filter(Boolean).join(", "));
  }

  return details;
}

function parseCte(documentNode) {
  const info = element(documentNode, "infCte");
  const ide = element(info, "ide");
  const emitterNode = element(info, "emit");
  const protocol = element(documentNode, "infProt");
  const values = element(info, "vPrest");
  const taxNode = element(info, "ICMS");
  const cargoNode = element(info, "infCarga");
  const normalNode = element(info, "infCTeNorm");
  const documentsNode = element(normalNode || info, "infDoc");
  const complementNode = element(info, "compl");
  const reformTaxNode = element(element(info, "imp"), "IBSCBS");

  if (!info || !ide || !emitterNode) throw new Error("Este XML não possui os dados mínimos de um CT-e.");
  const model = text(ide, "mod") || "57";
  if (model !== "57") throw new Error(`O modelo ${model} não é um CT-e de cargas modelo 57.`);

  const sender = cteParty(info, "rem", "enderReme");
  const recipient = cteParty(info, "dest", "enderDest");
  const dispatcher = cteParty(info, "exped", "enderExped");
  const receiver = cteParty(info, "receb", "enderReceb");
  const toma3 = element(ide, "toma3");
  const toma4 = element(ide, "toma4");
  const takerCode = text(toma3 || toma4, "toma");
  const knownTakers = { "0": sender, "1": dispatcher, "2": receiver, "3": recipient };
  const taker = toma4 && (text(toma4, "xNome") || text(toma4, "CNPJ") || text(toma4, "CPF"))
    ? party(toma4, "enderToma")
    : knownTakers[takerCode] || sender;

  const documentScope = documentsNode || normalNode || info;
  const documentTypeLabels = {
    "00": "DECLARAÇÃO",
    "10": "DUTOVIÁRIO",
    "59": "CF-e SAT",
    "65": "NFC-e",
    "99": "OUTRO",
  };
  const accessKeyParts = (rawKey) => {
    const key = cleanKey(rawKey);
    if (key.length !== 44) return { key, issuerDocument: "", series: "", number: "" };
    const trimNumeric = (value) => String(Number(value || "0"));
    return {
      key,
      issuerDocument: key.slice(6, 20),
      model: key.slice(20, 22),
      series: trimNumeric(key.slice(22, 25)),
      number: trimNumeric(key.slice(25, 34)),
    };
  };
  // Documentos originários do CT-e. Procura em todo o infCTeNorm/infCte,
  // porque XMLs reais podem trazer os grupos em posições/versões diferentes.
  // Além dos documentos transportados (chNFe), também tratamos refNFe
  // usado como NF-e de referência em layouts legados/substituição.
  // Documentos originários: varre o CT-e inteiro. Alguns emissores/versões
  // distribuem chNFe/refNFe em grupos diferentes, então não dependemos
  // apenas do primeiro infDoc.
  const sourceDocumentScope = normalNode || info;
  const infNfeNodes = elements(info, "infNFe");
  const nfeKeyNodes = elements(info, "chNFe");
  const refNfeKeyNodes = elements(info, "refNFe");
  const infNfeKeyNodes = infNfeNodes
    .map((node) => directElement(node, "chave") || directElement(node, "chNFe"))
    .filter(Boolean);
  const nfNodes = elements(info, "infNF");
  const otherNodes = elements(info, "infOutros");
  const cteNodes = elements(info, "infCTe");

  const sourceDocuments = [
    ...infNfeKeyNodes.map((keyNode) => {
      const keyInfo = accessKeyParts(keyNode.textContent || "");
      return {
        type: "NF-e",
        issuerDocument: keyInfo.issuerDocument,
        document: [keyInfo.series && `SÉRIE ${keyInfo.series}`, keyInfo.number && `Nº ${keyInfo.number}`].filter(Boolean).join(" / ") || keyInfo.key,
        value: "",
        accessKey: keyInfo.key,
        nfeNumber: keyInfo.number,
      };
    }),
    ...nfeKeyNodes.map((keyNode) => {
      const keyInfo = accessKeyParts(keyNode.textContent || "");
      return {
        type: "NF-e",
        issuerDocument: keyInfo.issuerDocument,
        document: [keyInfo.series && `SÉRIE ${keyInfo.series}`, keyInfo.number && `Nº ${keyInfo.number}`].filter(Boolean).join(" / ") || keyInfo.key,
        value: "",
        accessKey: keyInfo.key,
        nfeNumber: keyInfo.number,
      };
    }),
    ...refNfeKeyNodes.map((keyNode) => {
      const keyInfo = accessKeyParts(keyNode.textContent || "");
      return {
        type: "NF-e REF.",
        issuerDocument: keyInfo.issuerDocument,
        document: [keyInfo.series && `SÉRIE ${keyInfo.series}`, keyInfo.number && `Nº ${keyInfo.number}`].filter(Boolean).join(" / ") || keyInfo.key,
        value: "",
        accessKey: keyInfo.key,
        nfeNumber: keyInfo.number,
      };
    }),
    ...nfNodes.map((node) => ({
      type: text(node, "mod") ? `NF ${text(node, "mod")}` : "NF",
      issuerDocument: text(node, "CNPJ") || text(node, "CPF"),
      document: [text(node, "serie") && `SÉRIE ${text(node, "serie")}`, (text(node, "nDoc") || text(node, "nNF")) && `Nº ${text(node, "nDoc") || text(node, "nNF")}`].filter(Boolean).join(" / "),
      value: text(node, "vNF") || text(node, "vDocFisc"),
    })),
    ...otherNodes.map((node) => {
      const typeCode = text(node, "tpDoc");
      const description = text(node, "descOutros");
      return {
        type: documentTypeLabels[typeCode] || description || typeCode || "OUTRO",
        issuerDocument: text(node, "CNPJ") || text(node, "CPF"),
        document: text(node, "nDoc") || description,
        value: text(node, "vDocFisc"),
      };
    }),
    ...cteNodes.map((node) => {
      const keyInfo = accessKeyParts(text(node, "chCTe"));
      return {
        type: "CT-e",
        issuerDocument: keyInfo.issuerDocument,
        document: [keyInfo.series && `SÉRIE ${keyInfo.series}`, keyInfo.number && `Nº ${keyInfo.number}`].filter(Boolean).join(" / ") || keyInfo.key,
        value: "",
        accessKey: keyInfo.key,
      };
    }),
  ]
    .filter((item) => item.document || item.accessKey || item.value)
    .filter((item, index, list) => {
      const signature = item.accessKey
        ? `${item.type.startsWith("NF-e") ? "NF-e" : item.type}|${item.accessKey}`
        : [item.type, item.issuerDocument, item.document, item.value].join("|");
      return list.findIndex((other) => {
        const otherSignature = other.accessKey
          ? `${other.type.startsWith("NF-e") ? "NF-e" : other.type}|${other.accessKey}`
          : [other.type, other.issuerDocument, other.document, other.value].join("|");
        return otherSignature === signature;
      }) === index;
    });

  const quantities = elements(cargoNode, "infQ").map((node) => ({
    measure: text(node, "tpMed") || "QUANTIDADE",
    unit: CARGO_UNITS[text(node, "cUnid")] || text(node, "cUnid") || "—",
    quantity: text(node, "qCarga"),
  }));

  const components = elements(values, "Comp").map((node) => ({
    name: text(node, "xNome") || "COMPONENTE",
    value: text(node, "vComp"),
  }));

  const observations = elements(complementNode || info, "xObs")
    .map((node) => node.textContent?.trim()).filter(Boolean).join(" · ");
  /* Campo de uso exclusivo: alguns emissores guardam grupos separados
     por ; e precisam de quebra de linha para serem lidos no impresso. */
  const readableCteNotes = (nodes) => nodes.map((node) => {
    const label = text(node, "xCampo");
    const raw = text(node, "xTexto");
    const pieces = raw.includes(";")
      ? raw.split(";").map((part) => part.trim()).filter(Boolean)
      : [raw].filter(Boolean);
    const values = pieces.map((part) => part.replace(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?$/,
      "$3/$2/$1 às $4:$5",
    ));
    return [label && `${label}:`, ...values].filter(Boolean).join("\n");
  }).filter(Boolean).join("\n\n");
  const emitterUse = readableCteNotes(elements(info, "ObsCont"));
  const fiscalUse = readableCteNotes(elements(info, "ObsFisco"));
  const modalCode = text(ide, "modal");
  const accessKey = cleanKey(info.getAttribute("Id")?.replace(/^CTe/i, "") || text(protocol, "chCTe"));

  return {
    kind: "cte",
    accessKey,
    number: text(ide, "nCT") || "—",
    series: text(ide, "serie") || "—",
    model,
    issueDate: text(ide, "dhEmi"),
    environment: text(ide, "tpAmb") === "2" ? "HOMOLOGAÇÃO — SEM VALOR FISCAL" : "PRODUÇÃO",
    issueType: text(ide, "tpEmis") || "1",
    protocol: text(protocol, "nProt"),
    protocolDate: text(protocol, "dhRecbto"),
    qrCode: text(documentNode, "qrCodCTe"),
    emitter: party(emitterNode, "enderEmit"),
    sender,
    recipient,
    dispatcher,
    receiver,
    taker,
    takerCode,
    cfop: text(ide, "CFOP"),
    operation: text(ide, "natOp") || "PRESTAÇÃO DE SERVIÇO DE TRANSPORTE",
    origin: [text(ide, "xMunIni"), text(ide, "UFIni")].filter(Boolean).join(" - "),
    destination: [text(ide, "xMunFim"), text(ide, "UFFim")].filter(Boolean).join(" - "),
    route: elements(ide, "infPercurso").map((node) => text(node, "UFPer")).filter(Boolean),
    modalCode,
    modal: MODAL_NAMES[modalCode] || modalCode || "NÃO INFORMADO",
    cteType: CTE_TYPES[text(ide, "tpCTe")] || text(ide, "tpCTe") || "NÃO INFORMADO",
    serviceType: SERVICE_TYPES[text(ide, "tpServ")] || text(ide, "tpServ") || "NÃO INFORMADO",
    globalized: text(ide, "indGlobalizado") === "1",
    pickup: text(ide, "retira") === "1",
    pickupDetails: text(ide, "xDetRetira"),
    totalService: text(values, "vTPrest"),
    amountReceivable: text(values, "vRec"),
    components,
    tax: {
      cst: text(taxNode, "CST"),
      taxBase: text(taxNode, "vBC") || text(taxNode, "vBCSTRet") || text(taxNode, "vBCOutraUF"),
      rate: text(taxNode, "pICMS") || text(taxNode, "pICMSSTRet") || text(taxNode, "pICMSOutraUF"),
      value: text(taxNode, "vICMS") || text(taxNode, "vICMSSTRet") || text(taxNode, "vICMSOutraUF"),
      reduction: text(taxNode, "pRedBC") || text(taxNode, "pRedBCOutraUF"),
      totalTaxes: text(element(info, "imp"), "vTotTrib"),
      reform: reformTaxNode ? {
        cst: directText(reformTaxNode, "CST"),
        classification: directText(reformTaxNode, "cClassTrib"),
        base: text(element(reformTaxNode, "gIBSCBS"), "vBC"),
        ibsStateRate: text(element(reformTaxNode, "gIBSUF"), "pIBSUF"),
        ibsState: text(element(reformTaxNode, "gIBSUF"), "vIBSUF"),
        ibsCityRate: text(element(reformTaxNode, "gIBSMun"), "pIBSMun"),
        ibsCity: text(element(reformTaxNode, "gIBSMun"), "vIBSMun"),
        ibs: text(element(reformTaxNode, "gIBSCBS"), "vIBS"),
        cbsRate: text(element(reformTaxNode, "gCBS"), "pCBS"),
        cbs: text(element(reformTaxNode, "gCBS"), "vCBS"),
      } : null,
    },
    cargo: {
      predominantProduct: text(cargoNode, "proPred"),
      otherCharacteristics: text(cargoNode, "xOutCat"),
      value: text(cargoNode, "vCarga"),
      quantities,
    },
    sourceDocuments,
    modalDetails: modalDetails(info, modalCode),
    observations,
    emitterUse,
    fiscalUse,
  };
}

export function parseFiscalXml(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("O XML contém uma declaração não permitida.");
  const documentNode = new DOMParser().parseFromString(xml, "application/xml");
  if (documentNode.querySelector("parsererror")) throw new Error("O conteúdo do XML está inválido.");
  if (element(documentNode, "infCte")) return parseCte(documentNode);
  if (element(documentNode, "infNFe")) return parseNfe(documentNode);
  throw new Error("O arquivo não foi reconhecido como NF-e ou CT-e.");
}

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function shown(value) {
  return value === 0 || value ? value : "—";
}

function formatNfeNumber(value) {
  const digits = cleanKey(value);
  if (!digits) return shown(value);
  const padded = digits.slice(-9).padStart(9, "0");
  return `${padded.slice(0, 3)}.${padded.slice(3, 6)}.${padded.slice(6, 9)}`;
}

function field(label, value, className = "") {
  const ieClass = String(label || "").startsWith("INSCRIÇÃO ESTADUAL") ? " fiscal-field-ie" : "";
  return `<div class="fiscal-field ${esc(className)}${ieClass}"><span>${esc(label)}</span><b>${esc(shown(value))}</b></div>`;
}

function barcodeMarkup(rendered, selector) {
  const barcode = rendered?.querySelector(selector);
  return barcode?.outerHTML || '<div class="fiscal-barcode-missing">CHAVE NÃO LOCALIZADA</div>';
}

function nfeHeader(data, rendered, page, totalPages) {
  return `
    <div class="official-header official-nfe-header">
      <div class="official-emitter">
        <span class="official-emitter-label">IDENTIFICAÇÃO DO EMITENTE</span>
        <div class="official-emitter-body">
          <div class="official-emitter-logo" aria-hidden="true"></div>
          <div class="official-emitter-data">
            <strong>${esc(data.emitter.name)}</strong>
            ${data.emitter.fantasy ? `<b>${esc(data.emitter.fantasy)}</b>` : ""}
            <p>${esc(fullAddress(data.emitter.address))}</p>
            ${data.emitter.address.phone ? `<small>FONE: ${esc(data.emitter.address.phone)}</small>` : ""}
          </div>
        </div>
      </div>
      <div class="official-identity">
        <strong>DANFE</strong>
        <span>DOCUMENTO AUXILIAR DA<br>NOTA FISCAL ELETRÔNICA</span>
        <div class="official-identity-direction">
          <div><b>0 - ENTRADA</b><b>1 - SAÍDA</b></div>
          <strong>${esc(String(data.invoiceType || "1").trim().startsWith("0") ? "0" : "1")}</strong>
        </div>
        <h1>Nº. ${esc(formatNfeNumber(data.number))}</h1>
        <div class="official-identity-meta">
          <h2>SÉRIE ${esc(data.series)}</h2>
          <small>FOLHA ${page}/${totalPages}</small>
        </div>
      </div>
      <div class="official-access danfe-access">
        ${barcodeMarkup(rendered, ".danfe-access svg")}
        <span>CHAVE DE ACESSO</span>
        <strong>${esc(keyGroups(data.accessKey))}</strong>
        <p>Consulta de autenticidade no portal nacional da NF-e<br><b>www.nfe.fazenda.gov.br/portal</b> ou no site da Sefaz Autorizadora</p>
      </div>
    </div>
    <div class="fiscal-grid columns-24">
      ${field("NATUREZA DA OPERAÇÃO", data.operation, "span-16")}
      ${field("PROTOCOLO DE AUTORIZAÇÃO DE USO", data.protocol ? `${data.protocol} · ${formatDateTime(data.protocolDate)}` : "NÃO LOCALIZADO", "span-8")}
      ${field("INSCRIÇÃO ESTADUAL", data.emitter.ie, "span-8")}
      ${field("INSCRIÇÃO ESTADUAL DO SUBST. TRIBUTÁRIO", data.emitter.iesT, "span-8")}
      ${field("CNPJ / CPF", formatDocument(data.emitter.document), "span-8")}
      ${data.reformLayout ? `
      ${field("CÓDIGO DO REGIME TRIBUTÁRIO", TAX_REGIMES[data.taxRegime] || data.taxRegime, "span-8")}
      <div class="fiscal-field span-16"><span>TIPO DE REGIME DE APURAÇÃO DO IBS E DA CBS</span><b></b></div>` : ""}
    </div>`;
}

function receipt(data) {
  return `
    <div class="official-receipt">
      <div>
        <p>RECEBEMOS DE <strong>${esc(data.emitter.name)}</strong> OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO.</p>
        <div><span>DATA DE RECEBIMENTO</span><span>IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR</span></div>
      </div>
      <aside><strong>NF-e</strong><b>Nº. ${esc(formatNfeNumber(data.number))}</b><b>SÉRIE ${esc(data.series)}</b></aside>
    </div>
    <div class="official-cut" aria-hidden="true"></div>`;
}

function destination(data) {
  const recipient = data.recipient || party(null, "");
  return `
    <h3 class="official-section-title">DESTINATÁRIO / REMETENTE</h3>
    <div class="fiscal-grid columns-24">
      ${field("NOME / RAZÃO SOCIAL", recipient?.name, "span-16")}
      ${field("CNPJ / CPF", formatDocument(recipient?.document), "span-4")}
      ${field("DATA DA EMISSÃO", formatDate(data.issueDate), "span-4")}
      ${field("ENDEREÇO", [recipient?.address?.street, recipient?.address?.number].filter(Boolean).join(", "), "span-10")}
      ${field("BAIRRO / DISTRITO", recipient?.address?.district, "span-6")}
      ${field("CEP", formatZip(recipient?.address?.zip), "span-4")}
      ${field("DATA DA SAÍDA / ENTRADA", formatDate(data.exitDate), "span-4")}
      ${field("MUNICÍPIO", recipient?.address?.city, "span-8")}
      ${field("FONE / FAX", recipient?.address?.phone, "span-4")}
      ${field("UF", recipient?.address?.state, "span-2")}
      ${field("INSCRIÇÃO ESTADUAL", recipient?.ie, "span-6")}
      ${field("HORA DA SAÍDA / ENTRADA", formatTime(data.exitTime), "span-4")}
    </div>`;
}

function billing(data) {
  if (!data.billing.number && !data.billing.duplicates.length) return "";
  const duplicates = data.billing.duplicates.map((duplicate) =>
    `<div><span>${esc(duplicate.number || "DUPLICATA")}</span><b>${esc(formatDate(duplicate.dueDate))}</b><strong>${esc(formatNumber(duplicate.value))}</strong></div>`).join("");
  return `
    <h3 class="official-section-title">FATURA / DUPLICATAS</h3>
    <div class="official-billing">
      ${data.billing.number ? `<div><span>FATURA</span><b>${esc(data.billing.number)}</b><strong>${esc(formatNumber(data.billing.net))}</strong></div>` : ""}
      ${duplicates}
    </div>`;
}

function nfeTaxes(data) {
  const firstRow = [
    ["BASE DE CÁLCULO DO ICMS", data.totals.taxBase],
    ["VALOR DO ICMS", data.totals.icms],
    ["BASE DE CÁLCULO DO ICMS ST", data.totals.stBase],
    ["VALOR DO ICMS SUBSTITUIÇÃO", data.totals.st],
    ["VALOR TOTAL DOS PRODUTOS", data.totals.products],
  ];
  const secondRow = [
    ["VALOR DO FRETE", data.totals.freight],
    ["VALOR DO SEGURO", data.totals.insurance],
    ["DESCONTO", data.totals.discount],
    ["OUTRAS DESPESAS ACESSÓRIAS", data.totals.other],
    ["VALOR TOTAL DO IPI", data.totals.ipi],
    ["VALOR TOTAL DA NOTA", data.totals.invoice],
  ];
  return `
    <h3 class="official-section-title">CÁLCULO DO IMPOSTO</h3>
    <div class="official-tax-grid">
      ${firstRow.map(([label, value]) => field(label, formatNumber(value), "tax-first-row")).join("")}
      ${secondRow.map(([label, value], index) => field(label, formatNumber(value), `tax-second-row${index === secondRow.length - 1 ? " official-total" : ""}`)).join("")}
    </div>`;
}

function transport(data) {
  const value = data.transport;
  return `
    <h3 class="official-section-title">TRANSPORTADOR / VOLUMES TRANSPORTADOS</h3>
    <div class="fiscal-grid columns-12 fiscal-transport-grid">
      ${field("NOME / RAZÃO SOCIAL", value.carrier, "span-4")}
      ${field("FRETE POR CONTA", value.freightMode, "span-3")}
      ${field("PLACA DO VEÍCULO", value.plate, "span-2")}
      ${field("CNPJ / CPF", formatDocument(value.document), "span-3")}
      ${field("CÓDIGO ANTT", value.rntc, "span-2")}
      ${field("ENDEREÇO", value.address, "span-3")}
      ${field("MUNICÍPIO", value.city, "span-3")}
      ${field("UF", value.state, "span-1")}
      ${field("INSCRIÇÃO ESTADUAL", value.ie, "span-3")}
      ${field("QUANTIDADE", value.quantity, "span-2")}
      ${field("ESPÉCIE", value.species, "span-2")}
      ${field("MARCA", value.brand, "span-2")}
      ${field("NUMERAÇÃO", value.numbering, "span-2")}
      ${field("PESO BRUTO", value.grossWeight ? formatNumber(value.grossWeight, 3) : "", "span-2")}
      ${field("PESO LÍQUIDO", value.netWeight ? formatNumber(value.netWeight, 3) : "", "span-2")}
      ${field("UF", value.plate ? value.plateState : "", "span-1 fiscal-field-plate-uf")}
    </div>`;
}

function productsTable(items) {
  const rows = items.map((item) => `
    <tr>
      <td>${esc(item.code)}</td><td>${esc(item.description)}</td><td>${esc(item.ncm)}</td><td>${esc(item.cst || '—')}</td>
      <td>${esc(item.cfop)}</td><td>${esc(item.unit)}</td><td>${esc(formatNumber(item.quantity, 4))}</td>
      <td>${esc(formatNumber(item.unitValue, 4))}</td><td>${esc(formatNumber(item.total))}</td>
      <td>${esc(formatNumber(item.taxBase))}</td><td>${esc(formatNumber(item.icms))}</td><td>${esc(formatNumber(item.ipi))}</td>
      <td>${esc(formatNumber(item.icmsRate))}</td><td>${esc(formatNumber(item.ipiRate))}</td>
    </tr>`).join("");
  return `
    <h3 class="official-section-title">DADOS DOS PRODUTOS / SERVIÇOS</h3>
    <table class="official-products">
      <thead><tr><th>CÓDIGO</th><th>DESCRIÇÃO DOS PRODUTOS / SERVIÇOS</th><th>NCM/SH</th><th>CST</th><th>CFOP</th><th>UN.</th><th>QUANT.</th><th>V. UNITÁRIO</th><th>V. TOTAL</th><th>BC ICMS</th><th>V. ICMS</th><th>V. IPI</th><th>ALÍQ. ICMS</th><th>ALÍQ. IPI</th></tr></thead>
      <tbody>
        ${rows || '<tr><td colspan="14">NENHUM ITEM LOCALIZADO NO XML.</td></tr>'}
        <tr class="official-products-fill" aria-hidden="true">${Array.from({ length: 14 }, () => "<td></td>").join("")}</tr>
      </tbody>
    </table>`;
}

const TAX_REGIMES = {
  "1": "1 - SIMPLES NACIONAL",
  "2": "2 - SIMPLES NACIONAL - EXCESSO DE SUBLIMITE",
  "3": "3 - REGIME NORMAL",
  "4": "4 - MEI",
};

/* NT 2026.010, item 4.1: os totais saem do quadro único "Cálculo do
   imposto" e vão para três quadros. Valores alinhados à direita. */
function ntField(label, value, span, extraClass = "") {
  return `<div class="fiscal-field nt-number ${extraClass}" style="grid-column: span ${span}"><span>${esc(label)}</span><b>${esc(value === "" || value == null ? "" : formatNumber(value))}</b></div>`;
}

function ntBlank(span) {
  return `<div class="fiscal-field nt-blank nt-edge-right nt-edge-bottom" style="grid-column: span ${span}"><span></span><b></b></div>`;
}

function hasValue(...values) {
  return values.some((value) => Number(String(value || "0").replace(",", ".")) !== 0);
}

/* zeroFill: campo sem valor no XML sai como 0,00 (quadros de ICMS/IPI e de
   IBS/CBS/IS do leiaute NT 2026.010, como já ocorre nos itens). */
function ntRow(fields, zeroFill = false, lastRow = false) {
  const span = 20 / fields.length;
  return fields.map(([label, value], index) => ntField(
    label,
    zeroFill && (value === "" || value == null) ? "0" : value,
    span,
    `${index === fields.length - 1 ? "nt-edge-right" : ""} ${lastRow ? "nt-edge-bottom" : ""}`,
  )).join("");
}

function nfeReformTotals(data) {
  const totals = data.totals;
  const reform = totals.reform || {};
  const invoiceTotal = totals.invoiceWithTaxes || totals.invoice;
  /* Ao lado do total da nota a caixa fica vazia; o valor aproximado dos
     tributos vai para as informações complementares (ver data.additionalInfo). */
  const secondLine = [ntField("VALOR TOTAL DA NOTA", invoiceTotal, 4, "official-total nt-edge-bottom"), ntBlank(16)];
  const icmsLines = [ntRow([
    ["BASE DE CÁLCULO DO ICMS", totals.taxBase],
    ["VALOR DO ICMS", totals.icms],
    ["BASE DE CÁLCULO DO ICMS ST", totals.stBase],
    ["VALOR DO ICMS ST", totals.st],
    ["VALOR DO IPI", totals.ipi],
  ], true)];
  /* Leiaute NT 2026.010 como impresso pelos emissores: as linhas de FCP e de
     ICMS monofásico ficam sempre no quadro do ICMS/IPI (logo acima do quadro
     do IBS/CBS/IS), e a do IBS/CBS monofásico sempre abaixo da do IBS/CBS,
     com 0,00 quando o XML não traz o campo. */
  icmsLines.push(ntRow([
    ["VALOR DO FCP", totals.fcp],
    ["VALOR DO FCP RETIDO POR ST", totals.fcpSt],
    ["VALOR DO DIFAL NA UF DE DESTINO", totals.icmsUfDest],
    ["VALOR DO FCP NA UF DE DESTINO", totals.fcpUfDest],
  ], true));
  icmsLines.push(ntRow([
    ["BC DO ICMS MONOFÁSICO", totals.icmsMonoBase],
    ["VALOR DO ICMS MONOFÁSICO", totals.icmsMono],
    ["BC DO ICMS MONOFÁSICO POR RETENÇÃO", totals.icmsMonoRetBase],
    ["VALOR DO ICMS MONOFÁSICO POR RETENÇÃO", totals.icmsMonoRet],
  ], true, true));
  const reformMono = totals.reformMono || {};
  const reformLines = [ntRow([
    ["VALOR DA CBS", reform.cbs],
    ["VALOR DO IBS UF", reform.ibsState],
    ["VALOR DO IBS MUNICÍPIO", reform.ibsCity],
    ["VALOR DO IMPOSTO SELETIVO", totals.selectiveTax],
  ], true), ntRow([
    ["VALOR DO IBS MONOFÁSICO", reformMono.ibs],
    ["VALOR DA CBS MONOFÁSICA", reformMono.cbs],
    ["VALOR DO IBS MONOFÁSICO POR RETENÇÃO", reformMono.ibsRet],
    ["VALOR DA CBS MONOFÁSICA POR RETENÇÃO", reformMono.cbsRet],
  ], true, true)];
  return `
    <h3 class="official-section-title">TOTAL DOS PRODUTOS E TOTAL DA NOTA</h3>
    <div class="official-nt-totals">
      ${ntRow([
        ["VALOR TOTAL DOS PRODUTOS", totals.products],
        ["VALOR DO FRETE", totals.freight],
        ["VALOR DO SEGURO", totals.insurance],
        ["DESCONTO", totals.discount],
        ["OUTRAS DESPESAS ACESSÓRIAS", totals.other],
      ])}
      ${secondLine.join("")}
    </div>
    <h3 class="official-section-title">TOTAL DO ICMS / IPI</h3>
    <div class="official-nt-totals">${icmsLines.join("")}</div>
    <h3 class="official-section-title">TOTAL DO IBS / CBS / IS</h3>
    <div class="official-nt-totals">${reformLines.join("")}</div>`;
}

function ntLines(list, formatter) {
  return list.map(([label, value]) => `<div class="nt-line"><span>${esc(label)}</span><b>${esc(formatter(value))}</b></div>`).join("");
}

function ntRate(value) {
  return `${formatNumber(value)}%`;
}

function ntPairs(item, index) {
  const column = (list) => `<div>${ntLines(list.map((entry) => [entry[0], entry[index]]), index === 1 ? ntRate : (value) => formatNumber(value))}</div>`;
  return `<div class="nt-pairs">${column(item.reform.left)}${column(item.reform.right)}</div>`;
}

/* NT 2026.010, item 4.3: oito colunas; código e NCM/cClassTrib vão para a
   descrição, CST e CFOP dividem a célula, tributos em bases/alíquotas/valores. */
function reformProductsTable(items) {
  const rows = items.map((item) => {
    const reform = item.reform;
    return `
    <tr>
      <td class="nt-description"><b>${esc(item.code)}:</b> ${esc(reform.name)}${reform.additional ? `<i>${esc(reform.additional)}</i>` : ""}<small>${esc(reform.fiscalIds)}</small></td>
      <td>${ntLines([...(item.cst ? [[reform.cstLabel, item.cst]] : []), ["CFOP", item.cfop]], (value) => value)}</td>
      <td class="nt-center">${esc(formatNumber(item.quantity, 4))}<br>${esc(reform.commercialUnit)}</td>
      <td>${esc(formatNumber(item.unitValue, 4))}</td>
      <td>${esc(formatNumber(item.total))}</td>
      <td>${ntLines(reform.bases, (value) => formatNumber(value))}</td>
      <td>${ntPairs(item, 1)}</td>
      <td>${ntPairs(item, 2)}</td>
    </tr>`;
  }).join("");
  return `
    <h3 class="official-section-title">DADOS DOS PRODUTOS / SERVIÇOS</h3>
    <table class="official-products official-products-nt">
      <thead><tr><th>DESCRIÇÃO DO PRODUTO / SERVIÇO</th><th>CST / CFOP</th><th>QTD / UN</th><th>VLR UNIT</th><th>VLR TOTAL</th><th>BASES DE CÁLCULO</th><th>ALÍQUOTAS</th><th>VALOR DOS TRIBUTOS</th></tr></thead>
      <tbody>
        ${rows || '<tr><td colspan="8">NENHUM ITEM LOCALIZADO NO XML.</td></tr>'}
        <tr class="official-products-fill" aria-hidden="true">${Array.from({ length: 8 }, () => "<td></td>").join("")}</tr>
      </tbody>
    </table>`;
}

function nfeServiceTaxes(data) {
  const service = data.serviceTaxes || {};
  return `
    <h3 class="official-section-title">CÁLCULO DO ISSQN</h3>
    <div class="official-service-tax-grid">
      ${field("INSCRIÇÃO MUNICIPAL", service.municipalRegistration)}
      ${field("VALOR TOTAL DOS SERVIÇOS", formatNumber(service.services))}
      ${field("BASE DE CÁLCULO DO ISSQN", formatNumber(service.taxBase))}
      ${field("VALOR DO ISSQN", formatNumber(service.issqn))}
    </div>`;
}

function nfeReformTaxes(data) {
  const reform = data.totals.reform || {};
  return `
    <h3 class="official-section-title">CÁLCULO DO IBS / CBS</h3>
    <div class="official-reform-tax-grid">
      ${field("BASE DE CÁLCULO IBS/CBS", formatNumber(reform.base))}
      ${field("VALOR DO IBS UF", formatNumber(reform.ibsState))}
      ${field("VALOR DO IBS MUNICIPAL", formatNumber(reform.ibsCity))}
      ${field("VALOR TOTAL DO IBS", formatNumber(reform.ibs))}
      ${field("VALOR TOTAL DA CBS", formatNumber(reform.cbs))}
    </div>`;
}

function nfeAdditional(data) {
  /* Leiaute NT 2026.010: o valor aproximado dos tributos não fica no quadro
     de totais; sai ao fim das informações complementares. */
  let additionalInfo = data.additionalInfo;
  if (data.reformLayout && hasValue(data.totals.estimatedTaxes)) {
    const approx = `Valor aproximado dos tributos: R$ ${formatNumber(data.totals.estimatedTaxes)}`;
    if (!String(additionalInfo || "").includes(approx)) additionalInfo = [additionalInfo, approx].filter(Boolean).join(" | ");
  }
  return `
    <h3 class="official-section-title">DADOS ADICIONAIS</h3>
    <div class="official-additional">
      ${field("INFORMAÇÕES COMPLEMENTARES", additionalInfo, "span-8")}
      ${field("RESERVADO AO FISCO", data.fiscalInfo, "span-4")}
    </div>`;
}

function contingency(data) {
  if (data.issueType === "1") return "";
  return `<div class="official-contingency"><strong>DANFE EMITIDO EM CONTINGÊNCIA</strong><span>Tipo de emissão: ${esc(data.issueType)}${data.contingencyDate ? ` · ${esc(formatDateTime(data.contingencyDate))}` : ""}${data.contingencyReason ? ` · ${esc(data.contingencyReason)}` : ""}</span></div>`;
}

function landscapeSvgText(x, y, size, value, options = {}) {
  const { bold = false, anchor = "start", maxWidth = 0 } = options;
  const estimated = String(value).length * size * (bold ? 0.68 : 0.64);
  const fit = maxWidth && estimated > maxWidth ? ` textLength="${maxWidth}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${bold ? 700 : 400}" text-anchor="${anchor}" fill="#000"${fit}>${esc(value)}</text>`;
}

/* Texto corrido do canhoto: a linha só quebra quando chega ao fim do
   espaço. O SVG não quebra texto sozinho, então as palavras são medidas. */
function landscapeReceiptMessage(data) {
  const size = 2.15;
  const maxWidth = 154.5;
  const context = document.createElement("canvas").getContext("2d");
  const measure = (value, bold) => {
    if (!context) return value.length * size * (bold ? 0.68 : 0.64);
    context.font = `${bold ? 700 : 400} 100px Arial, Helvetica, sans-serif`;
    return (context.measureText(value).width * size) / 100;
  };
  const words = (value, bold) => String(value).split(/\s+/).filter(Boolean).map((word) => ({ word, bold }));
  const message = [
    ...words(`RECEBEMOS DE ${data.emitter.name} OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO.`, false),
    ...words(`EMISSÃO: ${formatDate(data.issueDate)} VALOR TOTAL: R$ ${formatNumber(data.totals.invoice)}`, true),
  ];

  const lines = [[]];
  let width = 0;
  message.forEach((item) => {
    const wordWidth = measure(item.word, item.bold);
    const space = lines.at(-1).length ? measure(" ", item.bold) : 0;
    if (space && width + space + wordWidth > maxWidth) {
      lines.push([item]);
      width = wordWidth;
    } else {
      lines.at(-1).push(item);
      width += space + wordWidth;
    }
  });

  return lines.map((line, index) => {
    const content = line.map((item, position) =>
      `<tspan font-weight="${item.bold ? 700 : 400}">${position ? " " : ""}${esc(item.word)}</tspan>`).join("");
    return `<text x="1.4" y="${2.8 + index * 2.6}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" fill="#000">${content}</text>`;
  }).join("");
}

/* Canhoto do DANFE paisagem em SVG (unidades em mm). O desenho é feito
   "deitado" (193 x 18) e girado inteiro, então tela, impressão e PDF saem iguais. */
function landscapeReceipt(data, firstPage) {
  const number = `Nº ${formatNfeNumber(data.number)}`;
  const series = `SÉRIE ${data.series}`;
  const line = 'stroke="#000" stroke-width="0.22" fill="none"';
  const svg = (content) => `<svg viewBox="0 0 18 193" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><g transform="translate(0 193) rotate(-90)">${content}</g></svg>`;
  if (!firstPage) {
    return `<aside class="official-landscape-receipt">${svg(`
      ${landscapeSvgText(96.5, 6, 3.2, "NOTA FISCAL", { bold: true, anchor: "middle" })}
      ${landscapeSvgText(96.5, 10.5, 3, number, { bold: true, anchor: "middle" })}
      ${landscapeSvgText(96.5, 14.5, 2.7, series, { bold: true, anchor: "middle" })}`)}</aside>`;
  }
  return `<aside class="official-landscape-receipt">${svg(`
    <path d="M0 8.8H157 M157 0V18 M38 8.8V18" ${line}/>
    ${landscapeReceiptMessage(data)}
    ${landscapeSvgText(1.4, 11.3, 1.8, "DATA DE RECEBIMENTO", { bold: true })}
    ${landscapeSvgText(39.4, 11.3, 1.8, "IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR", { bold: true })}
    ${landscapeSvgText(175, 5.8, 3.2, "NOTA FISCAL", { bold: true, anchor: "middle" })}
    ${landscapeSvgText(175, 10.6, 3, number, { bold: true, anchor: "middle" })}
    ${landscapeSvgText(175, 14.8, 2.7, series, { bold: true, anchor: "middle" })}`)}</aside>`;
}

function buildDanfe(data, rendered) {
  const landscape = data.printType === "2";
  const reformLayout = Boolean(data.reformLayout);
  /* No leiaute da NT 2026.010 cada item ocupa mais linhas (um tributo por linha). */
  const firstPageSize = reformLayout ? (landscape ? 1 : 6) : (landscape ? 7 : 10);
  const followingPageSize = reformLayout ? (landscape ? 13 : 20) : (landscape ? 18 : 24);
  const service = data.serviceTaxes || {};
  const showServiceTaxes = !reformLayout || hasValue(service.services, service.taxBase, service.issqn);
  const chunks = [];
  let cursor = 0;
  chunks.push(data.items.slice(0, firstPageSize));
  cursor = firstPageSize;
  while (cursor < data.items.length) {
    chunks.push(data.items.slice(cursor, cursor + followingPageSize));
    cursor += followingPageSize;
  }
  if (!chunks.length) chunks.push([]);
  const totalPages = chunks.length;

  const pages = chunks.map((items, index) => {
    const page = index + 1;
    const first = index === 0;
    const last = index === totalPages - 1;
    const main = `
      ${!landscape && first ? receipt(data) : ""}
      ${data.environment === "HOMOLOGAÇÃO" ? '<div class="official-homologation">SEM VALOR FISCAL — AMBIENTE DE HOMOLOGAÇÃO</div>' : ""}
      ${contingency(data)}
      ${nfeHeader(data, rendered, page, totalPages)}
      ${first ? `${destination(data)}${billing(data)}${reformLayout ? nfeReformTotals(data) : nfeTaxes(data)}${transport(data)}` : ""}
      <div class="official-products-area">${reformLayout ? reformProductsTable(items) : productsTable(items)}</div>
      ${last ? `${showServiceTaxes ? nfeServiceTaxes(data) : ""}${reformLayout ? "" : nfeReformTaxes(data)}${nfeAdditional(data)}` : ""}
      <footer class="official-document-footer">procurandodanfe.com.br</footer>`;
    return landscape
      ? `<article class="danfe-sheet fiscal-sheet official-danfe-sheet fiscal-landscape">${landscapeReceipt(data, first)}<div class="official-landscape-main">${main}</div></article>`
      : `<article class="danfe-sheet fiscal-sheet official-danfe-sheet fiscal-portrait">${main}</article>`;
  }).join("");

  const wrapper = document.createElement("section");
  wrapper.className = `danfe-print fiscal-standard-print ${landscape ? "fiscal-landscape-print" : "fiscal-portrait-print"}${reformLayout ? " danfe-nt-2026-010" : ""}`;
  wrapper.setAttribute("aria-label", "DANFE padrão para impressão");
  wrapper.dataset.accessKey = data.accessKey;
  wrapper.innerHTML = pages;
  return wrapper;
}

function cteSetText(root, key, value) {
  const node = root.querySelector(`[data-cte="${key}"]`);
  if (node) node.textContent = value || "—";
}

function cteFillParty(root, key, value) {
  const block = root.querySelector(`[data-cte-party="${key}"]`);
  if (!block) return;
  const addr = value?.address || {};
  const values = {
    name: value?.name || "",
    street: [addr.street, addr.number].filter(Boolean).join(", ") || "—",
    district: addr.district || "—",
    city: addr.city || "—",
    zip: addr.zip ? formatZip(addr.zip) : "—",
    state: addr.state || "—",
    document: value?.document ? formatDocument(value.document) : "—",
    ie: value?.ie || "—",
    phone: addr.phone || "—",
    country: addr.country || "BRASIL",
  };
  Object.entries(values).forEach(([field, textValue]) => {
    const target = block.querySelector(`[data-party="${field}"]`);
    if (target) target.textContent = textValue;
  });
}

function cteAppendTableRow(tbody, cells) {
  const row = document.createElement("tr");
  cells.forEach((value) => {
    const cell = document.createElement("td");
    cell.textContent = value || "—";
    row.append(cell);
  });
  tbody.append(row);
}

function fillCteTemplate(wrapper, data, rendered) {
  const sheet = wrapper.querySelector(".cte-sheet");
  if (!sheet) throw new Error("O template fixo do CT-e não foi localizado.");

  const emitterDisplay = data.emitter.fantasy || data.emitter.name || "—";
  const emitterLegal = data.emitter.fantasy ? data.emitter.name : "";
  const protocolText = data.protocol ? `${data.protocol} · ${formatDateTime(data.protocolDate)}` : "NÃO LOCALIZADO";
  const firstQuantity = data.cargo?.quantities?.[0] || {};
  const grossWeight = (data.cargo?.quantities || []).find((item) => /peso\s*bruto/i.test(item.measure || ""))
    || (data.cargo?.quantities || []).find((item) => /kg|t/i.test(item.unit || ""))
    || {};

  const fields = {
    "emitter-display-name": emitterDisplay,
    "emitter-legal-name": emitterLegal,
    "emitter-address": fullAddress(data.emitter.address),
    "emitter-document": formatDocument(data.emitter.document),
    "emitter-ie": data.emitter.ie || "—",
    "cte-type": data.cteType || "—",
    "service-type": data.serviceType || "—",
    modal: data.modal || "—",
    model: data.model || "—",
    series: data.series || "—",
    number: data.number || "—",
    "issued-at": formatDateTime(data.issueDate) || "—",
    "access-key": keyGroups(data.accessKey),
    "global-info": data.globalized ? "CT-e Globalizado" : "—",
    protocol: protocolText,
    "cfop-operation": [data.cfop, data.operation].filter(Boolean).join(" — ") || "—",
    "recipient-suframa": data.recipient?.sufRama || "—",
    origin: data.origin || "—",
    destination: data.destination || "—",
    "cargo-product": data.cargo?.predominantProduct || "—",
    "cargo-other": data.cargo?.otherCharacteristics || "—",
    "cargo-value": formatNumber(data.cargo?.value || 0),
    "cargo-quantity": firstQuantity.quantity ? formatNumber(firstQuantity.quantity, 4) : "—",
    "cargo-gross-weight": grossWeight.quantity ? `${formatNumber(grossWeight.quantity, 4)} ${grossWeight.unit || ""}`.trim() : "—",
    "total-service": formatNumber(data.totalService || 0),
    "amount-receivable": formatNumber(data.amountReceivable || 0),
    "tax-cst": data.tax?.cst || "—",
    "tax-base": formatNumber(data.tax?.taxBase || 0),
    "tax-rate": `${formatNumber(data.tax?.rate || 0)}%`,
    "tax-value": formatNumber(data.tax?.value || 0),
    "tax-reduction": `${formatNumber(data.tax?.reduction || 0)}%`,
    "tax-total": formatNumber(data.tax?.totalTaxes || 0),
    observations: data.observations || "—",
    "emitter-use": data.emitterUse || "—",
    "fiscal-use": data.fiscalUse || "—",
    "receipt-number": data.number || "—",
  };
  Object.entries(fields).forEach(([key, value]) => cteSetText(wrapper, key, value));

  const homolog = wrapper.querySelector('[data-cte-show="homolog"]');
  if (homolog) homolog.hidden = !String(data.environment || "").startsWith("HOMOLOGAÇÃO");

  const yesBox = wrapper.querySelector('[data-cte-check="global-yes"]');
  const noBox = wrapper.querySelector('[data-cte-check="global-no"]');
  if (yesBox) yesBox.textContent = data.globalized ? "X" : "";
  if (noBox) noBox.textContent = data.globalized ? "" : "X";

  cteFillParty(wrapper, "sender", data.sender);
  cteFillParty(wrapper, "recipient", data.recipient);
  cteFillParty(wrapper, "dispatcher", data.dispatcher);
  cteFillParty(wrapper, "receiver", data.receiver);
  cteFillParty(wrapper, "taker", data.taker);

  const barcodeSlot = wrapper.querySelector('[data-cte-slot="barcode"]');
  const barcodeSource = rendered?.querySelector(".dacte-access svg");
  if (barcodeSlot) barcodeSlot.innerHTML = barcodeSource?.outerHTML || "";

  const qrSlot = wrapper.querySelector('[data-cte-slot="qr"]');
  const qrSource = rendered?.querySelector(".dacte-qr img");
  if (qrSlot && qrSource) qrSlot.innerHTML = qrSource.outerHTML;

  const componentSlots = [1, 2, 3].map((index) => wrapper.querySelector(`[data-cte-slot="components-${index}"]`));
  /* ICMS aparece na seção de impostos, não entre componentes da prestação. */
  const components = (data.components?.length
    ? data.components
    : [{ name: "VALOR DA PRESTAÇÃO", value: data.totalService || 0 }])
    .filter((item) => !/\bICMS\b/i.test(String(item?.name || "")));
  const groups = [components.slice(0, 3), [], []];
  const remaining = components.slice(3);
  remaining.forEach((item) => {
    const target = groups[1].length < 3 ? groups[1] : groups[2];
    if (target.length < 3) target.push(item);
  });

  const appendComponentRow = (slot, item) => {
    const row = document.createElement("div");
    row.className = `cte-component-row${item ? "" : " cte-component-row-empty"}`;
    const name = document.createElement("span");
    name.textContent = item?.name || "";
    const value = document.createElement("b");
    value.textContent = item ? formatNumber(item.value) : "";
    row.append(name, value);
    slot?.append(row);
  };

  groups.forEach((items, groupIndex) => {
    const slot = componentSlots[groupIndex];
    for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) appendComponentRow(slot, items[rowIndex]);
  });

  const documentsLeft = wrapper.querySelector('[data-cte-slot="documents-left"]');
  const documentsRight = wrapper.querySelector('[data-cte-slot="documents-right"]');
  // Distribuição alternada entre as duas metades, sem modificar a largura.
  // A chave e a NF-e ficam em linhas próprias dentro de cada metade.
  const allDocuments = data.sourceDocuments || [];
  const leftDocs = allDocuments.filter((_, index) => index % 2 === 0);
  const rightDocs = allDocuments.filter((_, index) => index % 2 === 1);
  const appendDocItem = (slot, item) => {
    if (!slot) return;
    const row = document.createElement('div');
    row.className = 'cte-doc-item';
    if (String(item?.type || "").startsWith("NENHUM DOCUMENTO ORIGINÁRIO")) {
      row.classList.add("cte-doc-empty");
    }

    if (!item) {
      [' ', ' ', ' ', ' '].forEach((value) => {
        const span = document.createElement('span');
        span.textContent = value;
        row.append(span);
      });
      slot.append(row);
      return;
    }

    const typeCell = document.createElement('span');
    typeCell.textContent = item.type || '—';

    const issuerCell = document.createElement('span');
    issuerCell.textContent = item.issuerDocument ? formatDocument(item.issuerDocument) : '—';

    const documentCell = document.createElement('span');
    documentCell.className = 'cte-doc-reference';
    if (item.accessKey && /^\d{44}$/.test(item.accessKey)) {
      const keyLabel = document.createElement('small');
      keyLabel.textContent = 'Chave de acesso:';
      const keyValue = document.createElement('span');
      keyValue.className = 'cte-doc-access-key';
      keyValue.textContent = item.accessKey;
      const nfeNumber = document.createElement('strong');
      nfeNumber.className = 'cte-doc-nfe-number';
      nfeNumber.textContent = `NF-e: ${item.nfeNumber || accessKeyParts(item.accessKey).number || '—'}`;
      documentCell.append(keyLabel, keyValue, nfeNumber);
    } else {
      documentCell.textContent = item.document || '—';
    }

    const valueCell = document.createElement('span');
    valueCell.textContent = item.value ? formatNumber(item.value) : '—';

    row.append(typeCell, issuerCell, documentCell, valueCell);
    slot.append(row);
  };
  if (documentsLeft || documentsRight) {
    if (allDocuments.length) {
      const count = Math.max(leftDocs.length, rightDocs.length);
      for (let index = 0; index < count; index += 1) {
        if (documentsLeft) appendDocItem(documentsLeft, leftDocs[index]);
        if (documentsRight) appendDocItem(documentsRight, rightDocs[index]);
      }
    } else {
      if (documentsLeft) appendDocItem(documentsLeft, { type: "NENHUM DOCUMENTO ORIGINÁRIO LOCALIZADO NO XML.", value: "" });
      if (documentsRight) appendDocItem(documentsRight, null);
    }
  }

  const modalTitle = wrapper.querySelector('[data-cte="modal-title"]');
  if (modalTitle) modalTitle.textContent = `INFORMAÇÕES ESPECÍFICAS DO MODAL ${(data.modal || "").toUpperCase()}`;
  const modalDetails = wrapper.querySelector('[data-cte-slot="modal-details"]');
  if (modalDetails) {
    const details = data.modalDetails || [];
    // Os cinco quadros do modal permanecem visíveis mesmo sem dados no XML.
    const filled = details.slice(0, 5);
    while (filled.length < 5) filled.push({ label: "", value: "-" });
    filled.forEach((item) => {
      const field = document.createElement("div");
      field.className = "cte-field";
      if (!String(item.label || "").trim()) field.classList.add("cte-field-empty");
      const label = document.createElement("span");
      const title = String(item.label || "").trim();
      label.textContent = title ? (title.endsWith(":") ? title : `${title}:`) : " ";
      const value = document.createElement("b");
      value.textContent = String(item.value ?? "").trim() || "-";
      field.append(label, value);
      modalDetails.append(field);
    });
  }

  wrapper.dataset.accessKey = data.accessKey;
  sheet.dataset.accessKey = data.accessKey;
}

// Reduz fonte SOMENTE quando um campo do DACTE excede a largura física.
// A fonte definida no CSS continua maior nos campos que cabem normalmente.
// Executar após anexar o DACTE ao DOM, antes de imprimir ou gerar o PDF.
export function fitCteTextToBounds(wrapper) {
  if (!wrapper?.classList?.contains("cte-print")) return;
  const fields = wrapper.querySelectorAll([
    ".cte-inline b",
    ".cte-meta-row b",
    ".cte-key-line strong",
    ".cte-box > span",
    ".cte-box > b",
    ".cte-party-title strong",
    ".cte-party-address b",
    ".cte-party-meta > span b",
    ".cte-taker-line strong",
    ".cte-taker-line b",
    ".cte-component-row > span",
    ".cte-component-row > b",
    ".cte-doc-item > span:not(.cte-doc-reference)",
    ".cte-modal-details .cte-field > span",
    ".cte-modal-details .cte-field > b"
  ].join(", "));
  for (const node of fields) {
    if (node.children.length || !node.clientWidth || node.scrollWidth <= node.clientWidth + 1) continue;
    const originalSize = Number.parseFloat(getComputedStyle(node).fontSize);
    if (!Number.isFinite(originalSize)) continue;
    const minSize = 6.4; // ~4.8 pt para XMLs com dados excepcionalmente longos
    let fontSize = originalSize;
    for (let i = 0; i < 8 && node.scrollWidth > node.clientWidth + 1; i += 1) {
      const nextSize = Math.max(minSize, fontSize * ((node.clientWidth - 2) / node.scrollWidth) * 0.985);
      if (nextSize >= fontSize - 0.1) break;
      node.style.fontSize = `${nextSize.toFixed(2)}px`;
      fontSize = nextSize;
      if (fontSize <= minSize + 0.1) break;
    }
  }

  // As 44 posições ficam em uma única linha, com fonte maior, dentro da
  // coluna dedicada. Redimensiona em XMLs atípicos sem ocultar o número NF-e.
  for (const reference of wrapper.querySelectorAll(".cte-doc-reference")) {
    const key = reference.querySelector(".cte-doc-access-key");
    const number = reference.querySelector(".cte-doc-nfe-number");
    if (!key || !number || !reference.clientWidth) continue;
    let currentKeySize = Number.parseFloat(getComputedStyle(key).fontSize);
    let currentNumberSize = Number.parseFloat(getComputedStyle(number).fontSize);
    for (let i = 0; i < 8 && reference.scrollWidth > reference.clientWidth + 1; i += 1) {
      const factor = Math.max(0.92, (reference.clientWidth - 2) / reference.scrollWidth);
      currentKeySize = Math.max(8.0, currentKeySize * factor);
      currentNumberSize = Math.max(7.4, currentNumberSize * factor);
      key.style.setProperty("font-size", `${currentKeySize.toFixed(2)}px`, "important");
      number.style.fontSize = `${currentNumberSize.toFixed(2)}px`;
      if (currentKeySize <= 8.1 && currentNumberSize <= 7.5) break;
    }
  }
}

function buildCteDocument(data, rendered) {
  const template = document.querySelector("#cte-layout-template");
  if (!(template instanceof HTMLTemplateElement)) throw new Error("Template do CT-e não encontrado.");
  const fragment = template.content.cloneNode(true);
  const wrapper = fragment.querySelector(".cte-print");
  if (!wrapper) throw new Error("Layout fixo do CT-e não encontrado.");
  fillCteTemplate(wrapper, data, rendered);
  return wrapper;
}

export function buildOfficialDocument(data, renderedDocument) {
  return data.kind === "cte" ? buildCteDocument(data, renderedDocument) : buildDanfe(data, renderedDocument);
}
