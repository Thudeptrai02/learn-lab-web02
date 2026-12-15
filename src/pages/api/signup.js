import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '../../lib/security.js';

// BƯỚC NGOẶT LÀ ĐÂY: Ép Astro biến file này thành API động thay vì web tĩnh
export const prerender = false; 

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const POST = async ({ request }) => {
  // Rate limit đăng ký theo IP — chống tạo tài khoản hàng loạt / spam.
  const ip = getClientIp(request);
  if (!checkRateLimit(`signup:${ip}`, 5, 600_000)) {
    return new Response(JSON.stringify({ error: 'Quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau ít phút.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  try {
    const data = await request.json();

    // Validate email + mật khẩu trước khi gọi Supabase.
    const email = String(data.email || '').trim().toLowerCase();
    const password = String(data.password || '');
    if (!EMAIL_RE.test(email)) {
      return new Response(JSON.stringify({ error: 'Email không hợp lệ.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (password.length < 8 || password.length > 72) {
      return new Response(JSON.stringify({ error: 'Mật khẩu cần từ 8 đến 72 ký tự.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Lấy URL và Chìa khóa Admin từ két sắt .env
    const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
    const supabaseAdminKey = import.meta.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseAdminKey) {
      throw new Error('Thiếu cấu hình SUPABASE_SERVICE_ROLE_KEY trên server.');
    }

    // Khởi tạo Supabase với quyền Admin
    const supabaseAdmin = createClient(supabaseUrl, supabaseAdminKey);

    // Dùng quyền Admin tạo tài khoản (Ép xác nhận luôn)
    const { data: newUser, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, 
      user_metadata: { 
        // Giới hạn độ dài từng trường metadata — chống lưu rác / abuse.
        full_name: String(data.fullname || '').slice(0, 120),
        job_title: String(data.jobTitle || '').slice(0, 120),
        career_goal: String(data.careerGoal || '').slice(0, 240),
        interests: String(data.interests || '').slice(0, 240)
      }
    });

    if (error) throw error;

    return new Response(JSON.stringify({ success: true }), { 
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Signup API error:', error.message);
    return new Response(JSON.stringify({ error: error.message }), { 
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};