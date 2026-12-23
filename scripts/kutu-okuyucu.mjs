// Posta dışa aktarımını (.mbox / .eml) eklentinin gördüğü biçime çevirir. Ağa
// çıkmaz, HTML'deki hiçbir şeyi çalıştırmaz ya da yüklemez.
import { createReadStream } from 'node:fs';
import { Parser } from 'htmlparser2';
import PostalMime, { decodeWords } from 'postal-mime';

const NEWLINE = 10;

/** .mbox dosyasını belleğe almadan ileti ileti okur. */
export async function* readMbox(file) {
  let rest = Buffer.alloc(0);
  let lines = [];
  let started = false;
  let blank = true;
  const take = (line) => {
    // Ayraç yalnız boş satırdan sonraki "From " satırıdır.
    if (blank && line.subarray(0, 5).toString('latin1') === 'From ') {
      const done = started ? Buffer.concat(lines) : undefined;
      started = true;
      lines = [];
      blank = false;
      return done;
    }
    blank = line.length <= 2 && line.toString('latin1').trim() === '';
    // Gövdedeki "From " satırı ">From " diye kaçırılmıştır.
    const quoted = line[0] === 62 && /^>+From /.test(line.subarray(0, 64).toString('latin1'));
    lines.push(quoted ? line.subarray(1) : line);
    return undefined;
  };
  for await (const chunk of createReadStream(file)) {
    let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    for (let at = data.indexOf(NEWLINE); at >= 0; at = data.indexOf(NEWLINE)) {
      const message = take(data.subarray(0, at + 1));
      if (message) yield message;
      data = data.subarray(at + 1);
    }
    rest = data;
  }
  if (rest.length) {
    const message = take(rest);
    if (message) yield message;
  }
  if (started && lines.length) yield Buffer.concat(lines);
}

const SKIP = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg']);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const BLOCK = new Set(['p', 'div', 'tr', 'table', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'section', 'article', 'header', 'footer', 'center']);

/** Görünür metin ve bağlantılar; content.ts'teki innerText / a.href karşılığı. */
export function readHtml(html) {
  let text = '';
  let hidden = 0;
  let pictures = 0;
  const links = [];
  const stack = [];
  let link;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const style = (attrs.style ?? '').toLowerCase();
        const hides =
          SKIP.has(name) || 'hidden' in attrs || /display\s*:\s*none|visibility\s*:\s*hidden/.test(style);
        if (!VOID.has(name)) {
          stack.push({ name, hides });
          if (hides) hidden += 1;
        }
        if (hidden || hides) return;
        if (name === 'br' || BLOCK.has(name)) text += '\n';
        else if (name === 'td' || name === 'th') text += ' ';
        if (name === 'a' && attrs.href) link = { href: attrs.href.trim(), text: '', alt: '' };
        if (name === 'area' && attrs.href) links.push({ href: attrs.href.trim(), text: attrs.alt ?? '' });
        if (name === 'img') {
          if (!(Number(attrs.width) <= 2 || Number(attrs.height) <= 2)) pictures += 1;
          if (link) link.alt += ` ${attrs.alt ?? ''}`;
        }
      },
      ontext(value) {
        if (hidden) return;
        const flat = value.replace(/[ \t\r\n]+/g, ' ');
        text += flat;
        if (link) link.text += flat;
      },
      onclosetag(name) {
        const at = stack.findLastIndex((e) => e.name === name);
        if (at >= 0) for (const e of stack.splice(at)) if (e.hides) hidden -= 1;
        if (hidden) return;
        if (name === 'a' && link) {
          links.push({ href: link.href, text: (link.text.trim() || link.alt.trim()).slice(0, 300) });
          link = undefined;
        }
        if (BLOCK.has(name)) text += '\n';
      },
    },
    { decodeEntities: true, lowerCaseTags: true }
  );
  parser.write(html);
  parser.end();
  return {
    text: text.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    links: links.filter((l) => /^https?:\/\//i.test(l.href)),
    pictures,
  };
}

const header = (mail, name) => mail.headers.filter((h) => h.key === name).map((h) => h.value);

/** Ham iletiyi motorun beklediği MailInput biçimine çevirir. */
export async function readMessage(raw) {
  const mail = await PostalMime.parse(raw);
  const html = mail.html ? readHtml(mail.html) : undefined;
  const text = html?.text || (mail.text ?? '').trim();
  const links = html
    ? html.links
    : [...text.matchAll(/https?:\/\/[^\s<>"']+/g)].map((m) => ({ href: m[0], text: m[0] }));
  // Yalnız alıcı sunucunun (Gmail'in) eklediği ilk kayıt güvenilirdir.
  const auth = header(mail, 'authentication-results')[0] ?? '';
  const byGmail = /^\s*mx\.google\.com\b/i.test(auth);
  const dkim = byGmail && /\bdkim=pass\b/i.test(auth);
  const dmarc = byGmail && /\bdmarc=pass\b/i.test(auth);
  const address = mail.from?.address ?? '';
  return {
    id: mail.messageId ?? '',
    date: mail.date ?? '',
    labels: decodeWords(header(mail, 'x-gmail-labels').join(',')),
    dmarc,
    input: {
      from: address ? `${mail.from?.name ?? ''} <${address}>`.trim() : undefined,
      senderUnreadable: !address,
      subject: mail.subject,
      // Gmail başlıktaki "listeden çık" bağlantısını kimliği doğrulanmış toplu gönderende gösterir.
      clientVerifiedSender: header(mail, 'list-unsubscribe').length > 0 && (dkim || dmarc),
      body: text,
      imageOnly: !text && (html?.pictures ?? 0) > 0,
      links,
    },
  };
}
