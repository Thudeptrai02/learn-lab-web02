// One-off: force showExamCards=true on the Supabase site_settings row and drop
// dead hero slideshow fields (the homepage now uses the interactive-demo hero).
// Usage: node scripts/sync-home-config.mjs
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const root = process.cwd();

// Minimal .env parser (no dotenv dependency in this project)
const env = {};
for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}

const supabase = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const { data, error } = await supabase
  .from('site_settings')
  .select('value')
  .eq('key', 'site_config')
  .maybeSingle();

if (error) {
  console.error('Không đọc được cấu hình hiện tại:', error.message);
  process.exit(1);
}

const current = data?.value && typeof data.value === 'object' ? data.value : {};

// Backup the previous row before touching it
const backupPath = path.join(root, 'logs', `site-config-backup-${Date.now()}.json`);
fs.writeFileSync(backupPath, JSON.stringify(current, null, 2), 'utf8');
console.log('Đã backup row cũ vào', backupPath);

const { slides: _slides, highlights: _hl, effect: _fx, slideIntervalMs: _iv, enableGlow: _gl, ...heroRest } = current.hero || {};
const next = {
  ...current,
  hero: heroRest,
  showExamCards: true,
};

// Sync the bundled local config file (fallback source) as well.
try {
  const cfgPath = path.join(root, 'src', 'data', 'site_config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log('Đã ghi lại src/data/site_config.json theo row Supabase.');
} catch (e) {
  console.error('Không ghi được site_config.json local:', e.message);
}

const { error: upsertError } = await supabase
  .from('site_settings')
  .upsert({ key: 'site_config', value: next, updated_at: new Date().toISOString() }, { onConflict: 'key' });

if (upsertError) {
  console.error('Không ghi được cấu hình mới:', upsertError.message);
  process.exit(1);
}

console.log('Đã cập nhật Supabase: showExamCards=true, bỏ trường slideshow Hero.');
