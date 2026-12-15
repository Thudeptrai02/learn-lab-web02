import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from '../../lib/supabase-admin.js';
import {
  verifyExamApiGate,
  checkRateLimit,
  getClientIp,
  getAuthUserFromRequest,
} from '../../lib/security.js';

export const prerender = false;

const ETS_LC_TABLE = [
  5, 5, 5, 5, 5, 5, 5, 10, 15, 20, 25, 35, 40, 45, 50, 55, 60, 65, 75, 80,
  85, 90, 95, 100, 105, 115, 120, 125, 130, 135, 140, 145, 150, 160, 165, 170, 175, 180, 185, 190,
  200, 205, 210, 215, 220, 225, 230, 240, 245, 250, 255, 260, 265, 270, 275, 285, 290, 295, 300, 305,
  310, 315, 320, 330, 335, 340, 345, 350, 355, 360, 365, 375, 380, 385, 390, 395, 400, 405, 415, 420,
  425, 430, 435, 445, 450, 455, 460, 465, 470, 475, 480, 485, 490, 495, 495, 495, 495, 495, 495, 495, 495,
];
const ETS_RC_TABLE = [
  5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 10, 15, 20, 25, 30, 35, 40, 50, 55, 60,
  65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 120, 125, 130, 135, 140, 145, 150, 155, 160, 165,
  170, 175, 180, 185, 195, 200, 205, 210, 215, 220, 225, 230, 235, 240, 245, 255, 260, 265, 270, 275,
  280, 285, 290, 300, 305, 310, 315, 320, 325, 330, 335, 345, 350, 355, 360, 365, 370, 375, 385, 390,
  395, 400, 405, 415, 420, 425, 430, 435, 445, 450, 455, 460, 465, 470, 475, 480, 485, 490, 495, 495, 495,
];

function scaleToeicScore(raw, maxRaw = 100, section = 'lc') {
  if (!maxRaw) return 0;
  const clamped = Math.max(0, Math.min(raw, maxRaw));
  const normalized = Math.max(0, Math.min(100, Math.round((clamped / maxRaw) * 100)));
  return section === 'rc' ? ETS_RC_TABLE[normalized] : ETS_LC_TABLE[normalized];
}

