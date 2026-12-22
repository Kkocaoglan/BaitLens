// scripts/kutu-okuyucu.mjs: .mbox ayrıştırma ve HTML'den görünür metin.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readHtml, readMbox, readMessage } from '../scripts/kutu-okuyucu.mjs';

const split = async (content: string) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'kutu-'));
  try {
    const file = path.join(dir, 'a.mbox');
    await writeFile(file, content, 'utf8');
    const out: string[] = [];
    for await (const m of readMbox(file)) out.push(m.toString('utf8'));
    return out;
  } finally {
    await rm(dir, { recursive: true });
  }
};

describe('mbox', () => {
  it('iletileri ayırır; gövdedeki "From " ve kaçışlı ">From " ayraç sayılmaz', async () => {
    const out = await split('From 1@x\nSubject: a\n\nilk\nFrom ayraç değil\n\n>From kaçışlı\n\nFrom 2@x\nSubject: b\n\nikinci');
    expect(out).toHaveLength(2);
    expect(out[0]).toContain('From ayraç değil');
    expect(out[0]).toContain('\nFrom kaçışlı');
    expect(out[1]).toContain('ikinci');
  });
});

describe('html', () => {
  it('gizli bölümü, betiği ve biçemi atlar; bağlantı metnini ve görsel yazısını alır', () => {
    const r = readHtml(
      '<style>p{}</style><p>Merhaba<br>dünya</p><div style="display: none">gizli <a href="https://gizli.com">x</a></div>' +
        '<a href="https://a.com/x"><b>Aç</b></a><a href="https://b.com"><img alt="Afiş" width="300"></a><script>alert(1)</script><a href="mailto:a@b.co">posta</a>'
    );
    expect(r.text).toBe('Merhaba\ndünya\n\nAçposta');
    expect(r.links).toEqual([
      { href: 'https://a.com/x', text: 'Aç' },
      { href: 'https://b.com', text: 'Afiş' },
    ]);
  });
});

describe('ileti', () => {
  const raw = (auth: string) =>
    Buffer.from(`${auth}List-Unsubscribe: <https://a.co/u>\r\nFrom: =?UTF-8?B?w5ZybmVr?= <a@b.co>\r\nSubject: Konu\r\nX-Gmail-Labels: Spam\r\n\r\nBak: https://ornek7.com/a\r\n`);

  it('gönderen, etiket ve düz metindeki bağlantıyı okur', async () => {
    const m = await readMessage(raw('Authentication-Results: mx.google.com; dkim=pass; dmarc=pass\r\n'));
    expect(m.input).toMatchObject({ from: 'Örnek <a@b.co>', subject: 'Konu', clientVerifiedSender: true });
    expect(m.input.links).toEqual([{ href: 'https://ornek7.com/a', text: 'https://ornek7.com/a' }]);
    expect(m.labels).toBe('Spam');
  });

  it("Gmail'in eklemediği doğrulama kaydına güvenmez", async () => {
    const m = await readMessage(raw('Authentication-Results: mx.saldirgan7.com; dkim=pass; dmarc=pass\r\n'));
    expect(m.input.clientVerifiedSender).toBe(false);
  });
});
