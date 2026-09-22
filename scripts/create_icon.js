import fs from 'fs';
import path from 'path';

// Minimal valid transparent 1x1 PNG file binary buffer
const pngData = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAA_SURBVFhH7cExAQAAAMKg9U9tCj-gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4MC90AAWq8Yw0AAAAASUVORK5CYII=',
  'base64'
);

fs.writeFileSync('c:/Users/egree/Learn-lab-web/extension/icon.png', pngData);
console.log('Icon created successfully!');
