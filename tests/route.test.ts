// tests/route.test.ts
// POST handler doğrudan Request ile çağrılır; analyze vi.mock ile stub'lanır.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { analyzeMock } = vi.hoisted(() => ({
  analyzeMock: vi.fn(),
}));

vi.mock('@/lib/pipeline', () => ({
  analyze: analyzeMock,
}));

import { POST } from '@/app/api/analyze/route';

function makeRequest(body?: unknown): Request {
  return new Request('http://localhost:3000/api/analyze', {
    method: 'POST',
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body:
      typeof body === 'string'
        ? body
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
  });
}

const VALID_REPORT = { id: 'r1', riskScore: 10, band: 'low' };

describe('POST /api/analyze doğrulama', () => {
  beforeEach(() => {
    analyzeMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('geçersiz JSON → 400 bad_json', async () => {
    const res = await POST(makeRequest('{not-json'));
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('bad_json');
  });

  it('boş gövde → 400', async () => {
    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
  });

  it('2048 karakterden uzun url → 400 url_too_long', async () => {
    const res = await POST(makeRequest({ url: `https://ornek.com/${'a'.repeat(2048)}` }));
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('url_too_long');
  });

  it('desteklenmeyen imageMime → 400 invalid_image_mime', async () => {
    const res = await POST(makeRequest({ imageBase64: 'QUJD', imageMime: 'application/pdf' }));
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('invalid_image_mime');
  });

  it('4 öğeden fazla qrPayloads → 400', async () => {
    const res = await POST(
      makeRequest({ text: 'merhaba', qrPayloads: ['a', 'b', 'c', 'd'] })
    );
    expect(res.status).toBe(400);
  });

  it('analyze empty_input fırlatırsa → 400 empty_input', async () => {
    analyzeMock.mockRejectedValue(new Error('empty_input'));
    const res = await POST(makeRequest({ text: '   ' }));
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('empty_input');
  });

  it('geçerli istek → 200 ve rapor döner', async () => {
    analyzeMock.mockResolvedValue(VALID_REPORT);
    const res = await POST(makeRequest({ text: 'merhaba dünya' }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { id?: string };
    expect(data.id).toBe('r1');
    expect(analyzeMock).toHaveBeenCalledTimes(1);
  });

  it('geçerli imageMime kabul edilir', async () => {
    analyzeMock.mockResolvedValue(VALID_REPORT);
    const res = await POST(makeRequest({ imageBase64: 'QUJD', imageMime: 'image/png' }));
    expect(res.status).toBe(200);
  });
});
