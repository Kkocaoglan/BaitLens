import { mkdirSync, copyFileSync } from 'node:fs';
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
