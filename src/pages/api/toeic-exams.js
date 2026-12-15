import fs from 'fs';
import path from 'path';
import {
  verifyExamApiGate,
  checkRateLimit,
  getClientIp,
  requireAdmin,
  stripToeicSecrets,
  rewriteExamMediaUrls,
  stripCatalogMedia,
} from '../../lib/security.js';

export const prerender = false;

function slugifyCode(str) {
  return String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

/**
 * Serves the dynamic TOEIC exam catalog and individual exam payloads synced from TOEIC Audio Studio.
 */
export const GET = async ({ request, url }) => {
  try {
    const examsDir = path.join(process.cwd(), 'src', 'data', 'toeic_exams');
    const examId = url.searchParams.get('id');

    if (url.searchParams.get('trash') === '1') {
      const adminCheck = await requireAdmin(request);
      if (!adminCheck.ok) {
        return new Response(JSON.stringify({ success: false, error: adminCheck.error }), {
          status: adminCheck.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    if (!fs.existsSync(examsDir)) {
      if (examId) {
        return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy đề thi' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true, exams: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (examId) {
      const gate = verifyExamApiGate(request);
      if (!gate.ok) {
        return new Response(JSON.stringify({ success: false, error: gate.error }), {
          status: gate.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const ip = getClientIp(request);
      if (!checkRateLimit(`toeic_get:${ip}`, 30, 600_000)) {
        return new Response(JSON.stringify({ success: false, error: 'Quá nhiều yêu cầu tải đề. Vui lòng thử lại sau.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (!examId || examId.includes('..') || /[\\/]/.test(examId)) {
        return new Response(JSON.stringify({ success: false, error: 'Mã đề thi không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const examPath = path.join(examsDir, `${examId}.json`);
      if (!fs.existsSync(examPath)) {
        return new Response(JSON.stringify({ success: false, error: 'Không tìm thấy đề thi' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const rawExam = JSON.parse(fs.readFileSync(examPath, 'utf8'));
      const exam = rewriteExamMediaUrls(stripToeicSecrets(rawExam));
      return new Response(JSON.stringify({ success: true, exam }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, max-age=0',
        },
      });
    }

    // Danh mục công khai + thùng rác: yêu cầu gate cookie + cùng tên miền, kèm rate limit.
    // (allowMedia: bỏ qua x-ll-client vì toeic-admin không gửi header này khi gọi trash.)
    const catalogGate = verifyExamApiGate(request, { allowMedia: true });
    if (!catalogGate.ok) {
      return new Response(JSON.stringify({ success: false, error: catalogGate.error }), {
        status: catalogGate.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const catalogIp = getClientIp(request);
    if (!checkRateLimit(`toeic_catalog:${catalogIp}`, 60, 600_000)) {
      return new Response(JSON.stringify({ success: false, error: 'Quá nhiều yêu cầu tải danh mục. Vui lòng thử lại sau.' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const catalogPath = path.join(examsDir, 'catalog.json');
    let exams = [];
    if (fs.existsSync(catalogPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        if (Array.isArray(parsed)) exams = parsed;
      } catch {
        exams = [];
      }
    }
    // Bảo mật: không bao giờ trả URL audio R2 thô / prefix enumerate ra public.
    exams = stripCatalogMedia(exams);

    if (url.searchParams.get('trash') === '1') {
      const trashCatalogPath = path.join(examsDir, '.trash', 'trash_catalog.json');
      let trash = [];
      if (fs.existsSync(trashCatalogPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(trashCatalogPath, 'utf8'));
          if (Array.isArray(parsed)) trash = parsed;
        } catch {
          trash = [];
        }
      }
      return new Response(JSON.stringify({ success: true, trash }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, exams }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store, max-age=0',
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
    const examsDir = path.join(process.cwd(), 'src', 'data', 'toeic_exams');
    const catalogPath = path.join(examsDir, 'catalog.json');
    fs.mkdirSync(examsDir, { recursive: true });

    const action = body?.action;
    let existing = [];
    if (fs.existsSync(catalogPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        if (Array.isArray(parsed)) existing = parsed;
      } catch {
        existing = [];
      }
    }

    const trashDir = path.join(examsDir, '.trash');
    const trashCatalogPath = path.join(trashDir, 'trash_catalog.json');
    const readTrash = () => {
      if (!fs.existsSync(trashCatalogPath)) return [];
      try {
        const p = JSON.parse(fs.readFileSync(trashCatalogPath, 'utf8'));
        return Array.isArray(p) ? p : [];
      } catch {
        return [];
      }
    };

    if (action === 'delete_exam') {
      const id = String(body?.exam_id || '').trim();
      if (!id || id.includes('..') || /[\\/]/.test(id)) {
        return new Response(JSON.stringify({ success: false, error: 'Mã đề không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const targetMeta = existing.find((e) => e?.exam_id === id) || { exam_id: id, exam_title: id };
      const nextCatalog = existing.filter((e) => e?.exam_id !== id);
      fs.writeFileSync(catalogPath, JSON.stringify(nextCatalog, null, 2), 'utf8');

      fs.mkdirSync(trashDir, { recursive: true });
      const examPath = path.join(examsDir, `${id}.json`);
      const trashExamPath = path.join(trashDir, `${id}.json`);
      if (fs.existsSync(examPath)) {
        try {
          fs.renameSync(examPath, trashExamPath);
        } catch {
          try {
            fs.copyFileSync(examPath, trashExamPath);
            fs.unlinkSync(examPath);
          } catch {}
        }
      }
      const trashList = readTrash().filter((t) => t?.exam_id !== id);
      trashList.unshift({ ...targetMeta, deleted_at: new Date().toISOString() });
      fs.writeFileSync(trashCatalogPath, JSON.stringify(trashList, null, 2), 'utf8');

      return new Response(JSON.stringify({ success: true, exams: nextCatalog, trash: trashList }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'restore_trash') {
      const id = String(body?.exam_id || '').trim();
      if (!id || id.includes('..') || /[\\/]/.test(id)) {
        return new Response(JSON.stringify({ success: false, error: 'Mã đề không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const trashList = readTrash();
      const found = trashList.find((t) => t?.exam_id === id);
      const nextTrash = trashList.filter((t) => t?.exam_id !== id);
      fs.mkdirSync(trashDir, { recursive: true });
      fs.writeFileSync(trashCatalogPath, JSON.stringify(nextTrash, null, 2), 'utf8');

      const examPath = path.join(examsDir, `${id}.json`);
      const trashExamPath = path.join(trashDir, `${id}.json`);
      if (fs.existsSync(trashExamPath)) {
        try {
          fs.renameSync(trashExamPath, examPath);
        } catch {
          try {
            fs.copyFileSync(trashExamPath, examPath);
            fs.unlinkSync(trashExamPath);
          } catch {}
        }
      }
      const cleanMeta = found ? { ...found } : { exam_id: id, exam_title: id };
      delete cleanMeta.deleted_at;
      const nextCatalog = existing.filter((e) => e?.exam_id !== id);
      nextCatalog.push(cleanMeta);
      fs.writeFileSync(catalogPath, JSON.stringify(nextCatalog, null, 2), 'utf8');

      return new Response(JSON.stringify({ success: true, exams: nextCatalog, trash: nextTrash }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'purge_trash') {
      const id = String(body?.exam_id || '').trim();
      if (!id || id.includes('..') || /[\\/]/.test(id)) {
        return new Response(JSON.stringify({ success: false, error: 'Mã đề không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const nextTrash = readTrash().filter((t) => t?.exam_id !== id);
      fs.mkdirSync(trashDir, { recursive: true });
      fs.writeFileSync(trashCatalogPath, JSON.stringify(nextTrash, null, 2), 'utf8');
      const trashExamPath = path.join(trashDir, `${id}.json`);
      if (fs.existsSync(trashExamPath)) {
        try { fs.unlinkSync(trashExamPath); } catch {}
      }
      return new Response(JSON.stringify({ success: true, trash: nextTrash }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action !== 'update_catalog' || !Array.isArray(body?.items)) {
      return new Response(JSON.stringify({ success: false, error: 'Yêu cầu không hợp lệ' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const byId = new Map(existing.map((e) => [e.exam_id, e]));
    const updatedCatalog = [];
    const seen = new Set();

    for (const item of body.items) {
      const id = String(item?.exam_id || '').trim();
      if (!id || id.includes('..') || /[\\/]/.test(id) || seen.has(id)) continue;
      seen.add(id);
      const base = byId.get(id) || { exam_id: id };
      const nextSeries = String(item?.series_name ?? base.series_name ?? '').trim() || 'Bộ đề hiện hành';
      const nextTitle = String(item?.exam_title ?? base.exam_title ?? id).trim() || id;
      const nextCode = String(item?.exam_code ?? base.exam_code ?? id).trim() || id;
      const seriesSlug = slugifyCode(nextSeries);
      const codeSlug = slugifyCode(nextCode) || slugifyCode(id) || 'exam';
      const filePrefix = seriesSlug ? `${seriesSlug}__${codeSlug}` : codeSlug;
      const r2Prefix = seriesSlug ? `exams/${seriesSlug}/${codeSlug}` : `exams/${codeSlug}`;

      const merged = {
        ...base,
        exam_id: id,
        series_name: nextSeries,
        series_slug: seriesSlug,
        exam_title: nextTitle,
        exam_code: nextCode,
        file_prefix: filePrefix,
        r2_prefix: r2Prefix,
      };
      updatedCatalog.push(merged);

      const examPath = path.join(examsDir, `${id}.json`);
      if (fs.existsSync(examPath)) {
        try {
          const examData = JSON.parse(fs.readFileSync(examPath, 'utf8'));
          examData.meta = {
            ...(examData.meta || {}),
            series_name: nextSeries,
            series_slug: seriesSlug,
            exam_title: nextTitle,
            exam_code: nextCode,
            file_prefix: filePrefix,
            r2_prefix: r2Prefix,
          };
          fs.writeFileSync(examPath, JSON.stringify(examData, null, 2), 'utf8');
        } catch {
          // ignore individual file write error
        }
      }
    }

    // Preserve any newly-added exams not in submitted list
    for (const e of existing) {
      if (e?.exam_id && !seen.has(e.exam_id)) updatedCatalog.push(e);
    }

    fs.writeFileSync(catalogPath, JSON.stringify(updatedCatalog, null, 2), 'utf8');
    return new Response(JSON.stringify({ success: true, exams: updatedCatalog }), {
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
