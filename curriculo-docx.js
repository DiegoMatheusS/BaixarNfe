/* Exporta o currículo para Word (.docx) no navegador, montando o OOXML com JSZip. Chamado por curriculo.js. */
(() => {
  'use strict';
  const FONT = { sans: 'Arial', humanist: 'Calibri', serif: 'Georgia', classic: 'Times New Roman' };
  const SIZE = { p: 19, m: 21, g: 23 }; // meio-pontos
  const MM = 56.6929; // twips por mm
  const tw = (mm) => Math.round(mm * MM);
  const has = (v) => !!(v && String(v).trim());
  const x = (v) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function build(S, JSZip, k = 1) {
    const font = FONT[S.font] || 'Arial';
    const sz = Math.max(16, Math.round((SIZE[S.size] || 21) * k));
    const accent = (S.color || '#13795b').replace('#', '').toUpperCase();
    const lum = (() => { const n = parseInt(accent, 16); const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255); })();
    const onAccent = lum > 0.42 ? '14201C' : 'FFFFFF';
    const photoOk = has(S.p.photo) && ['moderno', 'foto', 'primeiro'].includes(S.tpl);
    let photoBytes = null;
    if (photoOk) {
      const m = S.p.photo.match(/^data:image\/jpeg;base64,(.+)$/i);
      if (m) { const bin = atob(m[1]); photoBytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) photoBytes[i] = bin.charCodeAt(i); }
    }

    const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.size ? `<w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
    const tab = '<w:r><w:tab/></w:r>';
    const para = (inner, o = {}) => `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.border ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="${o.border}"/></w:pBdr>` : ''}${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : ''}${o.tabs ? `<w:tabs><w:tab w:val="right" w:pos="${o.tabs}"/></w:tabs>` : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 40 : o.after}" w:line="${o.line || 264}" w:lineRule="auto"/>${o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.hang || 0}"/>` : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${inner}</w:p>`;

    function descParas(text, o = {}) {
      const col = o.color;
      return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
        const m = l.match(/^[-•*–]\s+(.*)$/);
        return m ? para(run('•', { color: col }) + tab + run(m[1], { color: col }), { ind: 284, hang: 284, after: 20 }) : para(run(l, { color: col }), { after: 40 });
      }).join('');
    }
    const heading = (t, w, o = {}) => para(run(String(t).toUpperCase(), { b: 1, color: o.color || accent, size: sz }), { before: 200, after: 80, border: o.noBorder ? '' : (o.color || accent), keep: 1 });

    function secBlocks(s, width, o = {}) {
      const col = o.color;
      let body = '';
      if (s.type === 'summary' || s.type === 'custom') body = has(s.text) ? descParas(s.text, o) : '';
      else if (s.type === 'skills') {
        const parts = String(s.text || '').split(/[\n,;]+/).map((t) => t.trim()).filter(Boolean);
        body = parts.length ? para(run(parts.join(' · '), { color: col })) : '';
      } else if (s.type === 'languages') {
        body = s.items.filter((i) => has(i.name)).map((i) => para(run(i.name, { b: 1, color: col }) + (has(i.level) ? run('  ' + i.level, { color: col }) : ''), { after: 20 })).join('');
      } else if (s.type === 'experience' || s.type === 'education' || s.type === 'courses') {
        body = s.items.map((i) => {
          let title, date, sub, desc = '';
          if (s.type === 'experience') { if (!has(i.role) && !has(i.company)) return ''; title = i.role; date = [i.start, i.end].filter(has).join(' – '); sub = [i.company, i.place].filter(has).join(' · '); desc = i.desc; }
          else if (s.type === 'education') { if (!has(i.course) && !has(i.school)) return ''; title = i.course; date = [i.start, i.end].filter(has).join(' – '); sub = i.school; desc = i.desc; }
          else { if (!has(i.name)) return ''; title = i.name; date = i.year; sub = [i.school, i.hours].filter(has).join(' · '); }
          return para(run(title, { b: 1, color: col }) + (has(date) ? tab + run(date, { color: col || '555555', size: sz - 2 }) : ''), { tabs: width, keep: 1, before: 80, after: 0 }) +
            (has(sub) ? para(run(sub, { color: col || '3D444A' }), { after: 20, keep: has(desc) ? 1 : 0 }) : '') + (has(desc) ? descParas(desc, o) : '');
        }).join('');
      }
      return body ? heading(s.title, width, o) + body : '';
    }

    const sections = S.sections.filter((s) => s.on);
    const contacts = [S.p.phone, S.p.email, S.p.city, S.p.linkedin, S.p.site, S.p.extra].filter(has);
    const name = has(S.p.name) ? S.p.name : 'Seu nome';
    const W = tw(210 - 30); // largura útil (margens 15mm)
    let rels = '';
    let drawing = (mm) => {
      const e = Math.round(mm * 36000);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${e}" cy="${e}"/><wp:docPr id="1" name="Foto" descr="Foto"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="foto.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPhoto"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${e}" cy="${e}"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    const noBorders = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
    const cell = (w, inner, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : ''}<w:tcMar><w:top w:w="${o.pt || 0}" w:type="dxa"/><w:left w:w="${o.pl || 0}" w:type="dxa"/><w:bottom w:w="${o.pb || 0}" w:type="dxa"/><w:right w:w="${o.pr || 0}" w:type="dxa"/></w:tcMar><w:vAlign w:val="${o.va || 'top'}"/></w:tcPr>${inner || '<w:p/>'}</w:tc>`;
    const table = (grid, cells) => `<w:tbl><w:tblPr><w:tblW w:w="${grid.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${noBorders}</w:tblPr><w:tblGrid>${grid.map((g) => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid><w:tr>${cells}</w:tr></w:tbl>`;

    const nameP = (color, size) => para(run(name, { b: 1, color, size }), { after: 20, line: 240 }) + (has(S.p.role) ? para(run(S.p.role, { color: color === accent ? '1D2125' : color, size: sz + 4 }), { after: 60 }) : '');
    let body = '';
    let sectPr = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${tw(14)}" w:right="${tw(15)}" w:bottom="${tw(14)}" w:left="${tw(15)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;

    if (S.tpl === 'moderno') {
      const sideW = tw(66), gap = tw(5), mainW = tw(210 - 18) - sideW - gap; // margens 9mm
      sectPr = sectPr.replace(/w:right="\d+"/, `w:right="${tw(9)}"`).replace(/w:left="\d+"/, `w:left="${tw(9)}"`).replace(/w:top="\d+"/, `w:top="${tw(9)}"`).replace(/w:bottom="\d+"/, `w:bottom="${tw(9)}"`);
      const white = { color: onAccent };
      let side = '';
      if (photoBytes) side += para(drawing(34) , { after: 160, jc: 'left' });
      if (contacts.length) side += heading('Contato', 0, { color: onAccent }) + contacts.map((c) => para(run(c, white), { after: 40 })).join('');
      side += sections.filter((s) => s.type === 'skills' || s.type === 'languages').map((s) => secBlocks(s, sideW - tw(14), white)).join('');
      const main = para(run(name, { b: 1, color: accent, size: sz + 18 }), { after: 20, line: 240 }) + (has(S.p.role) ? para(run(S.p.role, { size: sz + 4 }), { after: 120 }) : '') +
        sections.filter((s) => s.type !== 'skills' && s.type !== 'languages').map((s) => secBlocks(s, mainW - tw(6))).join('');
      body = table([sideW, gap, mainW], cell(sideW, side, { shade: accent, pt: tw(8), pl: tw(7), pr: tw(7), pb: tw(8) }) + cell(gap, '', {}) + cell(mainW, main, { pt: tw(6), pr: tw(6) })) + para('', { after: 0 });
    } else if (S.tpl === 'primeiro') {
      const inner = para(run(name, { b: 1, color: onAccent, size: sz + 20 }), { after: 20, line: 240 }) + (has(S.p.role) ? para(run(S.p.role, { color: onAccent, size: sz + 4 }), { after: 60 }) : '') + (contacts.length ? para(run(contacts.join('   '), { color: onAccent, size: sz - 2 }), { after: 0 }) : '');
      const head = photoBytes
        ? table([tw(40), W - tw(40)], cell(tw(40), para(drawing(28), { after: 0, jc: 'center' }), { shade: accent, pt: tw(6), pb: tw(6), pl: tw(6), va: 'center' }) + cell(W - tw(40), inner, { shade: accent, pt: tw(6), pb: tw(6), pl: tw(4), pr: tw(6), va: 'center' }))
        : table([W], cell(W, inner, { shade: accent, pt: tw(7), pb: tw(7), pl: tw(7), pr: tw(7) }));
      body = head + para('', { after: 60 }) + sections.map((s) => secBlocks(s, W)).join('');
    } else {
      const col = accent;
      const info = contacts.length ? para(run(contacts.join('   |   '), { size: sz - 2, color: '3D444A' }), { after: 80 }) : '';
      const titleColor = ['foto', 'classico'].includes(S.tpl) || S.tpl === 'ats' ? col : col;
      const left = S.tpl === 'classico' ? 'center' : 'left';
      if (S.tpl === 'foto' && photoBytes) {
        body = table([tw(36), W - tw(36)], cell(tw(36), para(drawing(28), { after: 0 }), { va: 'center' }) + cell(W - tw(36), nameP(titleColor, sz + 20) + info, { va: 'center' })) + para('', { after: 60, border: col });
      } else {
        const nm = para(run(name, { b: 1, color: S.tpl === 'ats' || S.tpl === 'minimalista' ? '1D2125' : titleColor, size: sz + 20 }), { after: 20, line: 240, jc: left });
        const rl = has(S.p.role) ? para(run(S.p.role, { size: sz + 4 }), { after: 60, jc: left }) : '';
        body = nm + rl + (contacts.length ? para(run(contacts.join('   |   '), { size: sz - 2, color: '3D444A' }), { after: 60, jc: left, border: S.tpl === 'minimalista' ? '' : col }) : '');
      }
      body += sections.map((s) => secBlocks(s, W, S.tpl === 'minimalista' ? { noBorder: true } : {})).join('');
    }

    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body}${sectPr}</w:body></w:document>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
    const zip = new JSZip();
    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
    zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x('Currículo - ' + name)}</dc:title></cp:coreProperties>`);
    rels = `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` + (photoBytes ? `<Relationship Id="rIdPhoto" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/foto.jpg"/>` : '');
    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`);
    zip.file('word/document.xml', doc);
    zip.file('word/styles.xml', styles);
    if (photoBytes) zip.file('word/media/foto.jpg', photoBytes);
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
  }

  window.cvBuildDocx = build;
})();
