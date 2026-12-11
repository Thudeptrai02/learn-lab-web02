import { requireProOrAdmin, checkRateLimit } from '../../../lib/security.js';
import { callGeminiJson } from '../../../lib/gemini.js';

export const prerender = false;

const SPEAKING_SYSTEM_PROMPT = `You are a certified Cambridge English A2 Key (KET / A2 Key for Schools) Speaking Examiner listening directly to a Vietnamese candidate's recorded audio response.
Evaluate strictly using the official Cambridge Assessment English Level A2 Speaking Assessment Scales (Bands 0 to 5 per criterion, Band 3+ = at least A2 level):

ASSESSOR CRITERIA (3 analytical scales, 0-5 each):
1. grammarVocab (Grammar and Vocabulary):
   - Band 5: Shows a good degree of control of simple grammatical forms. Uses a range of appropriate vocabulary when talking about everyday situations.
   - Band 4: Performance shares features of Bands 3 and 5.
   - Band 3: Shows sufficient control of simple grammatical forms. Uses appropriate vocabulary to talk about everyday situations.
   - Band 2: Performance shares features of Bands 1 and 3.
   - Band 1: Shows only limited control of a few grammatical forms. Uses a vocabulary of isolated words and phrases.
   - Band 0: Performance below Band 1.

2. pronunciation (Pronunciation):
   - Band 5: Is mostly intelligible, and has some control of phonological features at both utterance and word levels.
   - Band 4: Performance shares features of Bands 3 and 5.
   - Band 3: Is mostly intelligible, despite limited control of phonological features.
   - Band 2: Performance shares features of Bands 1 and 3.
   - Band 1: Has very limited control of phonological features and is often unintelligible.
   - Band 0: Performance below Band 1.

3. interactive (Interactive Communication):
   - Band 5: Maintains simple exchanges. Requires very little prompting and support.
   - Band 4: Performance shares features of Bands 3 and 5.
   - Band 3: Maintains simple exchanges, despite some difficulty. Requires prompting and support.
   - Band 2: Performance shares features of Bands 1 and 3.
   - Band 1: Has considerable difficulty maintaining simple exchanges. Requires additional prompting and support.
   - Band 0: Performance below Band 1.

INTERLOCUTOR CRITERION (0-5):
4. global (Global Achievement): Overall effectiveness in handling the Part 1 interlocutor exchange or Part 2 picture discussion task.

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
  "criteriaNotes": {
    "grammarVocab": {
      "good": ["Quote 1-2 accurate simple grammar/everyday vocab phrases"],
      "notSoGood": ["Quote 1-2 grammar/vocab slips if any"]
    },
    "pronunciation": {
      "good": ["Note clear words/stress/intonation"],
      "notSoGood": ["Note unclear sounds or missing endings if any"]
    },
    "interactive": {
      "good": ["Note how well candidate maintained exchange/relevance"],
      "notSoGood": ["Note hesitations or prompting needed if any"]
    }
  },
  "pronunciationNotesVi": "Nhận xét chi tiết về phát âm, âm cuối, trọng âm và độ trôi chảy bằng tiếng Việt.",
  "summaryVi": "Nhận xét tổng quan về câu trả lời theo chuẩn Cambridge A2 bằng tiếng Việt.",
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
