import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from '../../lib/supabase-admin.js';
import { requireAdmin } from '../../lib/security.js';

export const prerender = false;

const configPath = path.join(process.cwd(), 'src', 'data', 'site_config.json');

function readLocalConfig() {
  if (!fs.existsSync(configPath)) return null;
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

export const GET = async () => {
  try {
    let config = null;

    if (supabaseAdmin) {
      try {
        const { data } = await supabaseAdmin
          .from('site_settings')
          .select('value')
          .eq('key', 'site_config')
          .maybeSingle();
        if (data?.value && typeof data.value === 'object') {
          config = data.value;
        }
      } catch {
        // fallback to disk
      }
    }

    if (!config) {
      config = readLocalConfig();
    }

    if (!config) {
      return new Response(JSON.stringify({ success: false, error: 'Chưa có file cấu hình' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Bảo mật: không trả template chiến dịch email ra public (chỉ admin quản lý qua POST).
    if (config && typeof config === 'object' && 'emailCampaign' in config) {
      const { emailCampaign: _omitCampaign, ...publicConfig } = config;
      config = publicConfig;
    }

    return new Response(JSON.stringify({ success: true, config }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error.message }), {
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

  try {
    const body = await request.json();
    const nextConfig = body?.config;
    if (!nextConfig || typeof nextConfig !== 'object') {
      return new Response(JSON.stringify({ success: false, error: 'Dữ liệu cấu hình không hợp lệ' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (nextConfig.hero && typeof nextConfig.hero === 'object') {
      const h = nextConfig.hero;
      nextConfig.hero = {
        eyebrow: String(h.eyebrow ?? '').trim(),
        line1Prefix: String(h.line1Prefix ?? '').trim(),
        line1Rest: String(h.line1Rest ?? '').trim(),
        line2Highlight: String(h.line2Highlight ?? '').trim(),
        ctaText: String(h.ctaText ?? '').trim(),
        ctaHref: String(h.ctaHref || '/toeic').trim(),
        secondaryCtaText: String(h.secondaryCtaText ?? '').trim(),
        secondaryCtaHref: String(h.secondaryCtaHref || '/thptqg').trim(),
        subtitle: String(h.subtitle ?? '').trim(),
        highlights: Array.isArray(h.highlights)
          ? h.highlights.map((x) => String(x || '').trim()).filter(Boolean)
          : [],
        effect: ['kenburns', 'fade', 'slide'].includes(h.effect) ? h.effect : 'kenburns',
        slideIntervalMs: Math.min(20000, Math.max(1500, Number(h.slideIntervalMs || 5500))),
        enableGlow: h.enableGlow !== false,
        slides: Array.isArray(h.slides)
          ? h.slides
              .filter((s) => s && String(s.url || '').trim())
              .map((s) => ({
                url: String(s.url).trim(),
                position: String(s.position || '50% 20%').trim(),
              }))
          : [],
      };
    }

    nextConfig.showExamCards = Boolean(nextConfig.showExamCards);

    if (Array.isArray(nextConfig.customSections)) {
      nextConfig.customSections = nextConfig.customSections.map((sec, idx) => ({
        id: String(sec?.id || `sec_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, ''),
        badge: String(sec?.badge || '').trim(),
        title: String(sec?.title || '').trim(),
        subtitle: String(sec?.subtitle || '').trim(),
        ctaText: String(sec?.ctaText || '').trim(),
        ctaHref: String(sec?.ctaHref || '/toeic').trim(),
        style: ['light', 'mint', 'teal'].includes(sec?.style) ? sec.style : 'light',
        effect: ['fade-up', 'slide-left', 'zoom-in'].includes(sec?.effect) ? sec.effect : 'fade-up',
        visible: sec?.visible !== false,
      }));
    } else if (nextConfig.customSections !== undefined) {
      nextConfig.customSections = [];
    }

    if (Array.isArray(nextConfig.examCards)) {
      nextConfig.examCards = nextConfig.examCards.map((c, idx) => ({
        id: String(c?.id || `card_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, ''),
        code: String(c?.code || '').trim(),
        badge: String(c?.badge || '').trim(),
        title: String(c?.title || '').trim(),
        desc: String(c?.desc || '').trim(),
        href: String(c?.href || '#muc-tieu').trim(),
        status: ['live', 'coming_soon', 'hidden'].includes(c?.status) ? c.status : 'coming_soon',
        comingSoonMessage: String(c?.comingSoonMessage || '').trim(),
        theme: ['dark', 'mint', 'light'].includes(c?.theme) ? c.theme : 'light',
      }));
    }

    let savedRemote = false;
    if (supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('site_settings')
        .upsert({ key: 'site_config', value: nextConfig, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (!error) savedRemote = true;
    }

    let savedLocal = false;
    try {
      fs.writeFileSync(configPath, JSON.stringify(nextConfig, null, 2), 'utf8');
      savedLocal = true;
    } catch {
      // Read-only filesystem on Vercel serverless is expected
    }

    if (!savedRemote && !savedLocal) {
      return new Response(JSON.stringify({ success: false, error: 'Không thể lưu cấu hình vào hệ thống.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, config: nextConfig, savedRemote, savedLocal }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
