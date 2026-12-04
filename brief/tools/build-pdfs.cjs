// Renders the brief's Markdown files to branded A4 PDFs in brief/pdf/: one per document and one
// combined, with a cover. Run from the repository root: npm run brief:pdf
// (Uses the Playwright Chromium the tests use; set PW_CHROMIUM_PATH if yours is elsewhere.)
const { chromium } = require('playwright');
const { marked } = require('marked');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..');
const FONT = require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
const OUT = path.join(DIR, 'pdf');
fs.mkdirSync(OUT, { recursive: true });

const DOCS = [
  ['README.md', '00 Start here'],
  ['01-vision-and-plan.md', '01 Vision and plan'],
  ['02-product.md', '02 The product'],
  ['03-brand.md', '03 Brand'],
  ['04-developers.md', '04 For developers'],
  ['05-marketing.md', '05 For marketing'],
  ['06-glossary.md', '06 Glossary'],
];
const idOf = (file) => 'doc-' + file.replace(/\.md$/, '').toLowerCase();
const fileUrl = (p) => 'file://' + p.split(path.sep).map(encodeURIComponent).join('/');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Pages are set from memory, so local files can't load by URL: inline them.
const dataUrl = (p) => `data:${MIME[path.extname(p).toLowerCase()]};base64,${fs.readFileSync(p).toString('base64')}`;

function render(md, combined) {
  const renderer = new marked.Renderer();
  const link = renderer.link.bind(renderer);
  renderer.link = (href, title, text) => {
    if (href && href.endsWith('.md')) return combined ? `<a href="#${idOf(href)}">${text}</a>` : `<b>${text}</b>`;
    return link(href, title, text);
  };
  const image = renderer.image.bind(renderer);
  renderer.image = (href, title, text) => image(href && !/^[a-z]+:/.test(href) ? dataUrl(path.join(DIR, href)) : href, title, text);
  // A swatch beside every hex colour, so the brand page shows the colours, not just their codes.
  return marked
    .parse(md, { renderer, gfm: true })
    .replace(/<code>#([0-9A-Fa-f]{6})<\/code>/g, '<code><i class="sw" style="background:#$1"></i>#$1</code>');
}

const wordmark = (c) => fs.readFileSync(path.join(DIR, 'assets/logo', c === 'dark' ? 'aztex-wordmark-on-dark.svg' : 'aztex-wordmark-on-light.svg'), 'utf8');

const css = `
@font-face { font-family: 'Inter'; src: url('${dataUrl(FONT)}') format('woff2'); font-weight: 100 900; }
@page { size: A4; margin: 24mm 18mm 20mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: 'Inter', Arial, sans-serif; font-size: 10.5pt; line-height: 1.55; color: #16130f; }
h1 { font-size: 24pt; line-height: 1.15; letter-spacing: -0.4pt; margin: 0 0 14pt; font-weight: 650; }
h2 { font-size: 14.5pt; margin: 22pt 0 8pt; font-weight: 650; letter-spacing: -0.1pt; break-after: avoid; }
h3 { font-size: 11.5pt; margin: 16pt 0 6pt; font-weight: 650; break-after: avoid; }
p { margin: 0 0 8pt; }
ul, ol { margin: 0 0 9pt; padding-left: 16pt; }
li { margin: 0 0 3pt; }
a { color: #17705a; text-decoration: none; }
strong, b { font-weight: 650; }
blockquote { margin: 10pt 0 12pt; padding: 10pt 14pt; background: #eef3f0; border-radius: 6pt; font-size: 11.5pt; font-weight: 550; }
blockquote p { margin: 0; }
.sw { display: inline-block; width: 8pt; height: 8pt; border-radius: 2pt; margin-right: 4pt; vertical-align: -1pt; box-shadow: inset 0 0 0 0.5pt rgba(0, 0, 0, 0.18); }
code { font-family: 'Inter', Arial, sans-serif; font-size: 9.5pt; background: #ecece6; padding: 0.5pt 3pt; border-radius: 3pt; }
pre { background: #121316; color: #e6e7e9; padding: 10pt 12pt; border-radius: 6pt; font-size: 9pt; line-height: 1.45; overflow: hidden; white-space: pre-wrap; break-inside: avoid; }
pre code { background: none; padding: 0; color: inherit; font-family: Menlo, Consolas, monospace; font-size: 8.6pt; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0 12pt; font-size: 9.5pt; break-inside: auto; }
th { text-align: left; font-weight: 650; background: #ecece6; }
th, td { padding: 5pt 7pt; border-bottom: 0.6pt solid #d8d8cf; vertical-align: top; }
tr { break-inside: avoid; }
img { display: block; width: 100%; height: auto; margin: 8pt 0 14pt; border-radius: 6pt; border: 0.6pt solid #d8d8cf; break-inside: avoid; }
em { color: #4a4f55; }
.doc + .doc { break-before: page; }
.cover { height: 247mm; display: flex; flex-direction: column; justify-content: space-between; padding: 18mm 14mm; background: #121316; color: #f4f4f0; border-radius: 4pt; break-after: page; }
.cover svg { width: 62mm; height: auto; }
.cover h1 { font-size: 34pt; color: #f4f4f0; margin: 0 0 10pt; letter-spacing: -0.8pt; }
.cover p { font-size: 13pt; color: #a9aeb4; max-width: 125mm; }
.cover .meta { font-size: 10pt; color: #8a9097; }
.cover .contents { font-size: 10.5pt; color: #d6d8db; line-height: 1.9; }
.cover .contents b { color: #45c29c; font-weight: 600; margin-right: 6pt; }
`;

const header = (title) => `<div style="width:100%; padding:0 18mm; font-family: Arial, sans-serif; font-size:7.5pt; color:#6b7076; display:flex; justify-content:space-between; align-items:center;">
  <span style="display:inline-block; width:22mm">${wordmark('light').replace('<svg ', '<svg style="width:22mm;height:auto" ')}</span><span>${title}</span></div>`;
const footer = `<div style="width:100%; padding:0 18mm; font-family: Arial, sans-serif; font-size:7.5pt; color:#6b7076; display:flex; justify-content:space-between;">
  <span>Aztex · Confidential</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

(async () => {
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const page = await browser.newPage();
  const print = async (html, file, title) => {
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path: path.join(OUT, file), format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: header(title), footerTemplate: footer, margin: { top: '24mm', bottom: '20mm', left: '18mm', right: '18mm' } });
  };
  for (const [file, title] of DOCS) {
    const md = fs.readFileSync(path.join(DIR, file), 'utf8');
    await print(`<div class="doc">${render(md, false)}</div>`, `${title}.pdf`, title);
  }
  const contents = DOCS.map(([, t]) => `<div><b>${t.slice(0, 2)}</b>${t.slice(3)}</div>`).join('');
  const cover = `<section class="cover"><div>${wordmark('dark')}</div>
    <div><h1>Know-it-all brief</h1><p>Everything developers, designers, agencies and partners need to know about Aztex: the goal, the product, the brand and how we work.</p></div>
    <div class="contents">${contents}</div>
    <div class="meta">Confidential · [date] · [Founder name], [email]</div></section>`;
  const body = DOCS.map(([file]) => `<div class="doc" id="${idOf(file)}">${render(fs.readFileSync(path.join(DIR, file), 'utf8'), true)}</div>`).join('');
  await print(cover + body, 'Aztex — Know-it-all brief.pdf', 'Know-it-all brief');
  await browser.close();
})();