export const POST = async ({ request }) => {
  const gate = verifyExamApiGate(request);
  if (!gate.ok) {
    return new Response(JSON.stringify({ success: false, error: gate.error }), {
      status: gate.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const examType = body?.exam_type;
    const examId = String(body?.exam_id || '').trim();
    const userAnswers = body?.user_answers && typeof body.user_answers === 'object' ? body.user_answers : {};
    const questionNumbers = Array.isArray(body?.question_numbers) ? body.question_numbers.map(Number) : null;
    const mode = String(body?.mode || 'exam').slice(0, 30);
    const durationSec = Math.max(0, Math.min(14400, Number(body?.duration_sec || 0)));
    const guestId = body?.guest_id ? String(body.guest_id).slice(0, 80) : null;

    if (!['thptqg', 'toeic'].includes(examType) || !examId || examId.includes('..') || /[\\/]/.test(examId)) {
      return new Response(JSON.stringify({ success: false, error: 'Tham số chấm bài không hợp lệ.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const authUser = await getAuthUserFromRequest(request);
    // Rate limit theo danh tính (user > guest_id > IP) thay vì chỉ IP,
    // để khó xoay vòng IP khi cố cào đáp án.
    const ip = getClientIp(request);
    const rateKey = authUser?.id ? `grade_u:${authUser.id}` : guestId ? `grade_g:${guestId}` : `grade:${ip}`;
    if (!checkRateLimit(rateKey, 20, 600_000)) {
      return new Response(JSON.stringify({ success: false, error: 'Quá nhiều yêu cầu chấm bài. Vui lòng thử lại sau.' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const subDir = examType === 'toeic' ? 'toeic_exams' : 'thptqg_exams';
    const fp = path.join(process.cwd(), 'src', 'data', subDir, `${examId}.json`);
    if (!fs.existsSync(fp)) {
      return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy đề thi gốc.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const exam = JSON.parse(fs.readFileSync(fp, 'utf8'));
    const allQs = Array.isArray(exam?.questions) ? exam.questions : [];
    const targetQs = questionNumbers?.length
      ? allQs.filter((q) => questionNumbers.includes(Number(q.questionNumber)))
      : allQs;

    const details = {};
    const compactAnswers = [];

    let summary = {};
    let partStats = {};
    let correctCount = 0;
    const totalCount = targetQs.length;

    if (examType === 'thptqg') {
      targetQs.forEach((q) => {
        const qn = Number(q.questionNumber);
        const sel = String(userAnswers[qn] ?? userAnswers[String(qn)] ?? '').toUpperCase();
        const ans = String(q.correctAnswer || q.answer || '').toUpperCase();
        const ok = Boolean(sel && sel === ans);
        if (ok) correctCount++;

        const pat = q.patternId || 'general';
        if (!partStats[pat]) partStats[pat] = { total: 0, correct: 0 };
        partStats[pat].total++;
        if (ok) partStats[pat].correct++;

        // Bảo mật: chỉ tiết lộ đáp án cho người dùng ĐÃ ĐĂNG NHẬP và câu ĐÃ trả lời.
        // Guest không nhận details (chặn cào đáp án bằng đáp án giả); chỉ nhận summary điểm số.
        if (sel && authUser) {
          details[qn] = {
            correctAnswer: ans,
            isCorrect: ok,
            explanation: q.explanation || '',
          };
        }
        compactAnswers.push({ q: qn, tag: pat, sel, ans, ok: ok ? 1 : 0 });
      });

      const pct = totalCount > 0 ? Number(((correctCount / totalCount) * 100).toFixed(2)) : 0;
      const score = totalCount > 0 ? Number(((correctCount / totalCount) * 10).toFixed(2)) : 0;

      summary = {
        examTitle: exam.title || examId,
        scoreTotal: score,
        scoreMax: 10,
        scoreLc: null,
        scoreRc: null,
        correctCount,
        totalQuestions: totalCount,
        accuracyPct: pct,
      };
    } else {
      for (let p = 1; p <= 7; p++) partStats[p] = { total: 0, correct: 0 };
      let lcCorrect = 0;
      let rcCorrect = 0;

      targetQs.forEach((q) => {
        const qn = Number(q.questionNumber);
        const p = Number(q.part || 5);
        const rawSel = userAnswers[qn] ?? userAnswers[String(qn)];
        const sel = typeof rawSel === 'object' ? String(rawSel?.chosen || '').toUpperCase() : String(rawSel || '').toUpperCase();
        const ans = String(q.correctAnswer || q.answer || '').toUpperCase();
        const ok = Boolean(sel && sel === ans);
        if (ok) {
          correctCount++;
          if (p <= 4) lcCorrect++;
          else rcCorrect++;
        }
        if (partStats[p]) {
          partStats[p].total++;
          if (ok) partStats[p].correct++;
        }

        // Bảo mật: chỉ tiết lộ đáp án/giải thích/transcript cho người dùng ĐÃ ĐĂNG NHẬP
        // và câu ĐÃ trả lời. Guest → details rỗng (detailsLocked), frontend mời đăng nhập.
        if (sel && authUser) {
          const ft = q.forensic_tags || null;
          details[qn] = {
            correctAnswer: ans,
            isCorrect: ok,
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
          };
        }
        compactAnswers.push({ q: qn, tag: `part${p}`, sel, ans, ok: ok ? 1 : 0 });
      });

      const lcTotal = partStats[1].total + partStats[2].total + partStats[3].total + partStats[4].total;
      const rcTotal = partStats[5].total + partStats[6].total + partStats[7].total;
      const lcScore = lcTotal > 0 ? scaleToeicScore(lcCorrect, lcTotal, 'lc') : 0;
      const rcScore = rcTotal > 0 ? scaleToeicScore(rcCorrect, rcTotal, 'rc') : 0;
      const totalScore = lcScore + rcScore;
      const pct = totalCount > 0 ? Number(((correctCount / totalCount) * 100).toFixed(2)) : 0;

      summary = {
        examTitle: exam?.meta?.exam_title || examId,
        scoreTotal: totalScore,
        scoreMax: 990,
        scoreLc: lcScore,
        scoreRc: rcScore,
        lcCorrect,
        lcTotal,
        rcCorrect,
        rcTotal,
        correctCount,
        totalQuestions: totalCount,
        accuracyPct: pct,
      };
    }

    let attemptId = null;
    if (supabaseAdmin && totalCount > 0) {
      try {
        const { data: ins } = await supabaseAdmin
          .from('exam_attempts')
          .insert({
            user_id: authUser?.id || null,
            guest_id: authUser ? null : guestId,
            user_email: authUser?.email || null,
            exam_type: examType,
            exam_id: examId,
            exam_title: summary.examTitle,
            mode,
            score_total: summary.scoreTotal,
            score_max: summary.scoreMax,
            score_lc: summary.scoreLc,
            score_rc: summary.scoreRc,
            correct_count: summary.correctCount,
            total_questions: summary.totalQuestions,
            accuracy_pct: summary.accuracyPct,
            duration_sec: durationSec,
            answers: compactAnswers,
            part_stats: partStats,
          })
          .select('id')
          .single();
        if (ins?.id) attemptId = ins.id;
      } catch (dbErr) {
        console.error('Supabase insert attempt failed:', dbErr.message);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        attemptId,
        summary,
        partStats,
        details,
        // Guest: khóa đáp án chi tiết → frontend hiển thị lời mời đăng nhập để mở khóa.
        detailsLocked: !authUser,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
