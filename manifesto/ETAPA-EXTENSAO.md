# Etapa da extensão (NÃO implementada neste PR)

A página `/manifesto/` já monta e lê todo o XML da SEFAZ. Falta só quem **fala com a SEFAZ**, porque:
- os webservices da SEFAZ exigem TLS mútuo (certificado do usuário no handshake) e não liberam CORS;
- só o Chrome, via extensão, usa o certificado instalado no Windows (A1 ou token A3).

## Contrato (já usado por `js/extensao.js`)
`window.postMessage` na própria página, canal `procurandonfe-manifesto-v1`:
- `ping` → `pong` com `versao`
- `soap` `{servico: "dist"|"evento", ambiente: 1|2, corpo}` → `{ok, status, texto, erro}`

## O que a extensão precisaria
1. (Implementado no PR da extensão 1.5.0) Canal `chrome.runtime.sendMessage` via `externally_connectable`, sem content script nem aviso de instalação.
2. Service worker faz `fetch` POST (SOAP 1.2, `Content-Type: application/soap+xml; charset=utf-8; action="..."`) **apenas** para as URLs de `SERVICOS` em `js/dfe.js`, e recusa qualquer outra.
3. Manifest: `optional_host_permissions` (SEFAZ) + `externally_connectable`. Usuários atuais não veem aviso. Revisão normal de atualização na loja.
4. Política de privacidade da extensão: citar a SEFAZ/Ambiente Nacional como destino.

## Limites conhecidos
- Token A3 não assina a ciência na página (a chave não sai do token). Busca e download de notas já manifestadas funcionam.
- cStat 656 = bloqueio de 1 hora; a página guarda `bloqueadoAte` e respeita.
- Teste real contra a SEFAZ só com certificado de produção do Diego (não testável do sandbox).
