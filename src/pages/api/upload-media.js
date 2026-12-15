import fs from 'fs';
import path from 'path';
import { requireAdmin } from '../../lib/security.js';

export const prerender = false;

// Whitelist phần mở rộng theo loại media + giới hạn kích thước (chống upload tùy ý / stored XSS).
const ALLOWED_EXT = {
  audio: ['mp3', 'wav', 'm4a', 'ogg', 'webm', 'aac'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
};
const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25MB

export const POST = async ({ request }) => {
  // Endpoint upload của Studio — bắt buộc quyền quản trị.
  const adminCheck = await requireAdmin(request);
  if (!adminCheck.ok) {
    return new Response(JSON.stringify({ error: adminCheck.error }), {
      status: adminCheck.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const mediaType = formData.get('type') || 'audio'; // 'audio' or 'image'

    if (!file || typeof file === 'string') {
      return new Response(JSON.stringify({ error: 'Không tìm thấy tệp tải lên' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const subDir = mediaType === 'image' ? 'images' : 'audio';
    const uploadDir = path.join(process.cwd(), 'public', 'uploads', subDir);

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    // Clean filename and add timestamp prefix
    const originalName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    // Chỉ chấp nhận phần mở rộng nằm trong whitelist của loại media.
    const ext = originalName.split('.').pop().toLowerCase();
    const allowed = mediaType === 'image' ? ALLOWED_EXT.image : ALLOWED_EXT.audio;
    if (!allowed.includes(ext)) {
      return new Response(JSON.stringify({ error: 'Định dạng file không được phép tải lên.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (file.size > MAX_SIZE_BYTES) {
      return new Response(JSON.stringify({ error: 'File vượt quá giới hạn 25MB.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    const filename = `${Date.now()}_${originalName}`;
    const targetFilePath = path.join(uploadDir, filename);

    // Read array buffer from file
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    fs.writeFileSync(targetFilePath, buffer);

    const publicUrl = `/uploads/${subDir}/${filename}`;

    return new Response(JSON.stringify({
      success: true,
      url: publicUrl,
      filename: filename,
      size: buffer.length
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
