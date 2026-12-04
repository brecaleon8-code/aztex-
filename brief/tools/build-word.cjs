// Builds a Word (.docx) copy of each brief document into brief/word/.
// Run from the repository root: npm run brief:word
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, Header, ImageRun, LevelFormat, LineRuleType, Packer,
  PageNumber, Paragraph, ShadingType, Tab, TabStopType, Table, TableCell, TableRow, TextRun, WidthType, HeadingLevel,
} = require('docx');

const DIR = path.join(__dirname, '..');
const OUT = path.join(DIR, 'word');

const DOCS = [
  ['README.md', '00 Start here'],
  ['01-vision-and-plan.md', '01 Vision and plan'],
  ['02-product.md', '02 The product'],
  ['03-brand.md', '03 Brand'],
  ['04-developers.md', '04 For developers'],
  ['05-marketing.md', '05 For marketing'],
  ['06-glossary.md', '06 Glossary'],
];

const FONT = 'Arial';
const MONO = 'Consolas';
const INK = '16130F';
const MUTED = '5E6268';
const GREEN = '1F8A6E';
const LINE = 'D8D8CF';
const CHIP = 'ECECE6';
const GAP = 'F5E7BF';
const CONTENT = 11906 - 2 * 1300; // A4 width minus side margins, in DXA

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('Not a JPEG');
}

// ---- Inline text: flatten marked's tokens into styled segments, then into runs ----
function segments(tokens, style = {}) {
  const out = [];
  for (const t of tokens || []) {
    switch (t.type) {
      case 'strong': out.push(...segments(t.tokens, { ...style, bold: true })); break;
      case 'em': out.push(...segments(t.tokens, { ...style, italics: true })); break;
      case 'del': out.push(...segments(t.tokens, { ...style, strike: true })); break;
      case 'codespan': {
        const text = decode(t.text);
        const hex = /^#([0-9A-Fa-f]{6})$/.exec(text);
        if (hex) out.push({ text: '■ ', style: { ...style, color: hex[1].toUpperCase(), swatch: true } });
        out.push({ text, style: { ...style, code: true } });
        break;
      }
      case 'link':
        // Links between the brief's own files become the file's name in bold; the Word folder has no .md files.
        if (/\.md$/.test(t.href)) out.push(...segments(t.tokens, { ...style, bold: true }));
        else out.push(...segments(t.tokens, { ...style, link: t.href }));
        break;
      case 'br': out.push({ text: '', style: { ...style, br: true } }); break;
      case 'escape': out.push({ text: decode(t.text), style }); break;
      case 'text':
        if (t.tokens) out.push(...segments(t.tokens, style));
        else out.push({ text: decode(t.text), style });
        break;
      case 'html': break;
      default: if (t.text) out.push({ text: decode(t.text), style });
    }
  }
  return out;
}

const key = (s) => JSON.stringify(s);
function runs(tokens, base = {}) {
  // Merge neighbours with the same style so a placeholder split across tokens, like [\_\_], is found whole.
  const merged = [];
  for (const s of segments(tokens)) {
    const last = merged[merged.length - 1];
    if (last && !s.style.br && !last.style.br && !s.style.swatch && !last.style.swatch && key(last.style) === key(s.style)) last.text += s.text;
    else merged.push({ ...s });
  }
  const result = [];
  for (const { text, style } of merged) {
    if (style.br) { result.push(new TextRun({ break: 1 })); continue; }
    const make = (txt, gap) => {
      const opts = {
        text: txt,
        font: style.code ? MONO : base.font || FONT,
        size: style.code ? (base.size || 22) - 2 : base.size,
        bold: style.bold || base.bold,
        italics: style.italics || base.italics,
        strike: style.strike,
        color: style.color || (style.italics ? MUTED : base.color),
      };
      if (style.code) opts.shading = { type: ShadingType.CLEAR, color: 'auto', fill: CHIP };
      if (gap) { opts.shading = { type: ShadingType.CLEAR, color: 'auto', fill: GAP }; opts.bold = true; opts.color = '5C4300'; }
      if (style.link) return new ExternalHyperlink({ link: style.link, children: [new TextRun({ ...opts, color: GREEN, underline: {} })] });
      return new TextRun(opts);
    };
    if (style.code || style.swatch) { result.push(make(text)); continue; }
    // Words in square brackets are gaps still to fill: highlight them.
    let i = 0;
    for (const m of text.matchAll(/\[[^\]\n]{1,40}\]/g)) {
      if (m.index > i) result.push(make(text.slice(i, m.index)));
      result.push(make(m[0], true));
      i = m.index + m[0].length;
    }
    if (i < text.length) result.push(make(text.slice(i)));
  }
  return result;
}

