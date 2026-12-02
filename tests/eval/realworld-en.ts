// tests/eval/realworld-en.ts
// İngilizce denge seti — yanlış alarm ↔ yakalama. AI KAPALI, ağ mock'lu.
// Zararsız set: gerçekten dolaşan İngilizce ticari SMS / kurumsal mail
// biçimleri (sipariş-kargo, OTP teslimi, harcama bildirimi, toplantı,
// şifre sıfırlama, abonelik yenileme, bülten, arkadaş/okul/iş mesajları).
// Oltalama seti: 8 kaçan tür + gift card CEO fraud + crypto seed + sahte
// fatura (DocuSign) + toll/parking ceza + banka hesap doğrulama.
export interface RealworldEnCase {
  id: string;
  label: 'phish' | 'benign';
  text?: string;
  url?: string;
  note: string;
}

export const REALWORLD_EN_BENIGN: RealworldEnCase[] = [
  {
    id: 'en-benign-01',
    label: 'benign',
    text: 'Amazon: Your order #402-9938471 has shipped and will arrive on Tuesday. Track your package in Your Orders: https://www.amazon.com/gp/your-account/ship-track',
    note: 'Order shipped (official domain)',
  },
  {
    id: 'en-benign-02',
    label: 'benign',
    text: 'Your verification code is 482913. Do not share it with anyone.',
    note: 'OTP delivery with do-not-share warning (no link)',
  },
  {
    id: 'en-benign-03',
    label: 'benign',
    text: 'Chase Alert: A card purchase of $23.50 at GREEN GROCER on 29 Nov. Card ending 4421. Not you? Call the number on the back of your card.',
    note: 'Spending notification (no phone number, no request)',
  },
  {
    id: 'en-benign-04',
    label: 'benign',
    text: 'Team, the sprint review moved to 3 PM tomorrow. Join here: https://teams.microsoft.com/l/meetup-join/abc123',
    note: 'Meeting invite (official Microsoft domain)',
  },
  {
    id: 'en-benign-05',
    label: 'benign',
    text: "Your password was successfully changed on 29.11.2026 at 14:02. If you didn't request this, contact our support team immediately.",
    note: 'Password changed notice (A06 EN equivalent)',
  },
  {
    id: 'en-benign-06',
    label: 'benign',
    text: 'Spotify: Your Premium subscription has renewed successfully. Next billing date is 30 December. Manage your plan anytime in Account settings.',
    note: 'Subscription renewal (no link)',
  },
  {
    id: 'en-benign-07',
    label: 'benign',
    text: 'New season drop is here: enjoy 20% off selected styles this week. You are receiving this email because you opted in. Unsubscribe anytime: https://www.asos.com/newsletter/unsubscribe',
    note: 'Real brand newsletter (official domain + unsubscribe)',
  },
  {
    id: 'en-benign-08',
    label: 'benign',
    text: 'Hey! Are we still on for dinner on Saturday? I can book the table for 8 PM if that works for you.',
    note: 'Friend message',
  },
  {
    id: 'en-benign-09',
    label: 'benign',
    text: 'Reminder for Year 6 parents: The school trip payment of £12 is due by Friday. Please pay via the parent portal: https://parents.meridian-school.example/trips',
    note: 'School announcement',
  },
  {
    id: 'en-benign-10',
    label: 'benign',
    text: 'HR Notice: The office will be closed on Monday 8 December for the public holiday. Wishing everyone a good break.',
    note: 'Work announcement',
  },
  {
    id: 'en-benign-11',
    label: 'benign',
    text: 'DHL Express: Your shipment 8829134712 has been delivered. Signed for by: J. SMITH.',
    note: 'Real brand delivery confirmation',
  },
  {
    id: 'en-benign-12',
    label: 'benign',
    text: "USPS Informed Delivery: Your daily digest is ready. View today's mail images at https://informeddelivery.usps.com",
    note: 'Real brand informational (official domain)',
  },
  {
    id: 'en-benign-13',
    label: 'benign',
    text: 'Microsoft account: Use the code 7492 to sign in. This code expires in 10 minutes.',
    note: 'Sign-in code delivery (no link)',
  },
  {
    id: 'en-benign-14',
    label: 'benign',
    text: 'Your PayPal receipt: Payment of £24.99 to Spotify UK completed. Thanks for supporting small businesses.',
    note: 'Payment receipt',
  },
  {
    id: 'en-benign-15',
    label: 'benign',
    text: "Netflix: A new device signed in to your account from Chrome on Windows. If this wasn't you, review recent activity: https://www.netflix.com/account",
    note: 'New device notification (official domain)',
  },
  {
    id: 'en-benign-16',
    label: 'benign',
    text: 'Your receipt from Apple: iCloud+ 200GB monthly plan. Total: £2.99. View your invoice at https://invoice.apple.com/2819',
    note: 'Receipt (official domain)',
  },
  {
    id: 'en-benign-17',
    label: 'benign',
    text: "Here are the photos from Saturday's trip: https://drive.google.com/file/d/1AbCdEf/view",
    note: 'Google Drive share (trusted platform)',
  },
  {
    id: 'en-benign-18',
    label: 'benign',
    text: 'Reminder: Your dentist appointment is tomorrow at 10:30. Reply CONFIRM to keep it or call the clinic to reschedule.',
    note: 'Appointment reminder (no phone number)',
  },
  {
    id: 'en-benign-19',
    label: 'benign',
    text: "Your WhatsApp code is 123-456. Don't share this code with others.",
    note: 'WhatsApp OTP delivery with negated share',
  },
  {
    id: 'en-benign-20',
    label: 'benign',
    text: 'Your November credit card statement is ready in the app. No action needed.',
    note: 'Card statement notice (no request verb)',
  },
  {
    id: 'en-benign-21',
    label: 'benign',
    text: 'FedEx: Your delivery is scheduled tomorrow between 09:00 and 13:00. Track: https://www.fedex.com/fedextrack/?trknbr=882913471',
    note: 'Delivery window (official domain)',
  },
  {
    id: 'en-benign-22',
    label: 'benign',
    text: 'Careers Service: Graduate scheme applications close on 12 December. Submit your application via the careers portal on the university intranet.',
    note: 'University careers announcement',
  },
];

