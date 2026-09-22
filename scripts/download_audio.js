import fs from 'fs';
import https from 'https';
import { exec } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const audioDir = path.join(__dirname, '../public/audio/market-leader/elementary');
fs.mkdirSync(audioDir, { recursive: true });

async function downloadFile(id, name) {
  return new Promise((resolve, reject) => {
    const url = `https://drive.google.com/uc?export=download&id=${id}`;
    const dest = path.join(audioDir, name);
    
    function download(urlToFetch) {
      https.get(urlToFetch, (res) => {
        if (res.statusCode === 302 || res.statusCode === 303) {
          download(res.headers.location);
          return;
        }
        
        if (res.statusCode !== 200) {
          reject(new Error(`Failed to download ${name}: ${res.statusCode}`));
          return;
        }

        const file = fs.createWriteStream(dest);
        res.pipe(file);
        
        file.on('finish', () => {
          file.close(() => resolve(dest));
        });
      }).on('error', (err) => {
        fs.unlink(dest, () => reject(err));
      });
    }
    
    download(url);
  });
}

async function convertToMp3(inputPath) {
  const outputPath = inputPath.replace('.wma', '.mp3');
  return new Promise((resolve, reject) => {
    const cmd = `ffmpeg -y -i "${inputPath}" -b:a 128k "${outputPath}"`;
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        console.error(`Error converting ${inputPath}:`, stderr);
        reject(error);
        return;
      }
      resolve(outputPath);
    });
  });
}

async function main() {
  const tracks = [
    { id: '1BLV6Lp4HEWINivzAqhS1zb5Mrg8-bXNb', name: '1.1.wma' },
    { id: '1tnkE2y5Ly6lAxvIb-Wr5rMGhkZJDCyAu', name: '1.2.wma' },
    { id: '1kPzxpwUloZIBmjyCvUgcq5qfqrLRDGto', name: '1.3.wma' },
  ];

  for (const track of tracks) {
    console.log(`Downloading ${track.name}...`);
    try {
      const wmaPath = await downloadFile(track.id, track.name);
      console.log(`Converting ${track.name} to MP3...`);
      await convertToMp3(wmaPath);
      console.log(`Successfully processed ${track.name}`);
      fs.unlinkSync(wmaPath);
    } catch (e) {
      console.error(e.message);
    }
  }
}

main();
