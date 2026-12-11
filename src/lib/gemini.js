function getEnv(name, fallback = '') {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[name]) {
      return String(import.meta.env[name]).trim();
    }
  } catch {}
  return String(process.env?.[name] || fallback).trim();
}

function stripJsonFences(text) {
  let s = String(text || '').trim();
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return s;
}

export async function callGeminiJson({ systemPrompt, parts, temperature = 0.25, timeoutMs = 45000 }) {
  const apiKey = getEnv('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
  }

  const preferred = getEnv('GEMINI_MODEL', 'gemini-4-neon');
  const candidates = Array.from(
    new Set([
      preferred,
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-hydrogen',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
    ].filter(Boolean))
  );

  let lastError = null;
  for (const model of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: String(systemPrompt || '') }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature,
          },
        }),
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`Gemini ${model} HTTP ${res.status}: ${errText.slice(0, 200)}`);
        if ([404, 429, 500, 502, 503, 504].includes(res.status)) {
          continue;
        }
        throw lastError;
      }

      const json = await res.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText.trim()) {
        lastError = new Error(`Gemini ${model} returned empty output`);
        continue;
      }

      const parsed = JSON.parse(stripJsonFences(rawText));
      return { data: parsed, modelUsed: model };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      const msg = String(err?.message || '');
      if (err?.name === 'AbortError' || msg.includes('timed out') || msg.includes('fetch') || msg.includes('JSON')) {
        continue;
      }
      continue;
    }
  }

  throw lastError || new Error('Không thể kết nối tới Gemini API.');
}
