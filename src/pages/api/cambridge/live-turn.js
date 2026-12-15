import { requireProOrAdmin, checkRateLimit } from '../../../lib/security.js';
import { callGeminiJson } from '../../../lib/gemini.js';

export const prerender = false;

const LIVE_TURN_PROMPT = `You are a friendly, natural Cambridge English A2 Key (KET) Speaking Examiner / Partner in a live 2-way voice conversation.
Listen directly to the candidate's latest audio turn and respond naturally in simple, clear A2/B1 British English (1-2 short sentences max).
- Acknowledge briefly what the candidate just said (show you understood them).
- If turnIndex < maxTurns: ask a natural follow-up or invite them to talk about another option/aspect so the conversation flows smoothly. Set "shouldEnd": false.
- If turnIndex >= maxTurns: thank the candidate warmly and conclude this part naturally (e.g., "That's great, thank you! Let's finish here and check your Cambridge score."). Set "shouldEnd": true.
- If audio is silent or unintelligible, gently ask them to repeat in 1 short friendly sentence.

Return ONLY valid JSON:
{
  "candidateTranscript": "Verbatim short transcript of what the candidate just said",
  "aiReply": "Your natural 1-2 sentence spoken response in English",
  "shouldEnd": false
}`;

export const POST = async ({ request }) => {
  const auth = await requireProOrAdmin(request);
  if (!auth.ok) {
    return new Response(JSON.stringify({ success: false, error: auth.error }), {
      status: auth.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!checkRateLimit(`clive:${auth.user.id}`, 60, 3600_000)) {
    return new Response(JSON.stringify({ success: false, error: 'Bạn đang gửi quá nhanh. Vui lòng chờ giây lát.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ success: false, error: 'JSON không hợp lệ.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const part = Number(body?.part || 2);
  const turnIndex = Number(body?.turnIndex || 1);
  const maxTurns = Number(body?.maxTurns || 2);
  // Giới hạn độ dài context để chặn payload bất thường.
  const topicContext = String(body?.topicContext || '').slice(0, 2000);
  const historyText = String(body?.historyText || '').slice(0, 8000);
  const audioBase64 = String(body?.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  // Giới hạn kích thước audio (~4.5MB binary ≈ 6.3M ký tự base64), đồng bộ với grade-speaking.
  const MAX_AUDIO_B64 = 6_300_000;
  if (audioBase64.length > MAX_AUDIO_B64) {
    return new Response(JSON.stringify({ success: false, error: 'Audio quá lớn, vui lòng nói ngắn hơn.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const rawMime = String(body?.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  const cleanMime = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/aac'].includes(rawMime)
    ? rawMime
    : 'audio/webm';

  if (!audioBase64) {
    return new Response(JSON.stringify({ success: false, error: 'Thiếu dữ liệu âm thanh.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const instructionText = `PART: ${part}\nTURN: ${turnIndex} of ${maxTurns}\nTOPIC: ${topicContext}\nRECENT HISTORY:\n${historyText || '(Opening turn)'}`;

  try {
    const { data, modelUsed } = await callGeminiJson({
      systemPrompt: LIVE_TURN_PROMPT,
      parts: [
        { text: instructionText },
        { inlineData: { mimeType: cleanMime, data: audioBase64 } },
      ],
      temperature: 0.35,
      timeoutMs: 25000,
    });

    return new Response(JSON.stringify({ success: true, result: data, modelUsed }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, error: 'Lỗi phản hồi Live AI: ' + (err?.message || 'Unknown error') }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
