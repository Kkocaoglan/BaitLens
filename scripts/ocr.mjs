import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { noticesFor } from './lisans.mjs';
mkdirSync('public/ocr', { recursive: true });
function copy(pkg, path, name) {
  copyFileSync('node_modules/' + pkg + '/' + path, 'public/ocr/' + name);
}
copy('tesseract.js', 'dist/worker.min.js', 'worker.min.js');
for (const variant of ['', '-simd', '-relaxedsimd']) {
  const file = 'tesseract-core' + variant + '-lstm.wasm.js';
  copy('tesseract.js-core', file, file);
}
for (const lang of ['eng', 'tur']) {
  const file = lang + '.traineddata.gz';
  copy('@tesseract.js-data/' + lang, '4.0.0_best_int/' + file, file);
}
// Bu dosyalar siteyle birlikte dağıtılır; lisansları da yanlarında durur.
const packages = ['tesseract.js', 'tesseract.js-core', '@tesseract.js-data/eng', '@tesseract.js-data/tur'];
writeFileSync('public/ocr/THIRD_PARTY_NOTICES.txt', await noticesFor(packages.map((p) => 'node_modules/' + p)));
