/*
 * DANFSe v2.0 (NT 008/2026) gerado a partir do XML da NFS-e.
 * Posições adaptadas do template MIT do projeto nfse-nacional/danfse-php e
 * ajustadas pelos DANFSe oficiais do Emissor Nacional.
 * Usado porque o portal exige hCaptcha a cada PDF.
 */
(function (global) {
  'use strict';

  const URL_CONSULTA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';
  const MARGEM = 6;
  const LAYOUT = [{"t":"r","x":0,"y":0.0,"w":583,"h":35.0,"bg":"#F2F2F2"},{"t":"i","x":4,"y":4.57,"w":125,"h":25.86},{"t":"s","x":175,"y":5.33,"w":233,"h":11,"z":9,"b":1,"a":"c","v":"DANFSe v2.0"},{"t":"s","x":175,"y":13.7,"w":233,"h":11,"z":9,"b":1,"a":"c","v":"Documento Auxiliar da NFS-e"},{"t":"s","x":175,"y":22.83,"w":233,"h":11,"z":9,"b":1,"a":"c","v":"NFS-e SEM VALIDADE JURÍDICA","when":"homologacao","c":"#E30613"},{"t":"f","x":415,"y":6.09,"w":165,"h":11,"z":8,"p":"municipioEmissao"},{"t":"f","x":415,"y":15.98,"w":165,"h":9,"z":6,"p":"ambGer"},{"t":"f","x":415,"y":22.83,"w":165,"h":9,"z":6,"p":"tpAmb"},{"t":"s","x":3,"y":36.91,"w":447,"h":8,"z":7,"b":1,"v":"CHAVE DE ACESSO DA NFS-e"},{"t":"f","x":3,"y":44.53,"w":447,"h":11,"z":7,"p":"cdChave"},{"t":"s","x":3,"y":57.88,"w":134,"h":8,"z":7,"b":1,"v":"NÚMERO DA NFS-e"},{"t":"f","x":3,"y":65.51,"w":134,"h":11,"z":7,"p":"nNFSe"},{"t":"s","x":143,"y":57.88,"w":134,"h":8,"z":7,"b":1,"v":"COMPETÊNCIA DA NFS-e"},{"t":"f","x":143,"y":65.51,"w":134,"h":11,"z":7,"p":"dCompet"},{"t":"s","x":283,"y":57.88,"w":167,"h":8,"z":7,"b":1,"v":"DATA E HORA DA EMISSÃO DA NFS-e"},{"t":"f","x":283,"y":65.51,"w":167,"h":11,"z":7,"p":"dhProc"},{"t":"s","x":3,"y":78.86,"w":134,"h":8,"z":7,"b":1,"v":"NÚMERO DA DPS"},{"t":"f","x":3,"y":86.48,"w":134,"h":11,"z":7,"p":"nDPS"},{"t":"s","x":143,"y":78.86,"w":134,"h":8,"z":7,"b":1,"v":"SÉRIE DA DPS"},{"t":"f","x":143,"y":86.48,"w":134,"h":11,"z":7,"p":"serie"},{"t":"s","x":283,"y":78.86,"w":167,"h":8,"z":7,"b":1,"v":"DATA E HORA DA EMISSÃO DA DPS"},{"t":"f","x":283,"y":86.48,"w":167,"h":11,"z":7,"p":"dhEmi"},{"t":"r","x":0,"y":97.93,"w":140,"h":20.97,"bg":"#F2F2F2"},{"t":"s","x":3,"y":99.83,"w":134,"h":8,"z":7,"b":1,"v":"EMITENTE DA NFS-e"},{"t":"f","x":3,"y":107.46,"w":134,"h":11,"z":7,"p":"tpEmit"},{"t":"s","x":143,"y":99.83,"w":134,"h":8,"z":7,"b":1,"v":"SITUAÇÃO DA NFS-e"},{"t":"f","x":143,"y":107.46,"w":134,"h":11,"z":7,"p":"situacao"},{"t":"s","x":283,"y":99.83,"w":167,"h":8,"z":7,"b":1,"v":"FINALIDADE"},{"t":"f","x":283,"y":107.46,"w":167,"h":11,"z":7,"p":"finNFSe"},{"t":"q","x":488,"y":40,"w":43,"h":43},{"t":"s","x":441,"y":86,"w":139,"h":22,"z":5.6,"a":"c","v":"A autenticidade desta NFS-e pode ser verificada\npela leitura deste código QR ou pela consulta da\nchave de acesso no portal nacional da NFS-e"},{"t":"r","x":0,"y":118.9,"w":146,"h":21.38,"bg":"#F2F2F2"},{"t":"s","x":3,"y":118.9,"w":140,"h":22,"z":7,"b":1,"v":"PRESTADOR / FORNECEDOR"},{"t":"s","x":149,"y":120.84,"w":140,"h":8,"z":6,"b":1,"v":"CNPJ / CPF / NIF"},{"t":"f","x":149,"y":128.62,"w":140,"h":11,"z":7,"p":"emitCNPJ"},{"t":"s","x":295,"y":120.84,"w":140,"h":8,"z":6,"b":1,"v":"Indicador Municipal (Inscrição)"},{"t":"f","x":295,"y":128.62,"w":140,"h":11,"z":7,"p":"emitIM"},{"t":"s","x":441,"y":120.84,"w":139,"h":8,"z":6,"b":1,"v":"Telefone"},{"t":"f","x":441,"y":128.62,"w":139,"h":11,"z":7,"p":"emitfone"},{"t":"l","x":0,"y":118.9,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":142.22,"w":286,"h":8,"z":6,"b":1,"v":"Nome / Nome Empresarial"},{"t":"f","x":3,"y":149.99,"w":286,"h":11,"z":7,"p":"emitxNome"},{"t":"s","x":295,"y":142.22,"w":140,"h":8,"z":6,"b":1,"v":"Município / Sigla UF"},{"t":"f","x":295,"y":149.99,"w":140,"h":11,"z":7,"p":"emitxMun"},{"t":"s","x":441,"y":142.22,"w":139,"h":8,"z":6,"b":1,"v":"Código IBGE / CEP"},{"t":"f","x":441,"y":149.99,"w":139,"h":11,"z":7,"p":"emitIbgeCep"},{"t":"s","x":3,"y":163.59,"w":286,"h":8,"z":6,"b":1,"v":"Endereço"},{"t":"f","x":3,"y":171.37,"w":286,"h":11,"z":7,"p":"emitxLgr"},{"t":"s","x":295,"y":163.59,"w":285,"h":8,"z":6,"b":1,"v":"E-mail"},{"t":"f","x":295,"y":171.37,"w":285,"h":11,"z":7,"p":"emitemail"},{"t":"s","x":3,"y":184.97,"w":286,"h":8,"z":6,"b":1,"v":"Simples Nacional na Data de Competência"},{"t":"f","x":3,"y":192.74,"w":286,"h":11,"z":7,"p":"opSimpNac"},{"t":"s","x":295,"y":184.97,"w":285,"h":8,"z":6,"b":1,"v":"Regime de Apuração Tributária pelo SN"},{"t":"f","x":295,"y":192.74,"w":285,"h":11,"z":7,"p":"regApTribSN"},{"t":"r","x":0,"y":204.4,"w":146,"h":19.3,"bg":"#F2F2F2"},{"t":"s","x":3,"y":204.4,"w":140,"h":22,"z":7,"b":1,"v":"TOMADOR / ADQUIRENTE"},{"t":"s","x":149,"y":206.15,"w":140,"h":8,"z":6,"b":1,"v":"CNPJ / CPF / NIF"},{"t":"f","x":149,"y":213.17,"w":140,"h":11,"z":7,"p":"tomaCNPJ"},{"t":"s","x":295,"y":206.15,"w":140,"h":8,"z":6,"b":1,"v":"Indicador Municipal (Inscrição)"},{"t":"f","x":295,"y":213.17,"w":140,"h":11,"z":7,"p":"tomaIM"},{"t":"s","x":441,"y":206.15,"w":139,"h":8,"z":6,"b":1,"v":"Telefone"},{"t":"f","x":441,"y":213.17,"w":139,"h":11,"z":7,"p":"tomafone"},{"t":"l","x":0,"y":204.4,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":225.45,"w":286,"h":8,"z":6,"b":1,"v":"Nome / Nome Empresarial"},{"t":"f","x":3,"y":232.47,"w":286,"h":11,"z":7,"p":"tomaxNome"},{"t":"s","x":295,"y":225.45,"w":140,"h":8,"z":6,"b":1,"v":"Município / Sigla UF"},{"t":"f","x":295,"y":232.47,"w":140,"h":11,"z":7,"p":"tomaxMun"},{"t":"s","x":441,"y":225.45,"w":139,"h":8,"z":6,"b":1,"v":"Código IBGE / CEP"},{"t":"f","x":441,"y":232.47,"w":139,"h":11,"z":7,"p":"tomaIbgeCep"},{"t":"s","x":3,"y":244.75,"w":286,"h":8,"z":6,"b":1,"v":"Endereço"},{"t":"f","x":3,"y":251.77,"w":286,"h":11,"z":7,"p":"tomaxLgr"},{"t":"s","x":295,"y":244.75,"w":285,"h":8,"z":6,"b":1,"v":"E-mail"},{"t":"f","x":295,"y":251.77,"w":285,"h":11,"z":7,"p":"tomaemail"},{"t":"l","x":0,"y":262.3,"w":583,"h":1,"lw":0.5},{"t":"f","x":0,"y":262.3,"w":583,"h":16,"z":7,"b":1,"a":"c","p":"destTexto"},{"t":"s","x":0,"y":270.5,"w":583,"h":16,"z":7,"b":1,"a":"c","v":"INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e"},{"t":"r","x":0,"y":278.7,"w":146,"h":14.8,"bg":"#F2F2F2"},{"t":"s","x":3,"y":278.7,"w":140,"h":22,"z":7,"b":1,"v":"SERVIÇO PRESTADO"},{"t":"s","x":149,"y":280.7,"w":140,"h":8,"z":6,"b":1,"v":"Código de Tributação Nacional/Municipal"},{"t":"f","x":149,"y":288.7,"w":140,"h":11,"z":7,"p":"cTrib"},{"t":"s","x":295,"y":280.7,"w":140,"h":8,"z":6,"b":1,"v":"Código da NBS"},{"t":"f","x":295,"y":288.7,"w":140,"h":11,"z":7,"p":"xNBS"},{"t":"s","x":441,"y":280.7,"w":139,"h":8,"z":6,"b":1,"v":"Local da Prestação / Sigla UF / País"},{"t":"f","x":441,"y":288.7,"w":139,"h":11,"z":7,"p":"xLocPrestacao"},{"t":"l","x":0,"y":278.7,"w":583,"h":1,"lw":0.5},{"t":"f","x":3,"y":301.5,"w":577,"h":12,"z":7,"p":"xTribNac"},{"t":"s","x":3,"y":313,"w":577,"h":8,"z":6,"b":1,"v":"Descrição do Serviço"},{"t":"f","x":3,"y":321,"w":577,"h":10,"z":7,"p":"xDescServ"},{"t":"r","x":0,"y":330.6,"w":146,"h":19.75,"bg":"#F2F2F2"},{"t":"s","x":3,"y":330.6,"w":140,"h":22,"z":7,"b":1,"v":"TRIBUTAÇÃO MUNICIPAL (ISSQN)"},{"t":"s","x":149,"y":332.4,"w":140,"h":8,"z":6,"b":1,"v":"Tipo de Tributação do ISSQN"},{"t":"f","x":149,"y":339.58,"w":140,"h":11,"z":7,"p":"tribISSQN"},{"t":"s","x":295,"y":332.4,"w":285,"h":8,"z":6,"b":1,"v":"Município / Sigla UF / País de Incidência do ISSQN"},{"t":"f","x":295,"y":339.58,"w":285,"h":11,"z":7,"p":"xLocIncid"},{"t":"l","x":0,"y":330.6,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":352.15,"w":140,"h":8,"z":6,"b":1,"v":"BC ISSQN"},{"t":"f","x":3,"y":359.33,"w":140,"h":11,"z":7,"p":"vBC"},{"t":"s","x":149,"y":352.15,"w":140,"h":8,"z":6,"b":1,"v":"Alíquota Aplicada"},{"t":"f","x":149,"y":359.33,"w":140,"h":11,"z":7,"p":"pAliq"},{"t":"s","x":295,"y":352.15,"w":140,"h":8,"z":6,"b":1,"v":"Retenção do ISSQN"},{"t":"f","x":295,"y":359.33,"w":140,"h":11,"z":7,"p":"tpRetISSQN"},{"t":"s","x":441,"y":352.15,"w":139,"h":8,"z":6,"b":1,"v":"ISSQN Apurado"},{"t":"f","x":441,"y":359.33,"w":139,"h":11,"z":7,"p":"vISSQN"},{"t":"r","x":0,"y":370.1,"w":146,"h":19.05,"bg":"#F2F2F2"},{"t":"s","x":3,"y":370.1,"w":140,"h":22,"z":7,"b":1,"v":"TRIBUTAÇÃO FEDERAL (EXCETO CBS)"},{"t":"s","x":149,"y":371.83,"w":140,"h":8,"z":6,"b":1,"v":"IRRF"},{"t":"f","x":149,"y":378.76,"w":140,"h":11,"z":7,"p":"vRetIRRF"},{"t":"s","x":295,"y":371.83,"w":140,"h":8,"z":6,"b":1,"v":"Contribuição Previdenciária - Retida"},{"t":"f","x":295,"y":378.76,"w":140,"h":11,"z":7,"p":"vRetCP"},{"t":"s","x":441,"y":371.83,"w":139,"h":8,"z":6,"b":1,"v":"Contribuições Sociais - Retidas"},{"t":"f","x":441,"y":378.76,"w":139,"h":11,"z":7,"p":"vRetCSLL"},{"t":"l","x":0,"y":370.1,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":390.88,"w":140,"h":8,"z":6,"b":1,"v":"PIS - Débito Apuração Própria"},{"t":"f","x":3,"y":397.81,"w":140,"h":11,"z":7,"p":"vPis"},{"t":"s","x":149,"y":390.88,"w":140,"h":8,"z":6,"b":1,"v":"COFINS - Débito Apuração Própria"},{"t":"f","x":149,"y":397.81,"w":140,"h":11,"z":7,"p":"vCofins"},{"t":"s","x":295,"y":390.88,"w":285,"h":8,"z":6,"b":1,"v":"Descrição Contrib. Sociais - Retidas"},{"t":"f","x":295,"y":397.81,"w":285,"h":11,"z":7,"p":"tpRetPisCofins"},{"t":"r","x":0,"y":408.2,"w":146,"h":19.4,"bg":"#F2F2F2"},{"t":"s","x":3,"y":408.2,"w":140,"h":22,"z":7,"b":1,"v":"TRIBUTAÇÃO IBS / CBS"},{"t":"s","x":149,"y":409.96,"w":140,"h":8,"z":6,"b":1,"v":"CST / cClassTrib"},{"t":"f","x":149,"y":417.02,"w":140,"h":11,"z":7,"p":"ibsCbsCst"},{"t":"s","x":295,"y":409.96,"w":285,"h":8,"z":6,"b":1,"v":"Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF"},{"t":"f","x":295,"y":417.02,"w":285,"h":11,"z":7,"p":"ibsCbsIncid"},{"t":"l","x":0,"y":408.2,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":429.36,"w":140,"h":8,"z":6,"b":1,"v":"Exclusões e Reduções da Base de Cálculo"},{"t":"f","x":3,"y":436.42,"w":140,"h":11,"z":7,"p":"ibsCbsExclRed"},{"t":"s","x":149,"y":429.36,"w":140,"h":8,"z":6,"b":1,"v":"Base de Cálculo Após Exclusões e Reduções"},{"t":"f","x":149,"y":436.42,"w":140,"h":11,"z":7,"p":"ibsCbsBC"},{"t":"s","x":295,"y":429.36,"w":140,"h":8,"z":6,"b":1,"v":"Red. Alíquota IBS / Red. Alíquota CBS"},{"t":"f","x":295,"y":436.42,"w":140,"h":11,"z":7,"p":"ibsCbsRedAliq"},{"t":"s","x":441,"y":429.36,"w":139,"h":8,"z":6,"b":1,"v":"Alíquota - IBS UF / IBS Mun"},{"t":"f","x":441,"y":436.42,"w":139,"h":11,"z":7,"p":"ibsAliq"},{"t":"s","x":3,"y":448.76,"w":140,"h":8,"z":6,"b":1,"v":"Alíq. Efetiva Municipal - IBS"},{"t":"f","x":3,"y":455.82,"w":140,"h":11,"z":7,"p":"ibsMunAliqEfet"},{"t":"s","x":149,"y":448.76,"w":140,"h":8,"z":6,"b":1,"v":"Valor Apurado Municipal - IBS"},{"t":"f","x":149,"y":455.82,"w":140,"h":11,"z":7,"p":"vIBSMun"},{"t":"s","x":295,"y":448.76,"w":140,"h":8,"z":6,"b":1,"v":"Alíq. Efetiva Estadual - IBS"},{"t":"f","x":295,"y":455.82,"w":140,"h":11,"z":7,"p":"ibsUfAliqEfet"},{"t":"s","x":441,"y":448.76,"w":139,"h":8,"z":6,"b":1,"v":"Valor Apurado Estadual - IBS"},{"t":"f","x":441,"y":455.82,"w":139,"h":11,"z":7,"p":"vIBSUF"},{"t":"s","x":3,"y":468.16,"w":140,"h":8,"z":6,"b":1,"v":"Valor Total Apurado - IBS"},{"t":"f","x":3,"y":475.22,"w":140,"h":11,"z":7,"p":"vIBSTot"},{"t":"s","x":149,"y":468.16,"w":140,"h":8,"z":6,"b":1,"v":"Alíquota - CBS"},{"t":"f","x":149,"y":475.22,"w":140,"h":11,"z":7,"p":"cbsAliq"},{"t":"s","x":295,"y":468.16,"w":140,"h":8,"z":6,"b":1,"v":"Alíquota Efetiva - CBS"},{"t":"f","x":295,"y":475.22,"w":140,"h":11,"z":7,"p":"cbsAliqEfet"},{"t":"s","x":441,"y":468.16,"w":139,"h":8,"z":6,"b":1,"v":"Valor Total Apurado - CBS"},{"t":"f","x":441,"y":475.22,"w":139,"h":11,"z":7,"p":"vCBS"},{"t":"r","x":0,"y":485.8,"w":146,"h":19.1,"bg":"#F2F2F2"},{"t":"s","x":3,"y":485.8,"w":140,"h":22,"z":7,"b":1,"v":"VALOR TOTAL DA NFS-e"},{"t":"s","x":149,"y":487.54,"w":140,"h":8,"z":6,"b":1,"v":"VALOR DA OPERAÇÃO / SERVIÇO"},{"t":"f","x":149,"y":494.48,"w":140,"h":11,"z":7,"p":"vServ"},{"t":"s","x":295,"y":487.54,"w":140,"h":8,"z":6,"b":1,"v":"Desconto Incondicionado"},{"t":"f","x":295,"y":494.48,"w":140,"h":11,"z":7,"p":"vDescIncond"},{"t":"s","x":441,"y":487.54,"w":139,"h":8,"z":6,"b":1,"v":"Desconto Condicionado"},{"t":"f","x":441,"y":494.48,"w":139,"h":11,"z":7,"p":"vDescCond"},{"t":"l","x":0,"y":485.8,"w":583,"h":1,"lw":0.5},{"t":"r","x":438,"y":504.9,"w":145,"h":19.1,"bg":"#F2F2F2"},{"t":"s","x":3,"y":506.64,"w":140,"h":8,"z":6,"b":1,"v":"Total das Retenções (ISSQN / Federais)"},{"t":"f","x":3,"y":513.58,"w":140,"h":11,"z":7,"p":"vTotalRet"},{"t":"s","x":149,"y":506.64,"w":140,"h":8,"z":6,"b":1,"v":"VALOR LÍQUIDO DA NFS-e"},{"t":"f","x":149,"y":513.58,"w":140,"h":11,"z":7,"p":"vLiq"},{"t":"s","x":295,"y":506.64,"w":140,"h":8,"z":6,"b":1,"v":"Total do IBS/CBS"},{"t":"f","x":295,"y":513.58,"w":140,"h":11,"z":7,"p":"vTotIbsCbs"},{"t":"s","x":441,"y":506.64,"w":139,"h":8,"z":6,"b":1,"v":"VALOR LÍQUIDO DA NFS-e + IBS/CBS"},{"t":"f","x":441,"y":513.58,"w":139,"h":11,"z":7,"p":"vTotNF"},{"t":"l","x":0,"y":524.0,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":524.0,"w":577,"h":16,"z":7,"b":1,"v":"INFORMAÇÕES COMPLEMENTARES"},{"t":"f","x":3,"y":555.43,"w":577,"h":233.26,"z":7,"p":"infCompl"},{"t":"l","x":0,"y":792.0,"w":583,"h":1,"lw":0.5},{"t":"s","x":3,"y":794.0,"w":157,"h":8,"z":6,"b":1,"v":"DATA CIENTIFICAÇÃO:"},{"t":"l","x":163,"y":792.0,"w":1,"h":38,"lw":0.5},{"t":"s","x":166,"y":794.0,"w":181,"h":8,"z":6,"b":1,"v":"IDENTIFICAÇÃO E ASSINATURA"},{"t":"l","x":350,"y":792.0,"w":1,"h":38,"lw":0.5},{"t":"s","x":353,"y":794.0,"w":227,"h":8,"z":6,"b":1,"v":"Nº NFS-e / CHAVE NFS-e"},{"t":"f","x":353,"y":803.0,"w":227,"h":24,"z":7,"p":"nNFSeChave"},{"t":"l","x":0,"y":0,"w":583,"h":1,"lw":1},{"t":"l","x":0,"y":830,"w":583,"h":1,"lw":1},{"t":"l","x":0,"y":0,"w":1,"h":830,"lw":1},{"t":"l","x":583,"y":0,"w":1,"h":830,"lw":1}];
  const LOGO = 'data:image/png;base64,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';

  const UF_IBGE = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };

  // ---------- XML ----------
  function filho(el, nome) {
    if (!el) return null;
    for (const c of el.children) if (c.localName === nome) return c;
    return null;
  }
  function no(raiz, caminho) {
    let el = raiz;
    for (const p of caminho.split('/')) { el = filho(el, p); if (!el) return null; }
    return el;
  }
  function tx(raiz, caminho) {
    const el = no(raiz, caminho);
    return el ? el.textContent.trim() : '';
  }
  function um(raiz, ...cs) {
    for (const c of cs) { const v = tx(raiz, c); if (v) return v; }
    return '';
  }

  // ---------- Formatação (igual ao DANFSe oficial) ----------
  const TRACO = '-';
  const ou = (v) => (v === undefined || v === null || String(v).trim() === '' ? TRACO : String(v).trim());
  const so = (v) => String(v || '').replace(/\D/g, '');
  const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const br = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const moeda = (v) => { const n = num(v); return n === null ? TRACO : `R$ ${br(n)}`; };
  const pct = (v) => { const n = num(v); return n === null ? TRACO : `${br(n)} %`; };
  function doc(v) {
    const d = so(v);
    if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    return v || '';
  }
  function fone(v) {
    const d = so(v);
    if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
    if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
    return v || '';
  }
  function data(v, comHora) {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) return ou(v);
    return `${m[3]}/${m[2]}/${m[1]}${comHora && m[4] ? ` ${m[4]}:${m[5]}:${m[6] || '00'}` : ''}`;
  }
  const uf = (cMun) => UF_IBGE[String(cMun || '').slice(0, 2)] || '';
  const nomeMun = (cMun) => (global.NFSeMunicipios ? global.NFSeMunicipios.nome(cMun) : '');
  function munUf(cMun, ufXml) {
    const n = nomeMun(cMun); const u = ufXml || uf(cMun);
    return n ? (u ? `${n} / ${u}` : n) : TRACO;
  }
  function ibgeCep(cMun, cep) {
    const c = so(cep);
    const cf = c.length === 8 ? `${c.slice(0, 2)}.${c.slice(2, 5)}-${c.slice(5)}` : c;
    return ou([so(cMun), cf].filter(Boolean).join(' / '));
  }
  function endereco(e) {
    if (!e) return '';
    const rua = [tx(e, 'xLgr'), tx(e, 'nro')].filter(Boolean).join(', ');
    return [rua, tx(e, 'xCpl'), tx(e, 'xBairro')].filter(Boolean).join(', ');
  }
  function codServ(v) {
    const d = so(v);
    return d.length === 6 ? `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4)}` : ou(v);
  }
  const rotulo = (mapa, v) => (v === '' ? TRACO : mapa[v] || v);

  /** Valores de cada campo do DANFSe, a partir do XML. */
  function campos(xmlTexto, opcoes) {
    const d = new DOMParser().parseFromString(xmlTexto, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('XML inválido');
    const raiz = d.documentElement;
    const inf = raiz.localName === 'infNFSe' ? raiz : no(raiz, 'infNFSe');
    if (!inf) throw new Error('o XML não é de uma NFS-e Nacional');
    const dps = no(inf, 'DPS/infDPS');
    const emit = no(inf, 'emit');
    const prest = no(dps, 'prest');
    const toma = no(dps, 'toma');
    const serv = no(dps, 'serv');
    const vDps = no(dps, 'valores');
    const vNf = no(inf, 'valores');
    const trib = no(vDps, 'trib');
    const tribMun = no(trib, 'tribMun');
    const tribFed = no(trib, 'tribFed');
    const pc = no(tribFed, 'piscofins');
    const ibsDps = no(dps, 'IBSCBS');
    const ibs = no(inf, 'IBSCBS');
    const reg = no(prest, 'regTrib');

    const chave = so(inf.getAttribute('Id'));
    const endEmit = no(emit, 'enderNac') || no(prest, 'end/endNac');
    const cMunEmit = tx(endEmit, 'cMun') || tx(dps, 'cLocEmi');
    const ufEmit = tx(endEmit, 'UF') || uf(cMunEmit);
    const endToma = no(toma, 'end');
    const endTomaNac = no(endToma, 'endNac');
    const cMunToma = tx(endTomaNac, 'cMun');

    const cLocPrest = tx(serv, 'locPrest/cLocPrestacao');
    const pais = tx(serv, 'locPrest/cPaisPrestacao');
    const cLocInc = tx(inf, 'cLocIncid');

    const vIss = num(tx(vNf, 'vISSQN'));
    const retPis = /^(1|3|4|5|6|7|9)$/.test(tx(pc, 'tpRetPisCofins'));
    const vIbsUf = num(tx(ibs, 'totCIBS/gIBS/gIBSUFTot/vIBSUF'));
    const vIbsMun = num(tx(ibs, 'totCIBS/gIBS/gIBSMunTot/vIBSMun'));
    const vIbs = num(tx(ibs, 'totCIBS/gIBS/vIBSTot')) ?? (vIbsUf !== null || vIbsMun !== null ? (vIbsUf || 0) + (vIbsMun || 0) : null);
    const vCbs = num(tx(ibs, 'totCIBS/gCBS/vCBS'));
    const vServ = num(tx(vDps, 'vServPrest/vServ'));
    const bcIbs = num(tx(ibs, 'valores/vBC'));
    // Exclusões da base do IBS/CBS: diferença entre o serviço e a base; sem o grupo, o ISSQN (+ PIS/COFINS próprios).
    let exclRed = null;
    if (bcIbs !== null && vServ !== null) exclRed = Math.max(0, vServ - bcIbs);
    else if (vIss !== null) exclRed = vIss + (retPis ? 0 : (num(tx(pc, 'vPis')) || 0) + (num(tx(pc, 'vCofins')) || 0));

    const totTrib = no(trib, 'totTrib');
    const base = 'Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: ';
    let totais;
    if (no(totTrib, 'vTotTrib')) totais = `${base}Federais: ${moeda(tx(totTrib, 'vTotTrib/vTotTribFed'))}; Estaduais: ${moeda(tx(totTrib, 'vTotTrib/vTotTribEst'))}; Municipais: ${moeda(tx(totTrib, 'vTotTrib/vTotTribMun'))};`;
    else if (no(totTrib, 'pTotTrib')) totais = `${base}Federais: ${pct(tx(totTrib, 'pTotTrib/pTotTribFed'))}; Estaduais: ${pct(tx(totTrib, 'pTotTrib/pTotTribEst'))}; Municipais: ${pct(tx(totTrib, 'pTotTrib/pTotTribMun'))};`;
    else if (tx(totTrib, 'pTotTribSN')) totais = `${base}Federais: -; Estaduais: -; Municipais: -; Alíquota do Simples Nacional: ${pct(tx(totTrib, 'pTotTribSN'))}.`;
    else totais = `${base}Federais: -; Estaduais: -; Municipais: -;`;
    const extras = [];
    if (tx(dps, 'subst/chSubstda')) extras.push(`NFS-e Subst.: ${tx(dps, 'subst/chSubstda')}`);
    if (tx(serv, 'infoCompl/xInfComp')) extras.push(tx(serv, 'infoCompl/xInfComp'));
    if (tx(serv, 'infoCompl/xPed')) extras.push(`Pedido: ${tx(serv, 'infoCompl/xPed')}`);
    if (tx(inf, 'xOutInf')) extras.push(tx(inf, 'xOutInf'));

    const xLocEmi = tx(inf, 'xLocEmi');
    const situacaoLista = (opcoes && opcoes.situacao) || '';
    return {
      homologacao: tx(dps, 'tpAmb') === '2',
      municipioEmissao: xLocEmi ? `Município: ${xLocEmi}${ufEmit ? ` - ${ufEmit}` : ''}` : '',
      ambGer: `Ambiente Gerador: ${ou(tx(inf, 'ambGer'))}`,
      tpAmb: `Tipo de Ambiente: ${ou(tx(dps, 'tpAmb'))}`,
      cdChave: ou(chave),
      linkPublico: URL_CONSULTA + chave,
      nNFSe: ou(tx(inf, 'nNFSe')),
      dCompet: data(tx(dps, 'dCompet')),
      dhProc: data(tx(inf, 'dhProc') || tx(dps, 'dhEmi'), true),
      nDPS: ou(tx(dps, 'nDPS')),
      serie: ou(tx(dps, 'serie')),
      dhEmi: data(tx(dps, 'dhEmi'), true),
      tpEmit: rotulo({ 1: 'Prestador', 2: 'Tomador', 3: 'Intermediário' }, tx(dps, 'tpEmit') || '1'),
      situacao: /cancel/i.test(situacaoLista) ? 'NFS-e Cancelada' : /substitu/i.test(situacaoLista) ? 'NFS-e Substituída'
        : rotulo({ 100: 'NFS-e Gerada', 101: 'NFS-e de Substituição Gerada', 102: 'NFS-e de Decisão Judicial', 103: 'NFS-e Avulsa', 107: 'NFS-e MEI' }, tx(inf, 'cStat')),
      finNFSe: rotulo({ 0: 'NFS-e regular' }, um(dps, 'finNFSe', 'IBSCBS/finNFSe')),

      emitCNPJ: ou(doc(um(emit, 'CNPJ', 'CPF') || um(prest, 'CNPJ', 'CPF', 'NIF'))),
      emitIM: ou(tx(emit, 'IM') || tx(prest, 'IM')),
      emitfone: ou(fone(tx(emit, 'fone') || tx(prest, 'fone'))),
      emitxNome: ou(tx(emit, 'xNome') || tx(prest, 'xNome')),
      emitxMun: munUf(cMunEmit, ufEmit),
      emitIbgeCep: ibgeCep(cMunEmit, tx(endEmit, 'CEP')),
      emitxLgr: ou(endereco(endEmit && endEmit.localName === 'enderNac' ? endEmit : no(prest, 'end'))),
      emitemail: ou(tx(emit, 'email') || tx(prest, 'email')),
      opSimpNac: rotulo({ 1: 'Não optante', 2: 'Optante - Microempreendedor Individual (MEI)', 3: 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' }, tx(reg, 'opSimpNac')),
      regApTribSN: tx(reg, 'opSimpNac') === '3' ? rotulo({ 1: 'Regime de apuração dos tributos federais e municipal pelo Simples Nacional', 2: 'Regime de apuração dos tributos federais pelo Simples Nacional e ISSQN por fora, conforme a legislação municipal', 3: 'Regime de apuração dos tributos federais e municipal por fora do Simples Nacional' }, tx(reg, 'regApTribSN')) : TRACO,

      tomaCNPJ: ou(doc(um(toma, 'CNPJ', 'CPF', 'NIF'))),
      tomaIM: ou(tx(toma, 'IM')),
      tomafone: ou(fone(tx(toma, 'fone'))),
      tomaxNome: ou(tx(toma, 'xNome')),
      tomaxMun: cMunToma ? munUf(cMunToma) : ou([tx(endToma, 'endExt/xCidade'), tx(endToma, 'endExt/cPais')].filter(Boolean).join(' / ')),
      tomaIbgeCep: ibgeCep(cMunToma, tx(endTomaNac, 'CEP') || tx(endToma, 'endExt/cEndPost')),
      tomaxLgr: ou(endereco(endToma)),
      tomaemail: ou(tx(toma, 'email')),
      destTexto: no(ibsDps, 'dest') ? 'DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e' : 'O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO',

      cTrib: `${codServ(tx(serv, 'cServ/cTribNac'))} / ${ou(tx(serv, 'cServ/cTribMun'))}`,
      xNBS: ou(tx(serv, 'cServ/cNBS') ? tx(serv, 'cServ/cNBS').replace(/^(\d)(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3.$4') : ''),
      xLocPrestacao: `${ou(tx(inf, 'xLocPrestacao'))} / ${ou(uf(cLocPrest))} / ${ou(pais)}`,
      xTribNac: tx(inf, 'xTribNac') || tx(inf, 'xTribMun'),
      xDescServ: ou(tx(serv, 'cServ/xDescServ')),

      tribISSQN: rotulo({ 1: 'Operação Tributável', 2: 'Imunidade', 3: 'Exportação de Serviço', 4: 'Não Incidência' }, tx(tribMun, 'tribISSQN')),
      xLocIncid: `${ou(tx(inf, 'xLocIncid'))} / ${ou(uf(cLocInc))} / ${ou(tx(tribMun, 'cPaisResult'))}`,
      vBC: moeda(tx(vNf, 'vBC')),
      pAliq: pct(tx(vNf, 'pAliqAplic') || tx(tribMun, 'pAliq')),
      tpRetISSQN: rotulo({ 1: 'Não Retido', 2: 'Retido pelo Tomador', 3: 'Retido pelo Intermediário' }, tx(tribMun, 'tpRetISSQN')),
      vISSQN: moeda(tx(vNf, 'vISSQN')),

      vRetIRRF: moeda(tx(tribFed, 'vRetIRRF')),
      vRetCP: moeda(tx(tribFed, 'vRetCP')),
      vRetCSLL: moeda(tx(tribFed, 'vRetCSLL')),
      vPis: retPis ? TRACO : moeda(tx(pc, 'vPis')),
      vCofins: retPis ? TRACO : moeda(tx(pc, 'vCofins')),
      tpRetPisCofins: tx(pc, 'tpRetPisCofins') ? `${tx(pc, 'tpRetPisCofins')} - ${rotulo({ 0: 'PIS/COFINS/CSLL Não Retidos', 1: 'PIS/COFINS Retidos', 2: 'PIS/COFINS Não Retidos', 3: 'PIS/COFINS/CSLL Retidos', 4: 'PIS/COFINS Retidos, CSLL Não Retido', 5: 'PIS Retido, COFINS/CSLL Não Retido', 6: 'COFINS Retido, PIS/CSLL Não Retido', 7: 'PIS Não Retido, COFINS/CSLL Retidos', 8: 'PIS/COFINS Não Retidos, CSLL Retido', 9: 'COFINS Não Retido, PIS/CSLL Retidos' }, tx(pc, 'tpRetPisCofins'))}` : TRACO,

      ibsCbsCst: `${ou(um(ibsDps, 'valores/trib/gIBSCBS/CST', 'valores/trib/CST'))} / ${ou(um(ibsDps, 'valores/trib/gIBSCBS/cClassTrib', 'valores/trib/cClassTrib'))}`,
      ibsCbsIncid: [tx(ibsDps, 'cIndOp'), tx(ibs, 'cLocalidadeIncid'), tx(ibs, 'xLocalidadeIncid'), uf(tx(ibs, 'cLocalidadeIncid'))].map(ou).join(' / '),
      ibsCbsExclRed: exclRed === null ? TRACO : moeda(exclRed),
      ibsCbsBC: moeda(tx(ibs, 'valores/vBC')),
      ibsCbsRedAliq: [tx(ibs, 'valores/uf/pRedAliqUF'), tx(ibs, 'valores/mun/pRedAliqMun'), tx(ibs, 'valores/fed/pRedAliqCBS')].map((v) => (v ? pct(v) : TRACO)).join(' / '),
      ibsAliq: `${pct(tx(ibs, 'valores/uf/pIBSUF'))} / ${pct(tx(ibs, 'valores/mun/pIBSMun'))}`,
      ibsMunAliqEfet: pct(tx(ibs, 'valores/mun/pAliqEfetMun')),
      vIBSMun: moeda(vIbsMun),
      ibsUfAliqEfet: pct(tx(ibs, 'valores/uf/pAliqEfetUF')),
      vIBSUF: moeda(vIbsUf),
      vIBSTot: moeda(vIbs),
      cbsAliq: pct(tx(ibs, 'valores/fed/pCBS')),
      cbsAliqEfet: pct(tx(ibs, 'valores/fed/pAliqEfetCBS')),
      vCBS: moeda(vCbs),

      vServ: moeda(vServ),
      vDescIncond: moeda(tx(vDps, 'vDescCondIncond/vDescIncond')),
      vDescCond: moeda(tx(vDps, 'vDescCondIncond/vDescCond')),
      vTotalRet: moeda(tx(vNf, 'vTotalRet')),
      vLiq: moeda(tx(vNf, 'vLiq')),
      vTotIbsCbs: moeda((vIbs || 0) + (vCbs || 0)),
      vTotNF: moeda(tx(ibs, 'totCIBS/vTotNF') || 0),
      infCompl: `${extras.join(' | ')}\n${totais}`.slice(0, 2000),
      nNFSeChave: `${ou(tx(inf, 'nNFSe'))} / ${ou(chave)}`,
      _marca: /cancel/i.test(situacaoLista) ? 'CANCELADA' : /substitu/i.test(situacaoLista) ? 'SUBSTITUÍDA' : '',
    };
  }

  // ---------- Desenho ----------
  const MULTILINHA = { emitxLgr: 2, tomaxLgr: 2, emitxNome: 2, tomaxNome: 2, xTribNac: 2 };

  function desenhar(v) {
    const { jsPDF } = global.jspdf;
    const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
    pdf.setProperties({ title: `DANFSe ${v.nNFSe}`, subject: 'Documento Auxiliar da NFS-e', creator: 'NFS-e em Lote' });
    const X = (x) => x + MARGEM;
    // A descrição do serviço cresce conforme o texto e empurra os blocos de baixo
    // (o canhoto fica sempre no rodapé; as informações complementares encolhem).
    const desc = LAYOUT.find((e) => e.p === 'xDescServ');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(desc.z);
    const nDesc = Math.min(14, String(v.xDescServ || '').split('\n').reduce((t, par) => t + pdf.splitTextToSize(par, desc.w - 1).length, 0));
    const delta = Math.max(0, (nDesc - 1) * desc.z * 1.15);
    const layout = LAYOUT.map((e) => {
      if (e === desc) return { ...e, h: e.h + delta };
      if (e.p === 'infCompl') return { ...e, y: e.y + delta, h: e.h - delta };
      if (e.y > desc.y + 0.5 && e.y < 780 && !(e.t === 'l' && e.h > 1 && e.y === 0)) return { ...e, y: e.y + delta };
      return e;
    });
    for (const e of layout) {
      if (e.t === 'r') {
        pdf.setFillColor(e.bg || '#F2F2F2');
        pdf.rect(X(e.x), X(e.y), e.w, e.h, 'F');
      } else if (e.t === 'l') {
        pdf.setDrawColor(0);
        pdf.setLineWidth(e.lw || 0.5);
        if (e.h <= 1) pdf.line(X(e.x), X(e.y), X(e.x + e.w), X(e.y));
        else pdf.line(X(e.x), X(e.y), X(e.x), X(e.y + e.h));
      } else if (e.t === 'i') {
        pdf.addImage(LOGO, 'PNG', X(e.x), X(e.y) + (e.h - e.w * (278 / 1369)) / 2, e.w, e.w * (278 / 1369));
      } else if (e.t === 'q') {
        qr(pdf, v[e.p] || v.linkPublico, X(e.x), X(e.y), e.w);
      } else if (e.t === 's' || e.t === 'f') {
        if (e.when && !v[e.when]) continue;
        const texto = e.t === 's' ? e.v : (v[e.p] == null ? '' : String(v[e.p]));
        if (!texto) continue;
        pdf.setFont('helvetica', e.b ? 'bold' : 'normal');
        pdf.setFontSize(e.z);
        pdf.setTextColor(e.c || '#000000');
        let lh = e.z * 1.15;
        const maxLinhas = e.t === 's' ? 9 : e.p === 'xDescServ' ? 14 : MULTILINHA[e.p] || Math.max(1, Math.floor((e.h + 1) / lh));
        let linhas = [];
        for (const par of texto.split('\n')) linhas.push(...pdf.splitTextToSize(par, e.w - 1));
        if (MULTILINHA[e.p] && linhas.length > 1) {
          // Texto longo em campo de uma linha: fonte um pouco menor para caber em duas
          pdf.setFontSize(e.z - 0.8);
          linhas = [];
          for (const par of texto.split('\n')) linhas.push(...pdf.splitTextToSize(par, e.w - 1));
          lh = (e.z - 0.8) * 1.05;
        }
        linhas = linhas.slice(0, maxLinhas);
        const x = e.a === 'c' ? X(e.x) + e.w / 2 : e.a === 'r' ? X(e.x) + e.w : X(e.x) + 0.5;
        const y0 = (e.h >= 14 && e.t === 's' && linhas.length === 1 && e.a !== 'c') ? X(e.y) + 2 : X(e.y);
        linhas.forEach((l, i) => pdf.text(l, x, y0 + e.z * 0.92 + i * lh, { align: e.a === 'c' ? 'center' : e.a === 'r' ? 'right' : 'left' }));
      }
    }
    if (v._marca) {
      pdf.saveGraphicsState();
      pdf.setGState(new pdf.GState({ opacity: 0.5 }));
      pdf.setTextColor(166);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(80);
      pdf.text(v._marca, 297, 520, { align: 'center', angle: 40 });
      pdf.restoreGraphicsState();
    }
    return pdf.output('arraybuffer');
  }

  function qr(pdf, texto, x, y, tam) {
    const q = global.qrcode(0, 'M');
    q.addData(texto);
    q.make();
    const n = q.getModuleCount();
    const m = tam / n;
    pdf.setFillColor(0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) pdf.rect(x + c * m, y + r * m, m + 0.05, m + 0.05, 'F');
  }

  /**
   * Gera o PDF (DANFSe) a partir do texto do XML.
   * @param {string} xmlTexto
   * @param {{situacao?: string}} [opcoes] situação vinda da listagem do portal (marca d'água)
   * @returns {ArrayBuffer}
   */
  function gerar(xmlTexto, opcoes = {}) {
    if (!global.jspdf || !global.qrcode) throw new Error('bibliotecas de PDF não carregadas');
    return desenhar(campos(xmlTexto, opcoes));
  }

  global.NFSeDanfse = { gerar, campos };
})(typeof globalThis !== 'undefined' ? globalThis : this);
