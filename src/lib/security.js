import crypto from 'crypto';
import { supabaseAdmin } from './supabase-admin.js';

export const GATE_COOKIE = 'll_gate';
const ALLOWED_R2_PREFIX = 'https://pub-57bc69610624430e8c25a24e2893098e.r2.dev/';

function getSecret() {
  const secret =
    import.meta.env?.APP_SIGNING_SECRET ??
    process.env?.APP_SIGNING_SECRET ??
    import.meta.env?.SUPABASE_SERVICE_ROLE_KEY ??
    process.env?.SUPABASE_SERVICE_ROLE_KEY ??
    '';
  // Fail-closed: trên production bắt buộc có secret thật, không cho dùng giá trị hardcode
  // (nếu thiếu, mọi chữ ký/verify sẽ throw hoặc trả null thay vì âm thầm insecure).
  if (!secret) {
    if (import.meta.env?.PROD) {
      throw new Error('SIGNING_SECRET_MISSING: cấu hình APP_SIGNING_SECRET hoặc SUPABASE_SERVICE_ROLE_KEY trên production.');
    }
    return 'learnlab-local-fallback-secret-2026';
  }
  return secret;
}

// Chuẩn hoá kiểm tra mã định danh (exam id, topic, ...) chống path traversal.
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
export function isSafeId(id) {
  return typeof id === 'string' && SAFE_ID_RE.test(id);
}

// Loại bỏ URL tài nguyên thô (R2) và metadata hỗ trợ enumerate khỏi danh mục đề
// trước khi nhúng vào HTML hoặc trả về public. Chỉ giữ lại metadata hiển thị.
const CATALOG_MEDIA_FIELDS = [
  'listening_full_audio',
  'direction_audios',
  'r2_prefix',
  'file_prefix',
  'listening_timeline',
];
export function stripCatalogMedia(entries) {
  if (!Array.isArray(entries)) return entries;
  return entries.map((e) => {
    if (!e || typeof e !== 'object') return e;
    const clean = { ...e };
    for (const f of CATALOG_MEDIA_FIELDS) delete clean[f];
    return clean;
  });
}

export function getClientIp(request) {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'local';
}

