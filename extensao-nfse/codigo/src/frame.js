/*
 * Fila das notas que só existem no portal, resolvida NA MESMA ABA.
 * O painel guarda a fila em chrome.storage (filaPortal) e leva esta aba para a
 * lista do portal com #nfse-nota=<chave>&arq=pdf|xml. Aqui a nota é destacada e
 * o download dela é clicado; o hCaptcha ("Sou humano") é do próprio portal e a
 * pessoa resolve. A extensão nunca resolve o captcha.
 * Quando o arquivo baixa (o service worker grava ultimoDownloadPortal), a aba vai
 * sozinha para a próxima nota; no fim, o painel reabre com o resumo.
 * (O portal bloqueia iframe com frame-ancestors 'none', e a extensão não abre aba nova.)
 */
(function () {
  'use strict';
  if (window.top !== window) return;
  const m = location.hash.match(/nfse-nota=([0-9A-Za-z]{50})(?:&arq=(pdf|xml))?/);
  if (!m) return;
  const chave = m[1];
  const arq = m[2] || 'pdf';
  const area = chrome.storage.local;
  let aviso = null;

  function avisoBox(texto, botoes) {
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.setAttribute('style', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483646;background:#0f172a;color:#fff;font:14px/1.45 system-ui,sans-serif;padding:10px 16px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.3);max-width:620px;text-align:center');
      document.body.appendChild(aviso);
    }
    aviso.textContent = texto + ' ';
    for (const [rotulo, fn] of botoes || []) {
      const b = document.createElement('button');
      b.textContent = rotulo;
      b.setAttribute('style', 'margin:4px 0 0 8px;background:#334155;color:#fff;border:0;border-radius:6px;padding:4px 10px;font:inherit;cursor:pointer');
      b.addEventListener('click', fn);
      aviso.appendChild(b);
    }
  }

  function irPara(url) {
    location.href = url;
    if (location.href.split('#')[0] === url.split('#')[0]) location.reload();
  }

  // Tira o item atual da fila e segue para o próximo (ou encerra e reabre o painel).
  function avancar(fila, ok) {
    const feitos = (fila.feitos || 0) + (ok ? 1 : 0);
    const itens = fila.itens.slice(1);
    if (itens.length) {
      area.set({ filaPortal: { ...fila, itens, feitos } }, () => irPara(itens[0].url));
    } else {
      area.remove('filaPortal', () => {
        area.set({ portalFim: { feitos, total: fila.total || feitos, t: Date.now() } }, () => {
          location.hash = '';
          location.reload();
        });
      });
    }
  }

  function executar(fila) {
    const links = [...document.querySelectorAll(`a[href*="${chave}"]`)];
    const tr = links[0] && links[0].closest('tr');
    const posicao = fila ? `${(fila.total || 0) - fila.itens.length + 1} de ${fila.total}` : '';
    const botoesFila = fila ? [
      ['Pular esta', () => avancar(fila, false)],
      ['Parar a fila', () => area.remove('filaPortal', () => { location.hash = ''; })],
    ] : [];
    if (!tr) {
      avisoBox(`NFS-e em Lote: a nota não apareceu nesta página. Veja as próximas páginas da lista ou use a busca do portal.`, botoesFila);
      return;
    }
    tr.style.outline = '3px solid #f59e0b';
    tr.style.background = '#fef3c7';
    tr.scrollIntoView({ block: 'center' });
    const alvo = links.find((a) => (arq === 'pdf' ? /Download\/DANFSe\//i : /Download\/NFSe\//i).test(a.getAttribute('href') || ''));
    if (alvo) {
      avisoBox(`NFS-e em Lote${posicao ? ` (${posicao})` : ''}: resolva o "Sou humano" do portal para baixar o ${arq.toUpperCase()} desta nota. Depois do download, esta mesma aba segue para a próxima.`, botoesFila);
      // Clique comum no link do próprio portal: é o portal que abre o captcha.
      setTimeout(() => alvo.click(), 400);
    } else {
      avisoBox(`NFS-e em Lote: clique no download do ${arq.toUpperCase()} da nota destacada e resolva o "Sou humano".`, botoesFila);
    }
  }

  function iniciar() {
    area.get('filaPortal', ({ filaPortal }) => {
      const fila = filaPortal && filaPortal.itens && filaPortal.itens[0] && filaPortal.itens[0].chave === chave && filaPortal.itens[0].arq === arq ? filaPortal : null;
      if (fila) {
        // Download concluído (nome com a chave, gravado pelo service worker) → próxima nota.
        chrome.storage.onChanged.addListener((mud, a) => {
          const d = a === 'local' && mud.ultimoDownloadPortal && mud.ultimoDownloadPortal.newValue;
          if (d && d.chave === chave && d.ext === arq) setTimeout(() => avancar(fila, true), 1200);
        });
      }
      executar(fila);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
