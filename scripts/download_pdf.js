import fs from 'fs';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fileId = '1pWFysNgMsMjlqDPAQ4_CehcqCiJyLUt';
const dest = path.join(__dirname, '../src/data/Student_Book.pdf');

function download(urlToFetch) {
  https.get(urlToFetch, (res) => {
    if (res.statusCode === 302 || res.statusCode === 303) {
      download(res.headers.location);
      return;
    }
    
    if (res.statusCode !== 200) {
      console.error(`Failed: ${res.statusCode}`);
      return;
    }

    const file = fs.createWriteStream(dest);
    res.pipe(file);
    
    file.on('finish', () => {
      file.close(() => console.log(`Successfully downloaded PDF to ${dest}`));
    });
  }).on('error', (err) => {
    fs.unlink(dest, () => console.error(err));
  });
}

// Google Drive export endpoint usually works for small files, but PDFs can be large.
// Let's see if this works. If it redirects to a warning page, we'll need to parse the warning page for the confirm token.
download(`https://drive.google.com/uc?export=download&id=${fileId}`);
