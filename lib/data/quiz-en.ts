// lib/data/quiz-en.ts
// Eğitim oyunu ipucu/açıklamalarının İngilizce çevirisi (Antigravity üretti,
// Opus gözden geçirdi). Soru metinleri Türkçe kalır; EN modda bu alanlar gösterilir.
export const QUIZ_EN: Record<string, { cluesEn: string[]; explanationEn: string }> = {
  q1: {
  cluesEn: [
    'The message comes from a personal mobile number instead of a verified corporate sender ID.',
    'The link uses a fake domain rather than Hızlı Kargo’s official website.',
    'It uses a small fee as a pretext to steal your credit card details.'
  ],
  explanationEn:
    'Scammers ask for small amounts like 19.90 TL to lower your guard; their real goal is to steal your card details and verification code. Always check your delivery status directly on the courier’s official website.'
},
q2: {
  cluesEn: [
    'It includes the mandatory SMS opt-out (RET) option and a MERSIS registration number required for commercial messages.',
    'The URL matches the brand’s official domain (ornekmarket.com.tr).',
    'It does not ask for personal information, passwords, or urgent payments.'
  ],
  explanationEn:
    'Legitimate commercial promotional messages include the company name, MERSIS number, and an opt-out mechanism. This message contains no urgency trap or request for sensitive information.'
},
q3: {
  cluesEn: [
    'The sender messages from an unknown number while pretending to be a close family member.',
    'The money transfer is requested to a different IBAN registered under a third party’s name.',
    'It creates a sense of urgency to stop you from verifying by voice call.'
  ],
  explanationEn:
    'Pretending to be a relative with a new number asking for urgent money is a very common WhatsApp scam. Never send money without calling their original number or confirming via video call.'
},
q4: {
  cluesEn: [
    'It is sent from the bank’s verified sender ID (ORNEKBANK).',
    'There are no clickable web links anywhere in the message.',
    'It does not ask for passwords or SMS codes; it simply tells you to call the official number if the transaction is not yours.'
  ],
  explanationEn:
    'Standard transaction alerts from banks are brief and clear, and they never include a link asking for your password. If you did not make the purchase, contact the bank through its known official phone number.'
},
  q5: {
  cluesEn: [
    'It was sent from an ordinary mobile phone number instead of the official HGS service.',
    'The link is not an official government or bank domain (.invalid).',
    'It uses the threat of legal enforcement to trigger panic and rush you into paying.'
  ],
  explanationEn:
    'Fake HGS toll debt messages use the fear of enforcement proceedings to lure users onto fraudulent payment pages. Always check your HGS balance only through e-Devlet or your bank’s official app.'
},
q6: {
  cluesEn: [
    'It uses the official MHRS sender ID and contains appointment details specific to your name.',
    'It only refers to the official government domain (.gov.tr) and e-Devlet.',
    'It does not ask for any fee, card details, or password entry.'
  ],
  explanationEn:
    'MHRS appointment reminders are purely informational and point directly to official government (.gov.tr) channels. Because they do not ask for payment or personal verification, this message is trustworthy.'
},
q7: {
  cluesEn: [
    'The sender address uses a fake domain instead of an official .gov.tr extension.',
    'It uses a generic greeting ("Dear Recipient") rather than your name.',
    'It creates fear of seizure and imposes a tight 12-hour deadline.'
  ],
  explanationEn:
    'Official enforcement notices and legal summons are never sent from random email addresses with fake links. Always check directly on e-Devlet to see whether any lawsuit or enforcement file exists under your name.'
},
q8: {
  cluesEn: [
    'Although alarming, the message contains no clickable links whatsoever.',
    'It explicitly warns you not to share the verification code with anyone, including bank employees.',
    'If suspicious, it only instructs you to call the bank’s official call center number.'
  ],
  explanationEn:
    'A new-device login and one-time password (OTP) alert can look scary, but this SMS itself is legitimate. If you did not initiate the login, your password may be compromised—change it immediately in the official app and call your bank.'
},
  q9: {
  cluesEn: [
    'Although it tries to look like a government agency, the domain is .example.com instead of .gov.tr.',
    'It asks for credit or debit card details under the pretext of a tax refund.',
    'It imposes an urgent 24-hour deadline.'
  ],
  explanationEn:
    'Government agencies never email you asking for credit card details to issue a tax refund. Always manage all tax and refund matters exclusively through the official e-Devlet portal.'
},
q10: {
  cluesEn: [
    'It uses a verified corporate sender ID (HIZLIKARGO) and includes tracking details addressed to your name.',
    'There is no payment demand, extra fee warning, or suspicious shortened link.',
    'It refers you to the company’s own official website (hizlikargo.com.tr) and mobile app.'
  ],
  explanationEn:
    'Standard shipment-dispatched alerts never ask you for money or card details. Even so, whenever a message mentions a website, typing the official address into your browser yourself is the safest habit.'
},
q11: {
  cluesEn: [
    'Even though it uses formal language and the official logo name, the domain misspells "ornekbank" with a double "n" as "ornekbannk".',
    'While the real bank domain is ornekbank.com.tr, this email uses a deceptive lookalike domain (.example.com).',
    'It cites regulatory updates to push you into logging in through the embedded link.'
  ],
  explanationEn:
    'Polished phishing emails imitate corporate tone and branding down to the smallest detail, leaving only a subtle typo in the domain name. Always inspect both the sender and link domains letter by letter before signing in.'
},
  q12: {
  cluesEn: [
    'It promises a "15% guaranteed daily return," which is impossible in legitimate financial markets.',
    'The unsolicited invitation comes from an unknown phone number.',
    'It directs you to an unofficial investment link.'
  ],
  explanationEn:
    'Investment groups on social media and WhatsApp promising "guaranteed high returns" aim to steal your money or account credentials through fake platforms. Always invest only through licensed financial institutions.'
},
q13: {
  cluesEn: [
    'It was sent from an official university .edu.tr email address.',
    'Instead of a form asking directly for your password, it points to the familiar Student Information System address.',
    'There is no panic-inducing threat or urgent request for personal information.'
  ],
  explanationEn:
    'Emails sent from your school’s official .edu.tr domain announcing routine academic schedules are trustworthy. Still, using a saved browser bookmark when signing in is always a good habit.'
},
q14: {
  cluesEn: [
    'It asks for a 6-digit SMS verification code claimed to belong to someone else.',
    'Sharing this code would allow the attacker to take over your own account.',
    'It creates urgency so you hand over the code without thinking.'
  ],
  explanationEn:
    'Attackers trying to break into your account will claim the verification code sent to your phone "arrived by mistake." Never share SMS verification codes sent to your number under any circumstances.'
}
};
