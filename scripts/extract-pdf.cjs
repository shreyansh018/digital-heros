const fs = require('node:fs');
const path = require('node:path');
const { PDFParse } = require('pdf-parse');

const file = process.argv[2];
const out = process.argv[3] || 'D:/digital-heroes/.tmp/prd.txt';

(async () => {
  const buf = fs.readFileSync(file);
  const parser = new PDFParse({ data: buf });
  const result = await parser.getText();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, result.text, 'utf8');
  console.log(JSON.stringify({ pages: result.total ?? result.pages?.length, chars: result.text.length, out }, null, 2));
  await parser.destroy();
})().catch((e) => {
  console.log('ERROR:', e.message);
  process.exit(1);
});
