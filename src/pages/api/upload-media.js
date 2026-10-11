import fs from 'fs';
import path from 'path';

export const prerender = false;

export const POST = async ({ request }) => {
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
