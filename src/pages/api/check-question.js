import fs from 'fs';
import path from 'path';
import { verifyExamApiGate, checkRateLimit, getClientIp } from '../../lib/security.js';

export const prerender = false;

export const POST = async ({ request }) => {
  const gate = verifyExamApiGate(request);
  if (!gate.ok) {
    return new Response(JSON.stringify({ success: false, error: gate.error }), {
      status: gate.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const ip = getClientIp(request);
  if (!checkRateLimit(`chkq:${ip}`, 100, 600_000)) {
    return new Response(JSON.stringify({ success: false, error: 'Quá nhiều yêu cầu kiểm tra câu.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const examId = String(body?.exam_id || '').trim();

    if (!examId || examId.includes('..') || /[\\/]/.test(examId)) {
      return new Response(JSON.stringify({ success: false, error: 'Yêu cầu không hợp lệ.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const fp = path.join(process.cwd(), 'src', 'data', 'toeic_exams', `${examId}.json`);
    if (!fs.existsSync(fp)) {
      return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy đề thi.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const exam = JSON.parse(fs.readFileSync(fp, 'utf8'));

    if (Array.isArray(body?.questionNumbers) && body.questionNumbers.length > 0) {
      const qNums = body.questionNumbers
        .slice(0, 6)
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n));
      const items = {};
      qNums.forEach((n) => {
        const item = (exam?.questions || []).find((x) => Number(x.questionNumber) === n);
        if (item) {
          items[n] = {
            transcript: item.transcript || item.full_transcript || '',
            full_transcript: item.full_transcript || item.transcript || '',
            transcript_vi: item.transcript_vi || '',
            dialogue: Array.isArray(item.dialogue) ? item.dialogue : null,
            talkText: item.talkText || '',
            clue_locator: item.premium_tier?.clue_locator || '',
            paraphrase_golden_pairs: Array.isArray(item.premium_tier?.paraphrase_golden_pairs)
              ? item.premium_tier.paraphrase_golden_pairs
              : [],
          };
        }
      });
      return new Response(JSON.stringify({ success: true, items }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const qn = Number(body?.questionNumber ?? body?.question_number);
    const chosen = String(body?.chosen || '').toUpperCase();

    if (!Number.isFinite(qn)) {
      return new Response(JSON.stringify({ success: false, error: 'Yêu cầu không hợp lệ.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Bảo mật: bắt buộc có đáp án đã chọn mới được tiết lộ đáp án/giải thích/transcript.
    // Chặn gọi không tham số để dò đáp án từng câu (answer-key enumeration).
    if (!chosen) {
      return new Response(JSON.stringify({ success: false, error: 'Chưa chọn đáp án.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const q = (exam?.questions || []).find((x) => Number(x.questionNumber) === qn);
    if (!q) {
      return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy câu hỏi.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const ans = String(q.correctAnswer || q.answer || '').toUpperCase();
    const ft = q.forensic_tags || null;
    return new Response(
      JSON.stringify({
        success: true,
        questionNumber: qn,
        correctAnswer: ans,
        isCorrect: Boolean(chosen && chosen === ans),
        explanationHtml: q.explanationHtml || '',
        explanation: q.explanation || '',
        transcript: q.transcript || q.full_transcript || '',
        full_transcript: q.full_transcript || q.transcript || '',
        transcript_vi: q.transcript_vi || '',
        dialogue: Array.isArray(q.dialogue) ? q.dialogue : null,
        talkText: q.talkText || '',
        free_tier: q.free_tier || null,
        premium_tier: q.premium_tier || null,
        forensic_tags: ft
          ? {
              short_explanation: ft.short_explanation || '',
              speed_hack_3s: ft.speed_hack_3s || '',
              distractor_breakdown: ft.distractor_breakdown || null,
            }
          : null,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
