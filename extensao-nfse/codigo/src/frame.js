/*
 * Lista do portal aberta pela extensão numa nova aba (#nfse-nota=<chave>&arq=pdf|xml):
 * destaca a nota e clica no download dela, para o próprio portal mostrar o hCaptcha.
 * (Dentro do painel não dá: o portal bloqueia iframe com frame-ancestors 'none'.)
 * A pessoa resolve o captcha; a extensão nunca o resolve.
 */
(function () {
  'use strict';
  const m = location.hash.match(/nfse-nota=([0-9A-Za-z]{50})(?:&arq=(pdf|xml))?/);
  if (!m) return;
  const chave = m[1];
  const arq = m[2] || 'pdf';

  function aviso(texto) {
    const el = document.createElement('div');
    el.setAttribute('style', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483646;background:#0f172a;color:#fff;font:14px/1.45 system-ui,sans-serif;padding:10px 16px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.3);max-width:560px;text-align:center');
    el.textContent = texto;
    const x = document.createElement('button');
    x.textContent = '×';
    x.setAttribute('style', 'margin-left:12px;background:none;border:0;color:#fff;font-size:18px;cursor:pointer;vertical-align:middle');
    x.addEventListener('click', () => el.remove());
    el.appendChild(x);
    document.body.appendChild(el);
  }

  function executar() {
    const links = [...document.querySelectorAll(`a[href*="${chave}"]`)];
    const tr = links[0] && links[0].closest('tr');
    if (!tr) {
      aviso('NFS-e em Lote: a nota não apareceu nesta página. Veja as próximas páginas da lista ou use a busca do portal.');
      return;
    }
    tr.style.outline = '3px solid #f59e0b';
    tr.style.background = '#fef3c7';
    tr.scrollIntoView({ block: 'center' });
    const alvo = links.find((a) => (arq === 'pdf' ? /Download\/DANFSe\//i : /Download\/NFSe\//i).test(a.getAttribute('href') || ''));
    if (alvo) {
      aviso(`NFS-e em Lote: resolva o "Sou humano" do portal para baixar o ${arq.toUpperCase()} desta nota. Depois do download, esta aba fecha e você volta para o painel.`);
      // Clique comum no link do próprio portal: é o portal que abre o captcha.
      setTimeout(() => alvo.click(), 400);
    } else {
      aviso(`NFS-e em Lote: clique no download do ${arq.toUpperCase()} da nota destacada e resolva o "Sou humano".`);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', executar);
  else executar();
})();
