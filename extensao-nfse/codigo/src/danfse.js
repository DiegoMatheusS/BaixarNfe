/*
 * Gera o DANFSe (PDF) a partir do XML da NFS-e, seguindo o leiaute da
 * NT 008/2026 (SE/CGNFS-e): A4 retrato, blocos na ordem do Anexo I,
 * QR Code da consulta pública e marca d'água para nota cancelada/substituída.
 * Usado quando o portal bloqueia o download do PDF com hCaptcha.
 */
(function (global) {
  'use strict';

  const URL_CONSULTA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';

  // ---------- Leitura do XML ----------

  function filhos(el, nome) {
    if (!el) return [];
    return Array.from(el.children).filter((c) => c.localName === nome);
  }
  /** Desce pelo caminho "a/b/c" (por localName, ignorando namespace). */
  function no(raiz, caminho) {
    let el = raiz;
    for (const p of caminho.split('/')) {
      if (!el) return null;
      el = filhos(el, p)[0] || null;
    }
    return el;
  }
  function txt(raiz, caminho) {
    const el = no(raiz, caminho);
    return el ? el.textContent.trim() : '';
  }
  /** Primeiro caminho que tiver valor. */
  function um(raiz, ...caminhos) {
    for (const c of caminhos) {
      const v = txt(raiz, c);
      if (v) return v;
    }
    return '';
  }

  // ---------- Formatação ----------

  const traco = (v) => (v === undefined || v === null || String(v).trim() === '' ? '-' : String(v));
  function doc(v) {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    return v || '';
  }
  function cep(v) {
    const d = String(v || '').replace(/\D/g, '');
    return d.length === 8 ? d.replace(/(\d{5})(\d{3})/, '$1-$2') : v || '';
  }
  function fone(v) {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
    if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
    return v || '';
  }
  function moeda(v) {
    if (v === '' || v == null) return '';
    const n = Number(v);
    if (!Number.isFinite(n)) return v;
    return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(v) {
    if (v === '' || v == null) return '';
    const n = Number(v);
    return Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) + '%' : v;
  }
  function dataHora(v) {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) return v || '';
    return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}:${m[6] || '00'}` : ''}`;
  }
  function data(v) {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : v || '';
  }

  const MAPAS = {
    tpEmit: { 1: 'Prestador', 2: 'Tomador', 3: 'Intermediário' },
    opSimpNac: { 1: 'Não optante', 2: 'Optante - Microempreendedor Individual (MEI)', 3: 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' },
    regApTribSN: { 1: 'Regime de apuração dos tributos federais e municipal pelo SN', 2: 'Regime de apuração dos tributos federais pelo SN e o ISSQN pela NFS-e', 3: 'Regime de apuração dos tributos federais e municipal pela NFS-e' },
    regEspTrib: { 0: 'Nenhum', 1: 'Ato Cooperado (Cooperativa)', 2: 'Estimativa', 3: 'Microempresa Municipal', 4: 'Notário ou Registrador', 5: 'Profissional Autônomo', 6: 'Sociedade de Profissionais', 9: 'Outros' },
    tribISSQN: { 1: 'Operação tributável', 2: 'Imunidade', 3: 'Exportação de serviço', 4: 'Não incidência' },
    tpRetISSQN: { 1: 'Não retido', 2: 'Retido pelo tomador', 3: 'Retido pelo intermediário' },
    tpRetPisCofins: { 0: 'PIS/COFINS/CSLL não retidos', 1: 'PIS/COFINS retidos', 2: 'PIS/COFINS não retidos', 3: 'PIS/COFINS/CSLL retidos', 4: 'PIS/COFINS retidos, CSLL não retido', 5: 'PIS retido, COFINS/CSLL não retidos', 6: 'COFINS retido, PIS/CSLL não retidos', 7: 'PIS não retido, COFINS/CSLL retidos', 8: 'PIS/COFINS não retidos, CSLL retido', 9: 'COFINS não retido, PIS/CSLL retidos' },
    finNFSe: { 0: 'NFS-e regular' },
    ambGer: { 1: 'Prefeitura', 2: 'Sistema Nacional da NFS-e' },
    tpAmb: { 1: 'Produção', 2: 'Homologação' },
  };
  const mapa = (tipo, v) => (v === '' ? '' : (MAPAS[tipo] && MAPAS[tipo][v]) || v);

  function endereco(e) {
    if (!e) return '';
    const partes = [txt(e, 'xLgr'), txt(e, 'nro'), txt(e, 'xCpl'), txt(e, 'xBairro')].filter(Boolean);
    return partes.join(', ');
  }

  /** Extrai do XML tudo que o DANFSe mostra. */
  function lerNota(xmlTexto) {
    const d = new DOMParser().parseFromString(xmlTexto, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('XML inválido');
    const raiz = d.documentElement;
    const inf = raiz.localName === 'infNFSe' ? raiz : no(raiz, 'infNFSe');
    if (!inf) throw new Error('XML não é de uma NFS-e Nacional');
    const dps = no(inf, 'DPS/infDPS');
    const emit = no(inf, 'emit');
    const prest = no(dps, 'prest');
    const toma = no(dps, 'toma');
    const interm = no(dps, 'interm');
    const serv = no(dps, 'serv');
    const vDps = no(dps, 'valores');
    const vNf = no(inf, 'valores');
    const trib = no(vDps, 'trib');
    const ibs = no(dps, 'IBSCBS');
    const ibsNf = no(inf, 'IBSCBS');

    const chave = (inf.getAttribute('Id') || '').replace(/\D/g, '');

    function pessoa(p, endP, extra) {
      if (!p) return null;
      const end = endP || no(p, 'end');
      const endNac = no(end, 'endNac') || no(p, 'enderNac');
      const endExt = no(end, 'endExt');
      return {
        doc: doc(um(p, 'CNPJ', 'CPF')) || txt(p, 'NIF') || (txt(p, 'cNaoNIF') ? 'Não informado' : ''),
        im: txt(p, 'IM'),
        fone: fone(txt(p, 'fone')),
        nome: txt(p, 'xNome'),
        municipio: extra && extra.municipio ? extra.municipio
          : endNac ? [txt(endNac, 'cMun') ? `IBGE ${txt(endNac, 'cMun')}` : '', txt(endNac, 'UF')].filter(Boolean).join(' - ')
          : endExt ? [txt(endExt, 'xCidade'), txt(endExt, 'cPais')].filter(Boolean).join(' - ') : '',
        cep: cep(txt(endNac, 'CEP')) || txt(endExt, 'cEndPost'),
        endereco: endereco(endNac && endNac.localName === 'enderNac' ? endNac : end),
        email: txt(p, 'email'),
      };
    }

    // O prestador vem em DPS/prest; nome e endereço completos ficam em infNFSe/emit.
    const prestador = pessoa(prest, null) || {};
    if (emit) {
      const e = pessoa(emit, null);
      for (const k of Object.keys(e)) if (!prestador[k]) prestador[k] = e[k];
      if (txt(inf, 'xLocEmi')) prestador.municipio = txt(inf, 'xLocEmi') + (txt(no(emit, 'enderNac'), 'UF') ? ` - ${txt(no(emit, 'enderNac'), 'UF')}` : '');
    }
    prestador.simples = mapa('opSimpNac', txt(prest, 'regTrib/opSimpNac'));
    prestador.regimeSN = mapa('regApTribSN', txt(prest, 'regTrib/regApTribSN'));

    const tribMun = no(trib, 'tribMun');
    const tribFed = no(trib, 'tribFed');
    const pc = no(tribFed, 'piscofins');
    const totTrib = no(trib, 'totTrib');

    let tributosAprox = '';
    if (no(totTrib, 'vTotTrib')) {
      tributosAprox = `Valor aproximado dos tributos: Federais ${moeda(txt(totTrib, 'vTotTrib/vTotTribFed') || 0)}, Estaduais ${moeda(txt(totTrib, 'vTotTrib/vTotTribEst') || 0)}, Municipais ${moeda(txt(totTrib, 'vTotTrib/vTotTribMun') || 0)}`;
    } else if (no(totTrib, 'pTotTrib')) {
      tributosAprox = `Percentual aproximado dos tributos: Federais ${pct(txt(totTrib, 'pTotTrib/pTotTribFed') || 0)}, Estaduais ${pct(txt(totTrib, 'pTotTrib/pTotTribEst') || 0)}, Municipais ${pct(txt(totTrib, 'pTotTrib/pTotTribMun') || 0)}`;
    } else if (txt(totTrib, 'pTotTribSN')) {
      tributosAprox = `Percentual aproximado dos tributos (Simples Nacional): ${pct(txt(totTrib, 'pTotTribSN'))}`;
    } else if (txt(totTrib, 'indTotTrib')) {
      tributosAprox = 'Valor aproximado dos tributos: não informado (Decreto 8.264/2014)';
    }

    const infos = [];
    if (txt(dps, 'subst/chSubstda')) infos.push(`NFS-e Subst.: ${txt(dps, 'subst/chSubstda')}`);
    if (tributosAprox) infos.push(tributosAprox);
    if (txt(serv, 'infoCompl/xInfComp')) infos.push(txt(serv, 'infoCompl/xInfComp'));
    if (txt(serv, 'infoCompl/xPed')) infos.push(`Pedido: ${txt(serv, 'infoCompl/xPed')}`);
    if (txt(serv, 'infoCompl/idDocTec')) infos.push(`Doc. técnico: ${txt(serv, 'infoCompl/idDocTec')}`);
    if (txt(serv, 'infoCompl/docRef')) infos.push(`Doc. referência: ${txt(serv, 'infoCompl/docRef')}`);
    if (txt(inf, 'xOutInf')) infos.push(txt(inf, 'xOutInf'));

    const retPis = /^(1|3|4|5)$/.test(txt(pc, 'tpRetPisCofins'));

    return {
      chave,
      tpAmb: txt(dps, 'tpAmb'),
      ambGer: mapa('ambGer', txt(inf, 'ambGer')),
      municipioEmissor: txt(inf, 'xLocEmi'),
      numero: txt(inf, 'nNFSe'),
      competencia: data(txt(dps, 'dCompet')),
      emissao: dataHora(txt(inf, 'dhProc')),
      dpsNumero: txt(dps, 'nDPS'),
      dpsSerie: txt(dps, 'serie'),
      dpsEmissao: dataHora(txt(dps, 'dhEmi')),
      tpEmit: mapa('tpEmit', txt(dps, 'tpEmit')),
      cStat: txt(inf, 'cStat'),
      finalidade: mapa('finNFSe', txt(ibs, 'finNFSe')) || 'NFS-e regular',
      prestador,
      tomador: pessoa(toma),
      destinatario: pessoa(no(ibs, 'dest')),
      intermediario: pessoa(interm),
      servico: {
        cTribNac: txt(serv, 'cServ/cTribNac'),
        xTribNac: txt(inf, 'xTribNac'),
        cTribMun: txt(serv, 'cServ/cTribMun'),
        xTribMun: txt(inf, 'xTribMun'),
        cNBS: txt(serv, 'cServ/cNBS'),
        local: txt(inf, 'xLocPrestacao') || txt(serv, 'locPrest/cPaisPrestacao'),
        pais: txt(serv, 'locPrest/cPaisPrestacao'),
        descricao: txt(serv, 'cServ/xDescServ'),
      },
      iss: {
        tributacao: mapa('tribISSQN', txt(tribMun, 'tribISSQN')),
        paisResultado: txt(tribMun, 'cPaisResult'),
        localIncidencia: txt(inf, 'xLocIncid'),
        regimeEsp: mapa('regEspTrib', txt(prest, 'regTrib/regEspTrib')),
        imunidade: txt(tribMun, 'tpImunidade'),
        suspensao: txt(tribMun, 'exigSusp/tpSusp') ? `Sim (${txt(tribMun, 'exigSusp/nProcesso')})` : 'Não',
        beneficio: txt(tribMun, 'BM/nBM'),
        valorServ: moeda(txt(vDps, 'vServPrest/vServ')),
        descIncond: moeda(txt(vDps, 'vDescCondIncond/vDescIncond')),
        deducoes: moeda(txt(vNf, 'vCalcDR') || txt(vDps, 'vDedRed/vDR')),
        calcBM: moeda(txt(vNf, 'vCalcBM')),
        bc: moeda(txt(vNf, 'vBC')),
        aliquota: pct(txt(vNf, 'pAliqAplic') || txt(tribMun, 'pAliq')),
        retencao: mapa('tpRetISSQN', txt(tribMun, 'tpRetISSQN')),
        valor: moeda(txt(vNf, 'vISSQN')),
      },
      fed: {
        irrf: moeda(txt(tribFed, 'vRetIRRF')),
        cp: moeda(txt(tribFed, 'vRetCP')),
        csll: moeda(txt(tribFed, 'vRetCSLL')),
        pis: moeda(txt(pc, 'vPis')),
        cofins: moeda(txt(pc, 'vCofins')),
        retPisCofins: mapa('tpRetPisCofins', txt(pc, 'tpRetPisCofins')),
        pisCofinsRetidos: retPis,
      },
      ibscbs: ibs || ibsNf ? {
        cst: txt(ibs, 'valores/trib/gIBSCBS/CST'),
        cClassTrib: txt(ibs, 'valores/trib/gIBSCBS/cClassTrib'),
        indOp: txt(ibs, 'cIndOp'),
        municipio: txt(ibsNf, 'xLocalidadeIncid') || txt(ibsNf, 'cLocalidadeIncid'),
        bc: moeda(txt(ibsNf, 'valores/vBC')),
        pIbsUf: pct(txt(ibsNf, 'valores/uf/pIBSUF') || txt(ibsNf, 'valores/uf/pAliqEfetUF')),
        vIbsUf: moeda(txt(ibsNf, 'valores/uf/vIBSUF') || txt(ibsNf, 'totCIBS/gIBS/gIBSUFTot/vIBSUF')),
        pIbsMun: pct(txt(ibsNf, 'valores/mun/pIBSMun') || txt(ibsNf, 'valores/mun/pAliqEfetMun')),
        vIbsMun: moeda(txt(ibsNf, 'valores/mun/vIBSMun') || txt(ibsNf, 'totCIBS/gIBS/gIBSMunTot/vIBSMun')),
        pCbs: pct(txt(ibsNf, 'valores/fed/pCBS') || txt(ibsNf, 'valores/fed/pAliqEfetCBS')),
        vCbs: moeda(txt(ibsNf, 'valores/fed/vCBS') || txt(ibsNf, 'totCIBS/gCBS/vCBS')),
        total: moeda(txt(ibsNf, 'totCIBS/vTotNF')),
      } : null,
      total: {
        servico: moeda(txt(vDps, 'vServPrest/vServ')),
        descCond: moeda(txt(vDps, 'vDescCondIncond/vDescCond')),
        descIncond: moeda(txt(vDps, 'vDescCondIncond/vDescIncond')),
        issRetido: /^(2|3)$/.test(txt(tribMun, 'tpRetISSQN')) ? moeda(txt(vNf, 'vISSQN')) : '',
        totalRet: moeda(txt(vNf, 'vTotalRet')),
        liquido: moeda(txt(vNf, 'vLiq')),
        totalIbsCbs: ibsNf ? moeda(txt(ibsNf, 'totCIBS/vIBSTot') || '') : '',
        liquidoIbsCbs: ibsNf ? moeda(txt(ibsNf, 'totCIBS/vTotNF')) : '',
      },
      infos: infos.join(' | ').slice(0, 2000),
    };
  }

  // ---------- Desenho ----------

  const PAGINA = { w: 210, h: 297 };
  const MARGEM = 2;
  const LARG = PAGINA.w - 2 * MARGEM;
  const CINZA = 242; // ~5%
  const PT = 0.3528; // mm por ponto

  function desenhar(n, opcoes) {
    const { jsPDF } = global.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    pdf.setProperties({ title: `DANFSe ${n.numero || n.chave}`, subject: 'Documento Auxiliar da NFS-e', creator: 'NFS-e em Lote' });
    pdf.setDrawColor(0);
    pdf.setTextColor(0);

    let y = MARGEM;
    const x0 = MARGEM;

    // Borda da página (1 pt)
    pdf.setLineWidth(1 * PT);
    pdf.rect(MARGEM, MARGEM, LARG, PAGINA.h - 2 * MARGEM);
    pdf.setLineWidth(0.5 * PT);

    // ---- Cabeçalho ----
    const hCab = 14;
    pdf.setFillColor(CINZA);
    pdf.rect(x0, y, LARG, hCab, 'F');
    pdf.line(x0, y + hCab, x0 + LARG, y + hCab);
    // "Logomarca" NFS-e
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    pdf.setTextColor(19, 81, 180);
    pdf.text('NFS', x0 + 4, y + 9.2);
    const wNfs = pdf.getTextWidth('NFS');
    pdf.setTextColor(23, 162, 72);
    pdf.text('e', x0 + 4 + wNfs + 1.2, y + 9.2);
    pdf.setTextColor(0);
    pdf.setFontSize(6);
    pdf.setFont('helvetica', 'normal');
    pdf.text('Nota Fiscal de Serviço eletrônica', x0 + 4, y + 12);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.text('DANFSe v2.0', PAGINA.w / 2, y + 5.5, { align: 'center' });
    pdf.text('Documento Auxiliar da NFS-e', PAGINA.w / 2, y + 9.3, { align: 'center' });
    if (n.tpAmb === '2') {
      pdf.setTextColor(200, 0, 0);
      pdf.text('NFS-e SEM VALIDADE JURÍDICA', PAGINA.w / 2, y + 13, { align: 'center' });
      pdf.setTextColor(0);
    }
    pdf.setFontSize(8);
    pdf.text(traco(n.municipioEmissor), x0 + LARG - 3, y + 5.5, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6);
    pdf.text(`Ambiente gerador: ${traco(n.ambGer)}`, x0 + LARG - 3, y + 9, { align: 'right' });
    pdf.text(`Tipo de ambiente: ${traco(MAPAS.tpAmb[n.tpAmb] || n.tpAmb)}`, x0 + LARG - 3, y + 11.8, { align: 'right' });
    y += hCab;

    // ---- Helpers de bloco ----
    function titulo(t) {
      const h = 4;
      pdf.setFillColor(CINZA);
      pdf.rect(x0, y, LARG, h, 'F');
      pdf.line(x0, y + h, x0 + LARG, y + h);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.text(t.toUpperCase(), x0 + 1.5, y + 2.9);
      y += h;
    }

    /**
     * Linha de campos. cols = [[rótulo, valor, fração da largura, {sombra}]].
     * Valores longos quebram linha; a altura da linha acompanha o maior.
     */
    function linha(cols, larguraTotal = LARG, xIni = x0) {
      const somaFr = cols.reduce((s, c) => s + (c[2] || 1), 0);
      pdf.setFontSize(7);
      pdf.setFont('helvetica', 'normal');
      const larguras = cols.map((c) => (larguraTotal * (c[2] || 1)) / somaFr);
      const textos = cols.map((c, i) => pdf.splitTextToSize(traco(c[1]), larguras[i] - 2));
      const maxLinhas = Math.max(...textos.map((t) => t.length));
      const h = 3 + maxLinhas * 2.9 + 0.6;
      let x = xIni;
      cols.forEach((c, i) => {
        if (c[3] && c[3].sombra) { pdf.setFillColor(CINZA); pdf.rect(x, y, larguras[i], h, 'F'); }
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(6);
        pdf.text(c[0], x + 1, y + 2.3);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.text(textos[i], x + 1, y + 5.1, { lineHeightFactor: 1.17 });
        if (i > 0) pdf.line(x, y, x, y + h);
        x += larguras[i];
      });
      y += h;
      pdf.line(xIni, y, xIni + larguraTotal, y);
      return h;
    }

    // ---- Dados da NFS-e (com QR Code à direita) ----
    titulo('Dados da NFS-e');
    const yDados = y;
    const lQr = 30; // coluna do QR
    const lDados = LARG - lQr;
    linha([['Chave de Acesso da NFS-e', n.chave, 1]], lDados);
    linha([['Número da NFS-e', n.numero], ['Competência da NFS-e', n.competencia], ['Data e Hora da emissão da NFS-e', n.emissao]], lDados);
    linha([['Número da DPS', n.dpsNumero], ['Série da DPS', n.dpsSerie], ['Data e Hora da emissão da DPS', n.dpsEmissao]], lDados);
    linha([['Emitente da NFS-e', n.tpEmit, 1, { sombra: true }], ['Situação da NFS-e', opcoes.situacao || (n.cStat === '100' ? 'NFS-e gerada' : n.cStat)], ['Finalidade', n.finalidade]], lDados);
    const hDados = y - yDados;
    pdf.line(x0 + lDados, yDados, x0 + lDados, y);
    desenharQr(pdf, URL_CONSULTA + n.chave, x0 + lDados + (lQr - 17) / 2, yDados + 1, 17);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5);
    const legenda = ['A autenticidade desta NFS-e pode', 'ser verificada pelo QR Code ou pela', 'chave de acesso no portal nacional'];
    legenda.forEach((l, i) => pdf.text(l, x0 + lDados + lQr / 2, yDados + 20.5 + i * 2, { align: 'center' }));
    if (hDados < 26) y = yDados + 26;
    pdf.line(x0, y, x0 + LARG, y);

    // ---- Pessoas ----
    function blocoPessoa(t, p, comIM = true) {
      titulo(t);
      if (!p) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.text(`${t.split('/')[0].trim()} não identificado na NFS-e`, x0 + 1, y + 3);
        y += 4.4;
        pdf.line(x0, y, x0 + LARG, y);
        return;
      }
      linha([['CNPJ / CPF / NIF', p.doc], ...(comIM ? [['Inscrição Municipal', p.im]] : []), ['Telefone', p.fone]]);
      linha([['Nome / Nome Empresarial', p.nome, 2], ['E-mail', p.email, 1]]);
      linha([['Endereço', p.endereco, 2], ['Município / UF', p.municipio, 1], ['CEP', p.cep, 0.5]]);
      if (p.simples !== undefined) {
        linha([['Simples Nacional na data de competência', p.simples], ['Regime de apuração tributária pelo SN', p.regimeSN]]);
      }
    }
    blocoPessoa('Prestador / Fornecedor', n.prestador);
    blocoPessoa('Tomador / Adquirente', n.tomador);
    if (n.destinatario) blocoPessoa('Destinatário da Operação', n.destinatario, false);
    if (n.intermediario) blocoPessoa('Intermediário da Operação', n.intermediario);

    // ---- Serviço ----
    titulo('Serviço Prestado');
    const s = n.servico;
    linha([['Código de Tributação Nacional', [s.cTribNac, s.xTribNac].filter(Boolean).join(' - '), 2], ['Código de Tributação Municipal', [s.cTribMun, s.xTribMun].filter(Boolean).join(' - '), 1]]);
    linha([['Local da Prestação', s.local], ['País da Prestação', s.pais], ['Código NBS', s.cNBS]]);
    linha([['Descrição do Serviço', s.descricao, 1]]);

    // ---- ISSQN ----
    titulo('Tributação Municipal (ISSQN)');
    const i = n.iss;
    linha([['Tributação do ISSQN', i.tributacao], ['País Resultado da Prestação', i.paisResultado], ['Município de Incidência do ISSQN', i.localIncidencia], ['Regime Especial de Tributação', i.regimeEsp]]);
    linha([['Tipo de Imunidade', i.imunidade], ['Suspensão da Exigibilidade', i.suspensao], ['Benefício Municipal', i.beneficio], ['Valor do Serviço', i.valorServ]]);
    linha([['Desconto Incondicionado', i.descIncond], ['Total Deduções/Reduções', i.deducoes], ['Cálculo do BM', i.calcBM], ['BC ISSQN', i.bc]]);
    linha([['Alíquota Aplicada', i.aliquota], ['Retenção do ISSQN', i.retencao], ['ISSQN Apurado', i.valor], ['', '']]);

    // ---- Federal ----
    titulo('Tributação Federal (exceto CBS)');
    const f = n.fed;
    linha([['IRRF', f.irrf], ['Contribuição Previdenciária - Retida', f.cp], ['Contribuições Sociais - Retidas', f.csll], ['', '']]);
    linha([['PIS - Débito Apuração Própria', f.pisCofinsRetidos ? '' : f.pis], ['COFINS - Débito Apuração Própria', f.pisCofinsRetidos ? '' : f.cofins], ['Descrição Contrib. Sociais - Retidas', f.retPisCofins, 2]]);

    // ---- IBS/CBS ----
    if (n.ibscbs) {
      titulo('Tributação IBS / CBS');
      const b = n.ibscbs;
      linha([['CST', b.cst], ['cClassTrib', b.cClassTrib], ['Indicador da Operação', b.indOp], ['Município de Incidência', b.municipio]]);
      linha([['Base de Cálculo', b.bc], ['Alíq. IBS UF / Valor', [b.pIbsUf, b.vIbsUf].filter(Boolean).join(' / ')], ['Alíq. IBS Mun. / Valor', [b.pIbsMun, b.vIbsMun].filter(Boolean).join(' / ')], ['Alíq. CBS / Valor', [b.pCbs, b.vCbs].filter(Boolean).join(' / ')]]);
    }

    // ---- Totais ----
    titulo('Valor Total da NFS-e');
    const t = n.total;
    linha([['Valor do Serviço', t.servico], ['Desconto Condicionado', t.descCond], ['Desconto Incondicionado', t.descIncond], ['ISSQN Retido', t.issRetido]]);
    linha([['Total das Retenções Federais e Municipais', t.totalRet], ['PIS/COFINS - Débito Apur. Própria', f.pisCofinsRetidos ? '' : [f.pis, f.cofins].filter(Boolean).join(' / ')], ['Valor Líquido da NFS-e', t.liquido, 1, { sombra: !n.ibscbs }], ['Valor Líquido da NFS-e + IBS/CBS', n.ibscbs ? t.liquidoIbsCbs : '', 1, { sombra: !!n.ibscbs }]]);

    // ---- Informações complementares ----
    titulo('Informações Complementares');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    const linhasInfo = pdf.splitTextToSize(traco(n.infos), LARG - 2);
    const espaco = PAGINA.h - MARGEM - y - 2;
    const caber = Math.max(1, Math.floor(espaco / 2.9));
    pdf.text(linhasInfo.slice(0, caber), x0 + 1, y + 3, { lineHeightFactor: 1.17 });

    // ---- Marca d'água ----
    const marca = /cancel/i.test(opcoes.situacao || '') ? 'CANCELADA' : /substitu/i.test(opcoes.situacao || '') ? 'SUBSTITUÍDA' : '';
    if (marca) {
      pdf.saveGraphicsState();
      pdf.setGState(new pdf.GState({ opacity: 0.45 }));
      pdf.setTextColor(166);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(70);
      pdf.text(marca, PAGINA.w / 2, PAGINA.h / 2 + 20, { align: 'center', angle: 45 });
      pdf.restoreGraphicsState();
      pdf.setTextColor(0);
    }

    return pdf.output('arraybuffer');
  }

  function desenharQr(pdf, texto, x, y, tamanho) {
    const qr = global.qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    const n = qr.getModuleCount();
    const m = tamanho / n;
    pdf.setFillColor(0);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) pdf.rect(x + c * m, y + r * m, m + 0.01, m + 0.01, 'F');
      }
    }
  }

  /**
   * Gera o PDF do DANFSe a partir do texto do XML.
   * @param {string} xmlTexto
   * @param {{situacao?: string}} [opcoes] situação vinda da listagem do portal (para marca d'água)
   * @returns {ArrayBuffer}
   */
  function gerar(xmlTexto, opcoes = {}) {
    if (!global.jspdf || !global.qrcode) throw new Error('bibliotecas de PDF não carregadas');
    return desenhar(lerNota(xmlTexto), opcoes);
  }

  global.NFSeDanfse = { gerar, lerNota };
})(typeof globalThis !== 'undefined' ? globalThis : this);
