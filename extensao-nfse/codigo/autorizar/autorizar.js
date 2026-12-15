const ORIGENS = ['https://www1.nfe.fazenda.gov.br/*', 'https://www.nfe.fazenda.gov.br/*'];
const msg = document.getElementById('msg');
const botao = document.getElementById('autorizar');

chrome.permissions.contains({ origins: ORIGENS }).then((ok) => {
  if (ok) { botao.hidden = true; msg.textContent = 'Acesso já autorizado. Pode fechar esta aba e voltar ao site.'; }
});

botao.addEventListener('click', async () => {
  const ok = await chrome.permissions.request({ origins: ORIGENS });
  botao.hidden = ok;
  msg.textContent = ok
    ? 'Pronto! Feche esta aba e clique de novo em "Buscar notas" no site.'
    : 'Sem a autorização não dá para buscar as notas na SEFAZ.';
});
