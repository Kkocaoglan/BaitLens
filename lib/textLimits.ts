// Motora giren metnin biçimini sınırlar. Bağımlılıksızdır: posta sayfasına yüklenen
// betik de kullanır.

const RUN_MIN = 20;
const INVISIBLE = '\\u00AD\\u034F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\uFEFF';
const LONG_RUN_RE = new RegExp(`[\\s${INVISIBLE}]{${RUN_MIN},}`, 'g');
const INVISIBLE_CHAR_RE = new RegExp(`[${INVISIBLE}]`, 'g');

/**
 * Uzun boşluk ve görünmez karakter dizilerini kısaltır. Binlerce boşluk hiçbir şey
 * anlatmaz ama kuralları kilitler ve asıl metni inceleme sınırının dışına iter. Satır
 * sonu ve görünmez karakterin varlığı korunur: ikisi de işarettir.
 */
export function squeezeRuns(text: string): string {
  return text.replace(LONG_RUN_RE, (run) => {
    const hidden = [...new Set(run.match(INVISIBLE_CHAR_RE) ?? [])].join('');
    const lines = run.split('\n').length - 1;
    // Yalnız görünmez karakter: sözcüğün içindedir, araya boşluk girmez.
    const gap = lines > 0 ? '\n'.repeat(Math.min(lines, 2)) : /\s/.test(run.replace(INVISIBLE_CHAR_RE, '')) ? ' ' : '';
    return hidden + gap;
  });
}