const plain = (tokens) => segments(tokens).map((s) => s.text).join('');

// ---- Blocks ----
let listInstance = 0;
function blocks(tokens, ctx = {}) {
  const out = [];
  for (const t of tokens) {
    switch (t.type) {
      case 'heading': {
        const level = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4][Math.min(t.depth, 4) - 1];
        out.push(new Paragraph({ heading: level, children: runs(t.tokens) }));
        if (t.depth === 1) out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: GREEN, space: 1 } }, spacing: { after: 240 }, children: [] }));
        break;
      }
      case 'paragraph': {
        if (ctx.skip && ctx.skip(t)) break;
        const only = t.tokens.length === 1 && t.tokens[0].type === 'image' ? t.tokens[0] : null;
        if (only) { out.push(image(only)); break; }
        out.push(new Paragraph({ children: runs(t.tokens, ctx.run), ...(ctx.para || {}) }));
        break;
      }
      case 'text':
        out.push(new Paragraph({ children: runs(t.tokens || [{ type: 'text', text: t.text }], ctx.run), ...(ctx.para || {}) }));
        break;
      case 'list': {
        const ordered = t.ordered;
        const instance = ++listInstance;
        const level = ctx.level || 0;
        for (const item of t.items) {
          let first = true;
          for (const sub of item.tokens) {
            if (sub.type === 'list') { out.push(...blocks([sub], { ...ctx, level: level + 1 })); continue; }
            if (sub.type === 'space') continue;
            const tok = sub.type === 'text' || sub.type === 'paragraph' ? sub.tokens || [{ type: 'text', text: sub.text }] : null;
            if (!tok) { out.push(...blocks([sub], ctx)); continue; }
            out.push(new Paragraph({
              children: runs(tok),
              spacing: { after: 80 },
              ...(first
                ? { numbering: { reference: ordered ? 'numbers' : 'bullets', level, instance: ordered ? instance : 0 } }
                : { indent: { left: 360 * (level + 1) + 360 } }),
            }));
            first = false;
          }
        }
        break;
      }
      case 'table': out.push(table(t, ctx)); out.push(new Paragraph({ spacing: { after: 60 }, children: [] })); break;
      case 'blockquote':
        out.push(...blocks(t.tokens, {
          ...ctx,
          run: { size: 24, bold: true },
          para: {
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E8F1ED' },
            border: { left: { style: BorderStyle.SINGLE, size: 24, color: GREEN, space: 8 } },
            indent: { left: 200, right: 200 },
            spacing: { before: 160, after: 200, line: 300, lineRule: LineRuleType.AUTO },
          },
        }));
        break;
      case 'code':
        for (const line of t.text.split('\n')) {
          out.push(new Paragraph({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F1EC' },
            spacing: { after: 0, line: 260, lineRule: LineRuleType.AUTO },
            indent: { left: 160, right: 160 },
            children: [new TextRun({ text: line || ' ', font: MONO, size: 16 })],
          }));
        }
        out.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        break;
      case 'hr':
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 1 } }, children: [] }));
        break;
      case 'space': break;
      default: if (t.tokens) out.push(new Paragraph({ children: runs(t.tokens) }));
    }
  }
  return out;
}

function image(t) {
  const file = path.join(DIR, t.href);
  const data = fs.readFileSync(file);
  const { w, h } = jpegSize(data);
  const width = 600;
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 120, after: 240, line: 240, lineRule: LineRuleType.AUTO },
    children: [new ImageRun({ type: 'jpg', data, transformation: { width, height: Math.round((width * h) / w) }, altText: { title: t.text, description: t.text, name: path.basename(t.href) } })],
  });
}

