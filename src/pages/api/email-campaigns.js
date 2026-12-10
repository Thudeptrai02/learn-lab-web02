import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { supabaseAdmin } from '../../lib/supabase-admin.js';
import { requireAdmin } from '../../lib/security.js';

export const prerender = false;

const SITE_CFG_PATH = path.resolve(process.cwd(), 'src/data/site_config.json');

function getGmailConfig() {
  const user = (process.env.GMAIL_USER || import.meta.env.GMAIL_USER || 'lxthu02@gmail.com').trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || import.meta.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  return { user, pass };
}

async function listConfirmedRecipients(segment = 'all') {
  if (!supabaseAdmin) return [];
  const allUsers = [];
  let page = 1;
  while (page <= 10) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    allUsers.push(...data.users);
    if (data.users.length < 200) break;
    page += 1;
  }

  const { data: profiles } = await supabaseAdmin.from('profiles').select('id, full_name, target_exam, role');
  const profMap = new Map((profiles || []).map((p) => [p.id, p]));

  const confirmed = allUsers
    .filter((u) => Boolean(u.email_confirmed_at) && Boolean(u.email))
    .map((u) => {
      const p = profMap.get(u.id);
      return {
        email: u.email.trim().toLowerCase(),
        full_name: p?.full_name || u.user_metadata?.full_name || u.user_metadata?.fullname || 'Bạn',
        target_exam: p?.target_exam || u.user_metadata?.target_exam || 'TOEIC',
        role: p?.role || 'student',
        confirmed_at: u.email_confirmed_at,
      };
    });

  if (!segment || segment === 'all') return confirmed;
  return confirmed.filter((r) => String(r.target_exam || '').toLowerCase() === segment.toLowerCase());
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildCampaignHtml({ fullName, subject, body, ctaLabel, ctaUrl }) {
  const safeBody = escapeHtml(body).replace(/\n/g, '<br/>');
  const safeSubject = escapeHtml(subject);
  const safeName = escapeHtml(fullName || 'bạn');
  const safeCtaLabel = escapeHtml(ctaLabel || 'Vào luyện đề ngay');
  const safeCtaUrl = escapeHtml(ctaUrl || 'https://learn-lab-web.vercel.app');

  return `
<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:#F8FAFC;font-family:'Segoe UI',Arial,sans-serif;color:#0F172A;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#0F766E;padding:20px 24px;color:#FFFFFF;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">Learn Lab.</div>
              <div style="font-size:12px;opacity:0.9;margin-top:4px;">${safeSubject}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;font-size:14px;line-height:1.65;color:#334155;">
              <p style="margin:0 0 12px 0;">Chào <strong>${safeName}</strong>,</p>
              <div style="margin:0 0 20px 0;">${safeBody}</div>
              ${ctaUrl ? `<div style="margin:24px 0 8px 0;"><a href="${safeCtaUrl}" style="display:inline-block;background:#0D9488;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:11px 22px;border-radius:8px;">${safeCtaLabel} →</a></div>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
              Email được gửi từ hệ thống Learn Lab (lxthu02@gmail.com) tới học viên đã đăng ký tài khoản.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

async function readSiteConfig() {
  try {
    const raw = await fs.readFile(SITE_CFG_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export const GET = async ({ request, url }) => {
  const adminCheck = await requireAdmin(request);
  if (!adminCheck.ok) {
    return new Response(JSON.stringify({ success: false, error: adminCheck.error }), {
      status: adminCheck.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const recipients = await listConfirmedRecipients('all');
    const format = url.searchParams.get('format');

    if (format === 'csv') {
      const lines = ['email,full_name,target_exam,role,confirmed_at'];
      for (const r of recipients) {
        const row = [r.email, r.full_name, r.target_exam, r.role, r.confirmed_at]
          .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
          .join(',');
        lines.push(row);
      }
      return new Response('\uFEFF' + lines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="learnlab_subscribers.csv"',
          'Cache-Control': 'no-store',
        },
      });
    }

    const segments = { TOEIC: 0, IELTS: 0, THPTQG: 0, Cambridge: 0, VSTEP: 0 };
    for (const r of recipients) {
      if (Object.prototype.hasOwnProperty.call(segments, r.target_exam)) {
        segments[r.target_exam] += 1;
      }
    }

    const cfg = await readSiteConfig();
    return new Response(
      JSON.stringify({
        success: true,
        totalConfirmed: recipients.length,
        segments,
        savedTemplate: cfg.emailCampaign || null,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
    );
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

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ success: false, error: 'Dữ liệu JSON không hợp lệ.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { action, segment = 'all', frequency = 'manual', testEmail, subject, body: content, ctaLabel, ctaUrl } = body || {};

  if (action === 'save_template') {
    try {
      const cfg = await readSiteConfig();
      cfg.emailCampaign = {
        segment,
        frequency,
        subject: String(subject || ''),
        body: String(content || ''),
        ctaLabel: String(ctaLabel || ''),
        ctaUrl: String(ctaUrl || ''),
        updatedAt: new Date().toISOString(),
      };
      await fs.writeFile(SITE_CFG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
      return new Response(JSON.stringify({ success: true, message: 'Đã lưu mẫu email & lịch chiến dịch ✓' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: 'Không lưu được site_config.json: ' + err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  if (!subject || !content) {
    return new Response(JSON.stringify({ success: false, error: 'Vui lòng nhập đầy đủ tiêu đề và nội dung email.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { user, pass } = getGmailConfig();
  if (!pass) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Thiếu biến môi trường GMAIL_APP_PASSWORD trên server (.env hoặc Vercel).',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });

  if (action === 'send_test') {
    const target = String(testEmail || user).trim();
    try {
      await transporter.sendMail({
        from: `Learn Lab <${user}>`,
        to: target,
        subject: `[Thử nghiệm] ${subject}`,
        html: buildCampaignHtml({ fullName: 'Admin Learn Lab', subject, body: content, ctaLabel, ctaUrl }),
      });
      return new Response(JSON.stringify({ success: true, message: `Đã gửi email thử tới ${target} ✓` }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: 'Lỗi gửi Gmail SMTP: ' + err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  if (action === 'send_bulk') {
    const recipients = await listConfirmedRecipients(segment);
    if (!recipients.length) {
      return new Response(JSON.stringify({ success: false, error: 'Không có học viên đã xác nhận nào trong nhóm này.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Cap single run at 450 to stay safely within Gmail's 500/day limit
    const batch = recipients.slice(0, 450);
    let sentCount = 0;
    let failedCount = 0;

    for (const r of batch) {
      try {
        await transporter.sendMail({
          from: `Learn Lab <${user}>`,
          to: r.email,
          subject,
          html: buildCampaignHtml({ fullName: r.full_name, subject, body: content, ctaLabel, ctaUrl }),
        });
        sentCount += 1;
      } catch {
        failedCount += 1;
      }
      await new Promise((res) => setTimeout(res, 120));
    }

    return new Response(
      JSON.stringify({
        success: true,
        sentCount,
        failedCount,
        message: `Đã gửi thành công ${sentCount}/${batch.length} email${failedCount ? ` (lỗi ${failedCount})` : ''} ✓`,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return new Response(JSON.stringify({ success: false, error: 'Hành động không hợp lệ.' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
};
