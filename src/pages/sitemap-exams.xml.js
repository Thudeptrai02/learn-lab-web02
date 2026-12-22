import fs from 'fs';
import path from 'path';
import { SEO_ARTICLES } from '../data/seo_articles.js';

export const prerender = false;

const SITE = 'https://www.learnlab.vn';

function xmlEsc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET = async () => {
  const urls = [
    { loc: `${SITE}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${SITE}/toeic`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${SITE}/thptqg`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${SITE}/cambridge-a2`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${SITE}/blog`, priority: '0.85', changefreq: 'weekly' },
  ];

  for (const art of SEO_ARTICLES) {
    urls.push({
      loc: `${SITE}/blog/${encodeURIComponent(art.slug)}`,
      priority: '0.8',
      changefreq: 'monthly',
    });
  }

  try {
    const thptCatalogPath = path.join(process.cwd(), 'src', 'data', 'thptqg_exams', 'catalog.json');
    if (fs.existsSync(thptCatalogPath)) {
      const list = JSON.parse(fs.readFileSync(thptCatalogPath, 'utf8'));
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item?.id && item.published !== false) {
            urls.push({
              loc: `${SITE}/thptqg/${encodeURIComponent(item.id)}`,
              priority: '0.85',
              changefreq: 'monthly',
            });
          }
        }
      }
    }
  } catch {
    // ignore catalog read error
  }

  try {
    const toeicCatalogPath = path.join(process.cwd(), 'src', 'data', 'toeic_exams', 'catalog.json');
    if (fs.existsSync(toeicCatalogPath)) {
      const list = JSON.parse(fs.readFileSync(toeicCatalogPath, 'utf8'));
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item?.exam_id) {
            urls.push({
              loc: `${SITE}/toeic/${encodeURIComponent(item.exam_id)}`,
              priority: '0.85',
              changefreq: 'monthly',
            });
          }
        }
      }
    }
  } catch {
    // ignore catalog read error
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${xmlEsc(u.loc)}</loc>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
    },
  });
};