export function isLocalRequest(request) {
  try {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

function hmacSign(dataB64) {
  return crypto.createHmac('sha256', getSecret()).update(dataB64).digest('base64url');
}

export function signPayload(payload, ttlSeconds = 1200) {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const dataB64 = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = hmacSign(dataB64);
  return `${dataB64}.${sig}`;
}

export function verifySignedToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [dataB64, sig] = parts;
  try {
    // hmacSign có thể throw khi thiếu secret trên production → fail-closed (return null).
    const expected = hmacSign(dataB64);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createGateCookieValue() {
  return signPayload({ kind: 'll_gate' }, 7200);
}

function parseCookies(request) {
  const raw = request.headers.get('cookie') || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

export function hasValidGateCookie(request) {
  const cookies = parseCookies(request);
  const tok = cookies[GATE_COOKIE];
  const decoded = verifySignedToken(tok);
  return Boolean(decoded && decoded.kind === 'll_gate');
}

export function verifyExamApiGate(request, { allowMedia = false } = {}) {
  if (!hasValidGateCookie(request)) {
    return { ok: false, status: 403, error: 'Phiên truy cập không hợp lệ hoặc đã hết hạn.' };
  }
  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) {
    return { ok: false, status: 403, error: 'Yêu cầu ngoài tên miền bị từ chối.' };
  }
  if (!allowMedia) {
    const hdr = request.headers.get('x-ll-client');
    if (hdr !== '1') {
      return { ok: false, status: 403, error: 'Thiếu chữ ký phiên làm bài.' };
    }
  }
  return { ok: true };
}

// Sliding window in-memory rate limiter
const rateBuckets = new Map();
export function checkRateLimit(bucketKey, maxRequests = 40, windowMs = 600_000) {
  const now = Date.now();
  let arr = rateBuckets.get(bucketKey);
  if (!arr) {
    arr = [];
    rateBuckets.set(bucketKey, arr);
  }
  const cutoff = now - windowMs;
  while (arr.length && arr[0] < cutoff) arr.shift();
  if (arr.length >= maxRequests) {
    return false;
  }
  arr.push(now);
  if (rateBuckets.size > 5000) {
    const firstKey = rateBuckets.keys().next().value;
    if (firstKey) rateBuckets.delete(firstKey);
  }
  return true;
}

export async function getAuthUserFromRequest(request) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ') || !supabaseAdmin) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function requireAdmin(request) {
  // Local dev convenience only on non-production localhost
  if (!import.meta.env.PROD && isLocalRequest(request)) {
    return { ok: true, mode: 'local' };
  }

  const exportSecret =
    import.meta.env?.ADMIN_EXPORT_KEY ?? process.env?.ADMIN_EXPORT_KEY ?? '';
  const hdrSecret = request.headers.get('x-admin-key') || '';
  if (exportSecret && hdrSecret && hdrSecret === exportSecret) {
    return { ok: true, mode: 'key' };
  }

  const user = await getAuthUserFromRequest(request);
  if (!user || !supabaseAdmin) {
    return { ok: false, status: 401, error: 'Yêu cầu đăng nhập tài khoản quản trị.' };
  }

  const { data: prof } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (prof?.role !== 'admin') {
    return { ok: false, status: 403, error: 'Tài khoản của bạn không có quyền quản trị.' };
  }

  return { ok: true, user, mode: 'jwt' };
}

export async function requireProOrAdmin(request) {
  const user = await getAuthUserFromRequest(request);
  if (!user || !supabaseAdmin) {
    return {
      ok: false,
      status: 401,
      error: 'Vui lòng đăng nhập tài khoản Pro để sử dụng tính năng Chấm điểm AI.',
    };
  }

  const { data: prof } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const metaPlan = user.user_metadata?.plan;
  let role = 'student';
  if (prof?.role === 'admin' || metaPlan === 'admin') role = 'admin';
  else if (prof?.role === 'pro' || metaPlan === 'pro') role = 'pro';

  if (role !== 'pro' && role !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Tính năng Chấm điểm AI chỉ dành cho tài khoản Pro. Liên hệ Zalo 0965 124 913 để nâng cấp.',
    };
  }

  return { ok: true, user, role };
}

export function isAllowedMediaUrl(url) {
  return typeof url === 'string' && url.startsWith(ALLOWED_R2_PREFIX);
}

export function signMediaUrl(url, ttlSeconds = 1800) {
  if (!url || typeof url !== 'string') return url;
  if (!isAllowedMediaUrl(url)) return url;
  const tok = signPayload({ kind: 'media', u: url }, ttlSeconds);
  return `/api/media?t=${encodeURIComponent(tok)}`;
}

function rewriteValue(val) {
  if (typeof val === 'string') {
    if (isAllowedMediaUrl(val)) return signMediaUrl(val);
    if (val.includes(ALLOWED_R2_PREFIX)) {
      return val.replace(/https:\/\/pub-57bc69610624430e8c25a24e2893098e\.r2\.dev\/[^\s"'<>]+/g, (m) =>
        signMediaUrl(m)
      );
    }
    return val;
  }
  if (Array.isArray(val)) return val.map(rewriteValue);
  if (val && typeof val === 'object') {
    for (const k of Object.keys(val)) {
      val[k] = rewriteValue(val[k]);
    }
    return val;
  }
  return val;
}

export function rewriteExamMediaUrls(exam) {
  if (!exam || typeof exam !== 'object') return exam;
  return rewriteValue(exam);
}

export function stripToeicSecrets(exam) {
  if (!exam || typeof exam !== 'object') return exam;
  const clone = JSON.parse(JSON.stringify(exam));
  if (Array.isArray(clone.questions)) {
    clone.questions = clone.questions.map((q) => {
      const clean = { ...q };
      delete clean.correctAnswer;
      delete clean.answer;
      delete clean.explanation;
      delete clean.explanationHtml;
      delete clean.full_transcript;
      delete clean.transcript;
      delete clean.transcript_vi;
      delete clean.dialogue;
      delete clean.talkText;
      delete clean.translation;
      delete clean.speed_hack_3s;
      delete clean.distractor_breakdown;
      delete clean.free_tier;
      delete clean.premium_tier;
      if (clean.forensic_tags && typeof clean.forensic_tags === 'object') {
        const ft = { ...clean.forensic_tags };
        delete ft.short_explanation;
        delete ft.speed_hack_3s;
        delete ft.distractor_breakdown;
        clean.forensic_tags = ft;
      }
      return clean;
    });
  }
  return clone;
}

export function stripThptqgSecrets(exam) {
  if (!exam || typeof exam !== 'object') return exam;
  const clone = JSON.parse(JSON.stringify(exam));
  if (Array.isArray(clone.questions)) {
    clone.questions = clone.questions.map((q) => {
      const clean = { ...q };
      delete clean.correctAnswer;
      delete clean.answer;
      delete clean.explanation;
      return clean;
    });
  }
  return clone;
}
