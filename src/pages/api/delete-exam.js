import fs from 'fs';
import path from 'path';
import { requireAdmin, isSafeId } from '../../lib/security.js';

export const prerender = false;

export const POST = async ({ request }) => {
  // Endpoint CMS riêng của Studio — bắt buộc quyền quản trị.
  const adminCheck = await requireAdmin(request);
  if (!adminCheck.ok) {
    return new Response(JSON.stringify({ error: adminCheck.error }), {
      status: adminCheck.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  try {
    const { id } = await request.json();

    // Chống path traversal khi xóa file: chỉ chấp nhận mã đề an toàn [a-zA-Z0-9_-].
    if (!id || !isSafeId(id)) {
      return new Response(JSON.stringify({ error: 'Mã đề thi không hợp lệ' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const customDir = path.join(process.cwd(), 'src', 'data', 'exams', 'custom');
    const examFilePath = path.join(customDir, `${id}.json`);
    const indexPath = path.join(customDir, 'index.json');

    // Remove file if exists
    if (fs.existsSync(examFilePath)) {
      fs.unlinkSync(examFilePath);
    }

    // Update index.json
    if (fs.existsSync(indexPath)) {
      try {
        let examIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        examIndex = examIndex.filter(item => item.id !== id);
        fs.writeFileSync(indexPath, JSON.stringify(examIndex, null, 2), 'utf8');
      } catch (e) {
        // ignore parse error
      }
    }

    return new Response(JSON.stringify({
      success: true,
      message: `Đã xóa đề thi ${id} thành công!`
    }), {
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
