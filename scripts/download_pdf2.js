import fs from 'fs';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fileId = '1pWFysNgMsM3IqDPAQ4_CehcqCiJLyMUt';
const dest = path.join(__dirname, '../src/data/Student_Book.pdf');

function download(urlToFetch) {
  https.get(urlToFetch, (res) => {
    if (res.statusCode === 302 || res.statusCode === 303) {
      const location = res.headers.location;
      
      // If it redirects to a warning page, we need to extract the confirm token
      if (location.includes('confirm=')) {
         download(location);
      } else if (location.includes('uc_download_link')) {
         download(location);
      } else {
         // Some other redirect
         download(location);
      }
      return;
    }
    
    if (res.statusCode !== 200) {
      console.error(`Failed: ${res.statusCode} from ${urlToFetch}`);
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => console.log(body.substring(0, 500)));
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

// Pass confirm=t to bypass virus scan warning
download(`https://drive.google.com/uc?export=download&id=${fileId}&resourcekey=0-8BeOSZykTmkyUPjj1nZQGw&confirm=t`);
