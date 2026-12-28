/* Exporta o relatório de rescisão para Word (.docx) no navegador, montando o OOXML com JSZip.
 * Chamado por rescisao-ui.js. Recebe um modelo simples: { titulo, subtitulo, secoes: [{ t, pares, lista, tabela:{cab,linhas}, nota }] }. */
(() => {
  'use strict';
  const ACCENT = '0D5C46';
  const x = (v) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.size ? `<w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const para = (inner, o = {}) => `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.border ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="${o.border}"/></w:pBdr>` : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 80 : o.after}"/>${o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.hang || 0}"/>` : ''}</w:pPr>${inner}</w:p>`;
  const bullet = (t) => para(run('•  ') + run(t), { ind: 300, hang: 300, after: 40 });
  const W = 10206; // largura útil em twips (A4 com margens de 15 mm)
  const cell = (w, inner, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : ''}<w:tcMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar></w:tcPr>${inner}</w:tc>`;
  const borders = '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="999999"/><w:left w:val="single" w:sz="4" w:color="999999"/><w:bottom w:val="single" w:sz="4" w:color="999999"/><w:right w:val="single" w:sz="4" w:color="999999"/><w:insideH w:val="single" w:sz="4" w:color="999999"/><w:insideV w:val="single" w:sz="4" w:color="999999"/></w:tblBorders>';
  function tabela(larguras, cab, linhas) {
    const row = (cels, head) => `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${cels.map((c, i) => cell(larguras[i], para(run(c, { b: head, size: 18, color: head ? 'FFFFFF' : undefined }), { after: 0 }), { shade: head ? ACCENT : undefined })).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${borders}</w:tblPr><w:tblGrid>${larguras.map((g) => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>${row(cab, true)}${linhas.map((l) => row(l, false)).join('')}</w:tbl>${para('', { after: 60 })}`;
  }

  function build(modelo, JSZip) {
    let body = para(run(modelo.titulo, { b: 1, color: ACCENT, size: 36 }), { after: 40 }) + para(run(modelo.subtitulo, { size: 18, color: '555555' }), { after: 160 });
    (modelo.secoes || []).forEach((s) => {
      body += para(run(s.t, { b: 1, color: ACCENT, size: 26 }), { before: 200, after: 80, border: ACCENT, keep: 1 });
      if (s.pares) body += tabela([3600, W - 3600], ['Item', 'Valor'], s.pares);
      if (s.tabela) body += tabela([2500, W - 2500 - 1700, 1700], s.tabela.cab, s.tabela.linhas);
      if (s.nota) body += para(run(s.nota, { b: 1 }), { after: 80 });
      (s.lista || []).filter(Boolean).forEach((t) => { body += bullet(t); });
    });
    const sectPr = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="794" w:right="850" w:bottom="794" w:left="850" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body}${sectPr}</w:body></w:document>`);
    zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`);
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
  }
  window.rescBuildDocx = build;
})();
