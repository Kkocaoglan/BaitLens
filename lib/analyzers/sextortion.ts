// lib/analyzers/sextortion.ts
// Şantaj: "cihazına girdim / görüntülerini kaydettim" iddiası ile para isteği ya
// da yayma tehdidi. Bağlantı ve sahte adres olmayabilir. Roller tek başına
// olağandır (BT desteği "bilgisayarınıza kurdum", arkadaş "videonu herkese
// gönderirim" der); işaret yalnız birlikte geçtiklerinde üretilir. İddia yazanın
// kendi ağzından olmalıdır: "hesabınıza giriş yapıldı" bildirimi eşleşmez.
//
// Girdi foldForMatch ile katlanmış metindir (küçük harf, Türkçe harfsiz).
import type { RawSpan } from './text';

// Ortak benzer harf tablosunda olmayan küçük büyük-harfler, IPA ve Kiril ek
// harfleri. Yalnız bu kuralın okuması içindir; harf oyunu işaretini etkilemez.
const LOOKALIKE_GROUPS: Record<string, string> = {
  a: 'ᴀɑąα', b: 'ʙƅьЬ', c: 'ᴄϲςҫ', d: 'ᴅԁđɗ', e: 'ᴇҽєɛ', f: 'ꜰƒḟ', g: 'ɢɡɠց', h: 'ʜһңҥɦհ',
  i: 'ɪιἰἱɩı', j: 'ᴊϳյʝ', k: 'ᴋқƙкҡ', l: 'ʟӏłɭ', m: 'ᴍмʍḿ', n: 'ɴᴨηпոɳŋ', o: 'ᴏᴑσоօøө', p: 'ᴘρрþ',
  q: 'ԛզ', r: 'ʀᴦгɾɼ', s: 'ꜱѕʂƽ', t: 'ᴛтτŧ', u: 'ᴜυսʋц', v: 'ᴠνѵ', w: 'ᴡωɯѡաш', x: 'хҳχ', y: 'ʏүуყγ', z: 'ᴢʐż',
};
const LOOKALIKES: ReadonlyMap<string, string> = new Map(
  Object.entries(LOOKALIKE_GROUPS).flatMap(([base, chars]) => [...chars].map((ch) => [ch, base] as const))
);

/** "yōu", "vídeo", "ʂend" → "you", "video", "send". Uzunluk ve konumlar korunur. */
function plainLetters(text: string): string {
  return text.replace(/[^\x00-\x7f]/g, (ch) => {
    const known = LOOKALIKES.get(ch);
    if (known) return known;
    const base = ch.normalize('NFD').charAt(0);
    return /[a-z]/i.test(base) ? base.toLowerCase() : ch;
  });
}

const re = (...parts: string[]): RegExp => new RegExp(String.raw`(?<![a-z0-9])(?:${parts.join('|')})(?![a-z])`);

const MALWARE = String.raw`(?:malware|trojan|virus|spyware|key\s?logger|exploit|malicious\s+\w+|rat)`;
const DEVICE = String.raw`(?:devices?|computer|pc|laptop|phone|system|os|operating\s+systems?|router|e-?mail|(?:e-?mail\s*)?accounts?|mailbox|web\s?cam|camera|browser|display|screen)`;

