/*
 * Interface da extensão dentro do Emissor Nacional.
 * Cria um botão flutuante e um painel lateral (isolados em Shadow DOM para não
 * conflitar com o estilo do portal).
 */
(function () {
  'use strict';
  if (window.__nfseLoteCarregado) return;
  window.__nfseLoteCarregado = true;

  const Core = window.NFSeCore;
  const ehLogin = /\/EmissorNacional\/Login/i.test(location.pathname) || location.pathname.replace(/\/+$/, '') === '/EmissorNacional';

  const PREFS_PADRAO = { tipo: 'recebidas', xml: true, pdf: true, preset: 'mes-anterior', pastas: true };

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

  // ---------- Preferências ----------
  function carregarPrefs() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(['nfsePrefs'], (r) => {
          estado.prefs = { ...PREFS_PADRAO, ...(r && r.nfsePrefs) };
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
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>',
  };

  shadow.innerHTML = `<style>${window.__NFSE_LOTE_CSS__ || ''}</style>
    <button class="fab" part="fab" title="Baixar NFS-e em lote">${ICON.box}<span>Baixar em lote</span></button>
    <div class="overlay" hidden></div>
    <aside class="panel" hidden role="dialog" aria-label="Baixar NFS-e em lote">
      <header>
        <div class="brand"><div class="logo">${ICON.box}</div><div><strong>NFS-e em Lote</strong><small>Emissor Nacional</small></div></div>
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
        <label class="lbl">Arquivos no ZIP</label>
        <label class="check"><input type="checkbox" id="ck-xml" ${p.xml ? 'checked' : ''}><span class="box">${ICON.check}</span><div><b>XML</b><small>Arquivo oficial da nota, para importar no sistema contábil</small></div></label>
        <label class="check"><input type="checkbox" id="ck-pdf" ${p.pdf ? 'checked' : ''}><span class="box">${ICON.check}</span><div><b>PDF (DANFSe)</b><small>Documento para visualizar e imprimir</small></div></label>
        <label class="check"><input type="checkbox" id="ck-pastas" ${p.pastas ? 'checked' : ''}><span class="box">${ICON.check}</span><div><b>Separar em pastas</b><small>Coloca XML e PDF em pastas diferentes dentro do ZIP</small></div></label>
      </section>
      ${estado.mensagem ? `<div class="alert">${ICON.alert}<span>${esc(estado.mensagem)}</span></div>` : ''}
      <footer><button class="btn primary" id="buscar">${ICON.search}Buscar notas</button></footer>`;

    body.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
      p.tipo = b.dataset.v; salvarPrefs(); renderConfig();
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
    $('#ck-xml').addEventListener('change', (e) => { p.xml = e.target.checked; salvarPrefs(); });
    $('#ck-pdf').addEventListener('change', (e) => { p.pdf = e.target.checked; salvarPrefs(); });
    $('#ck-pastas').addEventListener('change', (e) => { p.pastas = e.target.checked; salvarPrefs(); });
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
          <p>Não há notas ${tipoTxt} entre <b>${fmtBR(estado.inicio)}</b> e <b>${fmtBR(estado.fim)}</b>.</p>
        </div>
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
      <p class="muted center">${fmtBR(estado.inicio)} a ${fmtBR(estado.fim)}</p>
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
      <footer class="two">
        <button class="btn ghost" id="voltar">${ICON.back}Voltar</button>
        <button class="btn primary" id="baixar">${ICON.download}<span id="lbl-baixar"></span></button>
      </footer>`;

    const atualizarBotao = () => {
      const n = notas.filter((x) => x._sel !== false).length;
      $('#lbl-baixar').textContent = `Baixar ZIP (${n})`;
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
    $('#baixar').addEventListener('click', baixar);
    atualizarBotao();
  }

  function renderConcluido() {
    const r = estado.resultado;
    body.innerHTML = `
      ${stepper(3)}
      <div class="empty">
        <div class="empty-icon ok">${ICON.check}</div>
        <h3>Pronto! ZIP baixado</h3>
        <p><b>${r.total - r.falhas}</b> de <b>${r.total}</b> notas baixadas com sucesso.<br><span class="muted">${esc(r.arquivo)}</span></p>
        ${r.falhas ? `<div class="alert">${ICON.alert}<span>${r.falhas} nota(s) tiveram algum arquivo com falha. Veja a coluna "Erros" no <b>resumo.csv</b> dentro do ZIP.</span></div>` : ''}
      </div>
      <footer class="two">
        <button class="btn ghost" id="novo">Nova busca</button>
        <button class="btn primary" id="denovo">${ICON.download}Baixar de novo</button>
      </footer>`;
    $('#novo').addEventListener('click', () => { estado.etapa = 'config'; estado.mensagem = ''; render(); });
    $('#denovo').addEventListener('click', () => salvarBlob(r.blob, r.arquivo));
  }

  function renderErro() {
    body.innerHTML = `
      <div class="empty">
        <div class="empty-icon warn">${ICON.alert}</div>
        <h3>Não foi possível concluir</h3>
        <p>${esc(estado.mensagem)}</p>
      </div>
      <footer><button class="btn primary" id="voltar">Tentar novamente</button></footer>`;
    $('#voltar').addEventListener('click', () => { estado.etapa = 'config'; estado.mensagem = ''; render(); });
  }

  function fmtBR(isoStr) {
    const [y, m, d] = (isoStr || '').split('-');
    return d ? `${d}/${m}/${y}` : '';
  }

  // ---------- Ações ----------
  async function buscar() {
    estado.mensagem = '';
    if (!estado.inicio || !estado.fim) { estado.mensagem = 'Informe as datas de início e fim.'; return renderConfig(); }
    const ini = Core.parseISODate(estado.inicio);
    const fim = Core.parseISODate(estado.fim);
    if (ini > fim) { estado.mensagem = 'A data inicial é depois da data final.'; return renderConfig(); }
    if (!estado.prefs.xml && !estado.prefs.pdf) { estado.mensagem = 'Escolha pelo menos um tipo de arquivo (XML ou PDF).'; return renderConfig(); }

    estado.controller = new AbortController();
    estado.etapa = 'listando';
    estado.progresso = { valor: 0, texto: 'Consultando o Emissor Nacional…' };
    render();
    try {
      estado.notas = await Core.listarNotas({
        tipo: estado.prefs.tipo,
        inicio: ini,
        fim,
        signal: estado.controller.signal,
        onProgress: (p) => atualizarProgresso(0, `${p.periodo} · página ${p.pagina} · ${p.encontradas} nota(s) encontrada(s)`),
      });
      estado.notas.sort((a, b) => dataNum(a.dataEmissao) - dataNum(b.dataEmissao));
      estado.etapa = 'lista';
    } catch (e) {
      tratarErro(e);
    }
    render();
  }

  function dataNum(br) {
    const m = (br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? Number(m[3] + m[2] + m[1]) : 0;
  }

  async function baixar() {
    const selecionadas = estado.notas.filter((n) => n._sel !== false);
    estado.controller = new AbortController();
    estado.etapa = 'baixando';
    estado.progresso = { valor: 0, texto: `0 de ${selecionadas.length} notas` };
    render();
    try {
      const { blob, falhas } = await Core.gerarZip({
        notas: selecionadas,
        xml: estado.prefs.xml,
        pdf: estado.prefs.pdf,
        separarPastas: estado.prefs.pastas,
        signal: estado.controller.signal,
        onProgress: (p) => {
          if (p.fase === 'baixando') {
            atualizarProgresso((p.feitas / p.total) * 95, `${p.feitas} de ${p.total} notas${p.falhas ? ` · ${p.falhas} com falha` : ''}`);
          } else if (p.fase === 'compactando') {
            atualizarProgresso(95 + (p.percentual || 0) * 0.05, 'Gerando o arquivo ZIP…');
          }
        },
      });
      const arquivo = `NFSe_${estado.prefs.tipo}_${estado.inicio}_a_${estado.fim}.zip`;
      salvarBlob(blob, arquivo);
      estado.resultado = { blob, arquivo, falhas, total: selecionadas.length };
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

  // Avisa antes de sair da página no meio do processo
  window.addEventListener('beforeunload', (ev) => {
    if (estado.etapa === 'listando' || estado.etapa === 'baixando') {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });

  carregarPrefs().then(() => {
    // Abre automaticamente se a URL tiver #nfse-lote (atalho usado pelo popup)
    if (location.hash === '#nfse-lote') abrir();
  });
})();
