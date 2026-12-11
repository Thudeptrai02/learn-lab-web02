import { requireProOrAdmin, checkRateLimit } from '../../../lib/security.js';
import { callGeminiJson } from '../../../lib/gemini.js';

export const prerender = false;

const WRITING_SYSTEM_PROMPT = `You are a certified Cambridge English A2 Key (KET 2020+) Writing Examiner helping Vietnamese learners improve.
Grade strictly according to the official Cambridge A2 Key Writing assessment scales (each criterion 0 to 5, total 0 to 15):
- Content (0-5): How well the candidate fulfilled the task (Part 6: all 3 bullet points covered clearly; Part 7: all 3 picture story frames connected logically into a narrative).
- Organisation (0-5): Connected sentences, simple linking words (and, but, because, so, then, luckily), clear email greeting/sign-off (Part 6) or coherent story flow (Part 7).
- Language (0-5): Everyday A2/B1 vocabulary, spelling, basic verb tenses (present/past/future), punctuation.

Convert total (0-15) realistically to Cambridge English Scale (100 to 150) and CEFR band:
- 0-4 -> 100-109 ("Below A2")
- 5-9 -> 110-119 ("Below A2 / Pre-A2")
- 10-11 -> 120-132 ("A2 Pass")
- 12-13 -> 133-139 ("A2 Pass with Merit")
- 14-15 -> 140-150 ("B1 Pass with Distinction")

Return ONLY valid JSON matching this exact structure:
{
  "scores": {
    "content": 4,
    "organisation": 4,
    "language": 4,
    "total": 12,
    "cambridgeScale": 135,
    "cefrBand": "A2 Pass with Merit"
  },
  "wordCount": 42,
  "checklist": [
    { "point": "Required point or frame", "covered": true, "noteVi": "Nhận xét ngắn tiếng Việt" }
  ],
  "summaryVi": "Nhận xét tổng quan rõ ràng, khích lệ và thực tế bằng tiếng Việt.",
  "corrections": [
    { "original": "exact mistake phrase", "corrected": "natural fixed phrase", "reasonVi": "Giải thích ngắn gọn bằng tiếng Việt" }
  ],
  "upgradedSample": "A natural, Distinction-level (A2/B1) rewrite keeping the student's core ideas.",
  "vocabTips": [
    { "phrase": "useful A2/B1 phrase", "meaningVi": "nghĩa tiếng Việt" }
  ]
}`;

export const POST = async ({ request }) => {
  const auth = await requireProOrAdmin(request);
  if (!auth.ok) {
    return new Response(JSON.stringify({ success: false, error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!checkRateLimit(`cw:${auth.user.id}`, 30, 3600_000)) {
    return new Response(JSON.stringify({ success: false, error: 'Bạn đã chấm quá nhanh. Vui lòng thử lại sau ít phút.' }), {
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
  const essay = String(body?.essay || '').trim();
  const promptSummary = String(body?.promptSummary || '').trim();
  const checklistPoints = Array.isArray(body?.checklistPoints) ? body.checklistPoints.slice(0, 6) : [];

  if (![6, 7].includes(part)) {
    return new Response(JSON.stringify({ success: false, error: 'Part Writing phải là 6 hoặc 7.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (essay.length < 10 || essay.length > 4000) {
    return new Response(JSON.stringify({ success: false, error: 'Bài viết cần từ 10 đến 4.000 ký tự để chấm chính xác.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const wordCount = essay.split(/\s+/).filter(Boolean).length;
  const userPrompt = [
    `TASK: Cambridge A2 Key (KET) Writing Part ${part}`,
    `PROMPT: ${promptSummary}`,
    checklistPoints.length ? `REQUIRED CHECKLIST POINTS:\n- ${checklistPoints.join('\n- ')}` : '',
    `STUDENT ESSAY (${wordCount} words):\n"""\n${essay}\n"""`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const { data, modelUsed } = await callGeminiJson({
      systemPrompt: WRITING_SYSTEM_PROMPT,
      parts: [{ text: userPrompt }],
      temperature: 0.25,
    });
    if (data && typeof data === 'object' && !data.wordCount) {
      data.wordCount = wordCount;
    }
    return new Response(JSON.stringify({ success: true, result: data, modelUsed }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, error: 'Lỗi chấm bài Gemini: ' + (err?.message || 'Unknown error') }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
