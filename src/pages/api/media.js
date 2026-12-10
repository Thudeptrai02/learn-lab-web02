import {
  verifyExamApiGate,
  verifySignedToken,
  isAllowedMediaUrl,
  checkRateLimit,
  getClientIp,
} from '../../lib/security.js';

export const prerender = false;

export const GET = async ({ request, url }) => {
  const gate = verifyExamApiGate(request, { allowMedia: true });
  if (!gate.ok) {
    return new Response(gate.error, { status: gate.status });
  }

  const ip = getClientIp(request);
  if (!checkRateLimit(`media:${ip}`, 180, 600_000)) {
    return new Response('Quá nhiều yêu cầu tải tài nguyên. Vui lòng thử lại sau ít phút.', { status: 429 });
  }

  const tok = url.searchParams.get('t') || '';
  const payload = verifySignedToken(tok);
  if (!payload || payload.kind !== 'media' || !isAllowedMediaUrl(payload.u)) {
    return new Response('Liên kết tài nguyên không hợp lệ hoặc đã hết hạn.', { status: 403 });
  }

  try {
    const upstreamHeaders = {};
    const range = request.headers.get('range');
    if (range) upstreamHeaders['Range'] = range;

    const upstream = await fetch(payload.u, { headers: upstreamHeaders });
    if (!upstream.ok && upstream.status !== 206) {
      return new Response('Không tìm thấy tệp âm thanh hoặc hình ảnh.', { status: upstream.status });
    }

    const outHeaders = new Headers();
    const ct = upstream.headers.get('content-type') || 'application/octet-stream';
    outHeaders.set('Content-Type', ct);
    outHeaders.set('Content-Disposition', 'inline');
    outHeaders.set('Cache-Control', 'private, no-store, max-age=0');
    outHeaders.set('X-Content-Type-Options', 'nosniff');

    for (const h of ['content-length', 'content-range', 'accept-ranges']) {
      const val = upstream.headers.get(h);
      if (val) outHeaders.set(h, val);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (err) {
    return new Response('Lỗi kết nối kho tài nguyên: ' + err.message, { status: 502 });
  }
};
