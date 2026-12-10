import { supabaseAdmin } from '../../lib/supabase-admin.js';
import { getAuthUserFromRequest } from '../../lib/security.js';

export const prerender = false;

export const GET = async ({ request, url }) => {
  try {
    if (!supabaseAdmin) {
      return new Response(JSON.stringify({ success: false, error: 'Chưa cấu hình cơ sở dữ liệu.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const user = await getAuthUserFromRequest(request);
    if (!user) {
      return new Response(JSON.stringify({ success: false, error: 'Vui lòng đăng nhập để xem lịch sử làm bài.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const includeAnswers = url.searchParams.get('include_answers') === '1';
    const cols = includeAnswers
      ? 'id, exam_type, exam_id, exam_title, mode, score_total, score_max, score_lc, score_rc, correct_count, total_questions, accuracy_pct, duration_sec, part_stats, answers, submitted_at'
      : 'id, exam_type, exam_id, exam_title, mode, score_total, score_max, score_lc, score_rc, correct_count, total_questions, accuracy_pct, duration_sec, part_stats, submitted_at';

    const { data, error } = await supabaseAdmin
      .from('exam_attempts')
      .select(cols)
      .eq('user_id', user.id)
      .order('submitted_at', { ascending: false })
      .limit(100);

    if (error) {
      return new Response(JSON.stringify({ success: false, error: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, attempts: data || [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
