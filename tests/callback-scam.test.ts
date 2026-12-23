// İngilizce sahte fatura / "bu numarayı arayın" tuzağı. Metinler yeniden yazıldı.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { callbackScamSignal } from '@/lib/analyzers/callbackScam';

const run = (from: string, subject: string, body: string, hrefs: string[] = [], verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: hrefs.map((href) => ({ text: 'View', href })) },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const band = async (...args: Parameters<typeof run>) => (await run(...args)).displayBand;
const INVOICE = 'Your PayPal payment of $489.99 is approved. If you did not authorize this transaction, call us at +1 (888) 555-0143.';

describe('sahte fatura alarm verir', () => {
  it.each([
    ['Gmail adresinden', 'Billing <ornek.fatura7@gmail.com>', 'Order confirmed', INVOICE],
    ['itiraz cümlesi olmadan', 'Billing <ornek.fatura7@gmail.com>', 'Order', 'Norton 360 renewal. Amount: $299.00. Need assistance? Our support: (888) 555-0143'],
    ['kurum adı konuda', 'E-Receipt <a@ornek-klup7.com>', 'Your Norton Order Confirmation', 'Amount charged: $299.00. Have questions? Reach us at +1 805-555-0143.'],
    ['kurum adı yokken', 'Orders <a@ornek-klup7.com>', 'Order', 'Payment of $389.99 received. If you wish to cancel, call 1.855.555.0143 today.'],
    ['şahıs adıyla antivirüs yenilemesi', 'Jane Ornek <a@ornek-klup7.org>', 'Your Renewal Payment Confirmation', 'We are confirming your automatic renewal of Norton 360. Assistance line: 1 808 555-0143.'],
    ['görünmez karakterlerle', 'A\u034Fma\u034Fzon <a@ornek-klup7.com>', 'Order', 'Your A\u200Bmazon order $900. If you d\u200Bo not make this order, contact us at +1 815 555 0143.'],
  ])('%s', async (_ad, from, subject, body) => {
    expect(await band(from, subject, body)).not.toBe('low');
  });

  it('gerçek PayPal bildiriminin notundaki yabancı numara', async () => {
    const link = ['https://www.paypal.com/invoice/a'];
    expect(await band('service@paypal.com <service@paypal.com>', 'Invoice', INVOICE, link, true)).not.toBe('low');
  });
});

describe('olağan mesajlar', () => {
  it.each([
    ['PayPal kendi numarasını verir', 'PayPal <service@paypal.com>', 'Receipt', 'You paid $20.00. If you did not authorize this, call 1-888-221-1161.'],
    ['PayPal makbuzunda satıcı telefonu', 'PayPal <service@paypal.com>', 'Receipt', 'You paid $20.00 to Ornek Store. Customer service: +1 415-555-0143.'],
    ['mağaza makbuzu', 'Ornek Store <orders@ornekstore7.com>', 'Your order', 'Order total: $42.10, paid with PayPal. Questions? Call us at 1-800-555-0143.'],
    ['Amazon kendi adresinden', 'Amazon <no-reply@amazon.com>', 'Your order', 'Order total $42.10. Did not place this order? Call 1-888-555-0143.'],
    ['Norton kendi adresinden', 'Norton <no-reply@norton.com>', 'Renewal', 'Your subscription renewal is confirmed. Support: 1-800-555-0143.'],
    ['antivirüs anan bülten', 'Tech Weekly <a@techweekly7.com>', 'News', 'We compared Norton and McAfee this week. Contact: +1 415-555-0143.'],
    ['arkadaşın numarası', 'Can <can.ornek7@gmail.com>', 'Lunch', 'Call me at +1 415-555-0143 when you land.'],
    ['ayraçsız sipariş numarası', 'Shop <ornek7@gmail.com>', 'Order', 'PayPal order 8155550143 for $20.00. Contact support by email for a refund.'],
  ])('%s işaret vermez', async (_ad, from, subject, body) => {
    const v = await run(from, subject, body);
    expect(v.report.signals.some((s) => s.id === 'official_source.callback')).toBe(false);
  });
  it('gönderen bilgisi olmayan metinde itiraz çağrısı aranır', () => {
    expect(callbackScamSignal('Questions about your $20 order? Call 1-800-555-0143.')).toBeUndefined();
    expect(callbackScamSignal(INVOICE)).toBeDefined();
  });
});
