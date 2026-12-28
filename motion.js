/* Animações leves: revelar ao rolar, contador de números e sombra do cabeçalho.
   Sem dependências. Não faz nada com prefers-reduced-motion; o texto sempre está no HTML. */
(() => {
  'use strict';
  const root = document.documentElement;
  if (!window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Cada seletor lista os blocos que "entram" ao rolar; irmãos entram em sequência.
  const TARGETS = [
    '.how .section-heading', '.steps > article', '.trust-row > div',
    '.home-value-content > *', '.online-tools-heading', '.online-tools-grid > a',
    '.guides-home-heading', '.guide-card-grid > a', '.dashboard-promo-home > *',
    '.national-statistics-home > *', '.national-stat-secondary > article',
    '.guides-grid > a', '.tools-grid > a', '.tool-info > article',
    '[data-reveal]',
  ].join(',');

  const reveal = (el) => {
    el.setAttribute('data-rv', 'in');
    countUp(el);
    // Libera o transition-delay para o hover do card não herdar o atraso.
    setTimeout(() => { if (el.getAttribute('data-rv') === 'in') el.setAttribute('data-rv', 'done'); }, 900);
  };

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      io.unobserve(entry.target);
      reveal(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  const seen = new WeakSet();
  const scan = () => {
    const vh = window.innerHeight;
    document.querySelectorAll(TARGETS).forEach((el) => {
      if (seen.has(el) || el.hasAttribute('data-rv')) return;
      seen.add(el);
      // Já visível (ou acima da tela): não esconde, para não piscar nem mexer no LCP.
      if (el.getBoundingClientRect().top < vh * 0.92) { countUp(el); return; }
      const siblings = el.parentElement ? [...el.parentElement.children].filter((c) => c.matches(TARGETS)) : [];
      el.style.setProperty('--rv-i', String(Math.min(Math.max(siblings.indexOf(el), 0) % 4, 3)));
      el.setAttribute('data-rv', '');
      io.observe(el);
    });
  };

  // Números que contam: só o primeiro inteiro de textos como "59+ bi" ou "≈ 3 mi".
  const COUNTERS = '.national-stat-primary strong, .national-stat-secondary strong, [data-count]';
  const countUp = (scope) => {
    const nodes = scope.matches?.(COUNTERS) ? [scope] : [...scope.querySelectorAll(COUNTERS)];
    nodes.forEach((el) => {
      if (el.dataset.counted || el.children.length || !el.firstChild || el.firstChild.nodeType !== 3) return;
      const text = el.firstChild.nodeValue;
      const m = /^(\D*?)(\d{1,3}(?:\.\d{3})*|\d+)(\D*)$/.exec(text.trim());
      if (!m) return;
      const target = Number(m[2].replace(/\./g, ''));
      if (!(target > 0)) return;
      el.dataset.counted = '1';
      el.classList.add('mo-num');
      // Só reserva largura em elementos em linha; blocos já mantêm a largura do contêiner.
      const inline = getComputedStyle(el).display === 'inline';
      if (inline) { el.style.display = 'inline-block'; el.style.minWidth = el.getBoundingClientRect().width + 'px'; }
      const node = el.firstChild, t0 = performance.now(), dur = 1100;
      const step = (now) => {
        const p = Math.min((now - t0) / dur, 1), eased = 1 - Math.pow(1 - p, 3);
        const value = Math.round(target * eased);
        node.nodeValue = m[1] + (target >= 1000 ? value.toLocaleString('pt-BR') : value) + m[3];
        if (p < 1) requestAnimationFrame(step);
        else { node.nodeValue = text; el.style.minWidth = ''; el.style.display = ''; }
      };
      requestAnimationFrame(step);
    });
  };

  // Sombra do cabeçalho ao rolar (atributo no <html>, para não mexer em nós do React).
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      if (window.scrollY > 8) root.setAttribute('data-scrolled', ''); else root.removeAttribute('data-scrolled');
    });
  }, { passive: true });

  // A home é montada por JS depois do carregamento: observa novos blocos.
  let queued = false;
  const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; scan(); }); };
  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });

  // Garantias: impressão, âncoras e qualquer bloco que o observador não alcance.
  const revealAll = () => document.querySelectorAll('[data-rv=""]').forEach((el) => { io.unobserve(el); el.setAttribute('data-rv', 'done'); });
  addEventListener('beforeprint', revealAll);
  setTimeout(() => { if (document.hidden) revealAll(); }, 6000);

  scan();
})();
