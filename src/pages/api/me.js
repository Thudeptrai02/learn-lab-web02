import { supabaseAdmin } from '../../lib/supabase-admin.js';

export const prerender = false;

export const GET = async ({ request }) => {
  if (!supabaseAdmin) {
    return new Response(JSON.stringify({ success: false, error: 'Chưa kết nối Supabase Admin.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return new Response(JSON.stringify({ success: false, error: 'Thiếu token đăng nhập.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ success: false, error: 'Phiên đăng nhập không hợp lệ.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const user = userData.user;
    const { data: prof } = await supabaseAdmin
      .from('profiles')
      .select('role, full_name, target_exam')
      .eq('id', user.id)
      .maybeSingle();

    const metaPlan = user.user_metadata?.plan;
    const profRole = prof?.role;
    let effectiveRole = 'student';
    if (profRole === 'admin' || metaPlan === 'admin') effectiveRole = 'admin';
    else if (profRole === 'pro' || metaPlan === 'pro') effectiveRole = 'pro';

    return new Response(
      JSON.stringify({
        success: true,
        role: effectiveRole,
        full_name: prof?.full_name || user.user_metadata?.full_name || user.user_metadata?.fullname || '',
        target_exam: prof?.target_exam || user.user_metadata?.target_exam || 'TOEIC',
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