// 1) Cihaza / hesaba girdiği iddiası
const HACK_RE = re(
  String.raw`(?:i|we)(?:'?ve|\s+have|\s+had)?\s+(?:[a-z]+\s+){0,3}?(?:hacked|cracked|infected|hijacked|breached)\s+(?:[a-z']+\s+){0,4}?your`,
  String.raw`(?:i'?m|i\s+am|we\s+are)\s+(?:[a-z]+\s+){0,3}?(?:hacker|programmer|engineer)\s+who\s+[^.!?]{0,40}?your`,
  String.raw`(?:i|we)(?:'?ve|\s+have|\s+had)?\s+(?:[a-z]+\s+){0,3}?(?:gained|got|obtained|have|had)\s+(?:full\s+|complete\s+|total\s+)?access\s+to\s+(?:all\s+)?(?:of\s+)?your\s+(?:[a-z]+\s+){0,2}?${DEVICE}`,
  String.raw`(?:i|we)(?:'?ve|\s+have|\s+had)?\s+(?:[a-z]+\s+){0,3}?(?:install(?:ed)?|put|placed|set\s?up|planted|uploaded|infected)\s+[^.!?]{0,40}?${MALWARE}`,
  String.raw`(?:i|we)\s+(?:[a-z]+\s+){0,3}?(?:installed|put|placed|set\s?up)\s+(?:an?\s+)?(?:[a-z]+\s+){0,2}?(?:software|program)[^.!?]{0,40}?(?:adult|18\s?\+|porn[a-z]*|sex|xxx|x\s+(?:videos?|streaming))`,
  String.raw`my\s+(?:[a-z]+\s+){0,2}?(?:${MALWARE}|software|program|soft)\s+(?:[a-z]+\s+){0,3}?(?:grabbed|captured|recorded|collected|obtained|gathered|intercepts?|intercepted|turned|activated|gives?|gave|stole|copied|saved)`,
  String.raw`my\s+(?:malware|trojan|spyware|key\s?logger|virus(?!\s+(?:scan|protection|test|infection|software|program)))`,
  // TR
  String.raw`(?:cihaz|telefon|bilgisayar|hesab|hesap|kamera|sistem|e-?posta|mail)[a-z]*\s+(?:[a-z]+\s+){0,3}?(?:hackledi[mk]|hekledi[mk]|sizdi[mk]|girdi[mk]|ele\s+gecirdi[mk]|eristi[mk]|kaydetti[mk]|erisim\s+(?:sagladi[mk]|elde\s+etti[mk]|kazandi[mk]))`,
  String.raw`(?:virus|trojan|truva|casus|zararli)[a-z]*\s+(?:[a-z]+\s+){0,4}?(?:yukledi[mk]|yerlestirdi[mk]|kurdu[mk]|bulastirdi[mk])`
);

// 2) Mahrem görüntü iddiası: kayıt sözü ile mahremiyet sözü yan yana
const RECORDING = String.raw`(?:videos?|recordings?|footage|clips?|screenshots?|pics|pictures|photos?|record(?:ed|ing)|images?)`;
const INTIMATE = String.raw`(?:masturbat[a-z]*|naked|nudes?|onanism|intimate|compromising|jerk(?:ing)?(?:\s+off)?|pleasur(?:ing|e)\s+yourself|solitary\s+sex|porn[a-z]*|dick|sexual[a-z]*|adult\s+(?:site|web\s?-?site|videos?|content)|satisf[a-z]+\s+yourself|web\s?-?cam(?:era)?)`;
const RECORD_RE = re(
  String.raw`${RECORDING}[^.!?]{0,90}?(?<![a-z])${INTIMATE}`,
  String.raw`${INTIMATE}[^.!?]{0,90}?(?<![a-z])${RECORDING}`,
  String.raw`(?:video|goruntu|kayit|kayd|fotograf|resim)[a-z]*[^.!?]{0,60}?(?<![a-z])(?:mahrem|cinsel|ciplak|porno|mastur|uygunsuz|mustehcen|yetiskin)[a-z]*`,
  String.raw`(?:mahrem|cinsel|ciplak|porno|mastur|uygunsuz|mustehcen|yetiskin|ozel)[a-z]*\s+(?:[a-z]+\s+){0,4}?(?:video|goruntu|kayit|kayd|fotograf|resim|resm)[a-z]*`
);

