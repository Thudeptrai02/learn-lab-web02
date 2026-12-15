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
    const examData = await request.json();

    if (!examData || !examData.title || !examData.questions || !examData.questions.length) {
      return new Response(JSON.stringify({ error: 'Dữ liệu đề thi không hợp lệ hoặc thiếu câu hỏi' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const examId = examData.id || `exam_${Date.now()}`;
    // Chống path traversal khi ghi file: chỉ chấp nhận mã đề an toàn.
    if (!isSafeId(examId)) {
      return new Response(JSON.stringify({ error: 'Mã đề thi không hợp lệ (chỉ cho phép a-zA-Z0-9_-)' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    examData.id = examId;
    examData.updatedAt = new Date().toISOString();

    const customDir = path.join(process.cwd(), 'src', 'data', 'exams', 'custom');
    if (!fs.existsSync(customDir)) {
      fs.mkdirSync(customDir, { recursive: true });
    }

    // Save individual exam file
    const examFilePath = path.join(customDir, `${examId}.json`);
    fs.writeFileSync(examFilePath, JSON.stringify(examData, null, 2), 'utf8');

    // Update index of custom exams
    const indexPath = path.join(customDir, 'index.json');
    let examIndex = [];
    if (fs.existsSync(indexPath)) {
      try {
        examIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      } catch (e) {
        examIndex = [];
      }
    }

    // Replace if exists or add to front
    const existingIdx = examIndex.findIndex(item => item.id === examId);
    const summary = {
      id: examId,
      title: examData.title,
      examType: examData.examType || 'toeic',
      skill: examData.skill || 'listening',
      part: examData.part || '1',
      questionCount: examData.questions.length,
      createdAt: examData.createdAt || examData.updatedAt,
      updatedAt: examData.updatedAt
    };

    if (existingIdx >= 0) {
      examIndex[existingIdx] = summary;
    } else {
      examIndex.unshift(summary);
    }

    fs.writeFileSync(indexPath, JSON.stringify(examIndex, null, 2), 'utf8');

    return new Response(JSON.stringify({
      success: true,
      examId: examId,
      message: 'Đã lưu và xuất bản đề thi thành công!',
      summary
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
