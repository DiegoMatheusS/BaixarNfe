# NFS-e em Lote — Emissor Nacional

Extensão para Chrome (Manifest V3) que baixa em lote, num único ZIP, os **XMLs e PDFs das NFS-e** recebidas ou emitidas no [Emissor Nacional](https://www.nfse.gov.br/EmissorNacional/Notas/Recebidas). O portal só permite baixar uma nota por vez; a extensão automatiza isso usando a sessão que o usuário já abriu com o certificado digital.

![Painel da extensão](../img/painel-conferir.png)

## Como funciona

1. O usuário entra no Emissor Nacional com o certificado digital.
2. Um botão **Baixar em lote** aparece no canto da tela e abre um painel lateral.
3. Escolhe **Recebidas** ou **Emitidas**, o período e os arquivos (XML, PDF).
4. A extensão lista as notas (dividindo períodos > 30 dias e seguindo a paginação), mostra a contagem e o valor total, e o usuário pode desmarcar notas.
5. Baixa XML (`/Notas/Download/NFSe/{chave}`) e PDF (`/Notas/Download/DANFSe/{chave}`) de cada nota e gera `NFSe_<tipo>_<inicio>_a_<fim>.zip` com as pastas `XML/`, `PDF/` e um `resumo.csv`. Erros temporários (rede, tempo esgotado, HTTP 429/5xx) são repetidos com espera crescente e, no fim do lote, as notas que falharam por esse motivo entram numa rodada de retentativas só com a parte que faltou (XML ou PDF), sem refazer o que já baixou e sem cair no captcha do portal antes da última rodada. Se ainda sobrar falha, a tela final tem “Tentar só as que falharam”.

Tudo roda dentro da página do portal (mesma origem). Nenhum dado é enviado a terceiros.

## Estrutura

| Caminho | O que é |
| --- | --- |
| `manifest.json` | Manifesto MV3 (permissões: `storage`, `downloads` para renomear os arquivos baixados no portal, e acesso a `nfse.gov.br`) |
| `src/nfse-core.js` | Listagem, paginação, download com retentativas, validação XML/PDF, ZIP e CSV |
| `src/content.js` | Botão flutuante e painel (Shadow DOM) dentro do Emissor Nacional |
| `src/panel-css.js` | Estilos do painel |
| `popup/` | Popup do ícone da extensão |
| `lib/jszip.min.js` | [JSZip 3.10.1](https://stuk.github.io/jszip/) (MIT) |
| `lib/jspdf.umd.min.js` | [jsPDF 2.5.2](https://github.com/parallax/jsPDF) (MIT), gera o DANFSe |
| `lib/qrcode.js` | [qrcode-generator 2.0.4](https://github.com/kazuhikoarase/qrcode-generator) (MIT) |
| `lib/municipios.js` | Nomes dos municípios do IBGE, do pacote `@br-geo-kit/ibge` (MIT) |
| `src/adn.js` | Distribuição de documentos do ADN por NSU (sincronização incremental, IndexedDB) |
| `src/frame.js` | Fila das notas que só existem no portal, na mesma aba (o portal bloqueia iframe): destaca a nota e clica no download para o captcha; ao baixar, segue para a próxima e, no fim, o painel reabre com o resumo |
| `src/danfse.js` | DANFSe v2.0 (NT 008/2026) a partir do XML; posições adaptadas do template MIT de `nfse-nacional/danfse-php` |
| `../index.html` | Página de apresentação e download em procurandodanfe.com.br/extensao-nfse/ |
| `build.sh` | Gera `../nfse-em-lote.zip`, o arquivo baixado pela página |

## Instalação (modo desenvolvedor)

1. Baixe o ZIP em https://procurandodanfe.com.br/extensao-nfse/ (ou rode `./build.sh`) e extraia numa pasta fixa.
2. Abra `chrome://extensions` e ligue **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta extraída.

## Atualizar a versão publicada

Depois de mudar o código, aumente `version` no `manifest.json`, rode `./build.sh` e faça commit do `../nfse-em-lote.zip` junto. O Cloudflare Pages publica no push da `main`.

## Aviso

Ferramenta independente, sem vínculo com a Receita Federal ou com o Portal Nacional da NFS-e. O layout do portal pode mudar; se a listagem parar de encontrar notas, ajuste os seletores em `parseListagem` (`src/nfse-core.js`).
