/* Gerador de currículo: tudo roda no navegador. Rascunho só no localStorage; PDF pelo diálogo de impressão (texto selecionável). */
(() => {
  'use strict';

  const KEY = 'pn-curriculo-v1';
  const COLORS = ['#13795b', '#1f4e8c', '#7a1f3d', '#2b2b2b', '#b35a00', '#5b3a9b', '#0b7285', '#8a1c1c'];
  const FONTS = {
    sans: { label: 'Sem serifa (Arial)', css: "Arial, 'Liberation Sans', Helvetica, sans-serif" },
    humanist: { label: 'Moderna (Calibri)', css: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif" },
    serif: { label: 'Serifada (Georgia)', css: "Georgia, 'DejaVu Serif', 'Times New Roman', serif" },
    classic: { label: 'Clássica (Times)', css: "'Times New Roman', Times, 'Liberation Serif', serif" }
  };
  const SIZES = { p: '9.5pt', m: '10.5pt', g: '11.5pt' };
  const TEMPLATES = {
    ats: 'ATS, uma coluna',
    classico: 'Clássico',
    moderno: 'Moderno, barra lateral',
    minimalista: 'Minimalista',
    foto: 'Com foto',
    primeiro: 'Primeiro emprego'
  };
  const PHOTO_TPLS = ['moderno', 'foto', 'primeiro'];
  const LEVELS = ['Básico', 'Intermediário', 'Avançado', 'Fluente', 'Nativo'];
  const STD_TITLES = {
    summary: 'Objetivo e resumo',
    experience: 'Experiência profissional',
    education: 'Formação acadêmica',
    courses: 'Cursos e certificações',
    languages: 'Idiomas',
    skills: 'Habilidades'
  };
  const FIELDS = {
    experience: [
      ['role', 'Cargo', 'Analista administrativo'], ['company', 'Empresa', 'Nome da empresa'],
      ['place', 'Cidade/UF', 'São Paulo, SP'], ['start', 'Início', 'mar/2021'], ['end', 'Fim', 'Atual'],
      ['desc', 'Atividades e resultados', 'Uma linha por item; comece com - para virar marcador', 'area']
    ],
    education: [
      ['course', 'Curso ou formação', 'Administração (Bacharelado)'], ['school', 'Instituição', 'Universidade'],
      ['start', 'Início', '2017'], ['end', 'Conclusão', '2020 ou Cursando'],
      ['desc', 'Observações (opcional)', 'TCC, destaques, média', 'area']
    ],
    courses: [
      ['name', 'Curso ou certificação', 'Excel avançado'], ['school', 'Instituição', 'Nome da instituição'],
      ['year', 'Ano', '2024'], ['hours', 'Carga horária', '40 horas']
    ],
    languages: [['name', 'Idioma', 'Inglês'], ['level', 'Nível', '', 'level']]
  };
  const NEW_ITEM = {
    experience: { role: '', company: '', place: '', start: '', end: '', desc: '' },
    education: { course: '', school: '', start: '', end: '', desc: '' },
    courses: { name: '', school: '', year: '', hours: '' },
    languages: { name: '', level: 'Intermediário' }
  };

  const uid = () => Math.random().toString(36).slice(2, 8);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const str = (v, max = 4000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);

  /* ---------- Dados ---------- */
  function emptyData() {
    return {
      tpl: 'moderno', color: COLORS[0], font: 'sans', size: 'm', two: false,
      p: { name: '', role: '', email: '', phone: '', city: '', linkedin: '', site: '', extra: '', photo: '' },
      sections: [
        { id: 'summary', type: 'summary', title: STD_TITLES.summary, on: true, text: '' },
        { id: 'experience', type: 'experience', title: STD_TITLES.experience, on: true, items: [] },
        { id: 'education', type: 'education', title: STD_TITLES.education, on: true, items: [] },
        { id: 'courses', type: 'courses', title: STD_TITLES.courses, on: true, items: [] },
        { id: 'languages', type: 'languages', title: STD_TITLES.languages, on: true, items: [] },
        { id: 'skills', type: 'skills', title: STD_TITLES.skills, on: true, text: '' }
      ]
    };
  }

  function sampleData() {
    const d = emptyData();
    d.p = {
      name: 'Mariana Souza Albuquerque', role: 'Analista administrativa', email: 'mariana.albuquerque@email.com.br',
      phone: '(11) 98765-4321', city: 'São Paulo, SP', linkedin: 'linkedin.com/in/marianaalbuquerque', site: '', extra: 'CNH categoria B', photo: ''
    };
    const set = (id, patch) => Object.assign(d.sections.find((s) => s.id === id), patch);
    set('summary', {
      text: 'Profissional com mais de 5 anos na área administrativa e financeira, com experiência em contas a pagar e a receber, conciliação bancária e emissão de notas fiscais. Busco atuar como analista administrativa em uma empresa onde possa contribuir com organização de processos e redução de erros.'
    });
    set('experience', {
      items: [
        {
          id: uid(), role: 'Analista administrativa', company: 'Comercial Horizonte Ltda.', place: 'São Paulo, SP', start: 'mar/2022', end: 'Atual',
          desc: '- Responsável por contas a pagar e a receber, com média de 450 lançamentos por mês.\n- Reduzi em 30% os erros de conciliação bancária ao criar uma planilha de conferência diária.\n- Emissão e escrituração de notas fiscais de entrada e saída no sistema ERP.\n- Atendimento a fornecedores e apoio à contabilidade externa no fechamento mensal.'
        },
        {
          id: uid(), role: 'Assistente administrativa', company: 'Distribuidora Vale Verde', place: 'Guarulhos, SP', start: 'fev/2019', end: 'fev/2022',
          desc: '- Controle de estoque e conferência de recebimentos.\n- Organização de arquivos físicos e digitais, com redução de 40% no tempo de busca de documentos.\n- Apoio à equipe comercial na emissão de pedidos e orçamentos.'
        },
        {
          id: uid(), role: 'Jovem aprendiz', company: 'Escritório Contábil Ribeiro', place: 'São Paulo, SP', start: 'jan/2017', end: 'dez/2018',
          desc: 'Rotinas de escritório, digitalização de documentos e apoio no atendimento aos clientes.'
        }
      ]
    });
    set('education', {
      items: [
        { id: uid(), course: 'Administração (Bacharelado)', school: 'Universidade Paulista', start: '2018', end: '2022', desc: '' },
        { id: uid(), course: 'Ensino médio', school: 'E.E. Prof. Antônio Carlos', start: '2014', end: '2016', desc: '' }
      ]
    });
    set('courses', {
      items: [
        { id: uid(), name: 'Excel avançado (tabelas dinâmicas e macros)', school: 'Fundação Bradesco', year: '2023', hours: '40 horas' },
        { id: uid(), name: 'Rotinas fiscais e emissão de NF-e', school: 'SENAC', year: '2021', hours: '30 horas' }
      ]
    });
    set('languages', { items: [{ id: uid(), name: 'Português', level: 'Nativo' }, { id: uid(), name: 'Inglês', level: 'Intermediário' }, { id: uid(), name: 'Espanhol', level: 'Básico' }] });
    set('skills', { text: 'Excel, Pacote Office, ERP (Totvs e Bling), Conciliação bancária, Emissão de notas fiscais, Organização, Comunicação, Trabalho em equipe' });
    return d;
  }

  // Contatos do exemplo que sobraram num currículo com outro nome: a página avisa antes de baixar.
  const CONTACT_LABELS = { email: 'o e-mail', phone: 'o telefone', linkedin: 'o LinkedIn' };
  function sampleLeftovers(d) {
    const sample = sampleData().p;
    if (d.p.name.trim() === sample.name) return [];
    return Object.keys(CONTACT_LABELS).filter((k) => d.p[k].trim() === sample[k]);
  }
  // Nada digitado ainda (só modelo, cor e fonte podem ter mudado).
  function isBlank(d) {
    return !Object.values(d.p).some((v) => String(v).trim())
      && d.sections.every((s) => !String(s.text || '').trim() && !(s.items && s.items.length) && s.type !== 'custom');
  }

  function normalize(raw) {
    const base = emptyData();
    if (!raw || typeof raw !== 'object') return base;
    const d = base;
    if (TEMPLATES[raw.tpl]) d.tpl = raw.tpl;
    if (/^#[0-9a-f]{6}$/i.test(raw.color || '')) d.color = raw.color.toLowerCase();
    if (FONTS[raw.font]) d.font = raw.font;
    if (SIZES[raw.size]) d.size = raw.size;
    d.two = raw.two === true;
    const p = raw.p && typeof raw.p === 'object' ? raw.p : {};
    Object.keys(d.p).forEach((k) => { d.p[k] = str(p[k], k === 'photo' ? 600000 : 300); });
    if (!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(d.p.photo)) d.p.photo = '';
    if (Array.isArray(raw.sections)) {
      const out = [];
      const seen = new Set();
      raw.sections.slice(0, 30).forEach((s) => {
        if (!s || typeof s !== 'object') return;
        const type = ['summary', 'experience', 'education', 'courses', 'languages', 'skills', 'custom'].includes(s.type) ? s.type : null;
        if (!type) return;
        let id = str(s.id, 20).replace(/[^a-z0-9_-]/gi, '') || uid();
        if (seen.has(id)) id = uid();
        seen.add(id);
        const sec = { id, type, title: str(s.title, 80) || STD_TITLES[type] || 'Seção', on: s.on !== false };
        if (FIELDS[type]) {
          const keys = FIELDS[type].map((f) => f[0]);
          sec.items = (Array.isArray(s.items) ? s.items : []).slice(0, 60).map((it) => {
            const o = { id: uid() };
            keys.forEach((k) => { o[k] = str(it && it[k], k === 'desc' ? 3000 : 200); });
            return o;
          });
        } else {
          sec.text = str(s.text, 6000);
        }
        out.push(sec);
      });
      // Seções padrão que faltarem voltam ocultas, para não sumirem do editor.
      Object.keys(STD_TITLES).forEach((t) => {
        if (!out.some((s) => s.type === t)) {
          const blank = emptyData().sections.find((s) => s.type === t);
          blank.on = false;
          out.push(blank);
        }
      });
      d.sections = out;
    }
    return d;
  }

  /* ---------- Renderização do currículo ---------- */
  function fmt(text) {
    const lines = str(text, 6000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let html = '';
    let list = false;
    lines.forEach((l) => {
      const m = l.match(/^[-•*–]\s+(.*)$/);
      if (m) {
        if (!list) { html += '<ul>'; list = true; }
        html += `<li>${esc(m[1])}</li>`;
      } else {
        if (list) { html += '</ul>'; list = false; }
        html += `<p>${esc(l)}</p>`;
      }
    });
    if (list) html += '</ul>';
    return html;
  }
  const joinDot = (arr) => arr.filter((x) => x && String(x).trim()).map(esc).join(' · ');
  const range = (a, b) => [a, b].filter((x) => x && x.trim()).map(esc).join(' – ');
  const hasText = (v) => !!(v && v.trim());

  function contactItems(p) {
    return [
      ['Telefone', p.phone], ['E-mail', p.email], ['Cidade', p.city], ['LinkedIn', p.linkedin], ['Site', p.site], ['Mais', p.extra]
    ].filter((c) => hasText(c[1]));
  }

  function secBody(s) {
    if (s.type === 'summary' || s.type === 'custom') return hasText(s.text) ? `<div class="cv-desc">${fmt(s.text)}</div>` : '';
    if (s.type === 'skills') {
      const parts = s.text.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
      return parts.length ? `<ul class="cv-tags">${parts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    }
    if (s.type === 'languages') {
      const it = s.items.filter((i) => hasText(i.name));
      return it.length ? `<ul class="cv-langs">${it.map((i) => `<li><b>${esc(i.name)}</b>${hasText(i.level) ? ` <span>${esc(i.level)}</span>` : ''}</li>`).join('')}</ul>` : '';
    }
    if (s.type === 'experience') {
      return s.items.filter((i) => hasText(i.role) || hasText(i.company)).map((i) =>
        `<article class="cv-item"><div class="cv-row"><b class="cv-t">${esc(i.role)}</b><span class="cv-date">${range(i.start, i.end)}</span></div>` +
        `${joinDot([i.company, i.place]) ? `<div class="cv-sub">${joinDot([i.company, i.place])}</div>` : ''}${hasText(i.desc) ? `<div class="cv-desc">${fmt(i.desc)}</div>` : ''}</article>`).join('');
    }
    if (s.type === 'education') {
      return s.items.filter((i) => hasText(i.course) || hasText(i.school)).map((i) =>
        `<article class="cv-item"><div class="cv-row"><b class="cv-t">${esc(i.course)}</b><span class="cv-date">${range(i.start, i.end)}</span></div>` +
        `${hasText(i.school) ? `<div class="cv-sub">${esc(i.school)}</div>` : ''}${hasText(i.desc) ? `<div class="cv-desc">${fmt(i.desc)}</div>` : ''}</article>`).join('');
    }
    if (s.type === 'courses') {
      return s.items.filter((i) => hasText(i.name)).map((i) =>
        `<article class="cv-item cv-item-sm"><div class="cv-row"><b class="cv-t">${esc(i.name)}</b><span class="cv-date">${esc(i.year)}</span></div>` +
        `${joinDot([i.school, i.hours]) ? `<div class="cv-sub">${joinDot([i.school, i.hours])}</div>` : ''}</article>`).join('');
    }
    return '';
  }
  function secHtml(s) {
    const body = secBody(s);
    if (!body) return '';
    return `<section class="cv-sec cv-sec-${s.type}"><h2>${esc(s.title)}</h2>${body}</section>`;
  }

  const BASE_PT = { p: 9.5, m: 10.5, g: 11.5 };
  const MIN_PT = 8;
  const fsFor = (d, k) => `${(BASE_PT[d.size] * k).toFixed(2)}pt`;

  function lum(hex) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  }

  function renderResume(d, k = 1) {
    const p = d.p;
    const photo = p.photo && PHOTO_TPLS.includes(d.tpl) ? `<img class="cv-photo" src="${esc(p.photo)}" alt="" />` : '';
    const on = lum(d.color) > 0.42 ? '#14201c' : '#ffffff';
    const sections = d.sections.filter((s) => s.on);
    const nameHtml = `<h1 class="cv-name">${hasText(p.name) ? esc(p.name) : 'Seu nome'}</h1>${hasText(p.role) ? `<p class="cv-role">${esc(p.role)}</p>` : ''}`;
    const contacts = contactItems(p);
    let body;
    if (d.tpl === 'moderno') {
      const side = sections.filter((s) => s.type === 'skills' || s.type === 'languages').map(secHtml).join('');
      const main = sections.filter((s) => s.type !== 'skills' && s.type !== 'languages').map(secHtml).join('');
      body = `<div class="cv-two"><aside class="cv-side">${photo}<section class="cv-sec"><h2>Contato</h2><ul class="cv-contact">${contacts.map((c) => `<li><small>${c[0]}</small>${esc(c[1])}</li>`).join('')}</ul></section>${side}</aside><div class="cv-main"><header class="cv-head">${nameHtml}</header>${main}</div></div>`;
    } else {
      const list = `<ul class="cv-contact">${contacts.map((c) => `<li>${esc(c[1])}</li>`).join('')}</ul>`;
      const head = (d.tpl === 'foto' || d.tpl === 'primeiro') && photo
        ? `<header class="cv-head cv-head-photo">${photo}<div>${nameHtml}${list}</div></header>`
        : `<header class="cv-head">${nameHtml}${list}</header>`;
      body = `<div class="cv-one">${head}${sections.map(secHtml).join('')}</div>`;
    }
    return `<div class="cv-root tpl-${d.tpl}" style="--a:${d.color};--on:${on};--cv-font:${FONTS[d.font].css};--cv-fs:${fsFor(d, k)}"><div class="cv-bg"></div>` +
      `<table class="cv-sheet"><thead><tr><td><div class="cv-sp"></div></td></tr></thead><tbody><tr><td>${body}</td></tr></tbody><tfoot><tr><td><div class="cv-sp"></div></td></tr></tfoot></table></div>`;
  }

  /* ---------- Estado e interface ---------- */
  let S;
  const $ = (id) => document.getElementById(id);
  let saveTimer = null;
  const openSec = new Set(['summary', 'experience']);

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? normalize(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }
  function saveNow() {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
      $('cv-saved').textContent = `Rascunho salvo neste navegador às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`;
    } catch (e) {
      $('cv-saved').textContent = 'Não foi possível salvar o rascunho (armazenamento cheio ou bloqueado). Use "Exportar JSON".';
    }
  }
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
  function status(msg, kind) {
    const el = $('tool-status');
    el.textContent = msg;
    el.className = `tool-status${kind ? ` is-${kind}` : ''}`;
  }

  function fitPreview() {
    const stage = $('cv-stage');
    const sheet = $('cv-preview');
    const w = stage.clientWidth;
    const mm = 96 / 25.4;
    const scale = Math.min(1, w / (210 * mm));
    sheet.style.transform = `scale(${scale})`;
    stage.style.height = `${sheet.offsetHeight * scale}px`;
  }

  const MM = 96 / 25.4;
  const pagesOf = (h) => Math.max(1, Math.ceil((h - 28 * MM) / (269 * MM) - 0.02));
  let measureEl = null;
  function measurePages(k) {
    if (!measureEl) {
      measureEl = document.createElement('div');
      measureEl.setAttribute('aria-hidden', 'true');
      measureEl.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none;width:210mm';
      document.body.appendChild(measureEl);
    }
    measureEl.innerHTML = renderResume(shown, k);
    // margem de segurança de 1,5%: itens não se partem entre páginas, então caber "raspando" no preview pode virar 2 páginas no PDF
    return Math.max(1, Math.ceil((measureEl.offsetHeight - 28 * MM) / (269 * MM * 0.985)));
  }
  // Maior escala (entre o mínimo legível e 100%) que faz o texto caber no alvo de páginas.
  function fitScale() {
    const target = S.two ? 2 : 1;
    const kMin = Math.min(1, MIN_PT / BASE_PT[S.size]);
    if (measurePages(1) <= target) return { k: 1, pages: measurePages(1), target, fits: true };
    if (measurePages(kMin) > target) return { k: kMin, pages: measurePages(kMin), target, fits: false };
    let lo = kMin, hi = 1;
    for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (measurePages(mid) <= target) lo = mid; else hi = mid; }
    return { k: lo, pages: measurePages(lo), target, fits: true };
  }

  function drawGuides(sheet, info) {
    // Aproximação das quebras de página: cada página útil tem 297 - 2 x 14 mm.
    const useful = 269 * MM;
    const pages = pagesOf(sheet.offsetHeight);
    const info2 = info || { k: 1, fits: true, target: 1 };
    const pct = Math.round(info2.k * 100);
    $('cv-pages').textContent = `≈ ${pages} ${pages === 1 ? 'página' : 'páginas'} A4${info2.k < 0.995 ? ` · texto a ${pct}%` : ''}`;
    const warn = $('cv-fit-warn');
    warn.hidden = info2.fits;
    if (!info2.fits) {
      warn.textContent = info2.target === 1
        ? `O conteúdo não cabe em uma folha A4 nem com o menor texto legível (${MIN_PT} pt), e ficou com ${pages} páginas. Para encurtar: deixe só as 3 ou 4 últimas experiências, resuma cada uma em 2 ou 3 linhas, remova cursos antigos e esconda seções que não ajudam na vaga. Se preferir, marque "Permitir 2 páginas".`
        : `O conteúdo passa de 2 páginas mesmo com o menor texto legível. Resuma as experiências mais antigas e remova itens que não ajudam na vaga.`;
    }
    sheet.querySelectorAll('.cv-guide').forEach((g) => g.remove());
    for (let k = 1; k < pages; k++) {
      const g = document.createElement('div');
      g.className = 'cv-guide';
      g.style.top = `${14 * MM + useful * k}px`;
      g.setAttribute('data-label', `Fim da página ${k} (aproximado)`);
      sheet.appendChild(g);
    }
  }

  // Formulário vazio: a prévia mostra o exemplo inteiro, só para ver o modelo. O que é baixado é sempre o que foi digitado.
  function previewData() {
    if (!isBlank(S)) return S;
    const d = sampleData();
    ['tpl', 'color', 'font', 'size', 'two'].forEach((k) => { d[k] = S[k]; });
    return d;
  }

  let shown;
  let fitK = 1;
  let fitInfo = { k: 1, fits: true, target: 1 };
  function paint() {
    shown = previewData();
    const isSample = shown !== S;
    const fit = fitScale();
    fitK = fit.k;
    fitInfo = fit;
    const html = renderResume(shown, fit.k);
    $('cv-preview').innerHTML = html;
    $('cv-print-root').innerHTML = isSample ? '' : html;
    $('cv-sample-note').hidden = !isSample;
    $('cv-stage').classList.toggle('is-sample', isSample);
    drawGuides($('cv-preview'), fit);
    fitPreview();
    document.querySelectorAll('[data-tpl]').forEach((b) => { const on = b.dataset.tpl === S.tpl; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
    document.querySelectorAll('[data-color]').forEach((b) => { const on = b.dataset.color === S.color; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
    $('cv-color').value = S.color;
    $('cv-font').value = S.font;
    $('cv-size').value = S.size;
    $('cv-two').checked = S.two;
    $('cv-photo-note').hidden = PHOTO_TPLS.includes(S.tpl);
    $('cv-ats-note').hidden = S.tpl !== 'ats';
  }
  function changed() { paint(); scheduleSave(); }

  function secCard(s, idx, total) {
    const isStd = !!STD_TITLES[s.id] && s.id === s.type;
    const open = openSec.has(s.id);
    let inner = '';
    if (FIELDS[s.type]) {
      inner = s.items.map((it, i) => {
        const fields = FIELDS[s.type].map(([k, label, ph, kind]) => {
          const wide = kind === 'area' || k === 'role' || k === 'course' || k === 'name' && s.type !== 'languages';
          let control;
          if (kind === 'area') control = `<textarea rows="4" data-sid="${s.id}" data-i="${i}" data-f="${k}" placeholder="${esc(ph)}">${esc(it[k])}</textarea>`;
          else if (kind === 'level') control = `<select data-sid="${s.id}" data-i="${i}" data-f="${k}">${LEVELS.map((l) => `<option${l === it[k] ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
          else control = `<input type="text" data-sid="${s.id}" data-i="${i}" data-f="${k}" value="${esc(it[k])}" placeholder="${esc(ph)}" autocomplete="off" />`;
          return `<label class="tool-field${wide ? ' full' : ''}"><span>${label}</span>${control}</label>`;
        }).join('');
        return `<div class="cvb-item"><div class="cvb-item-bar"><b>Item ${i + 1}</b><span><button type="button" class="cvb-mini" data-act="iup" data-sid="${s.id}" data-i="${i}" aria-label="Subir item" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="cvb-mini" data-act="idown" data-sid="${s.id}" data-i="${i}" aria-label="Descer item" ${i === s.items.length - 1 ? 'disabled' : ''}>↓</button><button type="button" class="cvb-mini cvb-del" data-act="idel" data-sid="${s.id}" data-i="${i}" aria-label="Remover item">Remover</button></span></div><div class="tool-form-grid">${fields}</div></div>`;
      }).join('') + `<button type="button" class="tool-secondary cvb-add" data-act="iadd" data-sid="${s.id}">+ Adicionar ${s.type === 'experience' ? 'experiência' : s.type === 'education' ? 'formação' : s.type === 'courses' ? 'curso' : 'idioma'}</button>`;
    } else {
      const ph = s.type === 'summary' ? 'Resuma quem você é, sua experiência e o que procura, em 2 a 4 linhas.' : s.type === 'skills' ? 'Separe por vírgula ou uma por linha. Ex.: Excel, Atendimento ao cliente, Pacote Office' : 'Escreva o texto. Linhas começando com - viram marcadores.';
      inner = `<label class="tool-field"><span>${s.type === 'skills' ? 'Habilidades' : 'Texto'}</span><textarea rows="${s.type === 'skills' ? 3 : 5}" data-sid="${s.id}" data-f="text" placeholder="${esc(ph)}">${esc(s.text)}</textarea></label>`;
    }
    return `<div class="cvb-sec${s.on ? '' : ' is-off'}" data-card="${s.id}">
      <div class="cvb-sec-head">
        <button type="button" class="cvb-fold" data-act="fold" data-sid="${s.id}" aria-expanded="${open}" aria-label="Abrir ou fechar a seção">${open ? '▾' : '▸'}</button>
        <input class="cvb-title" type="text" data-sid="${s.id}" data-f="title" value="${esc(s.title)}" aria-label="Título da seção" maxlength="80" />
        <label class="cvb-show"><input type="checkbox" data-sid="${s.id}" data-f="on"${s.on ? ' checked' : ''} /> Mostrar</label>
        <span class="cvb-ctrls"><button type="button" class="cvb-mini" data-act="sup" data-sid="${s.id}" aria-label="Subir seção" ${idx === 0 ? 'disabled' : ''}>↑</button><button type="button" class="cvb-mini" data-act="sdown" data-sid="${s.id}" aria-label="Descer seção" ${idx === total - 1 ? 'disabled' : ''}>↓</button>${isStd ? '' : `<button type="button" class="cvb-mini cvb-del" data-act="sdel" data-sid="${s.id}" aria-label="Remover seção">✕</button>`}</span>
      </div>
      <div class="cvb-sec-body"${open ? '' : ' hidden'}>${inner}</div>
    </div>`;
  }
  function buildSections() {
    const total = S.sections.length;
    $('cv-sections').innerHTML = S.sections.map((s, i) => secCard(s, i, total)).join('');
  }
  function buildPersonal() {
    document.querySelectorAll('[data-p]').forEach((el) => { el.value = S.p[el.dataset.p] || ''; });
    $('cv-photo-preview').innerHTML = S.p.photo ? `<img src="${esc(S.p.photo)}" alt="Foto escolhida" />` : '';
    $('cv-photo-remove').hidden = !S.p.photo;
  }
  function buildAll() { buildPersonal(); buildSections(); paint(); }

  function findSec(id) { return S.sections.find((s) => s.id === id); }
  function move(arr, i, dir) {
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  function onInput(e) {
    const t = e.target;
    if (t.dataset.p) { S.p[t.dataset.p] = t.value; changed(); return; }
    if (t.dataset.sid) {
      const s = findSec(t.dataset.sid);
      if (!s) return;
      const f = t.dataset.f;
      if (f === 'on') { s.on = t.checked; t.closest('.cvb-sec').classList.toggle('is-off', !s.on); }
      else if (t.dataset.i !== undefined) s.items[Number(t.dataset.i)][f] = t.value;
      else s[f] = t.value;
      changed();
    }
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const s = b.dataset.sid ? findSec(b.dataset.sid) : null;
    const i = Number(b.dataset.i);
    if (act === 'fold' && s) {
      if (openSec.has(s.id)) openSec.delete(s.id); else openSec.add(s.id);
      buildSections();
      return;
    }
    if (act === 'sup') move(S.sections, S.sections.indexOf(s), -1);
    else if (act === 'sdown') move(S.sections, S.sections.indexOf(s), 1);
    else if (act === 'sdel') { if (!window.confirm(`Remover a seção "${s.title}"?`)) return; S.sections.splice(S.sections.indexOf(s), 1); }
    else if (act === 'iup') move(s.items, i, -1);
    else if (act === 'idown') move(s.items, i, 1);
    else if (act === 'idel') s.items.splice(i, 1);
    else if (act === 'iadd') { s.items.push(Object.assign({ id: uid() }, NEW_ITEM[s.type])); openSec.add(s.id); }
    else return;
    buildSections();
    changed();
    // reconstruir a lista tira o foco do botão; devolve para o mesmo controle (ou o vizinho habilitado)
    const sel = `[data-act="${act}"]${b.dataset.sid ? `[data-sid="${b.dataset.sid}"]` : ''}${b.dataset.i !== undefined ? `[data-i="${act === 'iup' ? i - 1 : act === 'idown' ? i + 1 : i}"]` : ''}`;
    const again = document.querySelector(sel);
    if (again && !again.disabled) again.focus();
    else if (s && act !== 'sdel' && act !== 'idel') { const c = document.querySelector(`[data-card="${s.id}"] [data-act]:not(:disabled)`); if (c) c.focus(); }
  }

  function addSection() {
    const sel = $('cv-add-type');
    const title = sel.value === 'custom' ? 'Nova seção' : sel.value;
    const s = { id: uid(), type: 'custom', title, on: true, text: '' };
    S.sections.push(s);
    openSec.add(s.id);
    buildSections();
    changed();
    const card = document.querySelector(`[data-card="${s.id}"] textarea`);
    if (card) card.focus();
  }

  function setPhoto(file) {
    if (!file) return;
    const okType = /^image\/(jpeg|png|webp)$/.test(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name || ''));
    if (!okType) {
      const heic = /heic|heif/i.test(file.type + (file.name || ''));
      status(heic ? 'Fotos HEIC do iPhone não são aceitas. Escolha uma foto JPG, PNG ou WEBP.' : 'Use uma foto JPG, PNG ou WEBP.', 'error');
      return;
    }
    const finish = (canvas) => {
      S.p.photo = canvas.toDataURL('image/jpeg', 0.85);
      let msg = 'Foto adicionada. Ela é recortada em quadrado e fica só no seu navegador.';
      if (!PHOTO_TPLS.includes(S.tpl)) { S.tpl = 'foto'; msg = 'Foto adicionada. Mudamos para o modelo "Com foto", porque o modelo anterior não mostra foto. Você pode trocar entre Moderno, Com foto e Primeiro emprego.'; }
      buildPersonal();
      changed();
      status(msg, 'success');
    };
    const draw = (src, w, h) => {
      const side = Math.min(w, h);
      const out = Math.min(360, side);
      const c = document.createElement('canvas');
      c.width = c.height = out;
      c.getContext('2d').drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
      finish(c);
    };
    const fail = () => status('Não foi possível ler essa imagem.', 'error');
    const viaImage = () => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); draw(img, img.naturalWidth || img.width, img.naturalHeight || img.height); };
      img.onerror = () => { URL.revokeObjectURL(url); fail(); };
      img.src = url;
    };
    if (window.createImageBitmap) {
      // imageOrientation respeita a rotação EXIF (fotos de celular de lado)
      createImageBitmap(file, { imageOrientation: 'from-image' }).then((bmp) => { draw(bmp, bmp.width, bmp.height); if (bmp.close) bmp.close(); }, viaImage);
    } else viaImage();
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const slug = (S.p.name || 'curriculo').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'curriculo';
    a.href = URL.createObjectURL(blob);
    a.download = `curriculo-${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importJson(file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        S = normalize(JSON.parse(String(r.result)));
        buildAll();
        saveNow();
        status('Currículo importado.', 'success');
      } catch (e) { status('Arquivo inválido. Importe um JSON exportado por esta ferramenta.', 'error'); }
    };
    r.readAsText(file);
  }

  function blockedBySample() {
    const left = sampleLeftovers(S);
    if (!left.length) return false;
    const names = left.map((k) => CONTACT_LABELS[k]);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
    status(`Antes de baixar, troque ou apague ${list}: ainda ${left.length > 1 ? 'são' : 'é'} da pessoa do exemplo.`, 'error');
    document.querySelector(`[data-p="${left[0]}"]`).focus();
    return true;
  }

  function printPdf() {
    if (!hasText(S.p.name)) { status('Preencha ao menos o nome antes de baixar o PDF.', 'error'); $('cv-name').focus(); return; }
    if (blockedBySample()) return;
    saveNow();
    const old = document.title;
    document.title = `Currículo - ${S.p.name.trim()}`;
    const restore = () => { document.title = old; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    status('Na janela que abrir, escolha "Salvar como PDF" como destino. Se aparecer, desmarque "Cabeçalhos e rodapés" e marque "Elementos gráficos de segundo plano".');
    window.print();
  }

  const loadScript = (src) => new Promise((res, rej) => {
    const el = document.createElement('script');
    el.src = src; el.onload = res; el.onerror = () => rej(new Error('Falha ao carregar ' + src));
    document.head.appendChild(el);
  });
  async function downloadDocx() {
    if (!hasText(S.p.name)) { status('Preencha ao menos o nome antes de baixar o Word.', 'error'); $('cv-name').focus(); return; }
    if (blockedBySample()) return;
    try {
      status('Gerando o arquivo Word...');
      if (!window.JSZip) await loadScript('/vendor/jszip.min.js');
      if (!window.cvBuildDocx) await loadScript('/curriculo-docx.js?v=2');
      const blob = await window.cvBuildDocx(S, window.JSZip, fitK);
      const slug = (S.p.name || 'curriculo').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'curriculo';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `curriculo-${slug}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      status('Arquivo Word baixado. O texto é editável; a aparência pode variar um pouco da prévia. Confira no Word antes de enviar.', 'success');
    } catch (e) { status('Não foi possível gerar o arquivo Word.', 'error'); }
  }

  function init() {
    S = load() || emptyData();
    const colors = $('cv-colors');
    colors.innerHTML = COLORS.map((c) => `<button type="button" class="cvb-swatch" data-color="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('');
    $('cv-tpls').innerHTML = Object.keys(TEMPLATES).map((k) => `<button type="button" class="cvb-tpl" data-tpl="${k}"><i class="cvb-thumb t-${k}"></i><span>${TEMPLATES[k]}</span></button>`).join('');
    $('cv-font').innerHTML = Object.keys(FONTS).map((k) => `<option value="${k}">${FONTS[k].label}</option>`).join('');
    $('cv-add-type').innerHTML = '<option value="custom">Seção em branco</option>' + ['Projetos', 'Trabalho voluntário', 'Publicações', 'Prêmios e conquistas', 'Referências', 'Informações adicionais'].map((t) => `<option>${t}</option>`).join('');

    document.querySelector('.cvb-form').addEventListener('input', onInput);
    document.querySelector('.cvb-form').addEventListener('change', onInput);
    document.querySelector('.cvb-form').addEventListener('click', onClick);
    $('cv-tpls').addEventListener('click', (e) => { const b = e.target.closest('[data-tpl]'); if (b) { S.tpl = b.dataset.tpl; changed(); } });
    colors.addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); if (b) { S.color = b.dataset.color; changed(); } });
    $('cv-color').addEventListener('input', (e) => { S.color = e.target.value; changed(); });
    $('cv-font').addEventListener('change', (e) => { S.font = e.target.value; changed(); });
    $('cv-two').addEventListener('change', (e) => { S.two = e.target.checked; changed(); });
    $('cv-size').addEventListener('change', (e) => { S.size = e.target.value; changed(); });
    $('cv-add').addEventListener('click', addSection);
    $('cv-photo').addEventListener('change', (e) => { setPhoto(e.target.files[0]); e.target.value = ''; });
    $('cv-photo-remove').addEventListener('click', () => { S.p.photo = ''; buildPersonal(); changed(); });
    $('cv-pdf').addEventListener('click', printPdf);
    $('cv-pdf2').addEventListener('click', printPdf);
    $('cv-docx').addEventListener('click', downloadDocx);
    $('cv-docx2').addEventListener('click', downloadDocx);
    $('cv-export').addEventListener('click', downloadJson);
    $('cv-import').addEventListener('change', (e) => { importJson(e.target.files[0]); e.target.value = ''; });
    $('cv-sample').addEventListener('click', () => { if (window.confirm('Substituir o que está no editor pelo exemplo?')) { S = sampleData(); buildAll(); saveNow(); } });
    $('cv-clear').addEventListener('click', () => { if (window.confirm('Apagar tudo e começar um currículo em branco?')) { S = emptyData(); openSec.add('summary'); buildAll(); saveNow(); status('Currículo em branco. O rascunho anterior foi substituído.'); } });
    document.querySelectorAll('button[data-view]').forEach((b) => b.addEventListener('click', () => {
      document.querySelector('.cvb-layout').dataset.view = b.dataset.view;
      drawGuides($('cv-preview'), fitInfo);
      document.querySelectorAll('button[data-view]').forEach((x) => x.classList.toggle('is-on', x === b));
      fitPreview();
    }));
    window.addEventListener('resize', fitPreview);
    if (window.ResizeObserver) new ResizeObserver(fitPreview).observe($('cv-stage'));
    buildAll();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitPreview);
  }

  init();
})();
