import fs from 'fs';
import path from 'path';

export const prerender = false;

const configPath = path.join(process.cwd(), 'src', 'data', 'site_config.json');

export const GET = async () => {
  try {
    if (!fs.existsSync(configPath)) {
      return new Response(JSON.stringify({ success: false, error: 'Chưa có file cấu hình' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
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
  try {
    const body = await request.json();
    const nextConfig = body?.config;
    if (!nextConfig || typeof nextConfig !== 'object') {
      return new Response(JSON.stringify({ success: false, error: 'Dữ liệu cấu hình không hợp lệ' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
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
        theme: ['dark', 'mint', 'yellow'].includes(c?.theme) ? c.theme : 'mint',
      }));
    }

    fs.writeFileSync(configPath, JSON.stringify(nextConfig, null, 2), 'utf8');
    return new Response(JSON.stringify({ success: true, config: nextConfig }), {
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