// 3) Yayma tehdidi
const EXPOSE_RE = re(
  String.raw`(?:send|sent|share|publish|post|forward|upload|show|distribute|leak|reveal|mail|expose)[a-z]*\s+[^.!?]{0,90}?(?<![a-z])(?:(?:all|every(?:one|body)?|each)\s+(?:of\s+)?(?:[a-z]+\s+){0,3}?contacts?(?:\s+lists?)?|your\s+(?:[a-z]+\s+){0,3}?(?:contacts?|friends|relatives|family|colleagues|co-?\s?workers|contact\s+lists?|loved\s+ones)|friends|relatives|colleagues|internet|social\s+(?:media|networks?))`,
  String.raw`contact\s+your\s+(?:relatives|family|friends)`,
  String.raw`(?:rehber|kisi\s+liste|arkadas|aile|esin|tanidik|akraba|is\s+yer|herkes|sosyal\s+medya|internet|cevren)[a-z]*\s+(?:[a-z]+\s+){0,5}?(?:gonder(?:ir[iu][mz]|ece[gk][a-z]*)|yolla(?:r[iu][mz]|yaca[gk][a-z]*)|at(?:ar[iu][mz]|aca[gk][a-z]*)|yayinla(?:r[iu][mz]|yaca[gk][a-z]*|nir|nacak)|paylas(?:ir[iu][mz]|aca[gk][a-z]*|ilir|ilacak)|yay(?:ar[iu][mz]|aca[gk][a-z]*)|goster(?:ir[iu][mz]|ece[gk][a-z]*)|izlet[a-z]*|ifsa\s+ed[a-z]*)`
);

// 4) Para isteği
const PAY_RE = re(
  String.raw`(?:bitcoins?|btc|usdt|kripto)`,
  String.raw`(?:pay|send|transfer|fund|donate)\s+(?:me|us|[$€£]\s?\d|\d[\d.,]{0,24}\s*(?:usd|eur|euros?|dollars?|[$€£]))`,
  String.raw`(?:my|for)\s+(?:[a-z]+\s+)?silence`,
  String.raw`(?:\d[\d.,]{0,24}\s*(?:bin\s+)?(?:tl|₺|lira|dolar|euro|usd|[$€])|para(?:yi)?|odeme(?:yi)?|ucret(?:i)?|tutar(?:i)?)\s+(?:[a-z]+\s+){0,4}?(?:gonder|yolla|yatir|ode|at|yap|aktar)(?:y?[iu]n(?:[iu]z)?|m[ae]n(?:[iu]z)?|m[ae]zs[ae]n(?:[iu]z)?|[iuae]?rs[ae]n(?:[iu]z)?|m[ae]l[iy][a-z]*|y?[ae]ca[gk]s[iu]n(?:[iu]z)?|)`
);

// 5) "Ödemezsen": yayma tehdidiyle birlikte görüntünün ne olduğu söylenmese de şantajdır
const UNLESS_PAID_RE = re(
  String.raw`(?:if|unless)\s+(?:you\s+|i\s+)(?:[a-z']+\s+){0,3}?(?:pay|fund|send|transfer|get|receive|ignore)`,
  String.raw`(?:gonder|yolla|yatir|ode|yap|aktar)m[ae]zs[ae]n(?:[iu]z)?`
);

function find(text: string, pattern: RegExp): RawSpan | undefined {
  const m = pattern.exec(text);
  return m ? { start: m.index, end: m.index + m[0].length } : undefined;
}

export function matchSextortion(folded: string): RawSpan[] {
  const text = plainLetters(folded);
  const hack = find(text, HACK_RE);
  const record = find(text, RECORD_RE);
  const expose = find(text, EXPOSE_RE);
  const pay = find(text, PAY_RE);
  const unless = find(text, UNLESS_PAID_RE);
  const hit =
    (hack && (record ?? expose ?? pay)) ||
    // Mahrem içerikten söz etmek yetmez: ya ödeme koşullu yayma tehdidi ya da ikisi birden.
    (record && expose && (pay ?? unless)) ||
    (expose && unless && pay);
  if (!hit) return [];
  return [hack, record, expose, pay].filter((s): s is RawSpan => s !== undefined);
}
