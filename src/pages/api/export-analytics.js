import { supabaseAdmin } from '../../lib/supabase-admin.js';
import { requireAdmin } from '../../lib/security.js';

export const prerender = false;

function csvEsc(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export const GET = async ({ request, url }) => {
  const adminCheck = await requireAdmin(request);
  if (!adminCheck.ok) {
    return new Response(JSON.stringify({ success: false, error: adminCheck.error }), {
      status: adminCheck.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!supabaseAdmin) {
    return new Response(JSON.stringify({ success: false, error: 'Chưa kết nối Supabase Admin.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const format = (url.searchParams.get('format') || 'json').toLowerCase();
  const type = (url.searchParams.get('type') || 'attempts').toLowerCase();

  try {
    const { data, error } = await supabaseAdmin
      .from('exam_attempts')
      .select('id, user_id, guest_id, user_email, exam_type, exam_id, exam_title, mode, score_total, score_max, score_lc, score_rc, correct_count, total_questions, accuracy_pct, duration_sec, part_stats, answers, submitted_at')
      .order('submitted_at', { ascending: false })
      .limit(5000);

    if (error) {
      return new Response(JSON.stringify({ success: false, error: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rows = data || [];

    if (format === 'csv') {
      if (type === 'questions') {
        const header = ['attempt_id', 'submitted_at', 'user_id', 'user_email', 'guest_id', 'exam_type', 'exam_id', 'mode', 'question_number', 'tag', 'selected', 'correct_answer', 'is_correct'];
        const lines = [header.join(',')];
        for (const r of rows) {
          const ansList = Array.isArray(r.answers) ? r.answers : [];
          for (const a of ansList) {
            lines.push(
              [
                r.id,
                r.submitted_at,
                r.user_id || '',
                r.user_email || '',
                r.guest_id || '',
                r.exam_type,
                r.exam_id,
                r.mode,
                a.q,
                a.tag || '',
                a.sel || '',
                a.ans || '',
                a.ok ? 1 : 0,
              ]
                .map(csvEsc)
                .join(',')
            );
          }
        }
        return new Response('\uFEFF' + lines.join('\r\n'), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="learnlab_questions.csv"',
            'Cache-Control': 'no-store',
          },
        });
      }

      const header = ['attempt_id', 'submitted_at', 'user_id', 'user_email', 'guest_id', 'exam_type', 'exam_id', 'exam_title', 'mode', 'score_total', 'score_max', 'score_lc', 'score_rc', 'correct_count', 'total_questions', 'accuracy_pct', 'duration_sec'];
      const lines = [header.join(',')];
      for (const r of rows) {
        lines.push(
          [
            r.id,
            r.submitted_at,
            r.user_id || '',
            r.user_email || '',
            r.guest_id || '',
            r.exam_type,
            r.exam_id,
            r.exam_title || '',
            r.mode,
            r.score_total,
            r.score_max,
            r.score_lc ?? '',
            r.score_rc ?? '',
            r.correct_count,
            r.total_questions,
            r.accuracy_pct,
            r.duration_sec,
          ]
            .map(csvEsc)
            .join(',')
        );
      }
      return new Response('\uFEFF' + lines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="learnlab_attempts.csv"',
          'Cache-Control': 'no-store',
        },
      });
    }

    return new Response(JSON.stringify({ success: true, total: rows.length, attempts: rows }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': 'attachment; filename="learnlab_analytics.json"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
