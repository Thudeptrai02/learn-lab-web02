import crypto from 'crypto';
import { defineMiddleware } from 'astro:middleware';
import { GATE_COOKIE, createGateCookieValue, hasValidGateCookie } from './lib/security.js';

// ==================== PRIVATE SITE LOCK (INTERNAL MODE) ====================
// Set SITE_LOCK_ENABLED = false (or env SITE_LOCK=0) when ready to go public.
const SITE_LOCK_ENABLED = (process.env.SITE_LOCK ?? import.meta.env.SITE_LOCK ?? '1') !== '0';
const OWNER_COOKIE = 'll_owner_access';
const ACCESS_PASSWORD = (
  process.env.SITE_ACCESS_PASSWORD ||
  import.meta.env.SITE_ACCESS_PASSWORD ||
  'LearnLab@2026'
).trim();

function getOwnerToken() {
  return crypto
    .createHmac('sha256', `learnlab-private-lock:${ACCESS_PASSWORD}`)
    .update('owner-granted-v1')
    .digest('hex');
}

function hasValidOwnerCookie(request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${OWNER_COOKIE}=([^;]+)`));
  if (!match) return false;
  const provided = decodeURIComponent(match[1]);
  const expected = getOwnerToken();
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function renderClosedPage() {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>LearnLab — Đang bảo trì hệ thống</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0F172A;
      color: #F8FAFC;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #1E293B;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 36px 28px;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 6px;
      background: rgba(13, 148, 136, 0.16);
      border: 1px solid rgba(20, 184, 166, 0.35);
      color: #5EEAD4;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      margin-bottom: 16px;
    }
    h1 {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin-bottom: 10px;
      color: #FFFFFF;
    }
    p {
      font-size: 14px;
      line-height: 1.65;
      color: #94A3B8;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">LearnLab</div>
    <h1>Website đang tạm đóng</h1>
    <p>Hệ thống đang trong giai đoạn hoàn thiện và nâng cấp nội dung. Vui lòng quay lại sau.</p>
  </div>
</body>
</html>`;
}

function renderUnlockPage(errorMsg = '') {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>LearnLab — Đang hoàn thiện nội bộ</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0F172A;
      color: #F8FAFC;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #1E293B;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 32px 28px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 6px;
      background: rgba(13, 148, 136, 0.16);
      border: 1px solid rgba(20, 184, 166, 0.35);
      color: #5EEAD4;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      margin-bottom: 16px;
    }
    h1 {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin-bottom: 8px;
      color: #FFFFFF;
    }
    p {
      font-size: 14px;
      line-height: 1.6;
      color: #94A3B8;
      margin-bottom: 22px;
    }
    form { display: flex; flex-direction: column; gap: 10px; }
    input {
      width: 100%;
      padding: 11px 14px;
      border-radius: 8px;
      border: 1px solid #475569;
      background: #0F172A;
      color: #F8FAFC;
      font-size: 14px;
      outline: none;
    }
    input:focus { border-color: #14B8A6; }
    button {
      width: 100%;
      padding: 11px 16px;
      border-radius: 8px;
      border: none;
      background: #0F766E;
      color: #FFFFFF;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    button:hover { background: #0D9488; }
    .err {
      margin-bottom: 14px;
      padding: 9px 12px;
      border-radius: 8px;
      background: rgba(225, 29, 72, 0.15);
      border: 1px solid rgba(244, 63, 94, 0.4);
      color: #FDA4AF;
      font-size: 13px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Private · Nội bộ</div>
    <h1>LearnLab đang tạm đóng</h1>
    <p>Hệ thống đang trong giai đoạn hoàn thiện nội bộ và bảo vệ kho đề thi. Vui lòng nhập mật khẩu quản trị để truy cập.</p>
    ${errorMsg ? `<div class="err">${errorMsg}</div>` : ''}
    <form method="POST" action="/__unlock">
      <input type="password" name="password" placeholder="Nhập mật khẩu truy cập..." required autofocus />
      <button type="submit">Mở khóa truy cập</button>
    </form>
  </div>
</body>
</html>`;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context;
  const pathname = url.pathname || '/';
  const secureFlag = import.meta.env.PROD ? '; Secure' : '';

  if (SITE_LOCK_ENABLED) {
    // Dedicated hidden unlock page: GET /__unlock
    if (pathname === '/__unlock' && request.method === 'GET') {
      if (hasValidOwnerCookie(request)) {
        return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
      }
      return new Response(renderUnlockPage(), {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        },
      });
    }

    // Handle unlock submission: POST /__unlock
    if (pathname === '/__unlock' && request.method === 'POST') {
      let submitted = '';
      try {
        const fd = await request.formData();
        submitted = String(fd.get('password') || '').trim();
      } catch {
        submitted = '';
      }
      if (submitted && submitted === ACCESS_PASSWORD) {
        const token = getOwnerToken();
        return new Response(null, {
          status: 302,
          headers: {
            Location: '/',
            'Set-Cookie': `${OWNER_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secureFlag}`,
            'Cache-Control': 'no-store',
          },
        });
      }
      return new Response(renderUnlockPage('Mật khẩu không đúng. Vui lòng thử lại.'), {
        status: 401,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        },
      });
    }

    // Handle manual re-lock
    if (pathname === '/__lock') {
      return new Response(null, {
        status: 302,
        headers: {
          Location: '/',
          'Set-Cookie': `${OWNER_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // Block unauthenticated access to everything (HTML, exams, APIs, crawlers)
    if (!hasValidOwnerCookie(request)) {
      if (pathname === '/robots.txt') {
        return new Response('User-agent: *\nDisallow: /\n', {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
      if (pathname.startsWith('/api/')) {
        return new Response(JSON.stringify({ error: 'Site is currently private (internal mode).' }), {
          status: 403,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Robots-Tag': 'noindex, nofollow',
            'Cache-Control': 'no-store',
          },
        });
      }
      return new Response(renderClosedPage(), {
        status: 503,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        },
      });
    }
  }

  const response = await next();
  const headers = response.headers;

  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');

  if (
    SITE_LOCK_ENABLED ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/toeic-admin') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/register')
  ) {
    headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  // Issue short-lived signed HttpOnly gate cookie on HTML page loads
  const contentType = headers.get('content-type') || '';
  if (request.method === 'GET' && !pathname.startsWith('/api/') && contentType.includes('text/html')) {
    if (!hasValidGateCookie(request)) {
      try {
        const token = createGateCookieValue();
        headers.append(
          'Set-Cookie',
          `${GATE_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200${secureFlag}`
        );
      } catch (err) {
        console.error('Gate cookie issuance skipped:', err.message);
      }
    }
  }

  return response;
});
