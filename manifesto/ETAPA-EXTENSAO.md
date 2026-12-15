# Etapa da extensão (NÃO implementada neste PR)

A página `/manifesto/` já monta e lê todo o XML da SEFAZ. Falta só quem **fala com a SEFAZ**, porque:
- os webservices da SEFAZ exigem TLS mútuo (certificado do usuário no handshake) e não liberam CORS;
- só o Chrome, via extensão, usa o certificado instalado no Windows (A1 ou token A3).

## Contrato (já usado por `js/extensao.js`)
`window.postMessage` na própria página, canal `procurandonfe-manifesto-v1`:
- `ping` → `pong` com `versao`
- `soap` `{servico: "dist"|"evento", ambiente: 1|2, corpo}` → `{ok, status, texto, erro}`

## O que a extensão precisaria
1. Content script em `https://procurandodanfe.com.br/manifesto/*` que repassa as mensagens ao service worker.
2. Service worker faz `fetch` POST (SOAP 1.2, `Content-Type: application/soap+xml; charset=utf-8; action="..."`) **apenas** para as URLs de `SERVICOS` em `js/dfe.js`, e recusa qualquer outra.
3. Manifest: novos `host_permissions` (`https://www1.nfe.fazenda.gov.br/*`, `https://www.nfe.fazenda.gov.br/*`) e `matches` do site. **Isso refaz a revisão da Chrome Web Store: só fazer com aval do Diego.**
4. Política de privacidade da extensão: citar a SEFAZ/Ambiente Nacional como destino.

## Limites conhecidos
- Token A3 não assina a ciência na página (a chave não sai do token). Busca e download de notas já manifestadas funcionam.
- cStat 656 = bloqueio de 1 hora; a página guarda `bloqueadoAte` e respeita.
- Teste real contra a SEFAZ só com certificado de produção do Diego (não testável do sandbox).
