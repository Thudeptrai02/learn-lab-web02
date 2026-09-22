import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Target output directory for downloaded videos
const outputDir = path.join(__dirname, '../public/videos/downloaded');
fs.mkdirSync(outputDir, { recursive: true });

const urlsFile = path.join(__dirname, 'urls.txt');

if (!fs.existsSync(urlsFile)) {
  console.log('=== HUONG DAN SU DUNG ===');
  console.log('1. Mo thu muc Google Drive tren trinh duyet (Chrome/Edge).');
  console.log('2. Mo DevTools (F12) -> tab Console, dan doan code sau:');
  console.log(`
  const links = Array.from(document.querySelectorAll('div[data-id]'))
    .map(el => \`https://drive.google.com/file/d/\${el.getAttribute('data-id')}/view\`)
    .filter((v, i, a) => a.indexOf(v) === i);
  copy(links.join('\\n'));
  console.log(\`Da copy \${links.length} link!\`);
  `);
  console.log('3. Dan danh sach link vao file: scripts/urls.txt');
  console.log('4. Chay lai script nay: node scripts/download_drive_videos.js');
  process.exit(0);
}

const urls = fs.readFileSync(urlsFile, 'utf8')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line.startsWith('http'));

console.log(`Tim thay ${urls.length} link video trong file urls.txt`);

for (let i = 0; i < urls.length; i++) {
  const url = urls[i];
  console.log(`[${i + 1}/${urls.length}] Dang tai: ${url}`);
  try {
    // Run yt-dlp with chrome cookies
    const cmd = `yt-dlp --cookies-from-browser chrome --no-update -o "${outputDir}/%(title)s.%(ext)s" "${url}"`;
    execSync(cmd, { stdio: 'inherit' });
  } catch (err) {
    console.error(`Loi khi tai link ${url}:`, err.message);
  }
}

console.log('Hoan tat qua trinh tai xuong!');
