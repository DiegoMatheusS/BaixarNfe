/*
 * Figuras (SVG inline) de cada ferramenta.
 *
 * Mapa central: ICONS[chave] -> SVG. A chave é o final da URL da ferramenta
 * (/ferramentas/<chave>/). Ferramentas novas entram em ROUTES (regex no slug)
 * e em ICONS; quem não tiver figura recebe a figura padrão ("padrao").
 *
 * Onde aparece:
 *  - cards do índice e de "Outras ferramentas" (.tool-entry-icon);
 *  - cards da home (.online-tools-grid > a > i);
 *  - topo de cada página de ferramenta (.tools-band .tools-hero).
 *
 * Todas as figuras são decorativas (aria-hidden), usam as cores do site e só
 * se mexem ao passar o mouse/foco, e apenas se prefers-reduced-motion permitir.
 */
(() => {
  'use strict';

  const G = '#13795b', D = '#0d5c46', M = '#bfe6d3', Y = '#f4b942', W = '#fff';
  const svg = (inner) => `<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">${inner}</svg>`;
  const rays = (cx, cy, r1, r2, n, stroke) => {
    let out = '';
    for (let i = 0; i < n; i += 1) {
      const a = (Math.PI * 2 * i) / n;
      const f = (v) => v.toFixed(1);
      out += `<path d="M${f(cx + Math.cos(a) * r1)} ${f(cy + Math.sin(a) * r1)}L${f(cx + Math.cos(a) * r2)} ${f(cy + Math.sin(a) * r2)}" stroke="${stroke}" stroke-width="3.5" stroke-linecap="round"/>`;
    }
    return out;
  };
  const text = (x, y, size, fill, value) =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${fill}" font-family="Inter,Arial,sans-serif">${value}</text>`;
  const origin = (x, y) => `style="transform-origin:${x}px ${y}px"`;

  const calcKeys = () => {
    let out = '';
    for (let c = 0; c < 4; c += 1) {
      for (let r = 0; r < 4; r += 1) {
        out += `<rect x="${27 + c * 11.5}" y="${40 + r * 11}" width="9.5" height="8" rx="2" fill="${c === 3 ? Y : W}"/>`;
      }
    }
    return out;
  };
  const checker = () => {
    let out = '';
    for (let i = 0; i < 5; i += 1) {
      for (let j = 0; j < 5; j += 1) {
        if ((i + j) % 2 === 0) out += `<rect x="${13 + i * 14}" y="${13 + j * 14}" width="14" height="14" fill="${M}"/>`;
      }
    }
    return out;
  };
  const awning = () => {
    let out = '';
    for (let i = 0; i < 5; i += 1) {
      out += `<path d="M${10 + i * 15.2} 34a7.6 7.6 0 0 0 15.2 0z" fill="${i % 2 ? Y : G}"/>`;
    }
    return out;
  };

  const ICONS = {
    'extensao-nfse': svg(
      `<rect x="22" y="10" width="44" height="56" rx="6" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<path d="M31 24h26M31 33h26M31 42h16" stroke="${M}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="M14 66h68v6a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill="${G}"/>` +
      `<g class="ta ta-down"><circle cx="62" cy="48" r="14" fill="${Y}"/><path d="M62 41v13m-6-6 6 7 6-7" fill="none" stroke="${D}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g>`
    ),
    'correcao-monetaria': svg(
      `<rect x="14" y="56" width="12" height="22" rx="3" fill="${M}"/><rect x="32" y="46" width="12" height="32" rx="3" fill="${M}"/><rect x="50" y="36" width="12" height="42" rx="3" fill="${G}"/>` +
      `<g class="ta ta-slide"><path d="M14 40 36 26l14 8 26-20M66 12h12v12" fill="none" stroke="${D}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>` +
      `<g class="ta ta-pop"><circle cx="76" cy="68" r="13" fill="${Y}"/>${text(76, 74, 17, D, '$')}</g>`
    ),
    'calculadora-ferias': svg(
      `<g class="ta ta-spin" ${origin(66, 30)}><circle cx="66" cy="30" r="12" fill="${Y}"/>${rays(66, 30, 17, 23, 8, Y)}</g>` +
      `<path d="M10 50a22 22 0 0 1 44 0z" fill="${G}"/><path d="M32 50v24" stroke="${D}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="M6 68c11-8 22-8 32 0s21 8 31 0 17-6 21-2v22H6z" fill="${G}"/>` +
      `<path d="M6 78c11-6 22-6 32 0s21 6 31 0 17-4 21-1v13H6z" fill="${D}"/>`
    ),
    'calculadora-horas-extras': svg(
      `<circle cx="46" cy="52" r="32" fill="${W}" stroke="${D}" stroke-width="4"/>` +
      `<path d="M46 24v4M46 76v4M18 52h4M70 52h4" stroke="${M}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="M46 52 34 60" stroke="${D}" stroke-width="4.5" stroke-linecap="round"/>` +
      `<g class="ta ta-spin" ${origin(46, 52)}><path d="M46 52V32" stroke="${G}" stroke-width="4" stroke-linecap="round"/></g><circle cx="46" cy="52" r="4" fill="${D}"/>` +
      `<g class="ta ta-pop"><circle cx="76" cy="22" r="13" fill="${Y}"/><path d="M76 15v14M69 22h14" stroke="${D}" stroke-width="4" stroke-linecap="round"/></g>`
    ),
    'calculadora-impostos': svg(
      `<path d="M22 8h52v80l-8.7-6-8.6 6-8.7-6-8.7 6-8.6-6-8.7 6z" fill="${W}" stroke="${D}" stroke-width="3" stroke-linejoin="round"/>` +
      `<g class="ta ta-pop"><circle cx="38" cy="30" r="7" fill="none" stroke="${G}" stroke-width="4.5"/><circle cx="58" cy="54" r="7" fill="none" stroke="${G}" stroke-width="4.5"/><path d="M60 24 36 60" stroke="${Y}" stroke-width="5" stroke-linecap="round"/></g>` +
      `<path d="M34 72h28" stroke="${M}" stroke-width="3.5" stroke-linecap="round"/>`
    ),
    'calculadora-rescisao': svg(
      `<path d="M18 12h30v72H18a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<path d="M22 28h20M22 38h20" stroke="${M}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<g class="ta ta-tear"><path d="M52 12h26a4 4 0 0 1 4 4v64a4 4 0 0 1-4 4H52z" fill="${W}" stroke="${D}" stroke-width="3"/><path d="M58 28h16M58 38h16" stroke="${M}" stroke-width="3.5" stroke-linecap="round"/></g>` +
      `<g class="ta ta-pop"><circle cx="50" cy="68" r="12" fill="${Y}"/><path d="m45 63 10 10m0-10L45 73" stroke="${D}" stroke-width="3.5" stroke-linecap="round"/></g>`
    ),
    'calculadora-financeira': svg(
      `<rect x="20" y="8" width="56" height="80" rx="8" fill="${D}"/>` +
      `<rect x="27" y="15" width="42" height="18" rx="3" fill="${M}"/><path d="M34 24h20" stroke="${G}" stroke-width="4" stroke-linecap="round"/>` +
      `<g class="ta ta-pop">${calcKeys()}</g>`
    ),
    'calendario-fiscal': svg(
      `<rect x="12" y="18" width="72" height="66" rx="8" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<path d="M12 26a8 8 0 0 1 8-8h56a8 8 0 0 1 8 8v10H12z" fill="${G}"/>` +
      `<rect x="28" y="10" width="6" height="15" rx="3" fill="${D}"/><rect x="62" y="10" width="6" height="15" rx="3" fill="${D}"/>` +
      `<g fill="${M}"><circle cx="26" cy="50" r="3.5"/><circle cx="41" cy="50" r="3.5"/><circle cx="56" cy="50" r="3.5"/><circle cx="71" cy="50" r="3.5"/><circle cx="26" cy="68" r="3.5"/><circle cx="56" cy="68" r="3.5"/><circle cx="71" cy="68" r="3.5"/></g>` +
      `<g class="ta ta-pop"><circle cx="41" cy="68" r="9" fill="${Y}"/><path d="m36.5 68 3.5 3.5 6.5-7" fill="none" stroke="${D}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>`
    ),
    'consulta-cnpj': svg(
      `<rect x="12" y="22" width="42" height="62" rx="4" fill="${G}"/>` +
      `<g fill="${W}"><rect x="19" y="30" width="9" height="8" rx="1.5"/><rect x="38" y="30" width="9" height="8" rx="1.5"/><rect x="19" y="44" width="9" height="8" rx="1.5"/><rect x="38" y="44" width="9" height="8" rx="1.5"/><rect x="19" y="58" width="9" height="8" rx="1.5"/><rect x="38" y="58" width="9" height="8" rx="1.5"/></g>` +
      `<rect x="27" y="70" width="12" height="14" rx="2" fill="${M}"/>` +
      `<g class="ta ta-slide"><circle cx="62" cy="52" r="16" fill="${W}" fill-opacity=".92" stroke="${D}" stroke-width="5"/><path d="m74 64 13 13" stroke="${D}" stroke-width="6" stroke-linecap="round"/><path d="M55 52h14M62 45v14" stroke="${Y}" stroke-width="3.5" stroke-linecap="round"/></g>`
    ),
    'jpg-para-jxl': svg(
      `<rect x="10" y="14" width="56" height="46" rx="6" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<circle cx="25" cy="29" r="5" fill="${Y}"/><path d="M13 57 28 40l11 11 9-9 15 15z" fill="${G}"/>` +
      `<g class="ta ta-spin" ${origin(68, 66)}><circle cx="68" cy="66" r="19" fill="${Y}"/><path d="M59 62h18l-5-5M77 71H59l5 5" fill="none" stroke="${D}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g>`
    ),
    'conversor-moedas': svg(
      `<circle cx="34" cy="38" r="23" fill="${G}"/>${text(34, 45, 19, W, 'R$')}` +
      `<g class="ta ta-slide-l"><circle cx="62" cy="58" r="23" fill="${Y}" stroke="${W}" stroke-width="3"/>${text(62, 67, 25, D, '€')}</g>`
    ),
    'gerador-curriculo': svg(
      `<rect x="20" y="10" width="56" height="76" rx="6" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<path d="M20 16a6 6 0 0 1 6-6h44a6 6 0 0 1 6 6v22H20z" fill="${G}"/>` +
      `<g class="ta ta-up"><circle cx="37" cy="24" r="9" fill="${M}"/><circle cx="37" cy="21" r="3.5" fill="${D}"/><path d="M30 30a7 6 0 0 1 14 0z" fill="${D}"/></g>` +
      `<path d="M52 20h16M52 28h11" stroke="${W}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="M28 50h40M28 60h40M28 70h24" stroke="${M}" stroke-width="3.5" stroke-linecap="round"/>`
    ),
    'gerador-qr-code': svg(
      `<g fill="none" stroke="${G}" stroke-width="5"><rect x="15" y="15" width="26" height="26" rx="4"/><rect x="55" y="15" width="26" height="26" rx="4"/><rect x="15" y="55" width="26" height="26" rx="4"/></g>` +
      `<g fill="${G}"><rect x="22" y="22" width="12" height="12" rx="2"/><rect x="62" y="22" width="12" height="12" rx="2"/><rect x="22" y="62" width="12" height="12" rx="2"/></g>` +
      `<g class="ta ta-pop"><rect x="55" y="55" width="9" height="9" rx="2" fill="${D}"/><rect x="72" y="55" width="9" height="9" rx="2" fill="${D}"/><rect x="63.5" y="63.5" width="9" height="9" rx="2" fill="${Y}"/><rect x="55" y="72" width="9" height="9" rx="2" fill="${D}"/><rect x="72" y="72" width="9" height="9" rx="2" fill="${D}"/></g>`
    ),
    'imposto-renda-espolio': svg(
      `<path d="M16 44 48 16l32 28v38H16z" fill="${W}" stroke="${D}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M9 47 48 12l39 35" fill="none" stroke="${G}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<rect x="26" y="56" width="14" height="26" rx="2" fill="${M}"/>` +
      `<g class="ta ta-up"><rect x="52" y="42" width="28" height="38" rx="4" fill="${Y}" stroke="${D}" stroke-width="3"/><path d="M58 53h16M58 61h16M58 69h9" stroke="${D}" stroke-width="3" stroke-linecap="round"/></g>`
    ),
    'remover-fundo-imagem': svg(
      `<rect x="10" y="12" width="76" height="72" rx="8" fill="${W}"/>${checker()}<rect x="10" y="12" width="76" height="72" rx="8" fill="none" stroke="${D}" stroke-width="3"/>` +
      `<circle cx="48" cy="40" r="11" fill="${G}"/><path d="M26 78c0-14 10-22 22-22s22 8 22 22z" fill="${G}"/>` +
      `<g class="ta ta-pop"><path d="m76 14 3.5 9.5L89 27l-9.5 3.5L76 40l-3.5-9.5L63 27l9.5-3.5z" fill="${Y}" stroke="${D}" stroke-width="2" stroke-linejoin="round"/></g>`
    ),
    'simulador-financiamento': svg(
      `<g fill="${G}"><rect x="10" y="26" width="11" height="52" rx="3"/><rect x="25" y="38" width="11" height="40" rx="3"/><rect x="40" y="50" width="11" height="28" rx="3"/><rect x="55" y="62" width="11" height="16" rx="3"/></g>` +
      `<path d="M8 82h60" stroke="${D}" stroke-width="3" stroke-linecap="round"/>` +
      `<g class="ta ta-up"><ellipse cx="78" cy="72" rx="12" ry="5" fill="${Y}" stroke="${D}" stroke-width="2.5"/><ellipse cx="78" cy="63" rx="12" ry="5" fill="${Y}" stroke="${D}" stroke-width="2.5"/><ellipse cx="78" cy="54" rx="12" ry="5" fill="${Y}" stroke="${D}" stroke-width="2.5"/></g>`
    ),

    // Ferramentas em criação: as figuras já estão prontas para quando entrarem.
    mei: svg(
      `<rect x="16" y="44" width="64" height="40" rx="3" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<path d="M18 16h60l8 18H10z" fill="${G}"/>${awning()}` +
      `<rect x="40" y="58" width="16" height="26" rx="2" fill="${G}"/><rect x="22" y="52" width="14" height="14" rx="2" fill="${M}"/>` +
      `<g class="ta ta-pop"><circle cx="80" cy="18" r="11" fill="${Y}"/><path d="m75 18 4 4 7-8" fill="none" stroke="${D}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>`
    ),
    'ncm-cfop': svg(
      `<rect x="12" y="16" width="68" height="52" rx="6" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<path d="M22 26v32M29 26v32M34 26v32M43 26v32M48 26v32M57 26v32M62 26v32M70 26v32" stroke="${D}" stroke-width="3" stroke-linecap="round"/>` +
      `<g class="ta ta-slide"><circle cx="64" cy="64" r="15" fill="${W}" fill-opacity=".9" stroke="${G}" stroke-width="5"/><path d="m75 75 12 12" stroke="${G}" stroke-width="6" stroke-linecap="round"/><path d="M58 64h12" stroke="${Y}" stroke-width="3.5" stroke-linecap="round"/></g>`
    ),
    aposentadoria: svg(
      `<g class="ta ta-flip" ${origin(48, 48)}>` +
      `<path d="M30 16h36c0 18-12 24-18 32 6 8 18 14 18 32H30c0-18 12-24 18-32-6-8-18-14-18-32z" fill="${W}" stroke="${D}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M36 21h24c-1 8-6 12-12 18-6-6-11-10-12-18z" fill="${Y}"/><path d="M36 75h24c-2-8-6-12-12-14-6 2-10 6-12 14z" fill="${Y}"/></g>` +
      `<rect x="24" y="8" width="48" height="8" rx="4" fill="${D}"/><rect x="24" y="80" width="48" height="8" rx="4" fill="${D}"/>`
    ),
    'pensao-alimenticia': svg(
      `<circle cx="34" cy="30" r="11" fill="${G}"/><path d="M14 82c0-20 9-32 20-32s20 12 20 32z" fill="${G}"/>` +
      `<circle cx="68" cy="52" r="8" fill="${Y}"/><path d="M54 82c0-13 6-20 14-20s14 7 14 20z" fill="${Y}"/>` +
      `<g class="ta ta-pop"><path d="M66 38c-9-5-13-9-13-14a6.5 6.5 0 0 1 13-2 6.5 6.5 0 0 1 13 2c0 5-4 9-13 14z" fill="#e5707e"/></g>`
    ),
    padrao: svg(
      `<rect x="18" y="18" width="60" height="60" rx="14" fill="${W}" stroke="${D}" stroke-width="3"/>` +
      `<g class="ta ta-pop"><path d="m34 50 10 10 18-22" fill="none" stroke="${G}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>`
    ),
  };

  // Chave da figura a partir do slug; as regex cobrem as ferramentas novas.
  const ROUTES = [
    [/(^|-)mei(-|$)/, 'mei'],
    [/ncm|cfop/, 'ncm-cfop'],
    [/aposent/, 'aposentadoria'],
    [/pens(a|ã)o/, 'pensao-alimenticia'],
  ];
  const iconFor = (slug) => {
    if (ICONS[slug]) return ICONS[slug];
    const hit = ROUTES.find(([re]) => re.test(slug));
    return hit ? ICONS[hit[1]] : ICONS.padrao;
  };
  const slugOf = (href) => {
    try {
      const parts = new URL(href, location.href).pathname.split('/').filter(Boolean);
      if (parts[0] === 'ferramentas') return parts[1] || '';
      return parts[0] || '';
    } catch (e) {
      return '';
    }
  };

  const CSS = `
.tool-entry-icon.has-art{border-radius:24px;height:96px;margin-bottom:18px;width:96px}
.tool-entry-icon.has-art svg{height:76px;width:76px}
.online-tools-grid i.has-art{border-radius:16px;height:64px;margin-bottom:14px;width:64px}
.online-tools-grid i.has-art svg{height:46px;width:46px}
.tool-figure{align-items:center;background:rgba(255,255,255,.96);border-radius:26px;box-shadow:0 14px 34px rgba(0,0,0,.22);display:flex;height:96px;justify-content:center;margin:0 0 16px;width:96px}
.tool-figure svg{height:72px;width:72px}
@media(min-width:1100px){
  .tools-band-inner{position:relative}
  .tool-figure{height:176px;margin:0;position:absolute;right:24px;top:76px;width:176px;border-radius:40px}
  .tool-figure svg{height:132px;width:132px}
}
.ta{transition:transform .45s cubic-bezier(.3,1.5,.5,1)}
.ta-pop{transform-box:fill-box;transform-origin:center}
@media(prefers-reduced-motion:no-preference){
${[
  ['.ta-pop', 'transform:scale(1.14)'],
  ['.ta-up', 'transform:translateY(-4px)'],
  ['.ta-down', 'transform:translateY(5px)'],
  ['.ta-slide', 'transform:translate(5px,-3px)'],
  ['.ta-slide-l', 'transform:translate(-6px,-3px)'],
  ['.ta-tear', 'transform:translate(4px,3px) rotate(4deg)'],
  ['.ta-spin', 'transform:rotate(90deg)'],
  ['.ta-flip', 'transform:rotate(180deg)'],
].map(([cls, rule]) => ['.tool-entry:hover', '.tool-entry:focus-visible', '.online-tools-grid>a:hover', '.online-tools-grid>a:focus-visible', '.tool-figure:hover']
  .map((t) => `${t} ${cls}`).join(',') + `{${rule}}`).join('\n')}
}
@media(prefers-reduced-motion:reduce){.ta{transition:none}}
`;

  const addStyle = () => {
    if (document.getElementById('tool-icons-css')) return;
    const style = document.createElement('style');
    style.id = 'tool-icons-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  };

  const apply = (root = document) => {
    addStyle();
    root.querySelectorAll('a.tool-entry, .online-tools-grid > a').forEach((card) => {
      const slot = card.querySelector('.tool-entry-icon, i');
      if (!slot || slot.classList.contains('has-art')) return;
      slot.innerHTML = iconFor(slugOf(card.getAttribute('href')));
      slot.classList.add('has-art');
    });
    if (root === document) {
      const hero = document.querySelector('.tools-band .tools-hero');
      if (hero && slugOf(location.pathname) && !hero.querySelector('.tool-figure')) {
        const figure = document.createElement('div');
        figure.className = 'tool-figure';
        figure.setAttribute('aria-hidden', 'true');
        figure.innerHTML = iconFor(slugOf(location.pathname));
        hero.insertBefore(figure, hero.firstChild);
      }
    }
  };

  window.ToolIcons = { icons: ICONS, iconFor, apply };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply());
  else apply();
})();