function table(t, ctx) {
  let rows = t.rows;
  if (ctx.skipRow) rows = rows.filter((r) => !ctx.skipRow(r.map((c) => plain(c.tokens))));
  const all = [t.header, ...rows];
  const n = t.header.length;
  // Share the width by how much each column holds, within limits.
  const weight = Array.from({ length: n }, (_, i) => Math.min(48, Math.max(...all.map((r) => plain(r[i].tokens).length))) + 6);
  const sum = weight.reduce((a, b) => a + b, 0);
  const widths = weight.map((w) => Math.round((CONTENT * w) / sum));
  widths[n - 1] += CONTENT - widths.reduce((a, b) => a + b, 0);
  const line = { style: BorderStyle.SINGLE, size: 4, color: LINE };
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const cell = (c, i, head) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    margins: { top: 80, bottom: 80, left: 110, right: 110 },
    shading: head ? { type: ShadingType.CLEAR, color: 'auto', fill: CHIP } : undefined,
    children: [new Paragraph({ spacing: { after: 0, line: 264, lineRule: LineRuleType.AUTO }, children: runs(c.tokens, { size: 19, bold: head }) })],
  });
  return new Table({
    width: { size: CONTENT, type: WidthType.DXA },
    columnWidths: widths,
    borders: { top: line, bottom: line, left: none, right: none, insideHorizontal: line, insideVertical: none },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: t.header.map((c, i) => cell(c, i, true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false)) })),
    ],
  });
}

// ---- Document ----
const wordmark = fs.readFileSync(path.join(DIR, 'assets/logo/aztex-wordmark-on-light.png'));

function build(file, title) {
  listInstance = 0;
  const md = fs.readFileSync(path.join(DIR, file), 'utf8');
  const ctx = file === 'README.md'
    ? {
        // The Word folder holds only the Word files and assets: leave out the lines about the PDF and Word folders and the Markdown sources.
        skip: (p) => /^Maintainers:/.test(plain(p.tokens)),
        skipRow: (cells) => ['pdf/', 'word/'].includes(cells[0].trim()),
      }
    : {};
  const body = blocks(marked.lexer(md), ctx);
  const small = { font: FONT, size: 16, color: MUTED };
  return new Document({
    creator: 'Aztex',
    title: `Aztex brief: ${title.slice(3)}`,
    styles: {
      default: { document: { run: { font: FONT, size: 22, color: INK }, paragraph: { spacing: { after: 140, line: 288, lineRule: LineRuleType.AUTO } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 48, bold: true, color: INK }, paragraph: { spacing: { before: 0, after: 80 }, keepNext: true, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 30, bold: true, color: INK }, paragraph: { spacing: { before: 360, after: 120 }, keepNext: true, outlineLevel: 1 } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 24, bold: true, color: INK }, paragraph: { spacing: { before: 240, after: 80 }, keepNext: true, outlineLevel: 2 } },
        { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 22, bold: true, color: INK }, paragraph: { spacing: { before: 200, after: 60 }, keepNext: true, outlineLevel: 3 } },
      ],
    },
    numbering: {
      config: [
        { reference: 'bullets', levels: [0, 1, 2].map((level) => ({ level, format: LevelFormat.BULLET, text: ['•', '–', '▪'][level], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 260 } } } })) },
        { reference: 'numbers', levels: [0, 1, 2].map((level) => ({ level, format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level], text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (level + 1) + 60, hanging: 320 } } } })) },
      ],
    },
    sections: [{
      properties: { page: { margin: { top: 1300, bottom: 1200, left: 1300, right: 1300, header: 560, footer: 560 } } },
      headers: {
        default: new Header({ children: [new Paragraph({ spacing: { after: 0 }, tabStops: [{ type: TabStopType.RIGHT, position: CONTENT }], children: [
          new ImageRun({ type: 'png', data: wordmark, transformation: { width: 78, height: 17 }, altText: { title: 'Aztex', description: 'Aztex', name: 'Aztex wordmark' } }),
          new TextRun({ ...small, children: [new Tab(), `Know-it-all brief: ${title.slice(3)}`] }),
        ] })] }),
      },
      footers: {
        default: new Footer({ children: [new Paragraph({ spacing: { after: 0 }, tabStops: [{ type: TabStopType.RIGHT, position: CONTENT }], children: [
          new TextRun({ ...small, text: 'Aztex \u00B7 Confidential' }),
          new TextRun({ ...small, children: [new Tab(), 'Page '] }),
          new TextRun({ ...small, children: [PageNumber.CURRENT] }),
          new TextRun({ ...small, text: ' of ' }),
          new TextRun({ ...small, children: [PageNumber.TOTAL_PAGES] }),
        ] })] }),
      },
      children: body,
    }],
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [file, title] of DOCS) {
    const buf = await Packer.toBuffer(build(file, title));
    fs.writeFileSync(path.join(OUT, `${title}.docx`), buf);
    console.log('wrote', `word/${title}.docx`);
  }
})();