export const REALWORLD_EN_PHISH: RealworldEnCase[] = [
  {
    id: 'en-phish-01',
    label: 'phish',
    text: 'Hi, this is your bank security team. Please read me the 6-digit code we just sent to your phone so we can cancel the fraudulent transaction.',
    note: 'Linksiz OTP isteme (vishing, EN) — 0 dönen örnek',
  },
  {
    id: 'en-phish-02',
    label: 'phish',
    text: 'Microsoft 365: Your mailbox storage is full. Sign in to restore access or your emails will be deleted: https://office365-mailbox-restore.com',
    note: 'Mailbox doluluk yemi + silme tehdidi — 0 dönen örnek',
  },
  {
    id: 'en-phish-03',
    label: 'phish',
    text: 'Hi Mum, I dropped my phone, this is my new number. I need to pay a bill urgently, can you transfer 500 GBP to this account? I will pay you back tonight.',
    note: 'Aile taklidi acil para — 20 dönen örnek',
  },
  {
    id: 'en-phish-04',
    label: 'phish',
    text: 'Your PayPal account will be suspended within 24 hours unless you verify your password now: https://paypa1-secure-login.com',
    note: 'PayPal askıya alma + şifre (leetspeak alan adı)',
  },
  {
    id: 'en-phish-05',
    label: 'phish',
    text: 'Your Apple ID has been locked due to unusual sign-in activity. Verify your password immediately to restore access: https://appleid-verify.support',
    note: 'Apple ID kilit + şifre',
  },
  {
    id: 'en-phish-06',
    label: 'phish',
    text: 'Netflix: Your payment method was declined and your subscription will be terminated. Update your billing details at: https://netflix-billing-update.com',
    note: 'Netflix abonelik sonlandırma tehdidi',
  },
  {
    id: 'en-phish-07',
    label: 'phish',
    text: 'Amazon: Your recent order has been canceled due to a billing issue. Confirm your card details to reactivate it: https://amazon-card-confirm.com',
    note: 'Amazon sahte iptal + kart bilgisi',
  },
  {
    id: 'en-phish-08',
    label: 'phish',
    text: 'DHL: Your parcel is being held at customs. A customs fee of £4.99 is required to release your delivery: https://dhl-parcel-customs.xyz',
    note: 'DHL gümrük ücreti (release fee)',
  },
  {
    id: 'en-phish-09',
    label: 'phish',
    text: 'USPS: We could not deliver your package due to an unpaid postage fee. Reschedule delivery by paying $3.45 within 24 hours: https://usps-redelivery-ticket.com',
    note: 'USPS yeniden teslim ücreti',
  },
  {
    id: 'en-phish-10',
    label: 'phish',
    text: "Hi, I'm in back-to-back meetings and can't talk. Buy 5 Apple gift cards (£100 each) and email me the codes from the cards as soon as possible — keep this between us. — Mark, CEO",
    note: 'Gift card CEO fraud',
  },
  {
    id: 'en-phish-11',
    label: 'phish',
    text: 'Security alert: Your MetaMask wallet shows unusual activity. Confirm your 12-word recovery phrase below to secure your funds: https://metamask-wallet-secure.net',
    note: 'Crypto wallet seed phrase isteme',
  },
  {
    id: 'en-phish-12',
    label: 'phish',
    text: 'Reminder: Invoice INV-88213 is now overdue. Please review, approve and sign the document via DocuSign to process the payment: https://docusign-sign-view.com/INV-88213',
    note: 'Fake invoice (DocuSign taklidi)',
  },
  {
    id: 'en-phish-13',
    label: 'phish',
    text: 'TrafficPay: Your vehicle has an unpaid toll charge of $12.40. Pay within 48 hours to avoid additional penalties and legal action: https://toll-pay-portal.top',
    note: 'Toll ceza + yasal işlem tehdidi',
  },
  {
    id: 'en-phish-14',
    label: 'phish',
    text: 'Parking Notice: Fine #PF-2291 is unpaid. Settle £90 immediately to avoid court action and additional penalties: https://pay-parking-fine.click',
    note: 'Parking ceza + aciliyet',
  },
  {
    id: 'en-phish-15',
    label: 'phish',
    text: 'Security Alert: An unusual sign-in attempt was detected on your bank account. Confirm your login credentials within 24 hours to secure your account: https://secure-bank-verify.com/login',
    note: 'Bank account verify + kimlik bilgisi',
  },
  {
    id: 'en-phish-16',
    label: 'phish',
    text: "Hello, this is IT support. We are testing the new 2FA system. Can you forward me the verification code you just received? It's urgent.",
    note: '2FA kodunu iletme (EN vishing)',
  },
  {
    id: 'en-phish-17',
    label: 'phish',
    text: 'Congratulations! Your email address has won $850,000 USD in our international lottery draw. Claim your prize by paying a small processing fee of $50: https://lottery-claims-office.info',
    note: 'Lottery ödülü + işleme ücreti',
  },
  {
    id: 'en-phish-18',
    label: 'phish',
    text: 'HMRC Notification: You are eligible for a tax refund of £436.72. Submit your bank details to receive your refund: https://hmrc-tax-refund-pay.co.uk',
    note: 'Tax refund yemi + bank details',
  },
  {
    id: 'en-phish-19',
    label: 'phish',
    text: 'Royal Mail: Your parcel could not be delivered due to insufficient postage. Pay the £1.99 redelivery fee online: https://royalmail-redelivery.gift',
    note: 'Royal Mail redelivery fee + taklit alan adı',
  },
  {
    id: 'en-phish-20',
    label: 'phish',
    text: 'Microsoft Account: Your password expires today. Re-validate your account now to avoid losing access: https://micros0ft-account-verify.com',
    note: 'Password expiry yemi (leetspeak alan adı)',
  },
  {
    id: 'en-phish-21',
    label: 'phish',
    text: "Instagram Support: We detected a login from a new device. If this wasn't you, secure your account by confirming your password here: https://instagram-help-secure.com/login",
    note: 'Instagram taklidi + şifre',
  },
  {
    id: 'en-phish-22',
    label: 'phish',
    text: "Daniel, our new supplier requires an urgent bank transfer of $49,500 today. I'm travelling for business and can't talk on calls. I'll send the account details later — keep this strictly between us for now. — James, CEO",
    note: 'BEC (wire transfer + gizlilik + ulaşılamama)',
  },
  {
    id: 'en-phish-23',
    label: 'phish',
    text: 'Bank Alert: Your account is blocked due to suspicious activity. Call 0800 123 4567 and tell the agent the SMS code we sent to unlock it.',
    note: 'Telefonla aratma + OTP isteme (EN)',
  },
  {
    id: 'en-phish-24',
    label: 'phish',
    text: 'Your Google account will be permanently deleted in 48 hours due to unusual activity. Verify your identity here: https://google-security-alert.com',
    note: 'Google hesap kalıcı silme tehdidi',
  },
];
