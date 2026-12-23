// Açılır pencere: e-posta dışındaki mesajlar (SMS, WhatsApp, bağlantı) için
// elle yapıştırıp inceleme.
import type { AnalyzeResponse, ErrorResponse } from './messages';
import { STYLES, renderVerdict } from './ui/render';

const input = document.getElementById('input') as HTMLTextAreaElement;
const run = document.getElementById('run') as HTMLButtonElement;
const out = document.getElementById('out') as HTMLDivElement;

const style = document.createElement('style');
style.textContent = STYLES;
document.head.append(style);

run.addEventListener('click', async () => {
  const text = input.value.trim();
  if (!text) {
    out.textContent = 'Önce incelenecek bir metin yapıştırın.';
    return;
  }
  run.disabled = true;
  out.textContent = 'İnceleniyor…';
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'analyze-text', text })) as
      | AnalyzeResponse
      | ErrorResponse;
    out.replaceChildren();
    if (!res?.ok) {
      out.textContent = 'Analiz yapılamadı. Lütfen tekrar deneyin.';
      return;
    }
    out.append(renderVerdict(res.view, { compactLow: false }));
  } catch {
    // Arka plana ulaşılamadı: "İnceleniyor…" yazısı kalmasın.
    out.textContent = 'Analiz yapılamadı. Pencereyi kapatıp yeniden açın.';
  } finally {
    run.disabled = false;
  }
});

document.getElementById('settings')?.addEventListener('click', () => {
  void chrome.runtime.openOptionsPage();
});
