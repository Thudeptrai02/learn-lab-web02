import fs from 'fs';
import path from 'path';
import {
  verifyExamApiGate,
  checkRateLimit,
  getClientIp,
  requireAdmin,
  stripThptqgSecrets,
} from '../../lib/security.js';

export const prerender = false;

const getDirs = () => {
  const dir = path.join(process.cwd(), 'src', 'data', 'thptqg_exams');
  const trashDir = path.join(dir, '.trash');
  return {
    dir,
    trashDir,
    catalogPath: path.join(dir, 'catalog.json'),
    matrixPath: path.join(dir, 'patterns_matrix.json'),
    trashCatalogPath: path.join(trashDir, 'trash_catalog.json'),
  };
};

const readJsonSafe = (fp, fallback) => {
  if (!fs.existsSync(fp)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch {
    return fallback;
  }
};

export const GET = async ({ request, url }) => {
  try {
    const { dir, catalogPath, matrixPath, trashCatalogPath } = getDirs();
    const examId = url.searchParams.get('id');
    const year = url.searchParams.get('year');
    const isAdmin = url.searchParams.get('admin') === '1';

    if (isAdmin) {
      const adminCheck = await requireAdmin(request);
      if (!adminCheck.ok) {
        return new Response(JSON.stringify({ success: false, error: adminCheck.error }), {
          status: adminCheck.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const targetId = examId || (year && /^\d{4}$/.test(year) ? `thptqg_${year}` : null);
    if (targetId) {
      const gate = verifyExamApiGate(request);
      if (!gate.ok) {
        return new Response(JSON.stringify({ success: false, error: gate.error }), {
          status: gate.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const ip = getClientIp(request);
      if (!checkRateLimit(`thpt_get:${ip}`, 35, 600_000)) {
        return new Response(JSON.stringify({ success: false, error: 'Quá nhiều yêu cầu tải đề. Vui lòng thử lại sau.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(targetId)) {
        return new Response(JSON.stringify({ success: false, error: 'Mã đề không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const fp = path.join(dir, `${targetId}.json`);
      if (!fs.existsSync(fp)) {
        return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy đề thi này' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const rawExam = JSON.parse(fs.readFileSync(fp, 'utf8'));
      const exam = stripThptqgSecrets(rawExam);
      return new Response(JSON.stringify({ success: true, exam }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, max-age=0',
        },
      });
    }

    const fullCatalog = readJsonSafe(catalogPath, []);
    const catalog = isAdmin ? fullCatalog : fullCatalog.filter((e) => e.published !== false);
    const patterns = readJsonSafe(matrixPath, []);
    const trash = isAdmin ? readJsonSafe(trashCatalogPath, []) : [];

    const categories = [
      { id: 'official', label: 'Đề chính thức BGD&ĐT' },
      { id: 'mock', label: 'Đề khảo sát & Minh họa' },
    ];

    return new Response(JSON.stringify({ success: true, categories, catalog, patterns, trash }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': isAdmin ? 'no-store' : 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600',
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
    const { dir, trashDir, catalogPath, trashCatalogPath } = getDirs();
    fs.mkdirSync(dir, { recursive: true });
    const body = await request.json();
    const action = body?.action;
    let catalog = readJsonSafe(catalogPath, []);

    if (action === 'update_catalog' && Array.isArray(body?.items)) {
      const byId = new Map(catalog.map((e) => [e.id, e]));
      const next = [];
      for (const item of body.items) {
        const id = String(item?.id || '').trim();
        if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) continue;
        const base = byId.get(id) || { id };
        const cat = item?.category === 'mock' ? 'mock' : 'official';
        const merged = {
          ...base,
          id,
          year: Number(item?.year ?? base.year ?? 2025),
          title: String(item?.title ?? base.title ?? id).trim(),
          examCode: String(item?.examCode ?? base.examCode ?? '401').trim(),
          durationMinutes: Number(item?.durationMinutes ?? base.durationMinutes ?? 50),
          category: cat,
          categoryLabel: cat === 'mock' ? 'Đề khảo sát & Minh họa' : 'Đề chính thức BGD&ĐT',
          published: item?.published !== false,
        };
        next.push(merged);

        const fp = path.join(dir, `${id}.json`);
        if (fs.existsSync(fp)) {
          try {
            const ex = JSON.parse(fs.readFileSync(fp, 'utf8'));
            ex.title = merged.title;
            ex.year = merged.year;
            ex.examCode = merged.examCode;
            ex.durationMinutes = merged.durationMinutes;
            ex.category = merged.category;
            fs.writeFileSync(fp, JSON.stringify(ex, null, 2), 'utf8');
          } catch {
            // ignore
          }
        }
      }
      fs.writeFileSync(catalogPath, JSON.stringify(next, null, 2), 'utf8');
      return new Response(JSON.stringify({ success: true, catalog: next }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'import_exam') {
      const rawId = String(body?.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const examData = body?.exam;
      if (!rawId || !examData || !Array.isArray(examData.questions)) {
        return new Response(JSON.stringify({ success: false, error: 'File JSON cần có mảng questions và mã đề hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const cat = body?.category === 'mock' ? 'mock' : 'official';
      const payload = {
        ...examData,
        id: rawId,
        year: Number(body?.year || examData.year || 2025),
        title: String(body?.title || examData.title || rawId).trim(),
        examCode: String(body?.examCode || examData.examCode || 'Chuẩn').trim(),
        durationMinutes: Number(body?.durationMinutes || examData.durationMinutes || (examData.questions.length <= 40 ? 50 : 60)),
        format: examData.format || (examData.questions.length <= 40 ? 'Format mới (40 câu)' : 'Format 50 câu'),
        category: cat,
        totalQuestions: examData.questions.length,
      };
      fs.writeFileSync(path.join(dir, `${rawId}.json`), JSON.stringify(payload, null, 2), 'utf8');

      const entry = {
        year: payload.year,
        id: rawId,
        title: payload.title,
        examCode: payload.examCode,
        durationMinutes: payload.durationMinutes,
        format: payload.format,
        totalQuestions: payload.totalQuestions,
        keysReady: payload.questions.filter((q) => q.correctAnswer).length,
        category: cat,
        categoryLabel: cat === 'mock' ? 'Đề khảo sát & Minh họa' : 'Đề chính thức BGD&ĐT',
        published: body?.published !== false,
      };
      catalog = [entry, ...catalog.filter((e) => e.id !== rawId)];
      fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');
      return new Response(JSON.stringify({ success: true, catalog, exam: entry }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'delete_exam') {
      const id = String(body?.id || '').trim();
      if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
        return new Response(JSON.stringify({ success: false, error: 'Mã đề không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      fs.mkdirSync(trashDir, { recursive: true });
      const target = catalog.find((e) => e.id === id);
      catalog = catalog.filter((e) => e.id !== id);
      fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');

      const srcFp = path.join(dir, `${id}.json`);
      const dstFp = path.join(trashDir, `${id}.json`);
      if (fs.existsSync(srcFp)) fs.renameSync(srcFp, dstFp);

      let trash = readJsonSafe(trashCatalogPath, []);
      if (target) {
        trash = [{ ...target, deletedAt: new Date().toISOString() }, ...trash.filter((t) => t.id !== id)];
        fs.writeFileSync(trashCatalogPath, JSON.stringify(trash, null, 2), 'utf8');
      }
      return new Response(JSON.stringify({ success: true, catalog, trash }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'restore_exam') {
      const id = String(body?.id || '').trim();
      let trash = readJsonSafe(trashCatalogPath, []);
      const target = trash.find((t) => t.id === id);
      if (!target) {
        return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy trong thùng rác' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const srcFp = path.join(trashDir, `${id}.json`);
      const dstFp = path.join(dir, `${id}.json`);
      if (fs.existsSync(srcFp)) fs.renameSync(srcFp, dstFp);

      const { deletedAt, ...restored } = target;
      catalog = [restored, ...catalog.filter((e) => e.id !== id)];
      trash = trash.filter((t) => t.id !== id);
      fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');
      fs.writeFileSync(trashCatalogPath, JSON.stringify(trash, null, 2), 'utf8');
      return new Response(JSON.stringify({ success: true, catalog, trash }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: false, error: 'Action không hợp lệ' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
