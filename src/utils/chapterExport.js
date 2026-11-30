const encoder = new TextEncoder();

export const EXPORT_FORMATS = [
  { id: 'docx', label: 'DOCX', desc: 'Word hiện đại (.docx)', canSplitZip: true },
  { id: 'epub', label: 'EPUB', desc: 'Sách điện tử (.epub)', canSplitZip: false },
  { id: 'txt', label: 'TXT', desc: 'Văn bản thuần (.txt)', canSplitZip: true },
  { id: 'html', label: 'HTML', desc: 'Trang web / In PDF (.html)', canSplitZip: true },
  { id: 'doc', label: 'DOC', desc: 'Word cổ điển (.doc)', canSplitZip: true },
  { id: 'md', label: 'MD', desc: 'Markdown (.md)', canSplitZip: true },
  { id: 'json', label: 'JSON', desc: 'Dữ liệu sao lưu (.json)', canSplitZip: false },
];

export function sanitizeFileName(name, fallback = 'mini-meow-export') {
  const raw = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return raw || fallback;
}

export function stripContentToParagraphs(content) {
  const raw = String(content || '').trim();
  if (!raw) return [];
  const hasHtml = /<[a-z][\s\S]*>/i.test(raw);
  if (!hasHtml) {
    return raw
      .replace(/\r\n/g, '\n')
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  const normalized = raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  const decoded = normalized
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return decoded
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeU16(view, offset, val) {
  view.setUint16(offset, val & 0xffff, true);
}

function writeU32(view, offset, val) {
  view.setUint32(offset, val >>> 0, true);
}

export function buildZipBytes(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  entries.forEach((entry) => {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      entry.data instanceof Uint8Array ? entry.data : encoder.encode(String(entry.data || ''));
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    writeU32(lv, 0, 0x04034b50);
    writeU16(lv, 4, 20);
    writeU16(lv, 6, 0x0800);
    writeU16(lv, 8, 0);
    writeU16(lv, 10, 0);
    writeU16(lv, 12, 0);
    writeU32(lv, 14, crc);
    writeU32(lv, 18, size);
    writeU32(lv, 22, size);
    writeU16(lv, 26, nameBytes.length);
    writeU16(lv, 28, 0);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    writeU32(cv, 0, 0x02014b50);
    writeU16(cv, 4, 20);
    writeU16(cv, 6, 20);
    writeU16(cv, 8, 0x0800);
    writeU16(cv, 10, 0);
    writeU16(cv, 12, 0);
    writeU16(cv, 14, 0);
    writeU32(cv, 16, crc);
    writeU32(cv, 20, size);
    writeU32(cv, 24, size);
    writeU16(cv, 28, nameBytes.length);
    writeU16(cv, 30, 0);
    writeU16(cv, 32, 0);
    writeU16(cv, 34, 0);
    writeU16(cv, 36, 0);
    writeU32(cv, 38, 0);
    writeU32(cv, 42, offset);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  });

  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32(ev, 0, 0x06054b50);
  writeU16(ev, 4, 0);
  writeU16(ev, 6, 0);
  writeU16(ev, 8, entries.length);
  writeU16(ev, 10, entries.length);
  writeU32(ev, 12, centralSize);
  writeU32(ev, 16, offset);
  writeU16(ev, 20, 0);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  localChunks.forEach((c) => {
    out.set(c, pos);
    pos += c.length;
  });
  centralChunks.forEach((c) => {
    out.set(c, pos);
    pos += c.length;
  });
  out.set(eocd, pos);
  return out;
}

function buildTxtString(story, chapters) {
  const lines = [story.title || 'Truyện'];
  if (story.author) lines.push(`Tác giả: ${story.author}`);
  lines.push('========================================', '');
  chapters.forEach((c) => {
    const label = c.title || `Chương ${c.id}`;
    lines.push(label);
    lines.push('----------------------------------------');
    const paras = stripContentToParagraphs(c.content);
    lines.push(...(paras.length > 0 ? paras : ['(Chưa có nội dung)']));
    lines.push('', '');
  });
  return lines.join('\r\n');
}

function buildMarkdownString(story, chapters) {
  const lines = [`# ${story.title || 'Truyện'}`, ''];
  if (story.author) lines.push(`*Tác giả: ${story.author}*`, '');
  if (story.summary) lines.push(`> ${story.summary.replace(/\n+/g, ' ')}`, '');
  chapters.forEach((c) => {
    lines.push(`## ${c.title || `Chương ${c.id}`}`, '');
    const paras = stripContentToParagraphs(c.content);
    (paras.length > 0 ? paras : ['*(Chưa có nội dung)*']).forEach((p) => {
      lines.push(p, '');
    });
    lines.push('---', '');
  });
  return lines.join('\n');
}

function buildHtmlString(story, chapters, forWordDoc = false) {
  const titleEsc = escapeHtml(story.title || 'Truyện');
  const tocHtml =
    !forWordDoc && chapters.length > 1
      ? `<nav class="toc"><h2>Mục lục (${chapters.length} chương)</h2><ol>${chapters
          .map((c, idx) => `<li><a href="#chap-${idx + 1}">${escapeHtml(c.title || `Chương ${c.id}`)}</a></li>`)
          .join('')}</ol></nav>`
      : '';
  const bodyHtml = chapters
    .map((c, idx) => {
      const paras = stripContentToParagraphs(c.content);
      const pHtml = (paras.length > 0 ? paras : ['(Chưa có nội dung)'])
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('\n');
      return `<section id="chap-${idx + 1}" class="chapter">
  <h2>${escapeHtml(c.title || `Chương ${c.id}`)}</h2>
  ${pHtml}
</section>`;
    })
    .join('\n<hr />\n');

  const rootOpen = forWordDoc
    ? '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">'
    : '<html lang="vi">';

  return `${forWordDoc ? '\ufeff' : '<!doctype html>\n'}${rootOpen}
<head>
<meta charset="utf-8" />
<title>${titleEsc}</title>
<style>
  body { font-family: "Times New Roman", Georgia, serif; max-width: 780px; margin: 32px auto; padding: 0 20px; line-height: 1.8; color: #1e293b; font-size: 16px; }
  h1 { text-align: center; margin-bottom: 6px; color: #0f172a; }
  .meta { text-align: center; color: #475569; font-style: italic; margin-bottom: 24px; }
  .toc { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px 18px; margin-bottom: 28px; }
  .toc h2 { margin-top: 0; font-size: 16px; }
  .chapter { margin-bottom: 28px; page-break-after: always; }
  .chapter h2 { color: #0369a1; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
  p { text-indent: 1.5em; margin: 0 0 0.85em; }
  hr { border: 0; border-top: 1px dashed #cbd5e1; margin: 28px 0; }
</style>
</head>
<body>
  <h1>${titleEsc}</h1>
  ${story.author ? `<div class="meta">Tác giả: ${escapeHtml(story.author)}</div>` : ''}
  ${tocHtml}
  ${bodyHtml}
</body>
</html>`;
}

function buildDocxBytes(story, chapters) {
  const parasXml = [];
  parasXml.push(
    `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${escapeXml(story.title || 'Truyện')}</w:t></w:r></w:p>`
  );
  if (story.author) {
    parasXml.push(
      `<w:p><w:r><w:rPr><w:i/></w:rPr><w:t>${escapeXml(`Tác giả: ${story.author}`)}</w:t></w:r></w:p>`
    );
  }
  chapters.forEach((c, idx) => {
    const breakXml = idx > 0 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '';
    if (breakXml) parasXml.push(breakXml);
    parasXml.push(
      `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>${escapeXml(c.title || `Chương ${c.id}`)}</w:t></w:r></w:p>`
    );
    const paras = stripContentToParagraphs(c.content);
    (paras.length > 0 ? paras : ['(Chưa có nội dung)']).forEach((line) => {
      parasXml.push(
        `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
      );
    });
  });

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parasXml.join('\n    ')}
    <w:sectPr/>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr>
    <w:pPr><w:spacing w:after="160" w:line="320" w:lineRule="auto"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="Heading 1"/>
    <w:rPr><w:b/><w:sz w:val="36"/></w:rPr>
    <w:pPr><w:spacing w:before="240" w:after="160"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="Heading 2"/>
    <w:rPr><w:b/><w:sz w:val="30"/></w:rPr>
    <w:pPr><w:spacing w:before="200" w:after="140"/></w:pPr>
  </w:style>
</w:styles>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return buildZipBytes([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: relsXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/document.xml', data: documentXml },
  ]);
}

function buildEpubBytes(story, chapters) {
  const bookId = `urn:uuid:minimeow-${sanitizeFileName(story.id || story.title)}-${Date.now()}`;
  const files = [
    { name: 'mimetype', data: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      data: `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    },
  ];

  const manifestItems = [];
  const spineItems = [];
  const navPoints = [];

  chapters.forEach((c, idx) => {
    const fileId = `chap_${String(idx + 1).padStart(4, '0')}`;
    const href = `${fileId}.xhtml`;
    const title = c.title || `Chương ${c.id}`;
    const paras = stripContentToParagraphs(c.content);
    const parasHtml = (paras.length > 0 ? paras : ['(Chưa có nội dung)'])
      .map((p) => `<p>${escapeXml(p)}</p>`)
      .join('\n    ');
    const xhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="vi">
<head>
  <title>${escapeXml(title)}</title>
  <style type="text/css">
    body { font-family: serif; line-height: 1.75; margin: 1em; }
    h2 { margin-bottom: 1em; }
    p { text-indent: 1.2em; margin: 0 0 0.75em; }
  </style>
</head>
<body>
  <h2>${escapeXml(title)}</h2>
  ${parasHtml}
</body>
</html>`;
    files.push({ name: `OEBPS/${href}`, data: xhtml });
    manifestItems.push(`<item id="${fileId}" href="${href}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${fileId}"/>`);
    navPoints.push(
      `<navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}"><navLabel><text>${escapeXml(title)}</text></navLabel><content src="${href}"/></navPoint>`
    );
  });

  files.push({
    name: 'OEBPS/toc.ncx',
    data: `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(bookId)}"/>
  </head>
  <docTitle><text>${escapeXml(story.title || 'Truyện')}</text></docTitle>
  <navMap>
    ${navPoints.join('\n    ')}
  </navMap>
</ncx>`,
  });

  files.push({
    name: 'OEBPS/content.opf',
    data: `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(story.title || 'Truyện')}</dc:title>
    <dc:creator>${escapeXml(story.author || 'Mini Meow')}</dc:creator>
    <dc:language>vi</dc:language>
    <dc:identifier id="BookId">${escapeXml(bookId)}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`,
  });

  return buildZipBytes(files);
}

function buildSingleFormatBlob(story, chapters, format) {
  switch (format) {
    case 'docx':
      return {
        blob: new Blob([buildDocxBytes(story, chapters)], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
        ext: 'docx',
      };
    case 'epub':
      return {
        blob: new Blob([buildEpubBytes(story, chapters)], {
          type: 'application/epub+zip',
        }),
        ext: 'epub',
      };
    case 'doc':
      return {
        blob: new Blob([buildHtmlString(story, chapters, true)], {
          type: 'application/msword;charset=utf-8',
        }),
        ext: 'doc',
      };
    case 'html':
      return {
        blob: new Blob([buildHtmlString(story, chapters, false)], {
          type: 'text/html;charset=utf-8',
        }),
        ext: 'html',
      };
    case 'md':
      return {
        blob: new Blob([buildMarkdownString(story, chapters)], {
          type: 'text/markdown;charset=utf-8',
        }),
        ext: 'md',
      };
    case 'json':
      return {
        blob: new Blob(
          [
            JSON.stringify(
              {
                story: {
                  id: story.id,
                  title: story.title,
                  author: story.author || '',
                  summary: story.summary || '',
                },
                exportedAt: new Date().toISOString(),
                chaptersCount: chapters.length,
                chapters: chapters.map((c) => ({
                  id: c.id,
                  title: c.title,
                  vip: Boolean(c.vip),
                  price: Number(c.price) || 0,
                  requiredPoints: Number(c.requiredPoints) || 0,
                  content: c.content || '',
                })),
              },
              null,
              2
            ),
          ],
          { type: 'application/json;charset=utf-8' }
        ),
        ext: 'json',
      };
    case 'txt':
    default:
      return {
        blob: new Blob([buildTxtString(story, chapters)], {
          type: 'text/plain;charset=utf-8',
        }),
        ext: 'txt',
      };
  }
}

export function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

export function exportChaptersToFile({ story, chapters, format = 'docx', packageMode = 'single' }) {
  if (!chapters || chapters.length === 0) {
    throw new Error('Chưa có chương nào để xuất.');
  }
  const baseName = sanitizeFileName(story?.title || story?.id || 'truyen');
  const fmtInfo = EXPORT_FORMATS.find((f) => f.id === format) || EXPORT_FORMATS[0];

  if (packageMode === 'zip' && fmtInfo.canSplitZip && chapters.length > 1) {
    const zipEntries = chapters.map((c, idx) => {
      const chapBase = sanitizeFileName(`Chuong_${String(c.id || idx + 1).padStart(3, '0')}_${c.title || ''}`, `Chuong_${idx + 1}`);
      if (format === 'docx') {
        return { name: `${chapBase}.docx`, data: buildDocxBytes(story, [c]) };
      }
      if (format === 'doc') {
        return { name: `${chapBase}.doc`, data: buildHtmlString(story, [c], true) };
      }
      if (format === 'html') {
        return { name: `${chapBase}.html`, data: buildHtmlString(story, [c], false) };
      }
      if (format === 'md') {
        return { name: `${chapBase}.md`, data: buildMarkdownString(story, [c]) };
      }
      return { name: `${chapBase}.txt`, data: buildTxtString(story, [c]) };
    });
    const zipBytes = buildZipBytes(zipEntries);
    const filename = `${baseName}_${chapters.length}chuong_${format}.zip`;
    triggerFileDownload(new Blob([zipBytes], { type: 'application/zip' }), filename);
    return { filename, count: chapters.length };
  }

  const singleSuffix =
    chapters.length === 1
      ? `_${sanitizeFileName(chapters[0].title || `Chuong_${chapters[0].id}`, 'chuong')}`
      : `_${chapters.length}chuong`;
  const { blob, ext } = buildSingleFormatBlob(story, chapters, format);
  const filename = `${baseName}${singleSuffix}.${ext}`;
  triggerFileDownload(blob, filename);
  return { filename, count: chapters.length };
}
