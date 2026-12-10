import { supabaseAdmin } from '../../lib/supabase-admin.js';
import { requireAdmin } from '../../lib/security.js';

export const prerender = false;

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

  const emailFilter = String(url.searchParams.get('email') || '').trim().toLowerCase();

  try {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) {
      return new Response(JSON.stringify({ success: false, error: error.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: profiles } = await supabaseAdmin.from('profiles').select('id, full_name, role, target_exam');
    const profMap = new Map((profiles || []).map((p) => [p.id, p]));

    let users = (data?.users || []).map((u) => {
      const p = profMap.get(u.id);
      const metaPlan = u.user_metadata?.plan;
      const effectiveRole =
        p?.role === 'admin' || metaPlan === 'admin'
          ? 'admin'
          : p?.role === 'pro' || metaPlan === 'pro'
            ? 'pro'
            : 'student';
      return {
        id: u.id,
        email: u.email,
        full_name: p?.full_name || u.user_metadata?.full_name || u.user_metadata?.fullname || '',
        role: effectiveRole,
        target_exam: p?.target_exam || u.user_metadata?.target_exam || 'TOEIC',
        confirmed: Boolean(u.email_confirmed_at),
        email_confirmed_at: u.email_confirmed_at || null,
        last_sign_in_at: u.last_sign_in_at || null,
        created_at: u.created_at,
      };
    });

    if (emailFilter) {
      users = users.filter((u) => (u.email || '').toLowerCase().includes(emailFilter));
    }

    return new Response(JSON.stringify({ success: true, users: users.slice(0, 50) }), {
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

export const POST = async ({ request }) => {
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

  try {
    const body = await request.json();
    const action = body?.action;
    const userId = String(body?.user_id || '').trim();
    if (!userId) {
      return new Response(JSON.stringify({ success: false, error: 'Thiếu user_id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'confirm_email') {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { email_confirm: true });
      if (error) {
        return new Response(JSON.stringify({ success: false, error: error.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true, message: 'Đã kích hoạt email cho tài khoản.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'set_password') {
      const newPassword = String(body?.password || '');
      if (newPassword.length < 6) {
        return new Response(JSON.stringify({ success: false, error: 'Mật khẩu mới phải từ 6 ký tự trở lên.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: newPassword });
      if (error) {
        return new Response(JSON.stringify({ success: false, error: error.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true, message: 'Đã đặt lại mật khẩu thành công.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'set_role') {
      const allowedRoles = ['student', 'pro', 'admin'];
      const role = allowedRoles.includes(body?.role) ? body.role : 'student';
      const { data: targetUser } = await supabaseAdmin.auth.admin.getUserById(userId);
      const prevMeta = targetUser?.user?.user_metadata || {};
      const { error: metaErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: { ...prevMeta, plan: role },
      });
      if (metaErr) {
        return new Response(JSON.stringify({ success: false, error: metaErr.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // Also sync public.profiles.role (ignore if DB check constraint only allows student/admin)
      await supabaseAdmin.from('profiles').update({ role }).eq('id', userId);
      return new Response(JSON.stringify({ success: true, message: `Đã cập nhật hạng tài khoản thành "${role.toUpperCase()}".` }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: false, error: 'Action không hợp lệ.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
