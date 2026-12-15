import fs from 'fs';
import path from 'path';
import { requireAdmin, isSafeId } from '../../lib/security.js';

export const prerender = false;

export const GET = async ({ request, url }) => {
  // Endpoint CMS riêng của Studio — bắt buộc quyền quản trị (chống đọc/ghi đề trái phép).
  const adminCheck = await requireAdmin(request);
  if (!adminCheck.ok) {
    return new Response(JSON.stringify({ success: false, error: adminCheck.error }), {
      status: adminCheck.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  try {
    const customDir = path.join(process.cwd(), 'src', 'data', 'exams', 'custom');
    const examId = url.searchParams.get('id');

    if (!fs.existsSync(customDir)) {
      return new Response(JSON.stringify({ exams: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (examId) {
      // Chống path traversal: chỉ chấp nhận mã đề an toàn [a-zA-Z0-9_-].
      if (!isSafeId(examId)) {
        return new Response(JSON.stringify({ error: 'Mã đề thi không hợp lệ' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      const examPath = path.join(customDir, `${examId}.json`);
      if (fs.existsSync(examPath)) {
        const exam = JSON.parse(fs.readFileSync(examPath, 'utf8'));
        return new Response(JSON.stringify({ success: true, exam }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } else {
        return new Response(JSON.stringify({ error: 'Không tìm thấy đề thi' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    const indexPath = path.join(customDir, 'index.json');
    let examIndex = [];
    if (fs.existsSync(indexPath)) {
      try {
        examIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      } catch (e) {
        examIndex = [];
      }
    }

    return new Response(JSON.stringify({ success: true, exams: examIndex }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
