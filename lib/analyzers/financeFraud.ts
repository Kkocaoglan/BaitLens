// lib/analyzers/financeFraud.ts
// Bağlantısız finans dolandırıcılığı: güvenli hesap, altın/nakit teslimi,
// uzaktan erişim ve kazanç/iade için ön ödeme. Bu mesajlarda sahte adres yoktur;
// işaret, KİMİN NEYİ HANGİ GEREKÇEYLE istediğidir. Bu yüzden her kural sabit bir
// cümle değil, birlikte bulunması gereken rolleri arar (kim, ne, nereye, istek).
// Rollerden biri tek başına olağandır ve işaret üretmez.
//
// Girdi foldForMatch ile katlanmış metindir (küçük harf, Türkçe harfsiz).
import type { RawSpan } from './text';

interface Sentence extends RawSpan {
  text: string;
}

/** Cümlelere böler. "2.500" ve "ornek.com" içindeki nokta cümle bitirmez. */
function sentencesOf(folded: string): Sentence[] {
  const out: Sentence[] = [];
  for (const m of folded.matchAll(/(?:[^.!?\n]|[.!?](?!\s|$))+/g)) {
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return out;
}

const word = (source: string): RegExp => new RegExp(String.raw`(?<![a-z])(?:${source})[a-z]*`);

/**
 * Fiil köklerinin istek biçimleri: aktar(ın), aktarmanız gerekiyor, aktarır
 * mısınız, aktarılması şart, aktarırsanız, aktarınca. Olumsuz emir ("aktarmayın")
 * ve geçmiş zaman ("aktarıldı") eşleşmez.
 */
function requestOf(stems: string): string {
  const must = String.raw`(?:gerek(?!me[zy])|lazim|sart|zorunlu|rica|yeterli|istiyoruz|bekliyoruz|onem|hal[iu]nde)[a-z]*`;
  return (
    String.raw`(?<![a-z])(?:${stems})(?:` +
    [
      String.raw`y?[iu]n(?:[iu]z)?`,
      String.raw`(?:s[ae]n|s[ae]n[iu]z|[iu]ver(?:in)?|s[iu]n(?:l[ae]r)?)`,
      String.raw`m[ae]l[iy]s[iu]n(?:[iu]z)?`,
      String.raw`m[ae]n(?:[iu]z)?[iu]?(?:d[iu]r)?(?:\s+(?:[a-z]+\s+)?${must})?`,
      String.raw`(?:[iu]l|[iu]n|n)?m[ae]s[iu]\s+(?:[a-z]+\s+)?${must}`,
      String.raw`m[ae]k\s+(?:zorunda|durumunda|gerek(?!me[zy])|lazim|sart)[a-z]*`,
      String.raw`(?:y?[ae]bil)?[iuae]?r\s*m[iu]s[iu]n(?:[iu]z)?`,
      String.raw`[iuae]?rs[ae]n(?:[iu]z)?`,
      String.raw`y?[iu]nc[ae]`,
      String.raw`[dt][iu]g[iu]n(?:[iu]z)?d[ae]`,
      String.raw`(?:y?[ae]c[ae]ks[iu]n(?:[iu]z)?)`,
      '',
    ].join('|') +
    String.raw`)(?![a-z])`
  );
}

// İstek başkasının ağzından aktarılıyor ya da olumsuzlanıyor: "…aktarın diyenlere",
// "…aktarmanızı istemez". Yalnız FİİLİN hemen ardına bakılır: cümlenin ya da
// mesajın başka yerindeki "mağdur", "asla" gibi sözcükler isteği susturamaz.
const REPORTED_AFTER_RE =
  /^["'”’»]*\s*(?:(?!ve\s|ama\s)[a-z]+\s+){0,3}?(?:diy(?:en|erek|or)|diye(?=\s+(?:ara|yaz|mesaj))|demez|demeyiz|soyle(?:yen|yerek|mez)|isten?me(?:z|ye|yiz|mek|mis)|istemiyor|isteyen|(?:talep|tahsil)\s+(?:etme|edilme|eden)|gerekme[zy]|vaadiyle|bahanesiyle|yontemiyle)[a-z]*/;

// "Uygulama kurmanız, ekran paylaşmanız veya izin vermeniz gerekmez": sıralanan
// isim-fiillerin olumsuzluğu cümlenin sonundadır.
function isReported(verb: string, after: string): boolean {
  if (REPORTED_AFTER_RE.test(after)) return true;
  return /m[ae]n(?:[iu]z)?[iu]?$/.test(verb) && /(?<![a-z])(?:gerekme[zy]|isten?me[zy]|istemiyor)/.test(after);
}

/**
 * İstek içeren cümlelerde, nesne aynı ya da yakın cümledeyse ikisini de
 * işaretler ("Bakiyeniz tehlikede. Oraya aktarın.").
 */
function requestSpans(sentences: Sentence[], objects: readonly RegExp[], request: RegExp): RawSpan[] {
  const locate = (s: Sentence | undefined, re: RegExp): RawSpan | undefined => {
    const m = s && re.exec(s.text);
    return m && s ? { start: s.start + m.index, end: s.start + m.index + m[0].length } : undefined;
  };
  const all = new RegExp(request.source, 'g');
  return sentences.flatMap((sentence, i) => {
    const verb = [...sentence.text.matchAll(all)].find(
      (m) => m[0] && !isReported(m[0], sentence.text.slice(m.index + m[0].length))
    );
    if (!verb) return [];
    const near = [sentence, sentences[i - 1], sentences[i + 1], sentences[i - 2]];
    const found = objects.map((re) => near.map((s) => locate(s, re)).find(Boolean));
    const start = sentence.start + verb.index;
    return found.every((span) => span !== undefined)
      ? [...(found as RawSpan[]), { start, end: start + verb[0].length }]
      : [];
  });
}

// "Hesaba atın" para gönderir; "göz atın", "imza atın", "mesaj atın", "sepete atın" göndermez.
const THROW_NOT_SEND = String.raw`(?<!(?<![a-z])(?:goz|imza|adim|mesaj|mail|e-?posta|sms|tweet|sepet(?:e|inize)|cop(?:e|une)?)\s+)at`;
const TRANSFER = String.raw`aktar|tasi|gonder|yolla|yatir|gecir|${THROW_NOT_SEND}|(?:transfer|havale|eft|virman|aktarim|gonderim)\s+(?:ed|et|yap)|(?:transfer|havale|aktarim)(?:i|ini|sini)?\s+(?:gerceklestir|tamamla|yap)`;
// "Bakiyenin diğer hesaba geçmesi şart", "onay parası yatması lazım"
const PASSIVE_TRANSFER = String.raw`(?<![a-z])(?:gec|yat)m[ae]s[iu]\s+(?:[a-z]+\s+)?(?:gerek(?!me[zy])|lazim|sart)[a-z]*`;
const TRANSFER_RE = new RegExp(`${requestOf(TRANSFER)}|${PASSIVE_TRANSFER}`);

const ASSET_RE = word('para(?!graf|metre)|bakiye|birikim|tasarruf|mevduat|tutar|nakit|nakd|varlig');
const OFFICER_RE =
  /(?<![a-z])(?:(?:bas)?savci|polis|jandarma|emniyet|komiser|karakol|asayis|terorle\s+mucadele|istihbarat|masak|(?:siber|mali)\s+su[cç]|hakim|adliye|asker[iî]?|astsubay|binbasi|yuzbasi|albay|komutan|(?:devlet|resmi)\s+(?:gorevli|memur)|sorusturma\s+memur|memur)[a-z]*(?![a-z])/;
const BANK_ACTOR_RE =
  /(?<![a-z])(?:banka(?:miz|niz|dan|nin|\s+[a-z]+(?:ndan|nden|yiz|yim))|musteri\s+(?:temsilci|guvenlig|hizmet)|(?:guvenlik|denetim|dolandiricilik|teknik|destek|operasyon)\s+(?:birim|ekib|ekip|uzman|merkez|departman)|mufettis|sube\s+mudur)[a-z]*/;
const DANGER_RE =
  /(?<![a-z])(?:ele\s+gecir|kopyala(?:n|di)|supheli\s+(?:islem|hareket|giris|transfer)|saldir|dolandirici|hack|tehlike|tehdit|risk|mudahale|koru(?:mak|nma|ma)|muhafaza|guvende|guvenlig[a-z]*\s+icin|sorusturma|bosal|cekebilir|cekilmeden|kredi\s+cek(?:il|iyor)|yetkisiz|eris(?:meye|ilmis)|kaybi?\s+onle|bloke|icerden|iceriden)[a-z]*/;

// --- 1) Güvenli hesap ---
const SAFE_ACCOUNT_RE =
  /(?<![a-z])(?:guvenli|guvenlik|koruma(?:li)?|korunakli|guvence(?:li)?)\s+(?:(?:bir|havuz|banka|gecici|altindaki)\s+)?(?:hesa[bp]|iban|kasa)(?!iniz|im(?![a-z]*iz))[a-z]*/;
// "size ileteceğimiz hesaba", "yeni alıcı", "söylediğim yere": tek başına olağan;
// kendi hesabınız ("yeni hesabınıza") sayılmaz.
const GIVEN_ACCOUNT_RE =
  /(?<![a-z])(?:ver(?:ece|di)|ilet(?:ece|ti)|bildir(?:ece|di|ile)|soyle(?:ye|di)|gonder(?:ece|di)|belir(?:t|le)|paylas(?:aca|ti)|yeni|gecici|baska|farkli|diger|ayri|havuz|bizim|emanet|tahsilat|memur)[a-z]*\s+(?:[a-z]+\s+){0,2}(?:hesa[bp]|iban|alici|alan|yer)(?!iniz|im(?![a-z]*iz))[a-z]*/;

export function matchSafeAccount(folded: string): RawSpan[] {
  const sentences = sentencesOf(folded);
  const strong = requestSpans(sentences, [SAFE_ACCOUNT_RE], TRANSFER_RE);
  if (strong.length) return strong;
  const actor = OFFICER_RE.test(folded) || BANK_ACTOR_RE.test(folded);
  if (!actor && !DANGER_RE.test(folded)) return [];
  // Kurum adı ya da tehlike tek başına yetmez: taşınacak para ve başkasının hesabı da olmalı.
  return requestSpans(sentences, [ASSET_RE, GIVEN_ACCOUNT_RE], TRANSFER_RE);
}

// --- 2) Görevli kılığında altın / nakit / birikim ---
const VALUABLES_RE = word('altin|bilezik|ziynet|mucevher|taki(?:lar|ni|si)|para(?!graf|metre)|nakit|nakd|doviz|dolar|euro|birikim|tasarruf|mevduat');
const HANDOVER_RE = new RegExp(
  requestOf(
    String.raw`teslim\s+(?:ed|et)|ver|birak|gotur|getir|hazirla|hazir\s+(?:ed|et|tut)|koy|cek|cikar|al|poset(?:le|e\s+koy)|(?:muhafaza|emanet|koruma)[a-z]*\s+(?:altina\s+)?al|${TRANSFER}`
  ) + String.raw`|(?<![a-z])(?:almaya|teslim\s+almaya)\s+gel[a-z]*|(?<![a-z])teslim\s+(?:nokta|adres)[a-z]*`
);
const COLLECTION_RE =
  /(?<![a-z])(?:sorusturma|operasyon|teror|feto|cete|orgut|gizli|kimse(?:ye|yle)|komsu|aile\s+birey|adiniz|adina|kimlig?|parmak\s+iz|seri|incele|suc|calinti|delil|dosya|takib|takip|emanet|muhafaza|sivil|kurye|gorevli|eleman|ekib|ekip|arkadas[ia]m)[a-z]*/;

export function matchOfficerValuables(folded: string): RawSpan[] {
  if (!OFFICER_RE.test(folded) || !COLLECTION_RE.test(folded)) return [];
  return requestSpans(sentencesOf(folded), [VALUABLES_RE], HANDOVER_RE);
}

// --- 3) Uzaktan erişim ---
const REMOTE_APP_RE =
  /(?<![a-z])(?:any\s?desk|team\s?viewer|rust\s?desk|ultra\s?viewer|supremo|airdroid|quick\s?support|alpemix|uzak(?:tan)?\s+(?:erisim|destek|baglanti|kontrol|masaustu|yardim))[a-z]*(?![a-z])/;
const REMOTE_REFUSED_RE =
  /(?<![a-z])(?:kullanm[iu]yor|kullanmay|kullanilmaz|kurmay[iu]n|yuklemeyin|indirmeyin|kaldir(?:ildi|ilacak|in))[a-z]*/;
const SCREEN_SHARE_RE =
  /(?<![a-z])ekran(?!\s+goruntu)[a-z]*\s+(?:[a-z]+\s+){0,2}(?:paylas|yansit|gor(?:me|ebil))[a-z]*|(?<![a-z])(?:cihaz|telefon|bilgisayar)(?!larin(?![a-z]))[a-z]*\s+(?:uzaktan\s+)?(?:eris|baglan)[a-z]*/;
const REMOTE_REQUEST_RE = new RegExp(
  requestOf(
    String.raw`kur|yukle|indir|ac|baslat|calistir|paylas|yansit|soyle|ilet|oku|yaz|gonder|onayla|baglan|(?:izin|izni|yetki|erisim)\s+ver|kabul\s+(?:ed|et)`
  ) + String.raw`|(?<![a-z])(?:kurup|kurarak|indirip|indirerek|yukleyip|yukleyerek|gormeliyi[mz]|gormemiz|erismemiz|baglanmamiz|baglanacagi[mz]|baglanalim)(?![a-z])`
);
const FINANCE_CONTEXT_RE =
  /(?<![a-z])(?:banka|iade|hesab|hesap|kart(?!on|al)|para(?:niz|si|yi)|kredi|polis|savci|emniyet|e-?devlet|musteri\s+(?:hizmet|temsil)|sigorta|borc|aidat|mobil\s+(?:sube|bankac)|yatirim|kripto|dolandiric|supheli\s+islem|odeme|siparis|ucret)[a-z]*/;

const SOFTWARE_ACCOUNT_RE = /(?<![a-z])(?:yazilim|program|lisans)\s+hesa[bp][a-z]*/g;

export function matchRemoteAccess(folded: string): RawSpan[] {
  // "AnyDesk kullanmıyoruz" cümlesi istek değildir.
  const sentences = sentencesOf(folded).filter((s) => !REMOTE_REFUSED_RE.test(s.text));
  const app = requestSpans(sentences, [REMOTE_APP_RE], REMOTE_REQUEST_RE);
  if (app.length) return app;
  // Ekran paylaşmak toplantıda olağandır; yalnız para konusu geçiyorsa işarettir.
  return FINANCE_CONTEXT_RE.test(folded)
    ? requestSpans(sentences, [SCREEN_SHARE_RE], REMOTE_REQUEST_RE)
    : [];
}

/** Para/banka bağlamı yoksa (ör. şirket içi BT desteği) işaret zayıftır. */
export function remoteAccessIsWeak(folded: string): boolean {
  if (!FINANCE_CONTEXT_RE.test(folded)) return true;
  // "Yazılım hesabınızın kurulumu" para konusu değildir; tehlike sözü varsa istisna yoktur.
  return !FINANCE_CONTEXT_RE.test(folded.replace(SOFTWARE_ACCOUNT_RE, ' ')) && !DANGER_RE.test(folded);
}

// --- 4) Kazanç, iade ya da kredi için ön ödeme ---
// "vergiler ve ücretler" bir döküm başlığıdır; "ve" ücretin adı değildir.
const FEE_RE =
  /(?<![a-z])(?:harc(?!a)|masraf|komisyon|stopaj|vergi(?!\s+(?:dairesi|iade|no|numara|levha|kimlik))|teminat|noter|on\s+odeme|pesin(?:at)?|(?!(?:kargo|kira|kurs|okul|aidat|bilet|uyelik|servis)\s|(?:ve|veya|ile)\s+(?:ucret|bedel)ler)[a-z]+\s+(?:ucret|bedel|parasi))[a-z]*/;
const FEE_REQUEST_RE = new RegExp(
  requestOf(String.raw`ode|karsila|tamamla|${TRANSFER}`) +
    String.raw`|(?<![a-z])(?:lazim|gerekiyor|gerekli|gerekmektedir|sart)(?![a-z])`
);
// Ödemenin paradan ÖNCE istendiğini gösteren bağ.
const ORDER_RE =
  /(?<![a-z])(?:once(?:den|likle)?|pesin|ardindan|sonra(?:sinda)?|hal[iu]nde|icin|son\s+(?:bir\s+)?(?:islem|adim)|karsiliginda|olarak|[a-z]{2,}(?:[iu]nca|[ae]rs[ae]n(?:[iu]z)?|[dt][iu]g[iu]n(?:[iu]z)?da))(?![a-z])/;
// Alıcıya vaat edilen para: "kaybınız iade edilecek", "krediniz onaylandı".
const PROMISED_MONEY = String.raw`(?:kayb|kayip|zarar|kazanc|kar(?:iniz|inizi)|bakiye|para|yatirim|tazminat|kredi|odul|hibe|miras|ikramiye|alaca[gk]|tutar|iade(?:niz|n)|pay(?:iniz|inizi)|destek|cekilis)[a-z]*`;
const PAYOUT = String.raw`(?:iade|onaylan|aktar|yatiril|yatacak|odenecek|odenmesi|odeme|cek(?:ebil|mek|im|il)|cikar|gonderil|serbest|hazir|bekl|ayril|al(?:abil|mak)|cik(?:ti|mistir)|hak\s+kazan|geri\s+(?:al|ver|don)|kurtar|tahsil|gecir|hesab(?:iniz|in)a)[a-z]*`;
const PAYOUT_RE = new RegExp(
  String.raw`(?<![a-z])${PROMISED_MONEY}\s+(?:[^\s]+\s+){0,6}?${PAYOUT}`
);

export function matchAdvanceFee(folded: string): RawSpan[] {
  if (!PAYOUT_RE.test(folded) || !ORDER_RE.test(folded)) return [];
  return sentencesOf(folded).flatMap((s) => requestSpans([s], [FEE_RE], FEE_REQUEST_RE));
}
