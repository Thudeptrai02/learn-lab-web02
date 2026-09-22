import fs from 'fs';

const path = 'C:\\Users\\egree\\.gemini\\antigravity-ide\\brain\\fdd4e3c3-8e77-42d4-b5b2-325d528aaec3\\.system_generated\\steps\\57\\content.md';
const text = fs.readFileSync(path, 'utf8');

console.log('--- FINDING AUDIO FILE IDS IN GOOGLE DRIVE HTML ---');

// Search all occurrences of wma or audio filenames and nearby data-id
const matches = [...text.matchAll(/data-id="([^"]+)"[^>]*>[\s\S]*?aria-label="([^"]*\.wma[^"]*)"/g)];
for (const m of matches) {
  console.log(`File: "${m[2]}" => ID: "${m[1]}"`);
}

if (matches.length === 0) {
  console.log('Searching fallback regex...');
  const alt = [...text.matchAll(/aria-label="([^"]*1\.1\.wma[^"]*)"/g)];
  console.log('Alt matches:', alt.map(m => m[1]));
}
