/*
 * Interface da extensão dentro do Emissor Nacional.
 * Cria um botão flutuante e um painel lateral (isolados em Shadow DOM para não
 * conflitar com o estilo do portal).
 */
(function () {
  'use strict';
  if (window.top !== window) return; // dentro de iframe de terceiros: só o frame.js atua
  if (window.__nfseLoteCarregado) return;
  window.__nfseLoteCarregado = true;

  const Core = window.NFSeCore;
  const ehLogin = /\/EmissorNacional\/Login/i.test(location.pathname) || location.pathname.replace(/\/+$/, '') === '/EmissorNacional';

  const PREFS_PADRAO = { tipo: 'recebidas', xml: true, pdf: false, preset: 'mes-anterior', pastas: true, modo: 'emissao' };

  // ---------- Estado ----------
  const estado = {
    aberto: false,
    etapa: 'config', // config | listando | lista | baixando | concluido | erro
    notas: [],
    controller: null,
    prefs: { ...PREFS_PADRAO },
    inicio: '',
    fim: '',
    mensagem: '',
    progresso: { valor: 0, texto: '' },
    resultado: null,
  };

  // ---------- Datas ----------
  function iso(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function periodoDoPreset(preset) {
    const hoje = new Date();
    const y = hoje.getFullYear();
    const m = hoje.getMonth();
    switch (preset) {
      case 'mes-atual':
        return [new Date(y, m, 1), hoje];
      case 'mes-anterior':
        return [new Date(y, m - 1, 1), new Date(y, m, 0)];
      case '3-meses':
        return [new Date(y, m - 2, 1), hoje];
      case 'ano':
        return [new Date(y, 0, 1), hoje];
      default:
        return null;
    }
  }
  function brl(v) {
    return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const FORMATOS = [
    ['xml', 'Só XML', 'Pela API oficial, sem captcha'],
    ['ambos', 'XML + PDF', 'PDF (DANFSe) gerado do XML oficial'],
    ['pdf', 'Só PDF', 'DANFSe gerado do XML, sem captcha'],
  ];
  function formatoAtual() {
    const p = estado.prefs;
    if (p.xml && !p.pdf) return 'xml';
    if (p.pdf && !p.xml) return 'pdf';
    return 'ambos';
  }

  // ---------- Preferências ----------
  function carregarPrefs() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(['nfsePrefs'], (r) => {
          estado.prefs = { ...PREFS_PADRAO, ...(r && r.nfsePrefs) };
          if (!estado.prefs.xml && !estado.prefs.pdf) { estado.prefs.xml = true; estado.prefs.pdf = true; }
          resolve();
        });
      } catch (_) {
        resolve();
      }
    });
  }
  function salvarPrefs() {
    try { chrome.storage.local.set({ nfsePrefs: estado.prefs }); } catch (_) { /* ignora */ }
  }

  // ---------- DOM ----------
  const host = document.createElement('div');
  host.id = 'nfse-lote-root';
  const shadow = host.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(host);

  const ICON = {
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    xml: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m10 13-2 2 2 2M14 13l2 2-2 2"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>',
    both: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V6z"/><path d="M3 7v13a2 2 0 0 0 2 2h10"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>',
  };

  shadow.innerHTML = `<style>${window.__NFSE_LOTE_CSS__ || ''}</style>
    <button class="fab" part="fab" title="Baixar NFS-e em lote">${ICON.box}<span>Baixar em lote</span></button>
    <div class="overlay" hidden></div>
    <aside class="panel" hidden role="dialog" aria-label="Baixar NFS-e em lote">
      <header>
        <div class="brand"><div class="logo">${ICON.box}</div><div><strong>NFS-e em Lote</strong><small>Emissor Nacional · v${versaoExtensao()}</small></div></div>
        <button class="icon-btn fechar" title="Fechar">${ICON.close}</button>
      </header>
      <div class="body"></div>
    </aside>`;

  const $ = (s) => shadow.querySelector(s);
  const fab = $('.fab');
  const panel = $('.panel');
  const overlay = $('.overlay');
  const body = $('.body');

  function abrir() {
    estado.aberto = true;
    panel.hidden = false;
    overlay.hidden = false;
    requestAnimationFrame(() => panel.classList.add('open'));
    render();
  }
  function fechar() {
    if (estado.etapa === 'listando' || estado.etapa === 'baixando') {
      if (!confirmarInline()) return;
    }
    estado.aberto = false;
    panel.classList.remove('open');
    setTimeout(() => { panel.hidden = true; overlay.hidden = true; }, 200);
  }
  function confirmarInline() {
    // Fechar durante o processo apenas minimiza; o trabalho continua.
    return true;
  }

  fab.addEventListener('click', abrir);
  $('.fechar').addEventListener('click', fechar);
  overlay.addEventListener('click', fechar);

  // Abertura pelo popup da extensão
  try {
    chrome.runtime.onMessage.addListener((msg, _s, reply) => {
      if (msg && msg.tipo === 'abrir-painel') {
        abrir();
        reply({ ok: true, login: ehLogin });
      }
    });
  } catch (_) { /* ignora */ }

  // ---------- Renderização ----------
  function render() {
    if (ehLogin) {
      body.innerHTML = `
        <div class="empty">
          <div class="empty-icon warn">${ICON.alert}</div>
          <h3>Entre no Emissor Nacional</h3>
          <p>Faça login com seu <b>certificado digital</b> normalmente. Depois de entrar, o botão <b>Baixar em lote</b> fica disponível em qualquer página do Emissor.</p>
        </div>`;
      return;
    }
    const r = {
      config: renderConfig,
      listando: renderProgresso,
      lista: renderLista,
      baixando: renderProgresso,
      concluido: renderConcluido,
      verificacao: renderVerificacao,
      fimfila: renderFimFila,
      erro: renderErro,
    }[estado.etapa];
    r();
  }

  function stepper(ativo) {
    const passos = ['Período', 'Conferir', 'Baixar'];
    return `<ol class="stepper">${passos.map((p, i) => `<li class="${i < ativo ? 'done' : i === ativo ? 'active' : ''}"><span>${i < ativo ? ICON.check : i + 1}</span>${p}</li>`).join('')}</ol>`;
  }

  function renderConfig() {
    const p = estado.prefs;
    if (!estado.inicio || !estado.fim) {
      const per = periodoDoPreset(p.preset) || periodoDoPreset('mes-anterior');
      estado.inicio = iso(per[0]);
      estado.fim = iso(per[1]);
    }
    body.innerHTML = `
      ${stepper(0)}
      <section>
        <label class="lbl">Quais notas?</label>
        <div class="seg" data-campo="tipo">
          <button data-v="recebidas" class="${p.tipo === 'recebidas' ? 'on' : ''}">Recebidas</button>
          <button data-v="emitidas" class="${p.tipo === 'emitidas' ? 'on' : ''}">Emitidas</button>
        </div>
      </section>
      <section>
        <label class="lbl">Período</label>
        <div class="chips">
          ${[['mes-atual', 'Mês atual'], ['mes-anterior', 'Mês anterior'], ['3-meses', 'Últimos 3 meses'], ['ano', 'Este ano'], ['custom', 'Personalizado']]
            .map(([v, t]) => `<button class="chip ${p.preset === v ? 'on' : ''}" data-preset="${v}">${t}</button>`).join('')}
        </div>
        <div class="dates">
          <div><span>De</span><input type="date" id="dt-ini" value="${estado.inicio}" max="${iso(new Date())}"></div>
          <div><span>Até</span><input type="date" id="dt-fim" value="${estado.fim}" max="${iso(new Date())}"></div>
        </div>
        <p class="hint">Períodos maiores que 30 dias são consultados em partes automaticamente.</p>
      </section>
      <section>
        <label class="lbl">O período vale para…</label>
        <div class="seg" data-campo="modo">
          <button data-v="emissao" class="${p.modo !== 'competencia' ? 'on' : ''}">Data de emissão</button>
          <button data-v="competencia" class="${p.modo === 'competencia' ? 'on' : ''}">Competência</button>
        </div>
        <p class="hint">${p.modo === 'competencia'
          ? 'Traz as notas cuja <b>competência</b> (mês do serviço) cai nos meses do período, mesmo que tenham sido emitidas depois (por exemplo, nota de novembro emitida em dezembro).'
          : 'Traz só as notas emitidas entre as duas datas.'}</p>
      </section>
      ${estado.mensagem ? `<div class="alert">${ICON.alert}<span>${esc(estado.mensagem)}</span></div>` : ''}
      <footer><button class="btn primary" id="buscar">${ICON.search}Buscar notas</button></footer>`;

    body.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
      const campo = b.parentElement.dataset.campo || 'tipo';
      p[campo] = b.dataset.v; salvarPrefs(); renderConfig();
    }));
    body.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
      p.preset = b.dataset.preset;
      const per = periodoDoPreset(p.preset);
      if (per) { estado.inicio = iso(per[0]); estado.fim = iso(per[1]); }
      salvarPrefs(); renderConfig();
    }));
    const ini = $('#dt-ini');
    const fim = $('#dt-fim');
    [ini, fim].forEach((el) => el.addEventListener('change', () => {
      estado.inicio = ini.value; estado.fim = fim.value; p.preset = 'custom'; salvarPrefs();
      body.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.preset === 'custom'));
    }));
    $('#buscar').addEventListener('click', buscar);
  }

  function renderProgresso() {
    const listando = estado.etapa === 'listando';
    const pct = Math.round(estado.progresso.valor || 0);
    body.innerHTML = `
      ${stepper(listando ? 0 : 2)}
      <div class="progress-card">
        <div class="spinner"></div>
        <h3>${listando ? 'Buscando notas…' : 'Baixando arquivos…'}</h3>
        <p class="muted">${esc(estado.progresso.texto)}</p>
        ${listando ? '' : `<div class="bar"><div style="width:${pct}%"></div></div><div class="pct">${pct}%</div>`}
        <p class="hint">Pode continuar usando o computador. Não feche esta aba até terminar.</p>
      </div>
      <footer><button class="btn ghost" id="cancelar">Cancelar</button></footer>`;
    $('#cancelar').addEventListener('click', () => estado.controller && estado.controller.abort());
  }

  function atualizarProgresso(valor, texto) {
    estado.progresso = { valor, texto };
    const bar = body.querySelector('.bar > div');
    const pct = body.querySelector('.pct');
    const muted = body.querySelector('.progress-card .muted');
    if (bar) bar.style.width = `${Math.round(valor)}%`;
    if (pct) pct.textContent = `${Math.round(valor)}%`;
    if (muted) muted.textContent = texto;
  }

  function textoFontes() {
    const f = estado.fontes;
    if (!f) return '';
    const partes = [];
    if (f.portal != null) partes.push(`Emissor Nacional: ${f.portal}`);
    else partes.push('Emissor Nacional indisponível');
    if (f.adnExtras != null) partes.push(f.adnExtras ? `ADN: +${f.adnExtras} que não estavam no Emissor` : 'ADN: confere');
    else partes.push('ADN indisponível');
    const det = [f.portalErro, f.adnErro].filter(Boolean).map(esc).join(' · ');
    return `<p class="hint center" title="${det}">${partes.join(' · ')}</p>`;
  }

  // Ajudas curtas (explicações, sem ação automática).
  function ajudaA3() {
    return `<details class="ajuda"><summary>Uso token ou cartão (A3) e deu erro de certificado</summary>
      <p>Alguns tokens e cartões A3 não funcionam com o TLS 1.3 que o Chrome usa, e o Chrome mostra <b>ERR_SSL_CLIENT_AUTH_SIGNATURE_FAILED</b> ao abrir o servidor da API (adn.nfse.gov.br). Nessa situação a extensão não consegue entrar na API oficial.</p>
      <p><b>Solução temporária:</b> feche o Chrome e abra-o com a opção <code>--ssl-version-max=tls1.2</code> (por exemplo, no atalho do Chrome, no fim do campo "Destino").</p>
      <p><b>Solução definitiva:</b> usar certificado A1 (arquivo) ou uma mídia/token mais nova, compatível com TLS 1.3.</p></details>`;
  }
  function ajudaNotaFaltando() {
    return `<details class="ajuda"><summary>Faltou alguma nota?</summary>
      <p>Notas emitidas pelo sistema próprio da prefeitura podem não chegar ao portal nacional, e então não aparecem aqui nem nas APIs. Confira no sistema da prefeitura.</p>
      <p>Se você acessa com <b>procuração</b> (em nome de outra empresa), a API oficial ainda não funciona assim: para essas notas a extensão só consegue o que o portal mostrar, com o captcha manual.</p></details>`;
  }
  function textoPeriodo() {
    return estado.filtro && estado.filtro.modo === 'competencia'
      ? `Competência de ${fmtBR(estado.inicio).slice(3)} a ${fmtBR(estado.fim).slice(3)}`
      : `${fmtBR(estado.inicio)} a ${fmtBR(estado.fim)}`;
  }
  function avisoFiltro() {
    const f = estado.filtro;
    if (!f) return '';
    const partes = [];
    if (f.fora) partes.push(`${f.fora} nota(s) fora do período foram ignoradas.`);
    if (f.semCompetencia) partes.push(`${f.semCompetencia} nota(s) sem competência informada foram mantidas.`);
    return partes.length ? `<p class="hint center">${partes.join(' ')}</p>` : '';
  }
  function ajudaDaLista() {
    const f = estado.fontes;
    const erroCert = f && /certificado|ssl|tls|signature/i.test(`${f.adnErro || ''} ${f.portalErro || ''}`);
    return (erroCert ? ajudaA3() : '') + ajudaNotaFaltando();
  }

  function renderLista() {
    const notas = estado.notas;
    const total = notas.reduce((s, n) => s + (n.valor || 0), 0);
    const tipoTxt = estado.prefs.tipo === 'emitidas' ? 'emitidas' : 'recebidas';
    const pessoaTxt = estado.prefs.tipo === 'emitidas' ? 'Tomador' : 'Prestador';

    if (!notas.length) {
      body.innerHTML = `
        ${stepper(1)}
        <div class="empty">
          <div class="empty-icon">${ICON.search}</div>
          <h3>Nenhuma nota encontrada</h3>
          <p>Não há notas ${tipoTxt} ${estado.filtro && estado.filtro.modo === 'competencia' ? 'com competência entre' : 'entre'} <b>${fmtBR(estado.inicio)}</b> e <b>${fmtBR(estado.fim)}</b>.</p>
        </div>
        ${avisoFiltro()}${textoFontes()}${ajudaDaLista()}
        <footer><button class="btn ghost" id="voltar">${ICON.back}Alterar período</button></footer>`;
      $('#voltar').addEventListener('click', () => { estado.etapa = 'config'; render(); });
      return;
    }

    body.innerHTML = `
      ${stepper(1)}
      <div class="summary">
        <div><small>Notas ${tipoTxt}</small><strong>${notas.length}</strong></div>
        <div><small>Valor total</small><strong>${brl(total)}</strong></div>
      </div>
      <p class="muted center">${textoPeriodo()}</p>
      ${textoFontes()}${avisoFiltro()}
      <div class="table-wrap">
        <table>
          <thead><tr><th><input type="checkbox" id="sel-todas" checked></th><th>Data</th><th>${pessoaTxt}</th><th class="r">Valor</th></tr></thead>
          <tbody>
            ${notas.map((n, i) => `<tr>
              <td><input type="checkbox" class="sel" data-i="${i}" ${n._sel !== false ? 'checked' : ''}></td>
              <td class="nowrap">${esc(n.dataEmissao)}</td>
              <td><div class="nome" title="${esc(n.nome)}">${esc(n.nome || '—')}</div><small>${esc(n.cnpj)}</small></td>
              <td class="r nowrap">${n.valor != null ? brl(n.valor) : '—'}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      ${ajudaDaLista()}
      <section class="formatos">
        <label class="lbl">O que você quer baixar?</label>
        <div class="fmt-grid">
          ${FORMATOS.map(([v, t, d]) => `<button class="fmt ${formatoAtual() === v ? 'on' : ''}" data-fmt="${v}"><span class="fmt-ico">${v === 'pdf' ? ICON.pdf : v === 'xml' ? ICON.xml : ICON.both}</span><b>${t}</b><small>${d}</small></button>`).join('')}
        </div>
        <label class="check mini" ${formatoAtual() === 'ambos' ? '' : 'hidden'}><input type="checkbox" id="ck-pastas" ${estado.prefs.pastas ? 'checked' : ''}><span class="box">${ICON.check}</span><div><b>Separar XML e PDF em pastas</b></div></label>
      </section>
      <footer class="two">
        <button class="btn ghost" id="voltar">${ICON.back}Voltar</button>
        <button class="btn primary" id="baixar">${ICON.download}<span id="lbl-baixar"></span></button>
      </footer>`;

    const atualizarBotao = () => {
      const n = notas.filter((x) => x._sel !== false).length;
      const f = formatoAtual();
      $('#lbl-baixar').textContent = `${f === 'xml' ? 'Baixar XMLs' : f === 'pdf' ? 'Baixar PDFs' : 'Baixar XML + PDF'} (${n})`;
      $('#baixar').disabled = n === 0;
      $('#sel-todas').checked = n === notas.length;
      $('#sel-todas').indeterminate = n > 0 && n < notas.length;
    };
    body.querySelectorAll('.sel').forEach((c) => c.addEventListener('change', () => {
      notas[Number(c.dataset.i)]._sel = c.checked; atualizarBotao();
    }));
    $('#sel-todas').addEventListener('change', (e) => {
      notas.forEach((n) => { n._sel = e.target.checked; });
      body.querySelectorAll('.sel').forEach((c) => { c.checked = e.target.checked; });
      atualizarBotao();
    });
    $('#voltar').addEventListener('click', () => { estado.etapa = 'config'; render(); });
    body.querySelectorAll('.fmt').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.fmt;
      estado.prefs.xml = v !== 'pdf';
      estado.prefs.pdf = v !== 'xml';
      salvarPrefs();
      body.querySelectorAll('.fmt').forEach((x) => x.classList.toggle('on', x === b));
      body.querySelector('.check.mini').hidden = v !== 'ambos';
      atualizarBotao();
    }));
    $('#ck-pastas').addEventListener('change', (e) => { estado.prefs.pastas = e.target.checked; salvarPrefs(); });
    $('#baixar').addEventListener('click', baixar);
    atualizarBotao();
  }

  function renderConcluido() {
    const r = estado.resultado;
    body.innerHTML = `
      ${stepper(3)}
      <div class="empty">
        <div class="empty-icon ok">${ICON.check}</div>
        <h3>${r.interrompido ? 'ZIP salvo com o que já foi baixado' : 'Pronto! ZIP baixado'}</h3>
        <p><b>${r.baixadas - r.falhas - new Set(r.pendentesPortal.map((x) => x.chave)).size}</b> de <b>${r.total}</b> notas baixadas com sucesso.<br><span class="muted">${esc(r.arquivo)}</span></p>
        ${r.noPortal ? `<p class="hint">${r.noPortal} arquivo(s) foram baixados direto pelo portal e estão na pasta de Downloads, fora do ZIP.</p>` : ''}
        ${r.pendentesPortal.length ? `<div class="alert">${ICON.alert}<div><b>${r.pendentesPortal.length} arquivo(s) só existem no portal</b> (por exemplo, notas do sistema próprio da prefeitura, ou acesso por procuração), que pede um captcha para cada um. Eles não entraram no ZIP. Clique abaixo: esta mesma aba vai para a lista do portal, você resolve o "Sou humano" e a extensão segue para o próximo.</div></div>` : ''}
        ${r.sessaoExpirada ? `<p class="hint">A sessão do Emissor Nacional expirou no meio do lote, então o ZIP foi salvo com o que já tinha baixado. Entre de novo e use “Tentar só as que falharam”.</p>` : ''}
        ${r.falhas ? `<div class="alert">${ICON.alert}<div><b>${r.falhas} nota(s) com falha</b> (já tentei de novo automaticamente as que falharam por erro temporário). Motivos:<ul class="motivos">${r.motivos.slice(0, 4).map(([m, n]) => `<li>${esc(m)} <b>(${n}x)</b></li>`).join('')}</ul>Detalhes por nota no <b>resumo.csv</b> dentro do ZIP.</div></div>` : ''}
      </div>
      <footer class="two">
        <button class="btn ghost" id="novo">${ICON.back}Voltar ao início</button>
        <button class="btn primary" id="denovo">${ICON.download}Baixar o ZIP de novo</button>
      </footer>
      ${r.pendentesPortal.length ? `<footer><button class="btn primary" id="fila-portal">Baixar os ${r.pendentesPortal.length} no portal (nesta aba)</button></footer>` : ''}
      ${r.falhas && r.falharam && r.falharam.length ? `<footer><button class="btn ghost" id="so-falhas">${ICON.download}Tentar só as ${r.falharam.length} que falharam</button></footer>` : ''}`;
    $('#novo').addEventListener('click', voltarAoInicio);
    $('#denovo').addEventListener('click', () => salvarBlob(r.blob, r.arquivo));
    const filaBtn = $('#fila-portal');
    if (filaBtn) filaBtn.addEventListener('click', () => iniciarFilaPortal(r.pendentesPortal));
    const soFalhas = $('#so-falhas');
    if (soFalhas) soFalhas.addEventListener('click', () => baixar(r.falharam));
  }

  function versaoExtensao() {
    try { return chrome.runtime.getManifest().version; } catch (_) { return '?'; }
  }

  function renderVerificacao() {
    const v = estado.verificacao || {};
    body.innerHTML = `
      ${stepper(2)}
      <div class="empty">
        <div class="empty-icon warn">${ICON.alert}</div>
        <h3>Escolha o certificado digital</h3>
        <p>Os XMLs vêm da <b>API oficial do Sistema Nacional</b>, que usa o seu certificado digital (sem captcha). O Chrome ainda não apresentou o certificado para ela. O download está pausado em <b>${v.feitas || 0} de ${v.total || 0}</b> notas e continua de onde parou.</p>
      </div>
      <ol class="passos">
        <li>Clique em <b>Escolher certificado</b>.</li>
        <li>Na janela do Chrome, selecione o <b>certificado da empresa</b> e clique em OK.</li>
        <li>O download continua sozinho, nesta mesma aba.</li>
      </ol>
      ${v.detalhe ? `<p class="hint">Detalhe técnico: ${esc(v.detalhe)}</p>` : ''}
      ${ajudaA3()}
      <footer class="col">
        <button class="btn primary" id="abrir-verif">Escolher certificado</button>
        <button class="btn ghost" id="continuar">${ICON.download}Continuar download</button>
        <button class="btn link" id="parar">Parar e salvar o que já baixou</button>
      </footer>`;
    $('#abrir-verif').addEventListener('click', async () => {
      const b = $('#abrir-verif');
      b.disabled = true; b.textContent = 'Aguardando o certificado…';
      await pedirCertificado(true);
      responderVerificacao('continuar');
    });
    $('#continuar').addEventListener('click', () => responderVerificacao('continuar'));
    $('#parar').addEventListener('click', () => responderVerificacao('parar'));
  }

  // O portal não pode ser aberto dentro do painel (frame-ancestors 'none'), e a
  // extensão não abre outra aba: as notas que só existem no portal viram uma fila
  // no fim do lote, resolvida nesta mesma aba (a aba vai para a lista do portal,
  // o download é clicado e o captcha é do próprio portal). Veja frame.js.
  function iniciarFilaPortal(pendentes) {
    const itens = (pendentes || []).map((p) => ({ ...p, url: urlNotaNaLista(p, p.arq) })).filter((p) => p.url);
    if (!itens.length) return;
    chrome.storage.local.set({ filaPortal: { itens, total: itens.length, t: Date.now() } }, () => {
      location.href = itens[0].url;
      if (location.href.split('#')[0] === itens[0].url.split('#')[0]) location.reload();
    });
  }

  // Terminada a fila (frame.js), o painel reabre aqui com o resumo.
  function mostrarFimDaFila() {
    try {
      chrome.storage.local.get('portalFim', ({ portalFim }) => {
        if (!portalFim || Date.now() - portalFim.t > 10 * 60 * 1000) return;
        chrome.storage.local.remove('portalFim');
        estado.fimFila = portalFim;
        estado.etapa = 'fimfila';
        abrir();
      });
    } catch (_) { /* sem storage */ }
  }

  function renderFimFila() {
    const f = estado.fimFila || { feitos: 0, total: 0 };
    body.innerHTML = `
      <div class="empty">
        <div class="empty-icon ok">${ICON.check}</div>
        <h3>Notas do portal concluídas</h3>
        <p><b>${f.feitos}</b> de <b>${f.total}</b> arquivo(s) baixados direto pelo portal. Eles estão na pasta de Downloads, fora do ZIP, com o nome "Fornecedor - NFSe número".</p>
      </div>
      <footer><button class="btn primary" id="novo">${ICON.back}Voltar ao início</button></footer>`;
    $('#novo').addEventListener('click', voltarAoInicio);
  }

  function aguardarVerificacao(info) {
    return new Promise((resolve) => {
      estado.verificacao = { ...info, resolve };
      estado.etapa = 'verificacao';
      render();
    });
  }

  function responderVerificacao(acao) {
    const v = estado.verificacao;
    estado.verificacao = null;
    estado.etapa = 'baixando';
    render();
    if (v && v.resolve) v.resolve(acao);
  }

  function voltarAoInicio() {
    estado.etapa = 'config';
    estado.mensagem = '';
    estado.notas = [];
    estado.resultado = null;
    render();
  }

  function renderErro() {
    body.innerHTML = `
      <div class="empty">
        <div class="empty-icon warn">${ICON.alert}</div>
        <h3>Não foi possível concluir</h3>
        <p>${esc(estado.mensagem)}</p>
      </div>
      <footer><button class="btn primary" id="voltar">${ICON.back}Voltar ao início</button></footer>`;
    $('#voltar').addEventListener('click', voltarAoInicio);
  }

  function fmtBR(isoStr) {
    const [y, m, d] = (isoStr || '').split('-');
    return d ? `${d}/${m}/${y}` : '';
  }

  // Pede o certificado digital na própria aba: uma requisição para a SEFIN faz o
  // Chrome mostrar a janela de escolha do certificado aqui mesmo, sem abrir outra aba.
  // A resposta é ignorada (no-cors); o que importa é o Chrome guardar a escolha.
  let certificadoPedido = null;
  function pedirCertificado(forcar) {
    if (certificadoPedido && !forcar) return certificadoPedido;
    // Um pedido por host da API: é assim que o Chrome mostra a escolha do certificado
    // nesta aba e passa a usá-lo nas consultas da extensão (SEFIN e ADN).
    const tocar = (url) => fetch(url, { mode: 'no-cors', credentials: 'include', cache: 'no-store' }).then(() => true, () => false);
    certificadoPedido = tocar('https://sefin.nfse.gov.br/SefinNacional/nfse/')
      .then((ok) => tocar('https://adn.nfse.gov.br/contribuintes/DFe/0').then((ok2) => ok || ok2));
    return certificadoPedido;
  }

  // ---------- Ações ----------
  async function buscar() {
    estado.mensagem = '';
    if (!estado.inicio || !estado.fim) { estado.mensagem = 'Informe as datas de início e fim.'; return renderConfig(); }
    const ini = Core.parseISODate(estado.inicio);
    const fim = Core.parseISODate(estado.fim);
    if (ini > fim) { estado.mensagem = 'A data inicial é depois da data final.'; return renderConfig(); }

    const certificado = pedirCertificado();
    const janela = janelaDeBusca(ini, fim, estado.prefs.modo);
    estado.controller = new AbortController();
    estado.etapa = 'listando';
    estado.progresso = { valor: 0, texto: 'Consultando o Emissor Nacional e o ADN…' };
    estado.fontes = null;
    render();

    // Duas fontes em paralelo: a lista do Emissor Nacional e a distribuição do ADN
    // (com o certificado). Se uma falhar, a outra garante a lista.
    const doPortal = Core.listarNotas({
      tipo: estado.prefs.tipo,
      inicio: janela.ini,
      fim: janela.fim,
      signal: estado.controller.signal,
      onProgress: (p) => atualizarProgresso(0, `${p.periodo} · página ${p.pagina} · ${p.encontradas} nota(s) encontrada(s)`),
    });
    // Os CNPJs da outra parte (vistos na lista do portal) ajudam a reconhecer a própria empresa nos documentos do ADN
    const doAdn = certificado.then(() => doPortal.catch(() => [])).then((ns) =>
      listarAdn(iso(janela.ini), iso(janela.fim), estado.prefs.tipo, [...new Set((ns || []).map((n) => String(n.cnpj || '').replace(/\D/g, '')).filter(Boolean))]));
    const [rp, ra] = await Promise.allSettled([doPortal, doAdn]);
    try {
      if (rp.status === 'rejected' && rp.reason instanceof Core.CanceladoError) throw rp.reason;
      const adn = ra.status === 'fulfilled' && ra.value && ra.value.ok ? ra.value : null;
      if (rp.status === 'rejected' && !(adn && adn.notas.length)) throw rp.reason;
      const porChave = new Map();
      for (const n of rp.status === 'fulfilled' ? rp.value : []) porChave.set(n.chave, n);
      const portal = porChave.size;
      let extras = 0;
      for (const a of adn ? adn.notas : []) {
        const n = porChave.get(a.chave);
        if (n) {
          if (/cancel|substitu/i.test(a.situacao) && !/cancel|substitu/i.test(n.situacao || '')) n.situacao = a.situacao;
          continue;
        }
        porChave.set(a.chave, notaDoAdn(a));
        extras++;
      }
      estado.fontes = {
        portal: rp.status === 'fulfilled' ? portal : null,
        portalErro: rp.status === 'rejected' ? (rp.reason && rp.reason.message) || String(rp.reason) : '',
        adnExtras: adn ? extras : null,
        adnErro: adn ? '' : ra.status === 'fulfilled' ? (ra.value && ra.value.erro) || 'sem resposta' : String(ra.reason && ra.reason.message || ra.reason),
      };
      const filtrado = filtrarPeriodo([...porChave.values()], ini, fim, estado.prefs.modo);
      estado.filtro = { modo: estado.prefs.modo, fora: filtrado.fora, semCompetencia: filtrado.semCompetencia };
      estado.notas = filtrado.notas;
      estado.notas.sort((a, b) => dataNum(a.dataEmissao) - dataNum(b.dataEmissao));
      registrarNomes(estado.notas);
      estado.etapa = 'lista';
    } catch (e) {
      tratarErro(e);
    }
    render();
  }

  // Janela de consulta. Por emissão é o próprio período. Por competência, o portal e o ADN só
  // filtram pela data de emissão, então a busca começa no 1º dia do mês inicial e vai até
  // 60 dias depois do fim (notas de um mês emitidas depois); o resultado é filtrado em seguida.
  function janelaDeBusca(ini, fim, modo) {
    if (modo !== 'competencia') return { ini, fim };
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const fimMes = new Date(fim.getFullYear(), fim.getMonth() + 1, 0);
    const ate = new Date(fimMes.getFullYear(), fimMes.getMonth(), fimMes.getDate() + 60);
    return { ini: new Date(ini.getFullYear(), ini.getMonth(), 1), fim: ate > hoje ? hoje : ate };
  }

  // Garante que só ficam as notas do período escolhido (nada de fora, mesmo que o portal
  // ou o ADN tragam a mais). Devolve também quantas foram descartadas.
  function filtrarPeriodo(notas, ini, fim, modo) {
    const a = Number(iso(ini).replace(/-/g, ''));
    const b = Number(iso(fim).replace(/-/g, ''));
    let fora = 0;
    let semCompetencia = 0;
    const ficam = notas.filter((n) => {
      if (modo === 'competencia') {
        const m = String(n.competencia || '').match(/(\d{2})\/(\d{4})\s*$/);
        if (!m) { semCompetencia++; return true; } // sem competência informada: não perde a nota
        const v = Number(m[2] + m[1]);
        const ok = v >= Math.floor(a / 100) && v <= Math.floor(b / 100);
        if (!ok) fora++;
        return ok;
      }
      const d = dataNum(n.dataEmissao);
      if (!d) return true;
      const ok = d >= a && d <= b;
      if (!ok) fora++;
      return ok;
    });
    return { notas: ficam, fora, semCompetencia };
  }

  function dataNum(br) {
    const m = (br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? Number(m[3] + m[2] + m[1]) : 0;
  }

  async function baixar(lista) {
    const selecionadas = Array.isArray(lista) && lista.length
      ? lista
      : estado.notas.filter((n) => n._sel !== false);
    await pedirCertificado();
    estado.controller = new AbortController();
    estado.etapa = 'baixando';
    estado.progresso = { valor: 0, texto: `0 de ${selecionadas.length} notas` };
    render();
    try {
      const { blob, pendentesPortal, falhas, baixadas, interrompido, sessaoExpirada, noPortal, retentadas, motivos } = await Core.gerarZip({
        notas: selecionadas,
        xml: estado.prefs.xml,
        pdf: estado.prefs.pdf,
        separarPastas: estado.prefs.pastas && estado.prefs.xml && estado.prefs.pdf,
        signal: estado.controller.signal,
        aguardarVerificacao,
        adiarCaptcha: true,
        tipoNotas: estado.prefs.tipo,
        gerarPdfDoXml: window.NFSeDanfse ? (xml, op) => window.NFSeDanfse.gerar(xml, op) : null,
        baixarXmlApi: (chave) => new Promise((resolve) => {
          let resolvido = false;
          const terminar = (r) => { if (!resolvido) { resolvido = true; clearTimeout(limite); resolve(r); } };
          // Se o service worker não responder, a nota entra na retentativa
          // em vez de travar o lote esperando para sempre.
          const limite = setTimeout(() => terminar({
            ok: false,
            transitorio: true,
            erro: 'a API demorou demais para responder',
          }), 180000);
          try {
            chrome.runtime.sendMessage({ tipo: 'xml-api', chave }, (r) => {
              if (chrome.runtime.lastError) {
                terminar({ ok: false, transitorio: true, erro: chrome.runtime.lastError.message });
              } else {
                terminar(r || { ok: false, transitorio: true, erro: 'a API não respondeu' });
              }
            });
          } catch (e) {
            terminar({ ok: false, erro: 'extensão foi atualizada; recarregue a página' });
          }
        }),
        onProgress: (p) => {
          if (p.fase === 'baixando') {
            atualizarProgresso((p.feitas / p.total) * 95, `${p.feitas} de ${p.total} notas${p.pendentes ? ` · ${p.pendentes} para tentar de novo` : p.falhas ? ` · ${p.falhas} com falha` : ''}`);
          } else if (p.fase === 'retentando') {
            atualizarProgresso((p.feitas / p.total) * 95, `Tentando de novo ${p.pendentes} nota(s) que falharam…`);
          } else if (p.fase === 'compactando') {
            atualizarProgresso(95 + (p.percentual || 0) * 0.05, 'Gerando o arquivo ZIP…');
          }
        },
      });
      const fmt = formatoAtual();
      const arquivo = `NFSe_${estado.prefs.tipo}_${fmt === 'ambos' ? 'xml-pdf' : fmt}_${estado.inicio}_a_${estado.fim}.zip`;
      salvarBlob(blob, arquivo);
      estado.resultado = {
        blob, arquivo, pendentesPortal: pendentesPortal || [], falhas, total: selecionadas.length, baixadas, interrompido,
        sessaoExpirada, noPortal, retentadas, motivos,
        falharam: selecionadas.filter((n) => n.erros && n.erros.length),
      };
      estado.etapa = 'concluido';
    } catch (e) {
      tratarErro(e);
    }
    render();
  }

  function tratarErro(e) {
    if (e instanceof Core.CanceladoError) {
      estado.etapa = 'config';
      estado.mensagem = 'Operação cancelada.';
    } else if (e instanceof Core.SessaoExpiradaError) {
      estado.etapa = 'erro';
      estado.mensagem = 'Sua sessão no Emissor Nacional expirou. Atualize a página, entre de novo com o certificado digital e tente outra vez.';
    } else {
      estado.etapa = 'erro';
      estado.mensagem = `Erro: ${e && e.message ? e.message : e}. Verifique sua conexão e tente novamente.`;
      console.error('[NFS-e em Lote]', e);
    }
  }

  function salvarBlob(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---------- ADN (Ambiente de Dados Nacional) ----------
  function listarAdn(inicio, fim, tipo, outros) {
    return new Promise((resolve) => {
      const limite = setTimeout(() => resolve({ ok: false, erro: 'o ADN demorou para responder (a sincronização continua em segundo plano)' }), 120000);
      try {
        chrome.runtime.sendMessage({ tipo: 'adn-listar', inicio, fim, tipoNotas: tipo, outros }, (r) => {
          clearTimeout(limite);
          resolve(chrome.runtime.lastError ? { ok: false, erro: chrome.runtime.lastError.message } : r);
        });
      } catch (e) {
        clearTimeout(limite);
        resolve({ ok: false, erro: 'extensão foi atualizada; recarregue a página' });
      }
    });
  }

  function notaDoAdn(a) {
    const d = String(a.dhProc || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    const c = String(a.dCompet || '').match(/^(\d{4})-(\d{2})/);
    const doc = String(a.doc || '');
    return {
      chave: a.chave,
      xmlUrl: '',
      pdfUrl: '',
      dataEmissao: d ? `${d[3]}/${d[2]}/${d[1]}` : '',
      cnpj: doc.length === 14 ? doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : doc,
      nome: a.nome || '',
      competencia: c ? `${c[2]}/${c[1]}` : '',
      municipio: a.municipio || '',
      valor: Number.isFinite(a.valor) ? a.valor : null,
      situacao: a.situacao || '',
      fonte: 'adn',
    };
  }

  // Lista do portal filtrada no dia da nota, com a nota destacada (#nfse-nota=chave).
  // O download precisa ser clicado na própria lista: é ali que o portal mostra o hCaptcha.
  function urlNotaNaLista(nota, arq) {
    if (!nota || !nota.chave) return '';
    const m = String(nota.dataEmissao || '').match(/(\d{2})\/(\d{2})\/(\d{2,4})/);
    let ini, fim;
    if (m) {
      const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      ini = fim = new Date(ano, Number(m[2]) - 1, Number(m[1]));
    } else if (estado.inicio && estado.fim) {
      ini = Core.parseISODate(estado.inicio);
      fim = Core.parseISODate(estado.fim);
    } else return '';
    return `${Core.urlListagem(estado.prefs.tipo, ini, fim)}#nfse-nota=${nota.chave}&arq=${arq || 'pdf'}`;
  }


  // Guarda "chave -> Fornecedor - NFSe número" para o Chrome renomear os PDFs/XMLs
  // baixados direto no portal (que viriam com a chave de 50 dígitos no nome).
  function registrarNomes(notas) {
    const itens = (notas || []).filter((n) => n && n.chave).map((n) => [n.chave, Core.nomeBaseNota(n.nome || n.cnpj, '', n.chave)]);
    if (!itens.length) return;
    try { chrome.runtime.sendMessage({ tipo: 'nomes-download', itens }, () => void chrome.runtime.lastError); } catch (_) { /* extensão recarregada */ }
  }
  // A própria listagem aberta no portal também alimenta os nomes.
  try {
    if (/\/Notas\/(Recebidas|Emitidas)/i.test(location.pathname)) registrarNomes(Core.parseListagem(document.documentElement.outerHTML).notas);
  } catch (_) { /* página sem tabela */ }

  // Avisa antes de sair da página no meio do processo
  window.addEventListener('beforeunload', (ev) => {
    if (estado.etapa === 'listando' || estado.etapa === 'baixando') {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });

  mostrarFimDaFila();
  carregarPrefs().then(() => {
    // Abre automaticamente se a URL tiver #nfse-lote (atalho usado pelo popup)
    if (location.hash === '#nfse-lote') abrir();
  });
})();
