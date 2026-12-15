#!/usr/bin/env bash
# Gera o pacote da extensão em ../nfse-em-lote.zip (baixado pela página /extensao-nfse/).
set -euo pipefail
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
mkdir -p "$tmp/nfse-em-lote"
cp -r manifest.json icons lib popup src autorizar LEIA-ME.txt "$tmp/nfse-em-lote/"
rm -f ../nfse-em-lote.zip
(cd "$tmp" && zip -qr nfse-em-lote.zip nfse-em-lote)
mv "$tmp/nfse-em-lote.zip" ../nfse-em-lote.zip
rm -rf "$tmp"
echo "OK: extensao-nfse/nfse-em-lote.zip"
