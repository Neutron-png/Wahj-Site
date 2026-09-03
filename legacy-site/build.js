/* Bundles the source files into one self-contained page for publishing. */
const fs = require('fs');
let html = fs.readFileSync('index.html', 'utf8');
html = html.replace(/<!doctype[^>]*>/i, '')
           .replace(/<html[^>]*>/i, '').replace(/<\/html>/i, '')
           .replace(/<head[^>]*>/i, '').replace(/<\/head>/i, '')
           .replace(/<body[^>]*>/i, '').replace(/<\/body>/i, '');
for (const f of ['logos.js', 'data.js', 'visuals.js', 'app.js']) {
  const src = fs.readFileSync(f, 'utf8');
  html = html.replace(`<script src="${f}"></script>`, () => "<script>\n" + src + "\n<\/script>");
}
html = html.trim();
fs.writeFileSync('artifact.html', html);
fs.writeFileSync('artifact_preview.html',
  '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>' + html + '</body></html>');
console.log('artifact.html', (html.length/1024).toFixed(1)+'kb');
