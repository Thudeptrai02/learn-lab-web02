import { defineMiddleware } from 'astro:middleware';
import { GATE_COOKIE, createGateCookieValue, hasValidGateCookie } from './lib/security.js';

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url } = context;
  const pathname = url.pathname || '/';

  const response = await next();
  const headers = response.headers;

  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');

  if (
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
        const secureFlag = import.meta.env.PROD ? '; Secure' : '';
        headers.append(
          'Set-Cookie',
          `${GATE_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200${secureFlag}`
        );
      } catch (err) {
        // Fail-closed: nếu thiếu secret trên production, không cấp cookie (API có gate sẽ từ chối)
        // thay vì làm sập toàn bộ trang HTML.
        console.error('Gate cookie issuance skipped:', err.message);
      }
    }
  }

  return response;
});
