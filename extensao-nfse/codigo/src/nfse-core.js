/*
 * Núcleo da extensão: listagem das notas, download dos arquivos e montagem do ZIP.
 * Roda dentro da página do Emissor Nacional (mesma origem), então usa a sessão
 * que o usuário já abriu com o certificado digital.
 */
(function (root) {
  'use strict';

  const BASE = 'https://www.nfse.gov.br';
  const MAX_DIAS_POR_CONSULTA = 30; // o portal limita o intervalo da busca
  const MAX_PAGINAS = 200; // trava de segurança contra loop de paginação

  class SessaoExpiradaError extends Error {
    constructor() {
      super('Sessão expirada. Entre novamente no Emissor Nacional com o certificado e tente de novo.');
      this.name = 'SessaoExpiradaError';
    }
  }

  class VerificacaoError extends Error {
    constructor(url) {
      super('O portal pediu uma verificação (hCaptcha).');
      this.name = 'VerificacaoError';
      this.url = url;
    }
  }

  // A pessoa baixou o arquivo direto no portal (resolvendo o captcha lá);
  // ele não entra no ZIP, mas não conta como falha.
  // A nota só existe no portal e o portal pediu hCaptcha: ela fica para o fim do
  // lote (na mesma aba), sem parar o resto do download.
  class PendenteNoPortalError extends Error {
    constructor(url) {
      super('precisa ser baixada no portal (hCaptcha)');
      this.name = 'PendenteNoPortalError';
      this.url = url;
    }
  }

  class BaixadoNoPortalError extends Error {
    constructor() {
      super('baixado direto no portal');
      this.name = 'BaixadoNoPortalError';
    }
  }

  class CertificadoError extends Error {
    constructor(url, detalhe) {
      super('O Chrome não apresentou o certificado digital para a API do Sistema Nacional.');
      this.name = 'CertificadoError';
      this.url = url;
      this.detalhe = detalhe;
    }
  }

  class CanceladoError extends Error {
    constructor() {
      super('Operação cancelada.');
      this.name = 'CanceladoError';
    }
  }

  // ---------- Datas ----------

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  /** Date -> "dd/mm/aaaa" */
  function formatarData(d) {
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  /** "aaaa-mm-dd" (input date) -> Date local */
  function parseISODate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  /** Divide [inicio, fim] em janelas de no máximo MAX_DIAS_POR_CONSULTA dias. */
  function dividirPeriodo(inicio, fim, maxDias = MAX_DIAS_POR_CONSULTA) {
    const janelas = [];
    let atual = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
    const end = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate());
    while (atual <= end) {
      let fimJanela = new Date(atual);
      fimJanela.setDate(fimJanela.getDate() + maxDias - 1);
      if (fimJanela > end) fimJanela = new Date(end);
      janelas.push({ inicio: new Date(atual), fim: fimJanela });
      atual = new Date(fimJanela);
      atual.setDate(atual.getDate() + 1);
    }
    return janelas;
  }

  // ---------- Utilidades ----------

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new CanceladoError());
        }, { once: true });
      }
    });
  }

  function checarCancelado(signal) {
    if (signal && signal.aborted) throw new CanceladoError();
  }

  function limparTexto(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function nomeSeguro(s, max = 60) {
    return limparTexto(s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^\w.\-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, max) || 'sem_nome';
  }

  function ehPaginaDeVerificacao(html) {
    return /hcaptcha|h-captcha|captcha/i.test(html || '');
  }

  function ehPaginaDeLogin(response, html) {
    if (response.redirected && /\/EmissorNacional\/Login/i.test(response.url)) return true;
    if (/\/EmissorNacional\/Login/i.test(response.url)) return true;
    // Algumas vezes o portal devolve 200 com o formulário de login
    if (html && /id=["']?form-login|Acesso\s+via\s+certificado/i.test(html) && !/td-data/.test(html)) return true;
    return false;
  }

  // Erro que pode sumir numa nova tentativa (rede, tempo esgotado, HTTP 429/5xx).
  // Fica marcado para a rodada de retentativas do gerarZip saber o que repetir;
  // captcha, certificado e "pular" nunca são marcados.
  function erroTransitorio(mensagem) {
    const e = new Error(mensagem);
    e.transitorio = true;
    return e;
  }

  function ehTransitorio(e) {
    if (!e) return false;
    if (e.transitorio) return true;
    return /HTTP (408|425|429|5\d\d)\b|tempo esgotado|failed to fetch|network|rede|resposta não é um|resposta é HTML|página em vez do arquivo|arquivo vazio/i.test(e.message || '');
  }

  function esperaRetentativa(i, resposta) {
    // Respeita o Retry-After do servidor (limitado), senão espera crescente com variação.
    const ra = resposta && resposta.headers && resposta.headers.get('retry-after');
    const seg = ra ? Number(ra) : NaN;
    if (Number.isFinite(seg) && seg > 0) return Math.min(seg * 1000, 15000);
    return Math.min(1000 * Math.pow(2, i), 8000) + Math.floor(Math.random() * 400);
  }

  async function fetchComRetentativa(url, opts, { tentativas = 3, signal, timeoutMs = 30000, retentarStatus } = {}) {
    const podeRetentar = retentarStatus || ((status) => status >= 500 || status === 429);
    let ultimoErro;
    for (let i = 0; i < tentativas; i++) {
      checarCancelado(signal);
      // Tempo limite por tentativa: sem isso, uma requisição travada segura o lote todo.
      const ctrl = new AbortController();
      let estourou = false;
      const timer = setTimeout(() => { estourou = true; ctrl.abort(); }, timeoutMs);
      const aoCancelar = () => ctrl.abort();
      if (signal) signal.addEventListener('abort', aoCancelar, { once: true });
      try {
        const r = await fetch(url, { credentials: 'include', ...opts, signal: ctrl.signal });
        if (podeRetentar(r.status) && i < tentativas - 1) {
          const espera = esperaRetentativa(i, r);
          try { await r.body && r.body.cancel(); } catch (_) { /* ignora */ }
          await sleep(espera, signal);
          continue;
        }
        return r;
      } catch (e) {
        if (signal && signal.aborted) throw new CanceladoError();
        if (e instanceof CanceladoError) throw e;
        ultimoErro = estourou
          ? erroTransitorio(`tempo esgotado esperando o portal (${Math.round(timeoutMs / 1000)}s)`)
          : erroTransitorio((e && e.message) || String(e));
        if (i < tentativas - 1) await sleep(esperaRetentativa(i), signal);
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', aoCancelar);
      }
    }
    throw ultimoErro;
  }

  // ---------- Listagem ----------

  /**
   * Extrai as notas de uma página HTML de listagem (Recebidas ou Emitidas).
   * Retorna { notas: [...], paginas: [urls absolutas de outras páginas] }
   */
  function parseListagem(html, DOMParserImpl) {
    const Parser = DOMParserImpl || root.DOMParser;
    const doc = new Parser().parseFromString(html, 'text/html');
    const notas = [];

    // Descobre as colunas pelo texto do cabeçalho (Emitidas e Recebidas têm layouts diferentes)
    const colunas = {};
    doc.querySelectorAll('table thead th').forEach((th, i) => {
      const t = limparTexto(th.textContent).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (colunas.data == null && /emissao|^data/.test(t)) colunas.data = i;
      else if (colunas.competencia == null && /competencia/.test(t)) colunas.competencia = i;
      else if (colunas.municipio == null && /municipio|local/.test(t)) colunas.municipio = i;
      else if (colunas.valor == null && /valor/.test(t)) colunas.valor = i;
      else if (colunas.situacao == null && /situacao|status/.test(t)) colunas.situacao = i;
      else if (colunas.pessoa == null && /emitente|prestador|tomador|emitid|cnpj|cpf|nome|razao/.test(t)) colunas.pessoa = i;
    });

    doc.querySelectorAll('table tbody tr').forEach((tr) => {
      const link = tr.querySelector('a[href*="/Notas/Download/NFSe/"]') ||
                   tr.querySelector('a[href*="/Notas/Download/DANFSe/"]') ||
                   tr.querySelector('a[href*="/Notas/Visualizar/"]');
      if (!link) return;
      const href = link.getAttribute('href') || '';
      const m = href.match(/\/(?:Download\/(?:NFSe|DANFSe)|Visualizar\/Index)\/([0-9A-Za-z]+)/);
      if (!m) return;
      const chave = m[1];
      const abs = (a) => (a ? new URL(a.getAttribute('href'), BASE + '/EmissorNacional/Notas/').href : '');
      const xmlUrl = abs(tr.querySelector('a[href*="/Download/NFSe/"]'));
      const pdfUrl = abs(tr.querySelector('a[href*="/Download/DANFSe/"]'));

      const tds = [...tr.children].filter((c) => c.tagName === 'TD');
      const porCol = (campo) => (colunas[campo] != null && tds[colunas[campo]]) ? tds[colunas[campo]] : null;
      const txtEl = (el) => (el ? limparTexto(el.textContent) : '');
      const pick = (campo, sel) => txtEl(porCol(campo) || tr.querySelector(sel));

      const tdPessoa = porCol('pessoa') || tr.querySelector('td:nth-child(2)');
      const cnpjEl = tdPessoa ? tdPessoa.querySelector('.cnpj') : null;
      let cnpj = cnpjEl ? limparTexto(cnpjEl.textContent) : '';
      if (!cnpj && tdPessoa) {
        const mc = tdPessoa.textContent.match(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}/);
        if (mc) cnpj = mc[0];
      }
      let nome = txtEl(tdPessoa);
      if (cnpj) nome = limparTexto(nome.replace(cnpj, '').replace(/^[\s\-]+|[\s\-]+$/g, ''));

      let dataEmissao = pick('data', 'td.td-data');
      const md = dataEmissao.match(/\d{2}\/\d{2}\/\d{4}/);
      dataEmissao = md ? md[0] : dataEmissao;

      const valorStr = pick('valor', 'td.td-valor');
      const valor = valorStr ? parseFloat(valorStr.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) : null;

      notas.push({
        chave,
        xmlUrl,
        pdfUrl,
        dataEmissao,
        cnpj,
        nome,
        competencia: pick('competencia', 'td.td-competencia'),
        municipio: pick('municipio', 'td.td-center'),
        valor: Number.isFinite(valor) ? valor : null,
        situacao: tr.getAttribute('data-situacao') || pick('situacao', 'td.td-situacao'),
      });
    });

    // Paginação: qualquer link com parâmetro pg=N
    const paginas = new Set();
    doc.querySelectorAll('a[href*="pg="]').forEach((a) => {
      const href = a.getAttribute('href');
      const m = href && href.match(/[?&]pg=(\d+)/);
      if (m) paginas.add(Number(m[1]));
    });

    return { notas, paginas: [...paginas].sort((a, b) => a - b) };
  }

  function urlListagem(tipo, inicio, fim, pagina) {
    const caminho = tipo === 'emitidas' ? 'Emitidas' : 'Recebidas';
    const p = new URLSearchParams({
      executar: '1',
      busca: '',
      datainicio: formatarData(inicio),
      datafim: formatarData(fim),
    });
    if (pagina && pagina > 1) p.set('pg', String(pagina));
    return `${BASE}/EmissorNacional/Notas/${caminho}?${p.toString()}`;
  }

  /**
   * Lista todas as notas do período (divide em janelas de 30 dias e segue paginação).
   * onProgress({ fase: 'listando', janela, totalJanelas, pagina, encontradas })
   */
  async function listarNotas({ tipo, inicio, fim, signal, onProgress, delayMs = 400 }) {
    const janelas = dividirPeriodo(inicio, fim);
    const porChave = new Map();

    for (let j = 0; j < janelas.length; j++) {
      const { inicio: ji, fim: jf } = janelas[j];
      let pagina = 1;
      let maiorPaginaVista = 1;

      while (pagina <= MAX_PAGINAS) {
        checarCancelado(signal);
        const url = urlListagem(tipo, ji, jf, pagina);
        const r = await fetchComRetentativa(url, {}, { signal });
        const html = await r.text();
        if (ehPaginaDeLogin(r, html)) throw new SessaoExpiradaError();
        if (!r.ok) throw new Error(`Falha ao listar notas (HTTP ${r.status}).`);
        if (ehPaginaDeVerificacao(html) && !/td-data/.test(html)) {
          throw new Error('O portal pediu uma verificação (hCaptcha) na listagem. Atualize a página do Emissor, resolva a verificação se aparecer e tente de novo.');
        }

        const { notas, paginas } = parseListagem(html);
        let novas = 0;
        for (const n of notas) {
          if (!porChave.has(n.chave)) {
            porChave.set(n.chave, n);
            novas++;
          }
        }
        if (paginas.length) maiorPaginaVista = Math.max(maiorPaginaVista, ...paginas);

        onProgress && onProgress({
          fase: 'listando',
          janela: j + 1,
          totalJanelas: janelas.length,
          pagina,
          encontradas: porChave.size,
          periodo: `${formatarData(ji)} a ${formatarData(jf)}`,
        });

        // Para quando não há mais páginas ou a página não trouxe nada novo
        if (pagina >= maiorPaginaVista || novas === 0) break;
        pagina++;
        await sleep(delayMs, signal);
      }
      if (j < janelas.length - 1) await sleep(delayMs, signal);
    }

    return [...porChave.values()];
  }

  // ---------- Download ----------

  function urlXml(chave) {
    return `${BASE}/EmissorNacional/Notas/Download/NFSe/${chave}`;
  }
  function urlPdf(chave) {
    return `${BASE}/EmissorNacional/Notas/Download/DANFSe/${chave}`;
  }

  async function baixarArquivo(url, tipoEsperado, signal) {
    // Nos downloads, o portal responde HTTP 500 quando exige o hCaptcha:
    // esse não adianta repetir. Os outros erros temporários (429, 502, 503,
    // 504, rede, tempo esgotado) são repetidos, porque costumam passar.
    const ehDownload = /\/Notas\/Download\//i.test(url);
    const r = await fetchComRetentativa(url, {}, {
      signal,
      tentativas: 3,
      retentarStatus: ehDownload
        ? (status) => status === 429 || status === 502 || status === 503 || status === 504
        : undefined,
    });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const html = ct.includes('text/html') ? await r.clone().text() : '';
    if (ehPaginaDeVerificacao(html)) throw new VerificacaoError(url);
    if (ehPaginaDeLogin(r, html)) throw new SessaoExpiradaError();
    if (ehDownload && r.status === 500) throw new VerificacaoError(url);
    if (!r.ok) {
      let det = '';
      try {
        const t = html || (await r.clone().text());
        const mt = t.match(/<title[^>]*>([^<]{1,80})/i) || t.match(/"(?:message|mensagem|erro)"\s*:\s*"([^"]{1,80})/i);
        det = mt ? ` (${limparTexto(mt[1])})` : '';
      } catch (_) { /* ignora */ }
      const msg = `o portal respondeu HTTP ${r.status}${det}`;
      throw (r.status === 429 || r.status >= 500) ? erroTransitorio(msg) : new Error(msg);
    }
    if (html) throw erroTransitorio('o portal devolveu uma página em vez do arquivo');
    const buf = await r.arrayBuffer();
    if (!buf.byteLength) throw erroTransitorio('o portal devolveu um arquivo vazio');
    const bytes = new Uint8Array(buf.slice(0, 8));
    if (tipoEsperado === 'pdf') {
      const ehPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
      if (!ehPdf) throw erroTransitorio('resposta não é um PDF');
    } else if (tipoEsperado === 'xml') {
      const inicio = new TextDecoder().decode(bytes).replace(/^﻿/, '').trimStart();
      if (!inicio.startsWith('<')) throw erroTransitorio('resposta não é um XML');
      if (/^<!doctype html|^<html/i.test(inicio)) throw erroTransitorio('resposta é HTML, não XML');
    }
    return buf;
  }

  /** Lê o número da NFS-e do XML (tag nNFSe), se disponível. */
  function extrairNumeroDoXml(buf) {
    try {
      const txt = new TextDecoder().decode(buf);
      const m = txt.match(/<nNFSe>\s*(\d+)\s*<\/nNFSe>/);
      return m ? m[1] : '';
    } catch (_) {
      return '';
    }
  }

  /** Nome do fornecedor (emitente) ou do tomador, lido do XML da NFS-e. */
  function extrairNomesDoXml(buf) {
    try {
      const txt = new TextDecoder().decode(buf);
      const bloco = (tag) => { const m = txt.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`)); return m ? m[0] : ''; };
      const nome = (b) => { const m = b.match(/<xNome>\s*([^<]+?)\s*<\/xNome>/); return m ? m[1] : ''; };
      return { emitente: nome(bloco('emit')) || nome(bloco('prest')), tomador: nome(bloco('toma')) };
    } catch (_) {
      return { emitente: '', tomador: '' };
    }
  }

  /**
   * Número da NFS-e tirado da própria chave de acesso (50 posições):
   * município(7) + amb(1) + tpInsc(1) + CNPJ/CPF(14) + nNFSe(13) + AAMM(4) + ...
   */
  function numeroDaChave(chave) {
    const m = String(chave || '').match(/^\d{23}(\d{13})/);
    return m ? String(Number(m[1])) : '';
  }

  /** "Fornecedor - NFSe 123" (sem extensão). */
  function nomeBaseNota(pessoa, numero, chave) {
    return `${nomeArquivo(pessoa || 'Sem nome', 80)} - NFSe ${numero || numeroDaChave(chave) || String(chave || '').slice(-9)}`;
  }

  /** Nome de arquivo legível: mantém espaços e acentos, tira só o que o Windows não aceita. */
  function nomeArquivo(s, max = 80) {
    return limparTexto(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').slice(0, max).trim() || 'sem nome';
  }

  function dataParaNome(dataBR) {
    const m = (dataBR || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : 'sem_data';
  }

  function csvEscape(v) {
    const s = v == null ? '' : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function montarCsv(notas) {
    const cab = ['Data emissão', 'Número', 'CNPJ/CPF', 'Nome', 'Competência', 'Município', 'Valor', 'Situação', 'Chave de acesso', 'XML', 'PDF', 'Erros'];
    const linhas = notas.map((n) => [
      n.dataEmissao, n.numero || '', n.cnpj, n.nome, n.competencia, n.municipio,
      n.valor != null ? n.valor.toFixed(2).replace('.', ',') : '',
      n.situacao, n.chave, n.xmlOk ? 'ok' : n.xmlPortal ? 'baixado no portal' : n.xmlPendente ? 'pendente no portal' : (n.querXml ? 'falhou' : '-'),
      n.pdfOk ? (n.pdfGerado ? 'gerado do XML' : 'ok') : n.pdfPortal ? 'baixado no portal' : n.pdfPendente ? 'pendente no portal' : (n.querPdf ? 'falhou' : '-'), (n.erros || []).join(' | '),
    ].map(csvEscape).join(';'));
    // BOM para o Excel abrir acentos corretamente
    return '﻿' + [cab.join(';'), ...linhas].join('\r\n');
  }

  /**
   * Baixa XML/PDF das notas e devolve um Blob ZIP.
   * opts: { notas, xml, pdf, concorrencia, delayMs, separarPastas, signal, onProgress, rodadas }
   *
   * Erros temporários (rede, tempo esgotado, HTTP 429/5xx na API) não viram
   * falha de cara: a nota entra numa rodada de retentativas, só com a parte
   * que faltou (XML ou PDF), e o que já baixou fica guardado. Só na última
   * rodada é que uma nota que a API não entregou cai para o portal (captcha).
   */
  async function gerarZip({ notas, xml = true, pdf = true, concorrencia = 1, delayMs = 700, separarPastas = true, signal, onProgress, aguardarVerificacao, baixarXmlApi, gerarPdfDoXml, tipoNotas = 'recebidas', rodadas = 3, adiarCaptcha = false }) {
    const JSZipImpl = root.JSZip;
    const zip = new JSZipImpl();
    const usados = new Set();
    let interrompido = false;
    let sessaoExpirada = false;
    let retentadas = 0;

    function nomeUnico(base, ext) {
      let nome = `${base}.${ext}`;
      let i = 2;
      while (usados.has(nome)) nome = `${base}_${i++}.${ext}`;
      usados.add(nome);
      return nome;
    }

    // Estado limpo: a mesma lista pode ser baixada de novo sem herdar falhas antigas.
    for (const n of notas) {
      n.erros = undefined;
      n.querXml = xml;
      n.querPdf = pdf;
      n.xmlOk = false;
      n.pdfOk = false;
      n.xmlPortal = false;
      n.pdfPortal = false;
      n.xmlPendente = false;
      n.pdfPendente = false;
      n.pdfGerado = false;
      n._xmlBuf = null;
      n._pdfBuf = null;
      n._xmlParaNome = null;
      n._erroGeracaoPdf = '';
      n._tentada = false;
      n._retentar = false;
    }

    const faltaXml = (n) => xml && !n.xmlOk && !n.xmlPortal && !n.xmlPendente;
    const faltaPdf = (n) => pdf && !n.pdfOk && !n.pdfPortal && !n.pdfPendente;
    const contagem = () => ({
      feitas: notas.filter((n) => n._tentada && !n._retentar).length,
      falhas: notas.filter((n) => n.erros && n.erros.length).length,
      pendentes: notas.filter((n) => n._retentar).length,
    });

    // Baixa um arquivo; se o portal pedir hCaptcha, pausa até a pessoa resolver
    // a verificação no próprio portal e tenta de novo. Nunca resolve o captcha sozinho.
    async function baixarComVerificacao(url, tipo, nota, ultimaRodada) {
      for (;;) {
        try {
          if (tipo === 'xml' && baixarXmlApi) {
            checarCancelado(signal);
            const r = await baixarXmlApi(nota.chave);
            nota._erroApi = (r && !r.ok && r.erro) || '';
            if (r && r.ok && typeof r.xml === 'string' && r.xml.trimStart().startsWith('<')) {
              return new TextEncoder().encode(r.xml).buffer;
            }
            if (r && r.ok) throw erroTransitorio('a API devolveu um XML inválido');
            if (r && r.semCertificado) throw new CertificadoError(r.url || `https://sefin.nfse.gov.br/SefinNacional/nfse/${nota.chave}`, r.erro);
            // Erro temporário da API: não joga a nota no captcha do portal ainda.
            // Ela volta na rodada de retentativas; só na última cai para o portal.
            if (r && r.transitorio && !ultimaRodada) throw erroTransitorio(r.erro || 'falha temporária na API');
            // Algumas notas (ex.: emitidas por sistemas municipais próprios) não estão na SEFIN.
            // Para essas, tenta o portal, que pode pedir o captcha (a pessoa resolve).
            try {
              return await baixarArquivo(url, tipo, signal);
            } catch (e2) {
              if (e2 instanceof VerificacaoError || e2 instanceof SessaoExpiradaError || e2 instanceof CanceladoError) throw e2;
              const msg = `${(r && r.erro) || 'falha na API'} | portal: ${e2.message}`;
              throw (ehTransitorio(e2) || (r && r.transitorio)) ? erroTransitorio(msg) : new Error(msg);
            }
          }
          return await baixarArquivo(url, tipo, signal);
        } catch (e) {
          if (adiarCaptcha && e instanceof VerificacaoError) throw new PendenteNoPortalError(e.url || url);
          if (!(e instanceof VerificacaoError || e instanceof CertificadoError) || !aguardarVerificacao) throw e;
          const acao = await aguardarVerificacao({ motivo: e instanceof CertificadoError ? 'certificado' : 'captcha', url: e.url || url, detalhe: e.detalhe || nota._erroApi || nota._erroGeracaoPdf || '', nota, feitas: contagem().feitas, total: notas.length });
          if (acao === 'parar') { interrompido = true; throw new CanceladoError(); }
          if (acao === 'portal') throw new BaixadoNoPortalError();
          if (acao === 'pular') throw new Error('pulado (o portal pediu captcha)');
        }
      }
    }

    // PDF (DANFSe): gerado a partir do XML oficial, porque o portal pede hCaptcha a cada PDF.
    // Só quando não há XML (nota fora da API) é que se recorre ao portal, com pausa para o captcha.
    async function baixarPdf(n, xmlBuf, ultimaRodada) {
      const url = n.pdfUrl || urlPdf(n.chave);
      let xml = xmlBuf;
      if (gerarPdfDoXml) {
        if (!xml && baixarXmlApi) {
          checarCancelado(signal);
          const r = await baixarXmlApi(n.chave);
          n._erroApi = (r && !r.ok && r.erro) || '';
          if (r && r.ok && typeof r.xml === 'string' && r.xml.trimStart().startsWith('<')) {
            xml = new TextEncoder().encode(r.xml).buffer;
          } else if (r && r.semCertificado && aguardarVerificacao) {
            // mesmo fluxo do XML: pede o certificado e tenta de novo
            xml = await baixarComVerificacao(n.xmlUrl || urlXml(n.chave), 'xml', n, ultimaRodada);
          } else if (r && r.transitorio && !ultimaRodada) {
            // Sem XML agora não há PDF para gerar; a nota volta na retentativa
            // em vez de cair no captcha do portal por uma falha temporária.
            throw erroTransitorio(r.erro || 'falha temporária na API');
          }
        }
        if (xml) {
          try {
            const buf = gerarPdfDoXml(new TextDecoder().decode(xml), { situacao: n.situacao });
            const bytes = new Uint8Array(buf && buf.byteLength ? buf.slice(0, 4) : []);
            if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
              throw new Error('o PDF gerado saiu inválido');
            }
            n.pdfGerado = true;
            n._erroGeracaoPdf = '';
            return { buf, xml };
          } catch (e) {
            // Com o XML em mãos, o portal e o captcha não resolvem: o erro aparece no resumo.
            n._erroGeracaoPdf = (e && e.message) || String(e);
            throw new Error(`não foi possível gerar o PDF do XML (${n._erroGeracaoPdf})`);
          }
        }
      }
      try {
        return { buf: await baixarComVerificacao(url, 'pdf', n, ultimaRodada), xml };
      } catch (e) {
        if (n._erroGeracaoPdf && !(e instanceof BaixadoNoPortalError) && !(e instanceof PendenteNoPortalError) &&
            !(e instanceof SessaoExpiradaError) && !(e instanceof CanceladoError)) {
          const msg = `gerar o PDF do XML falhou (${n._erroGeracaoPdf}) | portal: ${e.message}`;
          throw ehTransitorio(e) ? erroTransitorio(msg) : new Error(msg);
        }
        throw e;
      }
    }

    async function processarNota(n, ultimaRodada) {
      const falhasNota = [];
      let xmlFalhouTransitorio = false;
      let houveTransitorio = false;
      let puladoNoCaptcha = false;

      if (faltaXml(n)) {
        try {
          n._xmlBuf = await baixarComVerificacao(n.xmlUrl || urlXml(n.chave), 'xml', n, ultimaRodada);
          n.numero = extrairNumeroDoXml(n._xmlBuf) || n.numero;
          n.xmlOk = true;
        } catch (e) {
          if (e instanceof BaixadoNoPortalError) n.xmlPortal = true;
          else if (e instanceof PendenteNoPortalError) { n.xmlPendente = true; puladoNoCaptcha = true; }
          else if (interrompido || e instanceof SessaoExpiradaError) throw e;
          else if (e instanceof CanceladoError) throw e;
          else {
            falhasNota.push(`XML: ${e.message}`);
            // Quem pulou a nota no captcha não é perguntado de novo pelo PDF.
            puladoNoCaptcha = /pulado \(o portal pediu captcha\)/.test(e.message || '');
            xmlFalhouTransitorio = ehTransitorio(e);
            if (xmlFalhouTransitorio) houveTransitorio = true;
          }
        }
      }

      // Sem o XML (pendente no portal) o PDF também precisa do portal: fica na fila do fim.
      if (n.xmlPendente && pdf && !n.pdfOk && !n.pdfPortal) n.pdfPendente = true;

      // Se o XML falhou por erro temporário e ainda há rodada, o PDF espera a
      // próxima: buscar o XML de novo agora (ou cair no captcha) só repetiria
      // a mesma falha. Na última rodada, o PDF tenta mesmo sem o XML.
      const adiarPdf = faltaPdf(n) && (puladoNoCaptcha || (xmlFalhouTransitorio && !ultimaRodada));
      if (faltaPdf(n) && !adiarPdf) {
        try {
          const r = await baixarPdf(n, n._xmlBuf, ultimaRodada);
          n._pdfBuf = r.buf;
          if (r.xml) n._xmlParaNome = r.xml;
          n.pdfOk = true;
        } catch (e) {
          if (e instanceof BaixadoNoPortalError) n.pdfPortal = true;
          else if (e instanceof PendenteNoPortalError) n.pdfPendente = true;
          else if (interrompido || e instanceof SessaoExpiradaError) throw e;
          else if (e instanceof CanceladoError) throw e;
          else { falhasNota.push(`PDF: ${e.message}`); if (ehTransitorio(e)) houveTransitorio = true; }
        }
      }

      n.erros = falhasNota;
      n._tentada = true;
      // O adiamento do PDF também mantém a nota na fila, mesmo sem erro de
      // PDF registrado nesta rodada.
      n._retentar = !ultimaRodada && !puladoNoCaptcha && (adiarPdf || houveTransitorio);
    }

    const totalRodadas = Math.max(1, rodadas);
    for (let rodada = 0; rodada < totalRodadas && !interrompido; rodada++) {
      const fila = rodada === 0
        ? notas.slice()
        : notas.filter((n) => n._retentar && (faltaXml(n) || faltaPdf(n)));
      if (!fila.length) break;
      const ultimaRodada = rodada === totalRodadas - 1;

      if (rodada > 0) {
        retentadas += fila.length;
        const c = contagem();
        onProgress && onProgress({ fase: 'retentando', rodada, pendentes: fila.length, feitas: c.feitas, total: notas.length, falhas: c.falhas });
        // Espera antes de repetir: dá tempo de a API/portal se recuperar.
        await sleep(4000 * rodada, signal);
      }

      async function worker() {
        while (fila.length && !interrompido) {
          checarCancelado(signal);
          const n = fila.shift();
          n._retentar = false;
          try {
            await processarNota(n, ultimaRodada);
          } catch (e) {
            n._tentada = true;
            if (interrompido) {
              n.erros = n.erros && n.erros.length ? n.erros : ['interrompido pelo usuário'];
              break;
            }
            if (e instanceof SessaoExpiradaError) {
              // Salva o ZIP com o que já baixou em vez de perder o lote todo.
              sessaoExpirada = true;
              interrompido = true;
              n.erros = [...(n.erros || []), e.message];
              break;
            }
            throw e;
          }
          const c = contagem();
          onProgress && onProgress({ fase: 'baixando', rodada, pendentes: c.pendentes, feitas: c.feitas, total: notas.length, falhas: c.falhas, atual: n });
          if (fila.length && !interrompido) {
            // Depois de uma falha temporária, espaça mais a próxima nota.
            await sleep(n._retentar ? Math.max(delayMs, 2500) : delayMs, signal);
          }
        }
      }

      const workers = [];
      for (let i = 0; i < Math.max(1, concorrencia); i++) workers.push(worker());
      await Promise.all(workers);
    }

    const processadas = notas.filter((n) => n._tentada);
    for (const n of processadas) {
      const xmlParaNome = n._xmlParaNome || n._xmlBuf;
      if (!n.numero && xmlParaNome) n.numero = extrairNumeroDoXml(xmlParaNome);
      const nomes = xmlParaNome ? extrairNomesDoXml(xmlParaNome) : { emitente: '', tomador: '' };
      const pessoa = (tipoNotas === 'emitidas' ? nomes.tomador : nomes.emitente) || n.nome || n.cnpj || 'Sem nome';
      const base = nomeBaseNota(pessoa, n.numero, n.chave);
      if (n._xmlBuf) zip.file((separarPastas ? 'XML/' : '') + nomeUnico(base, 'xml'), n._xmlBuf);
      if (n._pdfBuf) zip.file((separarPastas ? 'PDF/' : '') + nomeUnico(base, 'pdf'), n._pdfBuf);
    }
    zip.file('resumo.csv', montarCsv(processadas));

    const falhas = processadas.filter((n) => n.erros && n.erros.length).length;
    onProgress && onProgress({ fase: 'compactando', feitas: processadas.length, total: notas.length, falhas });
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } }, (meta) => {
      onProgress && onProgress({ fase: 'compactando', percentual: meta.percent, feitas: processadas.length, total: notas.length, falhas });
    });
    const noPortal = processadas.reduce((t, n) => t + (n.xmlPortal ? 1 : 0) + (n.pdfPortal ? 1 : 0), 0);
    // Libera os arquivos da memória; o ZIP já está montado.
    for (const n of notas) { n._xmlBuf = null; n._pdfBuf = null; n._xmlParaNome = null; }
    // Notas que só existem no portal: uma entrada por arquivo, para a fila do fim do lote.
    const pendentesPortal = [];
    for (const n of processadas) {
      for (const arq of ['xml', 'pdf']) {
        if (arq === 'xml' ? n.xmlPendente : n.pdfPendente) {
          pendentesPortal.push({ chave: n.chave, arq, nome: n.nome || n.cnpj || '', dataEmissao: n.dataEmissao || '', valor: n.valor != null ? n.valor : null });
        }
      }
    }
    return { blob, pendentesPortal, falhas, baixadas: processadas.length, interrompido, sessaoExpirada, noPortal, retentadas, motivos: resumirMotivos(processadas) };
  }

  function resumirMotivos(notas) {
    const cont = new Map();
    notas.forEach((n) => (n.erros || []).forEach((e) => cont.set(e, (cont.get(e) || 0) + 1)));
    return [...cont.entries()].sort((a, b) => b[1] - a[1]);
  }

  root.NFSeCore = {
    VerificacaoError,
    BaixadoNoPortalError,
    PendenteNoPortalError,
    CertificadoError,
    BASE,
    SessaoExpiradaError,
    CanceladoError,
    formatarData,
    parseISODate,
    dividirPeriodo,
    parseListagem,
    numeroDaChave,
    nomeBaseNota,
    urlListagem,
    listarNotas,
    gerarZip,
    montarCsv,
    nomeSeguro,
    extrairNumeroDoXml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
