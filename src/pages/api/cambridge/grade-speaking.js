import { requireProOrAdmin, checkRateLimit } from '../../../lib/security.js';
import { callGeminiJson } from '../../../lib/gemini.js';

export const prerender = false;

const SPEAKING_SYSTEM_PROMPT = `You are a certified Cambridge English A2 Key (KET 2020+) Speaking Examiner listening directly to a Vietnamese student's recorded audio response.
Carefully listen to the audio and evaluate honestly on the official Cambridge A2 Key Speaking criteria (each 0 to 5, total 0 to 20):
- grammarVocab (0-5): Simple A2/B1 grammar control and everyday vocabulary range.
- pronunciation (0-5): Intelligibility, word stress, ending sounds (/s/, /t/, /d/, /ed/), rhythm.
- interactive (0-5): Direct relevance to the examiner question / picture prompt, natural flow without long awkward pauses.
- global (0-5): Overall effectiveness in handling the Part 1 personal question or Part 2 collaborative picture discussion.

Convert total (0-20) to Cambridge English Scale (100 to 150):
- 0-6 -> 100-109 ("Below A2")
- 7-11 -> 110-119 ("Pre-A2")
- 12-14 -> 120-132 ("A2 Pass")
- 15-17 -> 133-139 ("A2 Pass with Merit")
- 18-20 -> 140-150 ("B1 Pass with Distinction")

If the recording is silent, mostly noise, or too short (< 2 words), transcribe "[Chưa nghe rõ giọng nói]" and score conservatively (0-1 per criterion) with helpful Vietnamese guidance.

Return ONLY valid JSON matching this exact structure:
{
  "transcript": "Verbatim English transcript of what the candidate actually said",
  "scores": {
    "grammarVocab": 4,
    "pronunciation": 4,
    "interactive": 4,
    "global": 4,
    "total": 16,
    "cambridgeScale": 135,
    "cefrBand": "A2 Pass with Merit"
  },
  "pronunciationNotesVi": "Nhận xét chi tiết về phát âm, âm cuối, trọng âm và độ trôi chảy bằng tiếng Việt.",
  "summaryVi": "Nhận xét tổng quan về câu trả lời bằng tiếng Việt.",
  "corrections": [
    { "original": "what student said", "better": "natural A2/B1 version", "reasonVi": "Giải thích bằng tiếng Việt" }
  ],
  "upgradedSample": "A natural A2/B1 Distinction sample response keeping the student's personal ideas.",
  "examinerFollowUp": "One short, friendly Cambridge examiner follow-up question based directly on what the student just said."
}`;

export const POST = async ({ request }) => {
  const auth = await requireProOrAdmin(request);
  if (!auth.ok) {
    return new Response(JSON.stringify({ success: false, error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!checkRateLimit(`cs:${auth.user.id}`, 30, 3600_000)) {
    return new Response(JSON.stringify({ success: false, error: 'Bạn đã gửi chấm nói quá nhanh. Vui lòng chờ ít phút.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ success: false, error: 'Dữ liệu JSON không hợp lệ.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const part = Number(body?.part);
  const promptText = String(body?.promptText || '').trim();
  const audioBase64 = String(body?.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  const rawMime = String(body?.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  const cleanMime = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/aac'].includes(rawMime)
    ? rawMime
    : 'audio/webm';

  if (![1, 2].includes(part) || !promptText || !audioBase64) {
    return new Response(JSON.stringify({ success: false, error: 'Thiếu dữ liệu câu hỏi hoặc file ghi âm.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const approxBytes = Math.floor((audioBase64.length * 3) / 4);
  if (approxBytes > 4.5 * 1024 * 1024) {
    return new Response(JSON.stringify({ success: false, error: 'Đoạn ghi âm vượt quá 4.5MB. Hãy ghi âm ngắn gọn trong 1–2 phút.' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const instructionText = `TASK: Cambridge A2 Key (KET) Speaking Part ${part}\nEXAMINER PROMPT: ${promptText}\nListen carefully to the candidate's audio and grade according to Cambridge A2 criteria.`;

  try {
    const { data, modelUsed } = await callGeminiJson({
      systemPrompt: SPEAKING_SYSTEM_PROMPT,
      parts: [
        { text: instructionText },
        { inlineData: { mimeType: cleanMime, data: audioBase64 } },
      ],
      temperature: 0.25,
      timeoutMs: 55000,
    });
    return new Response(JSON.stringify({ success: true, result: data, modelUsed }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, error: 'Lỗi chấm Speaking Gemini: ' + (err?.message || 'Unknown error') }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
