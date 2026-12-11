const RECEBIDAS = 'https://www.nfse.gov.br/EmissorNacional/Notas/Recebidas';
const el = document.getElementById('conteudo');

function abrirNovaAba() {
  chrome.tabs.create({ url: RECEBIDAS + '#nfse-lote' });
  window.close();
}

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  const noEmissor = tab && tab.url && tab.url.startsWith('https://www.nfse.gov.br/EmissorNacional');
  if (noEmissor) {
    el.innerHTML = `
      <div class="status ok"><span class="dot"></span>Você está no Emissor Nacional</div>
      <button class="btn" id="abrir">Abrir painel de download</button>`;
    document.getElementById('abrir').addEventListener('click', () => {
      chrome.tabs.sendMessage(tab.id, { tipo: 'abrir-painel' }, () => {
        if (chrome.runtime.lastError) {
          // Aba aberta antes da instalação: recarrega para injetar a extensão
          chrome.tabs.update(tab.id, { url: RECEBIDAS + '#nfse-lote' });
        }
        window.close();
      });
    });
  } else {
    el.innerHTML = `
      <div class="status off"><span class="dot"></span>Abra o Emissor Nacional para começar</div>
      <button class="btn" id="ir">Abrir Emissor Nacional</button>`;
    document.getElementById('ir').addEventListener('click', abrirNovaAba);
  }
});
